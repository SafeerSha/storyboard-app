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

  async getAccessibleProjectIds(actor: AuthActor): Promise<string[]> {
    if (actor.actorType === 'super_admin' || actor.role === 'super_admin') {
      const projects = await this.prisma.project.findMany({ select: { id: true } });
      return projects.map((p) => p.id);
    }

    if (actor.actorType === 'freelancer') {
      const [owned, memberships] = await Promise.all([
        this.prisma.project.findMany({
          where: { ownerId: actor.id },
          select: { id: true },
        }),
        this.prisma.projectMember.findMany({
          where: { userId: actor.id },
          select: { projectId: true },
        }),
      ]);
      return [...new Set([...owned.map((p) => p.id), ...memberships.map((m) => m.projectId)])];
    }

    if (actor.actorType === 'team_user') {
      const memberships = await this.prisma.projectTeamMember.findMany({
        where: { teamUserId: actor.id },
        select: { projectId: true },
      });
      return [...new Set(memberships.map((m) => m.projectId))];
    }

    if (actor.actorType === 'client' && actor.projectId) {
      return [actor.projectId];
    }

    return [];
  }
}
