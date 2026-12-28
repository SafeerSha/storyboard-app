import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Body,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MailService } from '../../common/services/mail.service.js';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  ClientRemunerationActionDto,
  ClientRequestChangesDto,
  ClientSetPasswordDto,
  ClientStoryActionDto,
} from './portals.dto.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Controller('client')
@AllowedActors('client')
export class ClientPortalController {
  private readonly logger = new Logger(ClientPortalController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  @Get('project')
  async getProject(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) throw new NotFoundException('Project not assigned');
    return this.prisma.project.findUnique({
      where: { id: actor.projectId },
      include: { epics: { orderBy: { sortOrder: 'asc' } } },
    });
  }

  @Get('stories')
  async getStories(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) return [];
    return this.prisma.story.findMany({
      where: { projectId: actor.projectId },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Get('stories/paginated')
  async getStoriesPaginated(
    @CurrentActor() actor: AuthActor,
    @Query('epicId') epicId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(limitRaw ?? '20', 10) || 20));
    if (!actor.projectId) {
      return {
        stories: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
        epics: [],
      };
    }

    const where: Record<string, any> = { projectId: actor.projectId };
    if (epicId && epicId !== 'all') where.epicId = epicId;
    if (status && status !== 'all') where.clientReviewStatus = status;
    if (search?.trim()) {
      where.OR = [
        { title: { contains: search.trim(), mode: 'insensitive' } },
        { description: { contains: search.trim(), mode: 'insensitive' } },
      ];
    }

    const orderBy =
      sortBy === 'created'
        ? { createdAt: 'desc' as const }
        : { updatedAt: 'desc' as const };

    const [total, rawStories, rawEpics] = await Promise.all([
      this.prisma.story.count({ where }),
      this.prisma.story.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          epic: { select: { id: true, name: true } },
        },
      }),
      this.prisma.epic.findMany({
        where: { projectId: actor.projectId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const stories = rawStories.map((s) => ({
      ...s,
      project_id: s.projectId,
      epic_id: s.epicId,
      epic_name: s.epic?.name ?? 'Uncategorized',
      story_type: s.storyType,
      acceptance_criteria: s.acceptanceCriteria ?? [],
      client_review_status: s.clientReviewStatus,
      team_review_status: s.teamReviewStatus,
      created_at: s.createdAt,
      updated_at: s.updatedAt,
    }));

    const epics = rawEpics.map((e) => ({
      ...e,
      project_id: e.projectId,
      sort_order: e.sortOrder,
      created_at: e.createdAt,
      updated_at: e.updatedAt,
    }));

    return {
      stories,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      epics,
    };
  }

  @Get('notes')
  async getNotes(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) return [];
    return this.prisma.projectNote.findMany({
      where: { projectId: actor.projectId, isClientVisible: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('remuneration')
  async getRemuneration(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) return [];
    return this.prisma.remuneration.findMany({
      where: { projectId: actor.projectId },
      include: { installments: { orderBy: { installmentNumber: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('estimates')
  async getPublishedEstimates(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) return { estimates: [] };
    const rows = await this.prisma.remunerationEstimate.findMany({
      where: { projectId: actor.projectId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        currency: true,
        finalAmount: true,
        finalTotalHours: true,
        projectSummary: true,
        updatedAt: true,
        createdAt: true,
      },
    });
    const estimates = rows
      .filter((est) => {
        const summary =
          est.projectSummary && typeof est.projectSummary === 'object'
            ? (est.projectSummary as Record<string, any>)
            : {};
        const pub = summary.publishing;
        if (!pub || pub.status === 'draft' || pub.status === 'recalled') return false;
        return (
          Array.isArray(pub.published_to_client_ids) &&
          pub.published_to_client_ids.includes(actor.id)
        );
      })
      .map((est) => ({
        id: est.id,
        currency: est.currency,
        final_amount: Number(est.finalAmount || 0),
        final_total_hours: Number(est.finalTotalHours || 0),
        project_summary: est.projectSummary,
        updated_at: est.updatedAt,
        created_at: est.createdAt,
      }));
    return { estimates };
  }

  @Get('counts')
  async getCounts(@CurrentActor() actor: AuthActor) {
    if (!actor.projectId) return { total: 0, approved: 0, changesRequested: 0 };
    const [total, approved, changesRequested] = await Promise.all([
      this.prisma.story.count({ where: { projectId: actor.projectId } }),
      this.prisma.story.count({
        where: { projectId: actor.projectId, clientReviewStatus: 'approved' },
      }),
      this.prisma.story.count({
        where: { projectId: actor.projectId, clientReviewStatus: 'changes_requested' },
      }),
    ]);
    return { total, approved, changesRequested };
  }

  @Post('stories/:storyId/approve')
  async approveStory(
    @Param('storyId', ParseUUIDPipe) storyId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    if (!actor.projectId) throw new BadRequestException('No project assigned');
    const story = await this.prisma.story.findFirst({
      where: { id: storyId, projectId: actor.projectId },
    });
    if (!story) throw new NotFoundException('Story not found');

    return this.prisma.story.update({
      where: { id: storyId },
      data: {
        clientReviewStatus: 'approved',
        clientApprovedById: actor.id,
        clientApprovedByName: actor.name,
        clientApprovedAt: new Date(),
      },
    });
  }

  @Post('stories/:storyId/request-changes')
  async requestChanges(
    @Param('storyId', ParseUUIDPipe) storyId: string,
    @Body() dto: ClientRequestChangesDto,
    @CurrentActor() actor: AuthActor,
  ) {
    if (!actor.projectId) throw new BadRequestException('No project assigned');
    const story = await this.prisma.story.findFirst({
      where: { id: storyId, projectId: actor.projectId },
    });
    if (!story) throw new NotFoundException('Story not found');

    const [updated] = await this.prisma.$transaction([
      this.prisma.story.update({
        where: { id: storyId },
        data: { clientReviewStatus: 'changes_requested' },
      }),
      this.prisma.storyComment.create({
        data: {
          storyId,
          authorName: actor.name,
          body: dto.comment,
        },
      }),
    ]);
    return updated;
  }

  @Post('action')
  async storyAction(
    @Body() dto: ClientStoryActionDto,
    @CurrentActor() actor: AuthActor,
  ) {
    if (!actor.projectId) throw new BadRequestException('No project assigned');
    const story = await this.prisma.story.findFirst({
      where: { id: dto.storyId, projectId: actor.projectId },
      select: { id: true, projectId: true },
    });
    if (!story) throw new NotFoundException('Story not found.');

    const status = dto.action === 'approve' ? 'approved' : 'changes_requested';
    const now = new Date();
    const updateData =
      status === 'approved'
        ? {
            status,
            clientReviewStatus: 'approved',
            clientApprovedById: actor.id,
            clientApprovedByName: actor.name,
            clientApprovedAt: now,
          }
        : {
            status,
            clientReviewStatus: 'changes_requested',
          };

    const trimmedComment = dto.comment?.trim();
    if (trimmedComment) {
      await this.prisma.$transaction([
        this.prisma.story.update({ where: { id: story.id }, data: updateData }),
        this.prisma.storyComment.create({
          data: {
            storyId: story.id,
            authorName: actor.name,
            body: trimmedComment,
          },
        }),
      ]);
    } else {
      await this.prisma.story.update({ where: { id: story.id }, data: updateData });
    }

    return { ok: true, status };
  }

  @Get('feedback/inbox')
  async getFeedbackInbox(
    @CurrentActor() actor: AuthActor,
    @Query('status') filterStatus?: string,
    @Query('limit') limitRaw?: string,
  ) {
    if (!actor.projectId) return { threads: [] };

    const limit = Math.min(50, Math.max(1, parseInt(limitRaw ?? '30', 10) || 30));
    const allowedStatuses = new Set(['open', 'resolved']);
    const statusFilter =
      filterStatus && allowedStatuses.has(filterStatus) ? filterStatus : undefined;

    const [threads, epics] = await Promise.all([
      this.prisma.storyFeedbackThread.findMany({
        where: {
          story: { projectId: actor.projectId },
          ...(statusFilter ? { status: statusFilter } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
        include: {
          story: { select: { id: true, projectId: true, title: true, epicId: true } },
          messages: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              authorType: true,
              authorName: true,
              body: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.epic.findMany({
        where: { projectId: actor.projectId },
        select: { id: true, name: true },
      }),
    ]);

    const epicMap = new Map<string, string>();
    for (const e of epics) epicMap.set(e.id, e.name);

    const enriched = threads.map((t) => {
      const lastMsg = t.messages[t.messages.length - 1];
      const lastAuthorType = lastMsg ? lastMsg.authorType : t.createdByType;
      const requiresClientAction =
        t.status === 'open' &&
        (lastAuthorType === 'team_user' || lastAuthorType === 'freelancer');

      return {
        id: t.id,
        story_id: t.storyId,
        story_title: t.story?.title || 'Story',
        epic_name: t.story?.epicId
          ? epicMap.get(t.story.epicId) || 'Epic'
          : 'Additional Requirements',
        section_type: t.sectionType,
        item_id: t.itemId,
        item_text: t.itemText,
        status: t.status,
        created_by_type: t.createdByType,
        created_by_name: t.createdByName,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
        message_count: t.messages.length,
        last_message: lastMsg
          ? {
              body: lastMsg.body,
              author_name: lastMsg.authorName,
              author_type: lastMsg.authorType,
              created_at: lastMsg.createdAt,
            }
          : null,
        requires_client_action: requiresClientAction,
      };
    });

    return { threads: enriched };
  }

  @Post('remuneration/action')
  async remunerationAction(
    @Body() dto: ClientRemunerationActionDto,
    @CurrentActor() actor: AuthActor,
  ) {
    if (!actor.projectId) throw new BadRequestException('No project assigned');

    const estimate = await this.prisma.remunerationEstimate.findFirst({
      where: { id: dto.estimateId, projectId: actor.projectId },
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

    if (
      !Array.isArray(publishing.published_to_client_ids) ||
      !publishing.published_to_client_ids.includes(actor.id)
    ) {
      throw new ForbiddenException('Quotation is not shared with your account.');
    }

    const newStatus =
      dto.action === 'approve'
        ? 'approved'
        : dto.action === 'reject'
          ? 'rejected'
          : 'negotiating';

    const nowIso = new Date().toISOString();
    const trimmedNotes = (dto.notes ?? '').trim();

    const clientActionData = {
      status: newStatus,
      decided_at: nowIso,
      decided_by_client_id: actor.id,
      decided_by_client_name: actor.name,
      notes: trimmedNotes,
    };

    const discussions: Record<string, any> =
      publishing.discussions && typeof publishing.discussions === 'object'
        ? { ...publishing.discussions }
        : {};

    if (trimmedNotes) {
      const threadKey = 'summary';
      const existingThread = discussions[threadKey] || {
        id: randomUUID(),
        section_key: threadKey,
        section_title: 'Project Scope & Overall Package',
        status: 'open',
        messages: [],
        created_at: nowIso,
        updated_at: nowIso,
      };
      const label =
        dto.action === 'approve'
          ? 'Approval Note'
          : dto.action === 'reject'
            ? 'Rejection Reason'
            : 'Negotiation Request';

      existingThread.messages = [
        ...(Array.isArray(existingThread.messages) ? existingThread.messages : []),
        {
          id: randomUUID(),
          author_id: actor.id,
          author_name: actor.name,
          author_type: 'client',
          message: `[${label}]: ${trimmedNotes}`,
          created_at: nowIso,
        },
      ];
      existingThread.updated_at = nowIso;
      discussions[threadKey] = existingThread;
    }

    const updatedSummary = {
      ...summary,
      publishing: {
        ...publishing,
        status: newStatus,
        client_action: clientActionData,
        discussions,
      },
    };

    await this.prisma.remunerationEstimate.update({
      where: { id: estimate.id },
      data: { projectSummary: updatedSummary },
    });

    // Fire-and-forget notification email to project owner
    void this.notifyFreelancerOnQuotationAction({
      projectId: actor.projectId,
      clientName: actor.name,
      action: dto.action,
      notes: trimmedNotes,
      currency: estimate.currency,
      totalHours: Number(estimate.finalTotalHours || 0),
      totalAmount: Number(estimate.finalAmount || 0),
    });

    return {
      ok: true,
      status: newStatus,
      clientAction: clientActionData,
      message:
        dto.action === 'approve'
          ? 'Quotation approved successfully!'
          : dto.action === 'reject'
            ? 'Quotation declined.'
            : 'Changes requested. The freelancer has been notified.',
    };
  }

  private async notifyFreelancerOnQuotationAction(params: {
    projectId: string;
    clientName: string;
    action: 'approve' | 'request_changes' | 'reject';
    notes: string;
    currency: string;
    totalHours: number;
    totalAmount: number;
  }): Promise<void> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: params.projectId },
        select: { name: true, ownerId: true },
      });
      if (!project?.ownerId) return;

      const profile = await this.prisma.freelancerProfile.findUnique({
        where: { id: project.ownerId },
        select: { email: true, name: true, fullName: true },
      });
      if (!profile?.email) return;

      const freelancerName = escapeHtml(profile.fullName || profile.name || 'Project Lead');
      const clientName = escapeHtml(params.clientName);
      const projectName = escapeHtml(project.name || 'Project');
      const notesHtml = params.notes
        ? `<p><strong>Client Note:</strong> ${escapeHtml(params.notes)}</p>`
        : '';

      const rawFreelancerName = profile.fullName || profile.name || 'Project Lead';
      const rawProjectName = project.name || 'Project';
      const notesText = params.notes ? `\nClient Note: ${params.notes}` : '';

      if (params.action === 'approve') {
        await this.mailService.sendMail({
          to: profile.email,
          subject: `Quotation approved for ${rawProjectName}`,
          text: `Hi ${rawFreelancerName},\n\n${params.clientName} approved the quotation for ${rawProjectName} (${params.totalHours}h / ${params.currency} ${params.totalAmount}).${notesText}`,
          html: `<p>Hi ${freelancerName},</p><p><strong>${clientName}</strong> approved the quotation for <strong>${projectName}</strong> (${params.totalHours}h / ${escapeHtml(params.currency)} ${params.totalAmount}).</p>${notesHtml}`,
        });
      } else {
        const label = params.action === 'reject' ? 'declined' : 'requested changes on';
        await this.mailService.sendMail({
          to: profile.email,
          subject: `Quotation update for ${rawProjectName}`,
          text: `Hi ${rawFreelancerName},\n\n${params.clientName} ${label} the quotation for ${rawProjectName}.${notesText}`,
          html: `<p>Hi ${freelancerName},</p><p><strong>${clientName}</strong> ${label} the quotation for <strong>${projectName}</strong>.</p>${notesHtml}`,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to send quotation action email: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
    }
  }

  @Post('set-password')
  async setPassword(
    @Body() dto: ClientSetPasswordDto,
    @CurrentActor() actor: AuthActor,
  ) {
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.client.update({
      where: { id: actor.id },
      data: {
        passwordHash,
        isPasswordChanged: true,
        passwordChangedAt: new Date(),
      },
    });
    return { ok: true };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('storyboard_client_session', { path: '/' });
    return { ok: true };
  }
}
