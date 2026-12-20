import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  CreateRemunerationDto,
  ReceiveInstallmentPaymentDto,
  SaveEstimateDto,
  UpdateInstallmentDto,
  UpdateRemunerationDto,
} from './remuneration.dto.js';

@Injectable()
export class RemunerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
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
}
