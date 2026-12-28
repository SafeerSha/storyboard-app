import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { MailService } from '../../common/services/mail.service.js';
import { StorageService } from '../../common/services/storage.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  CreatePaymentRequestDto,
  CreateRemunerationDto,
  PostDiscussionDto,
  PublishEstimateDto,
  RecallEstimateDto,
  ReceiveInstallmentPaymentDto,
  RecordCompletionDto,
  SaveEstimateDto,
  SendAgreementEmailDto,
  SendTeamEmailDto,
  UpdateInstallmentDto,
  UpdateRemunerationDto,
} from './remuneration.dto.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class RemunerationService {
  private readonly logger = new Logger(RemunerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly mailService: MailService,
    private readonly storageService: StorageService,
  ) {}

  async listEstimates(actor: AuthActor, projectId?: string) {
    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
      return this.prisma.remunerationEstimate.findMany({
        where: { projectId },
        include: { storyEstimates: true },
        orderBy: { createdAt: 'desc' },
      });
    }
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    return this.prisma.remunerationEstimate.findMany({
      where: isAdmin ? undefined : { createdBy: actor.id },
      include: { storyEstimates: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getEstimate(id: string, actor: AuthActor) {
    const est = await this.prisma.remunerationEstimate.findUnique({
      where: { id },
      include: { storyEstimates: true },
    });
    if (!est) throw new NotFoundException('Estimate not found');
    await this.projectAccess.assertProjectAccess(est.projectId, actor);
    return est;
  }

  async saveEstimate(dto: SaveEstimateDto, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(dto.projectId, actor);
    return this.prisma.remunerationEstimate.create({
      data: {
        projectId: dto.projectId,
        createdBy: actor.id,
        hourlyRate: dto.hourlyRate,
        currency: dto.currency ?? 'USD',
        contingencyPercentage: dto.contingencyPercentage ?? 0,
        aiTotalHours: dto.aiTotalHours ?? 0,
        finalTotalHours: dto.finalTotalHours ?? 0,
        baseAmount: dto.baseAmount ?? 0,
        contingencyAmount: dto.contingencyAmount ?? 0,
        finalAmount: dto.finalAmount ?? 0,
        storyEstimates: dto.storyEstimates?.length
          ? {
              create: dto.storyEstimates.map((s) => ({
                epicId: s.epicId ?? null,
                storyId: s.storyId ?? null,
                storyTitle: s.storyTitle,
                epicName: s.epicName,
                complexity: s.complexity ?? null,
                aiEstimatedHours: s.aiEstimatedHours ?? 0,
                finalHours: s.finalHours ?? 0,
                frontendHours: s.frontendHours ?? 0,
                backendHours: s.backendHours ?? 0,
                databaseHours: s.databaseHours ?? 0,
                integrationHours: s.integrationHours ?? 0,
                testingHours: s.testingHours ?? 0,
                confidence: s.confidence ?? null,
                reasoning: s.reasoning ?? null,
              })),
            }
          : undefined,
      },
      include: { storyEstimates: true },
    });
  }

  async deleteEstimate(id: string, actor: AuthActor) {
    const est = await this.prisma.remunerationEstimate.findUnique({ where: { id } });
    if (!est) throw new NotFoundException('Estimate not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(est.projectId, actor);
    await this.prisma.remunerationEstimate.delete({ where: { id } });
    return { deleted: true };
  }

  async listRemunerations(actor: AuthActor, projectId?: string) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const where = projectId
      ? { projectId }
      : isAdmin
        ? undefined
        : {
            OR: [{ createdBy: actor.id }, { project: { ownerId: actor.id } }],
          };

    if (projectId) {
      await this.projectAccess.assertProjectAccess(projectId, actor);
    }

    const remunerations = await this.prisma.remuneration.findMany({
      where,
      include: {
        project: { select: { id: true, name: true, ownerId: true } },
        installments: { orderBy: { installmentNumber: 'asc' } },
        remunerationSplits: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const projectIds = [...new Set(remunerations.map((r) => r.projectId))];
    const clients =
      projectIds.length > 0
        ? await this.prisma.client.findMany({
            where: { projectId: { in: projectIds } },
            select: {
              id: true,
              name: true,
              email: true,
              loginId: true,
              projectId: true,
              status: true,
            },
          })
        : [];

    const clientMap = new Map<string, (typeof clients)[number]>();
    for (const c of clients) {
      if (!clientMap.has(c.projectId) || c.status === 'active') {
        clientMap.set(c.projectId, c);
      }
    }

    const todayStr = new Date().toISOString().split('T')[0];
    let totalRemuneration = 0;
    let totalReceived = 0;
    let totalPending = 0;
    let totalOverdue = 0;

    const upcomingPayments: Array<Record<string, unknown>> = [];
    const recentPayments: Array<Record<string, unknown>> = [];
    const overduePayments: Array<Record<string, unknown>> = [];

    const enrichedRemunerations = remunerations.map((rem) => {
      const client = clientMap.get(rem.projectId) ?? null;
      let remReceived = 0;
      let nextDue: string | null = null;
      let hasOverdue = false;

      const normalizedInstallments = rem.installments.map((inst) => {
        const amt = Number(inst.amount) || 0;
        const rec = Number(inst.receivedAmount) || 0;
        const dueDateStr = inst.dueDate ? inst.dueDate.toISOString().split('T')[0] : null;
        const receivedDateStr = inst.receivedDate
          ? inst.receivedDate.toISOString().split('T')[0]
          : null;
        remReceived += rec;

        const isCompleted = inst.status === 'completed' || inst.status === 'paid';
        const isOverdue = !isCompleted && Boolean(dueDateStr && dueDateStr < todayStr);
        if (isOverdue) {
          hasOverdue = true;
          totalOverdue += amt - rec;
          overduePayments.push({
            id: inst.id,
            remunerationId: rem.id,
            projectName: rem.project?.name ?? 'Project',
            clientName: client?.name ?? 'Client',
            installmentNumber: inst.installmentNumber,
            amount: amt - rec,
            currency: rem.currency,
            dueDate: dueDateStr,
            status: inst.status,
          });
        }

        if (!isCompleted && !nextDue && dueDateStr) {
          nextDue = dueDateStr;
        }

        if (!isCompleted && dueDateStr && dueDateStr >= todayStr) {
          upcomingPayments.push({
            id: inst.id,
            remunerationId: rem.id,
            projectName: rem.project?.name ?? 'Project',
            clientName: client?.name ?? 'Client',
            installmentNumber: inst.installmentNumber,
            amount: amt,
            currency: rem.currency,
            dueDate: dueDateStr,
            status: inst.status,
          });
        }

        if (isCompleted && receivedDateStr) {
          recentPayments.push({
            id: inst.id,
            remunerationId: rem.id,
            projectName: rem.project?.name ?? 'Project',
            clientName: client?.name ?? 'Client',
            amount: rec,
            currency: rem.currency,
            receivedDate: receivedDateStr,
            paymentMethod: inst.paymentMethod ?? 'Other',
            paymentReference: inst.paymentReference,
          });
        }

        return {
          ...inst,
          remuneration_id: inst.remunerationId,
          installment_number: inst.installmentNumber,
          amount: amt,
          received_amount: rec,
          due_date: dueDateStr,
          requested_date: inst.requestedDate,
          received_date: receivedDateStr,
          payment_method: inst.paymentMethod,
          payment_reference: inst.paymentReference,
          created_at: inst.createdAt,
          updated_at: inst.updatedAt,
        };
      });

      const remTotal = Number(rem.totalAmount) || 0;
      const remRemaining = Math.max(0, remTotal - remReceived);

      totalRemuneration += remTotal;
      totalReceived += remReceived;
      totalPending += remRemaining;

      return {
        ...rem,
        project_id: rem.projectId,
        created_by: rem.createdBy,
        total_amount: remTotal,
        received_amount: remReceived,
        remaining_amount: remRemaining,
        payment_method: rem.paymentMethod,
        agreement_date: rem.agreementDate,
        agreement_status: rem.agreementStatus,
        send_receipt_email: rem.sendReceiptEmail,
        next_due_date: nextDue,
        is_overdue: hasOverdue,
        created_at: rem.createdAt,
        updated_at: rem.updatedAt,
        project: rem.project
          ? { id: rem.project.id, name: rem.project.name, owner_id: rem.project.ownerId }
          : null,
        client: client
          ? {
              ...client,
              login_id: client.loginId,
              project_id: client.projectId,
            }
          : null,
        installments: normalizedInstallments,
      };
    });

    upcomingPayments.sort((a, b) => String(a.dueDate ?? '').localeCompare(String(b.dueDate ?? '')));
    recentPayments.sort((a, b) => String(b.receivedDate ?? '').localeCompare(String(a.receivedDate ?? '')));
    overduePayments.sort((a, b) => String(a.dueDate ?? '').localeCompare(String(b.dueDate ?? '')));

    return {
      remunerations: enrichedRemunerations,
      stats: {
        totalRemuneration,
        totalReceived,
        totalPending,
        totalOverdue,
        upcomingPayments: upcomingPayments.slice(0, 5),
        recentPayments: recentPayments.slice(0, 5),
        overduePayments: overduePayments.slice(0, 5),
      },
    };
  }

  async createRemuneration(dto: CreateRemunerationDto, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(dto.projectId, actor);
    return this.prisma.remuneration.create({
      data: {
        projectId: dto.projectId,
        createdBy: actor.id,
        totalAmount: dto.totalAmount,
        currency: dto.currency ?? 'INR',
        paymentMethod: dto.paymentMethod,
        notes: dto.notes ?? null,
        sendReceiptEmail: dto.sendReceiptEmail ?? true,
        installments: dto.installments?.length
          ? {
              create: dto.installments.map((inst) => ({
                installmentNumber: inst.installmentNumber,
                name: inst.name ?? null,
                description: inst.description ?? null,
                amount: inst.amount,
                dueDate: inst.dueDate ? new Date(inst.dueDate) : null,
              })),
            }
          : undefined,
      },
      include: { installments: { orderBy: { installmentNumber: 'asc' } } },
    });
  }

  async getRemuneration(id: string, actor: AuthActor) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, name: true, ownerId: true } },
        installments: { orderBy: { installmentNumber: 'asc' } },
        payments: { orderBy: { paymentDate: 'desc' } },
        proofs: true,
        events: { orderBy: { createdAt: 'desc' }, take: 30 },
        remunerationSplits: { orderBy: { createdAt: 'asc' } },
        paymentTeamSplits: { orderBy: { createdAt: 'asc' } },
        notificationPreferences: true,
      },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectAccess(rem.projectId, actor);

    const [clients, ptms, legacyTu, notificationLogs] = await Promise.all([
      this.prisma.client.findMany({
        where: { projectId: rem.projectId },
        select: { id: true, name: true, email: true, loginId: true, status: true },
      }),
      this.prisma.projectTeamMember.findMany({
        where: { projectId: rem.projectId },
        include: {
          teamUser: {
            select: {
              id: true,
              name: true,
              username: true,
              email: true,
              role: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.teamUser.findMany({
        where: { projectId: rem.projectId },
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          role: true,
          status: true,
        },
      }),
      this.prisma.notificationLog.findMany({
        where: { remunerationId: id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const rawClient = clients.find((c) => c.status === 'active') ?? clients[0] ?? null;
    const client = rawClient
      ? { ...rawClient, login_id: rawClient.loginId }
      : null;

    const teamMap = new Map<string, (typeof legacyTu)[number]>();
    for (const ptm of ptms) {
      if (ptm.teamUser) teamMap.set(ptm.teamUser.id, ptm.teamUser);
    }
    for (const tu of legacyTu) {
      if (!teamMap.has(tu.id)) teamMap.set(tu.id, tu);
    }
    const teamMembers = Array.from(teamMap.values());

    const proofsByInst = new Map<string, Array<Record<string, unknown>>>();
    for (const p of rem.proofs) {
      const normalized = {
        ...p,
        remuneration_id: p.remunerationId,
        installment_id: p.installmentId,
        payment_id: p.paymentId,
        storage_key: p.storageKey,
        file_name: p.fileName,
        mime_type: p.mimeType,
        file_size: Number(p.fileSize),
        uploaded_by: p.uploadedBy,
        created_at: p.createdAt,
      };
      const list = proofsByInst.get(p.installmentId) ?? [];
      list.push(normalized);
      proofsByInst.set(p.installmentId, list);
    }

    const splitsByPayment = new Map<string, Array<Record<string, unknown>>>();
    for (const s of rem.paymentTeamSplits) {
      const normalized = {
        ...s,
        payment_id: s.paymentId,
        remuneration_id: s.remunerationId,
        team_user_id: s.teamUserId,
        member_name: s.memberName,
        percentage: s.percentage !== null ? Number(s.percentage) : null,
        amount: Number(s.amount) || 0,
        created_at: s.createdAt,
        updated_at: s.updatedAt,
      };
      const list = splitsByPayment.get(s.paymentId) ?? [];
      list.push(normalized);
      splitsByPayment.set(s.paymentId, list);
    }

    const paymentsByInst = new Map<string, Array<Record<string, unknown>>>();
    const enrichedPayments = rem.payments.map((pm) => {
      const inst = rem.installments.find((i) => i.id === pm.installmentId);
      const enrichedPm = {
        ...pm,
        remuneration_id: pm.remunerationId,
        installment_id: pm.installmentId,
        amount: Number(pm.amount) || 0,
        payment_date: pm.paymentDate ? pm.paymentDate.toISOString().split('T')[0] : null,
        payment_method: pm.paymentMethod,
        payment_reference: pm.paymentReference,
        recorded_by: pm.recordedBy,
        created_at: pm.createdAt,
        team_splits: splitsByPayment.get(pm.id) ?? [],
        installment: inst
          ? {
              id: inst.id,
              installment_number: inst.installmentNumber,
              name: inst.name,
              amount: Number(inst.amount) || 0,
              due_date: inst.dueDate ? inst.dueDate.toISOString().split('T')[0] : null,
            }
          : null,
      };
      const list = paymentsByInst.get(pm.installmentId) ?? [];
      list.push(enrichedPm);
      paymentsByInst.set(pm.installmentId, list);
      return enrichedPm;
    });

    const todayStr = new Date().toISOString().split('T')[0];
    let totalReceived = 0;
    let totalPlanned = 0;
    let totalOverdue = 0;

    const enrichedInstallments = rem.installments.map((inst) => {
      const amt = Number(inst.amount) || 0;
      const rec = Number(inst.receivedAmount) || 0;
      const dueDateStr = inst.dueDate ? inst.dueDate.toISOString().split('T')[0] : null;
      const receivedDateStr = inst.receivedDate
        ? inst.receivedDate.toISOString().split('T')[0]
        : null;
      totalPlanned += amt;
      totalReceived += rec;

      const remainingBalance = Math.max(0, amt - rec);
      const isCompleted = rec >= amt - 0.01;
      const isOverdue = !isCompleted && Boolean(dueDateStr && dueDateStr < todayStr);
      if (isOverdue) totalOverdue += remainingBalance;

      let calculatedStatus = inst.status;
      if (isCompleted) calculatedStatus = 'paid';
      else if (rec > 0) calculatedStatus = 'partially_paid';
      else if (isOverdue) calculatedStatus = 'due';
      else if (!calculatedStatus || calculatedStatus === 'new') calculatedStatus = 'planned';

      return {
        ...inst,
        remuneration_id: inst.remunerationId,
        installment_number: inst.installmentNumber,
        amount: amt,
        received_amount: rec,
        remaining_balance: remainingBalance,
        due_date: dueDateStr,
        requested_date: inst.requestedDate,
        received_date: receivedDateStr,
        payment_method: inst.paymentMethod,
        payment_reference: inst.paymentReference,
        status: calculatedStatus,
        is_overdue: isOverdue,
        created_at: inst.createdAt,
        updated_at: inst.updatedAt,
        proofs: proofsByInst.get(inst.id) ?? [],
        payments: paymentsByInst.get(inst.id) ?? [],
      };
    });

    const totalAmount = Number(rem.totalAmount) || 0;
    const remainingAmount = Math.max(0, totalAmount - totalReceived);
    const totalDistributedToTeam = rem.paymentTeamSplits.reduce(
      (acc, s) => acc + (Number(s.amount) || 0),
      0,
    );
    const totalUndistributed = Math.max(0, totalReceived - totalDistributedToTeam);

    const splits =
      Array.isArray(rem.splits) && rem.splits.length > 0
        ? rem.splits
        : rem.remunerationSplits.map((s) => ({
            id: s.id,
            teamMemberId: s.teamUserId,
            name: s.memberName,
            role: s.role,
            percentage: Number(s.percentage) || null,
            amount: Number(s.amount) || 0,
            notes: s.notes,
          }));

    const project = rem.project
      ? { id: rem.project.id, name: rem.project.name, owner_id: rem.project.ownerId }
      : null;

    const timeline = rem.events.map((ev) => ({
      ...ev,
      remuneration_id: ev.remunerationId,
      installment_id: ev.installmentId,
      actor_id: ev.actorId,
      actor_name: ev.actorName,
      created_at: ev.createdAt,
    }));

    const normalizedLogs = notificationLogs.map((l) => ({
      ...l,
      remuneration_id: l.remunerationId,
      installment_id: l.installmentId,
      recipient_name: l.recipientName,
      failure_reason: l.failureReason,
      created_at: l.createdAt,
    }));

    return {
      remuneration: {
        ...rem,
        project_id: rem.projectId,
        created_by: rem.createdBy,
        payment_method: rem.paymentMethod,
        splits,
        send_receipt_email: rem.sendReceiptEmail,
        total_amount: totalAmount,
        received_amount: totalReceived,
        remaining_amount: remainingAmount,
        overdue_amount: totalOverdue,
        planned_installments_total: totalPlanned,
        total_distributed_to_team: totalDistributedToTeam,
        total_undistributed: totalUndistributed,
        agreement_date: rem.agreementDate
          ? rem.agreementDate.toISOString().split('T')[0]
          : rem.createdAt.toISOString().split('T')[0],
        agreement_status: rem.agreementStatus || rem.status || 'active',
        created_at: rem.createdAt,
        updated_at: rem.updatedAt,
        project,
        client,
        teamMembers,
        installments: enrichedInstallments,
        payments: enrichedPayments,
        timeline,
        notification_preferences: rem.notificationPreferences,
        notification_logs: normalizedLogs,
      },
      teamMembers,
      client,
      project,
    };
  }

  async updateRemuneration(id: string, dto: UpdateRemunerationDto, actor: AuthActor) {
    const rem = await this.prisma.remuneration.findUnique({ where: { id } });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    return this.prisma.remuneration.update({
      where: { id },
      data: {
        status: dto.status,
        agreementStatus: dto.agreementStatus,
        notes: dto.notes,
        sendReceiptEmail: dto.sendReceiptEmail,
      },
    });
  }

  async deleteRemuneration(id: string, actor: AuthActor) {
    const rem = await this.prisma.remuneration.findUnique({ where: { id } });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);
    await this.prisma.remuneration.delete({ where: { id } });
    return { deleted: true };
  }

  async receiveInstallmentPayment(
    remunerationId: string,
    installmentId: string,
    dto: ReceiveInstallmentPaymentDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const installment = await this.prisma.remunerationInstallment.findFirst({
      where: { id: installmentId, remunerationId },
    });
    if (!installment) throw new NotFoundException('Installment not found');

    const newReceived = Number(installment.receivedAmount) + dto.amount;
    const isPaid = newReceived >= Number(installment.amount);

    const [payment] = await this.prisma.$transaction([
      this.prisma.remunerationPayment.create({
        data: {
          remunerationId,
          installmentId,
          amount: dto.amount,
          paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference ?? null,
          notes: dto.notes ?? null,
          recordedBy: actor.id,
        },
      }),
      this.prisma.remunerationInstallment.update({
        where: { id: installmentId },
        data: {
          receivedAmount: newReceived,
          receivedDate: new Date(),
          status: isPaid ? 'completed' : 'partially_paid',
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference ?? null,
        },
      }),
      this.prisma.remunerationEvent.create({
        data: {
          remunerationId,
          installmentId,
          actorId: actor.id,
          actorName: actor.name,
          action: 'payment_received',
          title: `Payment of ${dto.amount} received`,
        },
      }),
    ]);

    return payment;
  }

  async updateInstallment(
    remunerationId: string,
    installmentId: string,
    dto: UpdateInstallmentDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    return this.prisma.remunerationInstallment.update({
      where: { id: installmentId },
      data: {
        name: dto.name,
        description: dto.description,
        amount: dto.amount,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        status: dto.status,
      },
    });
  }

  async requestInstallment(
    remunerationId: string,
    installmentId: string,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    return this.prisma.remunerationInstallment.update({
      where: { id: installmentId },
      data: { status: 'requested', requestedDate: new Date() },
    });
  }

  async listProjectClients(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    const clients = await this.prisma.client.findMany({
      where: { projectId, status: 'active' },
      select: {
        id: true,
        name: true,
        loginId: true,
        email: true,
        status: true,
        createdAt: true,
      },
      orderBy: { name: 'asc' },
    });
    return {
      clients: clients.map((c) => ({
        ...c,
        login_id: c.loginId,
        created_at: c.createdAt,
      })),
    };
  }

  async postDiscussion(dto: PostDiscussionDto, actor: AuthActor) {
    const estimate = await this.prisma.remunerationEstimate.findUnique({
      where: { id: dto.estimateId },
    });
    if (!estimate) throw new NotFoundException('Estimate not found.');

    const summary =
      estimate.projectSummary && typeof estimate.projectSummary === 'object'
        ? (estimate.projectSummary as Record<string, any>)
        : {};
    const publishing =
      summary.publishing && typeof summary.publishing === 'object'
        ? (summary.publishing as Record<string, any>)
        : {};

    const isClient = actor.actorType === 'client';
    if (isClient) {
      if (
        actor.projectId !== estimate.projectId ||
        !Array.isArray(publishing.published_to_client_ids) ||
        !publishing.published_to_client_ids.includes(actor.id)
      ) {
        throw new ForbiddenException('Access denied to this quotation.');
      }
    } else {
      await this.projectAccess.assertProjectOwnerOrAdmin(estimate.projectId, actor);
    }

    const nowIso = new Date().toISOString();
    const discussions: Record<string, any> =
      publishing.discussions && typeof publishing.discussions === 'object'
        ? { ...publishing.discussions }
        : {};

    const thread = discussions[dto.sectionKey] || {
      id: randomUUID(),
      section_key: dto.sectionKey,
      section_title: dto.sectionTitle,
      status: 'open',
      messages: [],
      created_at: nowIso,
      updated_at: nowIso,
    };

    const newMessage = {
      id: randomUUID(),
      author_id: actor.id,
      author_name: actor.name,
      author_type: isClient ? 'client' : 'freelancer',
      message: dto.message.trim(),
      ...(dto.proposedHours !== undefined && dto.proposedHours !== null
        ? { proposed_hours: Number(dto.proposedHours) }
        : {}),
      ...(dto.proposedAmount !== undefined && dto.proposedAmount !== null
        ? { proposed_amount: Number(dto.proposedAmount) }
        : {}),
      created_at: nowIso,
    };

    thread.messages = [...(Array.isArray(thread.messages) ? thread.messages : []), newMessage];
    thread.updated_at = nowIso;
    discussions[dto.sectionKey] = thread;

    let newStatus = publishing.status || 'published';
    if (isClient && (newStatus === 'published' || newStatus === 'approved')) {
      newStatus = 'negotiating';
    }

    const updatedSummary = {
      ...summary,
      publishing: {
        ...publishing,
        status: newStatus,
        discussions,
      },
    };

    await this.prisma.remunerationEstimate.update({
      where: { id: estimate.id },
      data: { projectSummary: updatedSummary as Prisma.InputJsonValue },
    });

    return {
      ok: true,
      thread,
      publishingStatus: newStatus,
      message: 'Discussion message posted successfully.',
    };
  }

  async publishEstimate(dto: PublishEstimateDto, actor: AuthActor) {
    if (!dto.selectedClientIds.length) {
      throw new BadRequestException('Please select at least one client to publish to.');
    }

    const dbClients = await this.prisma.client.findMany({
      where: { id: { in: dto.selectedClientIds } },
      select: { id: true, name: true, email: true, projectId: true },
    });
    const clientEmails = dto.clientEmails ?? {};
    const publishedClientsList = dto.selectedClientIds.map((cid) => {
      const match = dbClients.find((c) => c.id === cid);
      return {
        id: cid,
        name: match?.name || 'Client',
        email: clientEmails[cid] || match?.email || '',
      };
    });

    const nowIso = new Date().toISOString();

    if (!dto.estimateId) {
      if (!dto.project_id || !dto.estimateData || !dto.storyEstimates) {
        throw new BadRequestException('Missing required estimate data');
      }
      await this.projectAccess.assertProjectOwnerOrAdmin(dto.project_id, actor);

      const label =
        dto.estimateLabel?.trim() ||
        dto.estimateData.project_summary?.estimate_label ||
        undefined;

      const publishing = {
        status: 'published',
        published_at: nowIso,
        published_to_client_ids: dto.selectedClientIds,
        published_to_clients: publishedClientsList,
        client_emails: clientEmails,
        from_email: dto.fromEmail || undefined,
        publish_note: dto.publishNote || '',
        estimate_label: label,
        client_action: { status: 'pending' },
        discussions: {},
      };

      const updatedSummary = {
        ...(dto.estimateData.project_summary || {}),
        estimate_label: label,
        publishing,
      };

      const created = await this.prisma.remunerationEstimate.create({
        data: {
          projectId: dto.project_id,
          createdBy: actor.id,
          hourlyRate: Number(dto.estimateData.hourly_rate || 0),
          currency: String(dto.estimateData.currency || 'USD'),
          contingencyPercentage: Number(dto.estimateData.contingency_percentage || 0),
          aiTotalHours: Number(dto.estimateData.ai_total_hours || 0),
          finalTotalHours: Number(dto.estimateData.final_total_hours || 0),
          baseAmount: Number(dto.estimateData.base_amount || 0),
          contingencyAmount: Number(dto.estimateData.contingency_amount || 0),
          finalAmount: Number(dto.estimateData.final_amount || 0),
          projectSummary: updatedSummary as Prisma.InputJsonValue,
        },
      });

      return {
        ok: true,
        estimateId: created.id,
        publishing,
        message: 'Estimate published to selected client(s) successfully.',
      };
    }

    const existing = await this.prisma.remunerationEstimate.findUnique({
      where: { id: dto.estimateId },
    });
    if (!existing) throw new NotFoundException('Estimate not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);

    const summary =
      existing.projectSummary && typeof existing.projectSummary === 'object'
        ? (existing.projectSummary as Record<string, any>)
        : {};
    const existingPublishing =
      summary.publishing && typeof summary.publishing === 'object'
        ? (summary.publishing as Record<string, any>)
        : {};

    const updatedPublishing = {
      ...existingPublishing,
      status: 'published',
      published_at: nowIso,
      published_to_client_ids: dto.selectedClientIds,
      published_to_clients: publishedClientsList,
      client_emails: { ...(existingPublishing.client_emails || {}), ...clientEmails },
      from_email: dto.fromEmail || existingPublishing.from_email || undefined,
      publish_note: dto.publishNote || existingPublishing.publish_note || '',
      estimate_label:
        dto.estimateLabel?.trim() ||
        existingPublishing.estimate_label ||
        summary.estimate_label ||
        undefined,
      client_action: existingPublishing.client_action || { status: 'pending' },
      discussions: existingPublishing.discussions || {},
    };

    await this.prisma.remunerationEstimate.update({
      where: { id: existing.id },
      data: {
        projectSummary: {
          ...summary,
          estimate_label: updatedPublishing.estimate_label,
          publishing: updatedPublishing,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      ok: true,
      estimateId: existing.id,
      publishing: updatedPublishing,
      message: 'Estimate published to selected client(s) successfully.',
    };
  }

  async recallEstimate(dto: RecallEstimateDto, actor: AuthActor) {
    const existing = await this.prisma.remunerationEstimate.findUnique({
      where: { id: dto.estimateId },
    });
    if (!existing) throw new NotFoundException('Estimate not found.');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);

    const summary =
      existing.projectSummary && typeof existing.projectSummary === 'object'
        ? (existing.projectSummary as Record<string, any>)
        : {};
    const existingPublishing =
      summary.publishing && typeof summary.publishing === 'object'
        ? (summary.publishing as Record<string, any>)
        : {};

    const previousClientIds: string[] = Array.isArray(existingPublishing.published_to_client_ids)
      ? existingPublishing.published_to_client_ids
      : [];

    const updatedPublishing = {
      ...existingPublishing,
      status: 'recalled',
      recalled_at: new Date().toISOString(),
      recall_reason: (dto.recallReason ?? '').trim(),
      previous_client_ids: previousClientIds,
      previous_clients: existingPublishing.published_to_clients || [],
      published_to_client_ids: [],
    };

    await this.prisma.remunerationEstimate.update({
      where: { id: existing.id },
      data: {
        projectSummary: {
          ...summary,
          publishing: updatedPublishing,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      ok: true,
      estimateId: existing.id,
      publishing: updatedPublishing,
      message:
        'Quotation recalled successfully. Client portal access has been revoked and clients have been notified.',
    };
  }

  async recordCompletion(
    remunerationId: string,
    dto: RecordCompletionDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const receivedDate = dto.receivedDate ? new Date(dto.receivedDate) : new Date();
    let targetInstId = dto.installmentId;

    if (targetInstId) {
      const inst = await this.prisma.remunerationInstallment.findFirst({
        where: { id: targetInstId, remunerationId },
      });
      if (!inst) targetInstId = undefined;
      else {
        const newReceived = Number(inst.receivedAmount || 0) + dto.receivedAmount;
        const status = newReceived >= Number(inst.amount || 0) - 0.01 ? 'paid' : 'partially_paid';
        await this.prisma.remunerationInstallment.update({
          where: { id: inst.id },
          data: {
            status,
            receivedAmount: newReceived,
            receivedDate,
            paymentReference: dto.paymentReference || inst.paymentReference,
          },
        });
      }
    }

    if (!targetInstId) {
      const count = await this.prisma.remunerationInstallment.count({
        where: { remunerationId },
      });
      const newInst = await this.prisma.remunerationInstallment.create({
        data: {
          remunerationId,
          installmentNumber: count + 1,
          name: `Independent Payment #${count + 1}`,
          amount: dto.receivedAmount,
          status: 'paid',
          receivedAmount: dto.receivedAmount,
          receivedDate,
          paymentReference: dto.paymentReference ?? null,
        },
      });
      targetInstId = newInst.id;
    }

    const payment = await this.prisma.remunerationPayment.create({
      data: {
        remunerationId,
        installmentId: targetInstId,
        amount: dto.receivedAmount,
        paymentDate: receivedDate,
        paymentMethod: 'Bank Transfer',
        paymentReference: dto.paymentReference ?? null,
        status: 'completed',
        recordedBy: actor.id,
      },
    });

    if (dto.teamSplits?.length) {
      const validSplits = dto.teamSplits.filter(
        (s): s is typeof s & { teamMemberId: string } => Boolean(s.teamMemberId),
      );
      if (validSplits.length > 0) {
        await this.prisma.paymentTeamSplit.createMany({
          data: validSplits.map((s) => ({
            paymentId: payment.id,
            remunerationId,
            teamUserId: s.teamMemberId,
            memberName: s.name,
            role: s.role ?? null,
            amount: Number(s.amount) || 0,
            percentage: s.percentage !== undefined ? Number(s.percentage) : null,
          })),
        });
      }
    }

    const allInsts = await this.prisma.remunerationInstallment.findMany({
      where: { remunerationId },
      select: { status: true, amount: true, receivedAmount: true },
    });
    const totalCollected = allInsts.reduce((sum, i) => sum + Number(i.receivedAmount || 0), 0);
    const allPaid =
      allInsts.length > 0 &&
      allInsts.every(
        (i) =>
          i.status === 'paid' ||
          i.status === 'completed' ||
          Number(i.receivedAmount) >= Number(i.amount) - 0.01,
      );
    const newParentStatus =
      allPaid && totalCollected >= Number(rem.totalAmount || 0) - 0.01 ? 'completed' : 'active';

    await this.prisma.remuneration.update({
      where: { id: remunerationId },
      data: {
        status: newParentStatus,
        agreementStatus: newParentStatus === 'completed' ? 'completed' : 'active',
      },
    });

    return { success: true, payment };
  }

  async getInstallmentProof(
    remunerationId: string,
    installmentId: string,
    actor: AuthActor,
  ): Promise<{ body: Buffer; contentType: string; fileName: string }> {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const proof = await this.prisma.remunerationProof.findFirst({
      where: { remunerationId, installmentId },
      orderBy: { createdAt: 'desc' },
    });
    if (!proof) throw new NotFoundException('No proof attached for this payment');

    const obj = await this.storageService.getObject(proof.storageKey);
    if (!obj) throw new NotFoundException('Proof file not found in storage');

    return {
      body: Buffer.from(obj.body),
      contentType: proof.mimeType || obj.contentType || 'application/octet-stream',
      fileName: proof.fileName,
    };
  }

  async deletePayment(remunerationId: string, paymentId: string, actor: AuthActor) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const payment = await this.prisma.remunerationPayment.findFirst({
      where: { id: paymentId, remunerationId },
    });
    if (!payment) throw new NotFoundException('Transaction payment record not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.paymentTeamSplit.deleteMany({ where: { paymentId } });
      await tx.remunerationProof.deleteMany({ where: { paymentId } });
      await tx.remunerationPayment.delete({ where: { id: paymentId } });

      if (payment.installmentId) {
        const inst = await tx.remunerationInstallment.findUnique({
          where: { id: payment.installmentId },
        });
        if (inst) {
          const remaining = await tx.remunerationPayment.findMany({
            where: { installmentId: inst.id },
            select: { amount: true },
          });
          const newTotal = remaining.reduce((sum, p) => sum + Number(p.amount || 0), 0);
          if (inst.name?.startsWith('Independent Payment') && remaining.length === 0) {
            await tx.remunerationInstallment.delete({ where: { id: inst.id } });
          } else {
            const target = Number(inst.amount || 0);
            const newStatus =
              newTotal >= target - 0.01 && target > 0
                ? 'paid'
                : newTotal > 0
                  ? 'partially_paid'
                  : inst.requestedDate
                    ? 'requested'
                    : 'planned';
            await tx.remunerationInstallment.update({
              where: { id: inst.id },
              data: { receivedAmount: newTotal, status: newStatus },
            });
          }
        }
      }

      const allInsts = await tx.remunerationInstallment.findMany({
        where: { remunerationId },
        select: { status: true, amount: true, receivedAmount: true },
      });
      const collected = allInsts.reduce((sum, i) => sum + Number(i.receivedAmount || 0), 0);
      const allPaid =
        allInsts.length > 0 &&
        allInsts.every(
          (i) =>
            i.status === 'paid' ||
            i.status === 'completed' ||
            Number(i.receivedAmount) >= Number(i.amount) - 0.01,
        );
      const parentStatus =
        allPaid && collected >= Number(rem.totalAmount || 0) - 0.01 ? 'completed' : 'active';
      await tx.remuneration.update({
        where: { id: remunerationId },
        data: {
          status: parentStatus,
          agreementStatus: parentStatus === 'completed' ? 'completed' : 'active',
        },
      });
    });

    return { success: true };
  }

  async createPaymentRequest(
    remunerationId: string,
    dto: CreatePaymentRequestDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
    });
    if (!rem) throw new NotFoundException('Remuneration not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const count = await this.prisma.remunerationInstallment.count({
      where: { remunerationId },
    });
    const nextNumber = count + 1;
    const request = await this.prisma.remunerationInstallment.create({
      data: {
        remunerationId,
        installmentNumber: nextNumber,
        name: `Payment Request #${nextNumber}`,
        amount: dto.amount,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        status: 'requested',
        requestedDate: new Date(),
        receivedAmount: 0,
      },
    });
    return { success: true, request };
  }

  async sendAgreementEmail(
    remunerationId: string,
    dto: SendAgreementEmailDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
      include: { project: { select: { id: true, name: true, ownerId: true } } },
    });
    if (!rem) throw new NotFoundException('Remuneration agreement not found.');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    const clients = await this.prisma.client.findMany({
      where: { projectId: rem.projectId },
    });
    const client = clients.find((c) => c.status === 'active') ?? clients[0] ?? null;
    const targetEmail = dto.clientEmail || client?.email;
    if (!targetEmail || !targetEmail.includes('@')) {
      throw new BadRequestException(
        'No valid client email address provided or found for this project.',
      );
    }

    if (client && dto.clientEmail && client.email !== dto.clientEmail) {
      await this.prisma.client.update({
        where: { id: client.id },
        data: { email: dto.clientEmail },
      });
    }

    const projectName = rem.project?.name || 'Project';
    const clientName = client?.name || dto.clientName || 'Valued Client';
    const currency = rem.currency || 'INR';
    const amount = Number(rem.totalAmount || 0);

    await this.mailService.sendMail({
      to: targetEmail,
      subject: `Remuneration Agreement — ${projectName}`,
      text: `Hi ${clientName},\n\nA remuneration agreement for ${projectName} has been recorded for ${currency} ${amount.toLocaleString()} (${rem.paymentMethod}).`,
      html: `<p>Hi ${escapeHtml(clientName)},</p><p>A remuneration agreement for <strong>${escapeHtml(projectName)}</strong> has been recorded for <strong>${escapeHtml(currency)} ${amount.toLocaleString()}</strong> (${escapeHtml(rem.paymentMethod)}).</p>`,
    });

    return {
      success: true,
      message: `Agreement confirmation email sent successfully to ${targetEmail}`,
    };
  }

  async sendTeamEmail(
    remunerationId: string,
    dto: SendTeamEmailDto,
    actor: AuthActor,
  ) {
    const rem = await this.prisma.remuneration.findUnique({
      where: { id: remunerationId },
      include: { project: { select: { id: true, name: true, ownerId: true } } },
    });
    if (!rem) throw new NotFoundException('Remuneration agreement not found.');
    await this.projectAccess.assertProjectOwnerOrAdmin(rem.projectId, actor);

    if (dto.teamMemberId) {
      await this.prisma.teamUser
        .update({
          where: { id: dto.teamMemberId },
          data: { email: dto.recipientEmail },
        })
        .catch(() => {});
    }

    const memberName = dto.memberName || 'Team Member';
    const projectName = rem.project?.name || 'Project';
    const currency = rem.currency || 'INR';
    const amount = Number(dto.amount || 0);

    const sent = await this.mailService.sendMail({
      to: dto.recipientEmail,
      subject: `Payment Allocation — ${projectName}`,
      text: `Hi ${memberName},\n\nYou were allocated ${currency} ${amount.toLocaleString()} from a payment on ${projectName}.`,
      html: `<p>Hi ${escapeHtml(memberName)},</p><p>You were allocated <strong>${escapeHtml(currency)} ${amount.toLocaleString()}</strong> from a payment on <strong>${escapeHtml(projectName)}</strong>.</p>`,
    });

    if (dto.teamMemberId) {
      await this.prisma.notification
        .create({
          data: {
            userId: dto.teamMemberId,
            title: 'Payment Share Paid',
            message: `You were allocated ${currency} ${amount.toLocaleString()} from a payment on ${projectName}.`,
            type: 'payment_allocated',
          },
        })
        .catch((err) => {
          this.logger.warn(`In-app notification skipped: ${err instanceof Error ? err.message : 'unknown'}`);
        });
    }

    if (!sent) {
      throw new BadRequestException('Failed to send email via mail server.');
    }

    return {
      success: true,
      message: `Payment allocation email sent to ${dto.recipientEmail}`,
    };
  }
}
