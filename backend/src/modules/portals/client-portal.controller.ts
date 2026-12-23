import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Body,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import { ClientRequestChangesDto, ClientSetPasswordDto } from './portals.dto.js';

@Controller('client')
@AllowedActors('client')
export class ClientPortalController {
  constructor(private readonly prisma: PrismaService) {}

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
