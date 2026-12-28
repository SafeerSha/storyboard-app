import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from './auth.types.js';

@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertProjectAccess(projectId: string, actor: AuthActor) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (actor.actorType === 'super_admin' || actor.role === 'super_admin') {
      return project;
    }

    if (actor.actorType === 'freelancer') {
      if (project.ownerId === actor.id) {
        return project;
      }
      const member = await this.prisma.projectMember.findUnique({
        where: {
          projectId_userId: { projectId: project.id, userId: actor.id },
        },
        select: { id: true },
      });
      if (member) {
        return project;
      }
    }

    if (actor.actorType === 'client' && actor.projectId === project.id) {
      return project;
    }

    if (actor.actorType === 'team_user') {
      const membership = await this.prisma.projectTeamMember.findUnique({
        where: {
          projectId_teamUserId: { projectId: project.id, teamUserId: actor.id },
        },
      });
      if (membership) {
        return project;
      }
    }

    throw new ForbiddenException('You do not have access to this project');
  }

  async assertProjectOwnerOrAdmin(projectId: string, actor: AuthActor) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (actor.actorType === 'super_admin' || actor.role === 'super_admin') {
      return project;
    }

    if (actor.actorType === 'freelancer' && project.ownerId === actor.id) {
      return project;
    }

    throw new ForbiddenException('Only project owner can perform this action');
  }
}
