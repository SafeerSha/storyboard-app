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
  listReviews(@CurrentActor() actor: AuthActor) {
    return this.prisma.storyReviewer.findMany({
      where: { teamUserId: actor.id },
      include: { story: true },
      orderBy: { createdAt: 'desc' },
    });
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
