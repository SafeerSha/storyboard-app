import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

@Controller('team')
@AllowedActors('team_user')
export class TeamPortalController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('projects')
  listProjects(@CurrentActor() actor: AuthActor) {
    return this.prisma.project.findMany({
      where: { projectTeamMembers: { some: { teamUserId: actor.id } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('epics')
  listEpics(
    @Query('projectId', ParseUUIDPipe) projectId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.prisma.epic.findMany({
      where: {
        projectId,
        project: { projectTeamMembers: { some: { teamUserId: actor.id } } },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }

  @Get('reviews')
  async listReviews(
    @CurrentActor() actor: AuthActor,
    @Query('tab') tab = 'needs_action',
    @Query('projectId') projectId?: string,
    @Query('search') search?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(limitRaw ?? '20', 10) || 20));

    const assignments = await this.prisma.storyReviewer.findMany({
      where: { teamUserId: actor.id },
      include: {
        story: {
          include: {
            project: { select: { id: true, name: true } },
            epic: { select: { id: true, name: true } },
            reviewers: {
              include: {
                teamUser: { select: { id: true, name: true, username: true, role: true } },
              },
            },
            feedbackThreads: {
              where: { status: 'open' },
              select: { id: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const projectsMap = new Map<string, { id: string; name: string }>();
    let pendingCount = 0;
    let changesCount = 0;
    let reviewedCount = 0;

    for (const a of assignments) {
      if (a.story.project) {
        projectsMap.set(a.story.project.id, a.story.project);
      }
      if (a.story.teamReviewStatus === 'pending') pendingCount += 1;
      else if (a.story.teamReviewStatus === 'changes_requested') changesCount += 1;
      else if (a.story.teamReviewStatus === 'approved') reviewedCount += 1;
    }

    const filtered = assignments.filter((a) => {
      const s = a.story;
      if (projectId && projectId !== 'all' && s.projectId !== projectId) return false;
      if (tab === 'needs_action') {
        if (s.teamReviewStatus !== 'pending' && s.teamReviewStatus !== 'changes_requested') {
          return false;
        }
      } else if (tab === 'changes_requested') {
        if (s.teamReviewStatus !== 'changes_requested') return false;
      } else if (tab === 'recently_reviewed') {
        if (s.teamReviewStatus !== 'approved') return false;
      }
      if (search?.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !s.title.toLowerCase().includes(q) &&
          !s.description.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    const total = filtered.length;
    const paged = filtered.slice((page - 1) * limit, page * limit);

    const stories = paged.map((a) => {
      const s = a.story;
      return {
        id: s.id,
        project_id: s.projectId,
        project_name: s.project?.name ?? 'Project',
        epic_id: s.epicId,
        epic_name: s.epic?.name ?? 'Uncategorized',
        title: s.title,
        description: s.description,
        acceptance_criteria: Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria : [],
        assumptions: Array.isArray(s.assumptions) ? s.assumptions : [],
        clarifications: Array.isArray(s.clarifications) ? s.clarifications : [],
        team_review_status: s.teamReviewStatus,
        client_review_status: s.clientReviewStatus,
        team_approved_by_name: s.teamApprovedByName,
        team_approved_at: s.teamApprovedAt,
        reviewer_count: s.reviewers.length,
        reviewers: s.reviewers.map((r) => ({
          id: r.teamUser.id,
          name: r.teamUser.name,
          username: r.teamUser.username,
          role: r.teamUser.role,
        })),
        open_feedback_count: s.feedbackThreads.length,
        updated_at: s.updatedAt,
        assigned_at: a.createdAt,
      };
    });

    return {
      stories,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      counts: {
        pending: pendingCount,
        changes_requested: changesCount,
        recently_reviewed: reviewedCount,
      },
      projects: Array.from(projectsMap.values()),
    };
  }

  @Get('reviews/count')
  async countReviews(@CurrentActor() actor: AuthActor) {
    const count = await this.prisma.storyReviewer.count({
      where: { teamUserId: actor.id, story: { teamReviewStatus: 'pending' } },
    });
    return { count };
  }

  @Post('stories/:storyId/approve')
  async approveStory(
    @Param('storyId', ParseUUIDPipe) storyId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    const reviewer = await this.prisma.storyReviewer.findUnique({
      where: { storyId_teamUserId: { storyId, teamUserId: actor.id } },
    });
    if (!reviewer) throw new NotFoundException('Story review assignment not found');

    return this.prisma.story.update({
      where: { id: storyId },
      data: {
        teamReviewStatus: 'approved',
        teamApprovedById: actor.id,
        teamApprovedByName: actor.name,
        teamApprovedAt: new Date(),
      },
    });
  }

  @Get('projects/:id/remuneration')
  async getProjectRemuneration(
    @Param('id', ParseUUIDPipe) projectId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.prisma.remunerationSplit.findMany({
      where: {
        teamUserId: actor.id,
        remuneration: { projectId },
      },
      include: { remuneration: { select: { id: true, totalAmount: true, currency: true, status: true } } },
    });
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('storyboard_team_session', { path: '/' });
    return { ok: true };
  }
}
