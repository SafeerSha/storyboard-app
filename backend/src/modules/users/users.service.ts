import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  AdminResetPasswordDto,
  CreateFreelancerUserDto,
  CreateTeamUserDto,
  SwitchRoleDto,
  UpdateFreelancerUserDto,
  UpdateTeamUserDto,
} from './users.dto.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers(actor: AuthActor) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';

    const allProjects = await this.prisma.project.findMany({
      where: isSuperAdmin ? undefined : { ownerId: actor.id },
      select: { id: true, name: true, ownerId: true },
      orderBy: { name: 'asc' },
    });
    const projectMap = new Map(allProjects.map((p) => [p.id, { id: p.id, name: p.name }]));

    const ownedByFreelancer = new Map<string, Array<{ id: string; name: string }>>();
    for (const p of allProjects) {
      if (!p.ownerId) continue;
      const list = ownedByFreelancer.get(p.ownerId) ?? [];
      list.push({ id: p.id, name: p.name });
      ownedByFreelancer.set(p.ownerId, list);
    }

    const unifiedUsers: Array<Record<string, unknown>> = [];

    if (isSuperAdmin) {
      const [freelancers, teamUsers, clients] = await Promise.all([
        this.prisma.freelancerProfile.findMany({
          select: {
            id: true,
            email: true,
            name: true,
            fullName: true,
            role: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.teamUser.findMany({
          select: {
            id: true,
            projectId: true,
            name: true,
            username: true,
            email: true,
            role: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            projectMembers: {
              select: { project: { select: { id: true, name: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.client.findMany({
          select: {
            id: true,
            name: true,
            loginId: true,
            email: true,
            status: true,
            projectId: true,
            createdAt: true,
            project: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      for (const fp of freelancers) {
        const isSuper = fp.role === 'super_admin';
        const projects = ownedByFreelancer.get(fp.id) ?? [];
        unifiedUsers.push({
          id: fp.id,
          userType: isSuper ? 'super_admin' : 'freelancer',
          name: fp.name || fp.email.split('@')[0] || (isSuper ? 'Super Admin' : 'Freelancer'),
          email: fp.email,
          username: null,
          loginId: null,
          role: fp.role,
          roleDisplay: isSuper ? 'Super Admin' : 'Freelancer',
          status: fp.status || 'active',
          created_at: fp.createdAt,
          updated_at: fp.updatedAt,
          projects,
          project_ids: projects.map((p) => p.id),
          owner_id: fp.id,
          rawRecord: fp,
        });
      }

      for (const tu of teamUsers) {
        let assigned = tu.projectMembers.map((m) => m.project);
        if (assigned.length === 0 && tu.projectId && projectMap.has(tu.projectId)) {
          assigned = [projectMap.get(tu.projectId)!];
        }
        const uniqueAssigned = Array.from(new Map(assigned.map((p) => [p.id, p])).values());
        unifiedUsers.push({
          id: tu.id,
          userType: 'team_user',
          name: tu.name,
          email: tu.email ?? null,
          username: tu.username,
          loginId: null,
          role: tu.role || 'team_member',
          roleDisplay: 'Team Member',
          status: tu.status || 'active',
          created_at: tu.createdAt,
          updated_at: tu.updatedAt,
          projects: uniqueAssigned,
          project_ids: uniqueAssigned.map((p) => p.id),
          owner_id: null,
          rawRecord: {
            id: tu.id,
            projectId: tu.projectId,
            name: tu.name,
            username: tu.username,
            email: tu.email,
            role: tu.role,
            status: tu.status,
            createdAt: tu.createdAt,
            updatedAt: tu.updatedAt,
          },
        });
      }

      for (const cu of clients) {
        const clientProjs = cu.project ? [cu.project] : [];
        unifiedUsers.push({
          id: cu.id,
          userType: 'client',
          name: cu.name,
          email: cu.email ?? null,
          username: null,
          loginId: cu.loginId ?? null,
          role: 'client',
          roleDisplay: 'Client',
          status: cu.status || 'active',
          created_at: cu.createdAt,
          projects: clientProjs,
          project_ids: clientProjs.map((p) => p.id),
          owner_id: null,
          rawRecord: cu,
        });
      }
    } else {
      const teamUsers = await this.prisma.teamUser.findMany({
        where: {
          OR: [
            { project: { ownerId: actor.id } },
            { projectMembers: { some: { project: { ownerId: actor.id } } } },
          ],
        },
        select: {
          id: true,
          projectId: true,
          name: true,
          username: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          projectMembers: {
            select: { project: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      for (const tu of teamUsers) {
        let assigned = tu.projectMembers.map((m) => m.project);
        if (assigned.length === 0 && tu.projectId && projectMap.has(tu.projectId)) {
          assigned = [projectMap.get(tu.projectId)!];
        }
        const uniqueAssigned = Array.from(new Map(assigned.map((p) => [p.id, p])).values());
        unifiedUsers.push({
          id: tu.id,
          userType: 'team_user',
          name: tu.name,
          email: tu.email ?? null,
          username: tu.username,
          loginId: null,
          role: tu.role || 'team_member',
          roleDisplay: 'Team Member',
          status: tu.status || 'active',
          created_at: tu.createdAt,
          updated_at: tu.updatedAt,
          projects: uniqueAssigned,
          project_ids: uniqueAssigned.map((p) => p.id),
          owner_id: null,
          rawRecord: tu,
        });
      }
    }

    unifiedUsers.sort(
      (a, b) =>
        new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime(),
    );

    const counts = {
      total: unifiedUsers.length,
      super_admin: unifiedUsers.filter((u) => u.userType === 'super_admin').length,
      freelancer: unifiedUsers.filter((u) => u.userType === 'freelancer').length,
      team_user: unifiedUsers.filter((u) => u.userType === 'team_user').length,
      client: unifiedUsers.filter((u) => u.userType === 'client').length,
    };

    return { users: unifiedUsers, counts, isSuperAdmin };
  }

  async createUser(dto: CreateFreelancerUserDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 12) : null;
    return this.prisma.freelancerProfile.create({
      data: {
        email: dto.email.trim().toLowerCase(),
        name: dto.name ?? null,
        role: dto.role ?? 'freelancer',
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });
  }

  async updateUser(id: string, dto: UpdateFreelancerUserDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    return this.prisma.freelancerProfile.update({
      where: { id },
      data: {
        name: dto.name,
        role: dto.role,
        status: dto.status,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        updatedAt: true,
      },
    });
  }

  async deleteUser(id: string, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    await this.prisma.freelancerProfile.delete({ where: { id } });
    return { deleted: true };
  }

  async resetUserPassword(id: string, dto: AdminResetPasswordDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    const passwordHash = await bcrypt.hash(dto.password, 12);
    await this.prisma.freelancerProfile.update({
      where: { id },
      data: { passwordHash },
    });
    return { ok: true };
  }

  async switchRole(dto: SwitchRoleDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    return this.prisma.freelancerProfile.update({
      where: { id: dto.userId },
      data: { role: dto.role },
      select: { id: true, email: true, role: true },
    });
  }

  async listTeamUsers(actor: AuthActor) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const rawUsers = await this.prisma.teamUser.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { project: { ownerId: actor.id } },
              { projectMembers: { some: { project: { ownerId: actor.id } } } },
            ],
          },
      select: {
        id: true,
        projectId: true,
        name: true,
        username: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const users = rawUsers.map((u) => ({
      ...u,
      project_id: u.projectId,
      created_at: u.createdAt,
      updated_at: u.updatedAt,
    }));

    return { users };
  }

  async createTeamUser(dto: CreateTeamUserDto) {
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const projectIds = dto.projectIds?.length
      ? [...new Set(dto.projectIds)]
      : dto.projectId
        ? [dto.projectId]
        : [];
    const primaryProjectId = projectIds[0] ?? null;

    const created = await this.prisma.teamUser.create({
      data: {
        name: dto.name,
        username: dto.username.trim().toLowerCase(),
        email: dto.email ? dto.email.trim().toLowerCase() || null : null,
        role: dto.role ?? 'member',
        status: dto.status ?? 'active',
        projectId: primaryProjectId,
        passwordHash,
      },
      select: {
        id: true,
        projectId: true,
        name: true,
        username: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    if (projectIds.length > 0) {
      await this.prisma.projectTeamMember.createMany({
        data: projectIds.map((pid) => ({ projectId: pid, teamUserId: created.id })),
        skipDuplicates: true,
      });
    }

    return {
      ...created,
      project_id: created.projectId,
      created_at: created.createdAt,
    };
  }

  async updateTeamUser(id: string, dto: UpdateTeamUserDto) {
    const existing = await this.prisma.teamUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Team user not found');

    const updated = await this.prisma.teamUser.update({
      where: { id },
      data: {
        name: dto.name,
        email:
          dto.email === null
            ? null
            : dto.email !== undefined
              ? dto.email.trim().toLowerCase() || null
              : undefined,
        role: dto.role,
        status: dto.status,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        status: true,
        updatedAt: true,
      },
    });

    return {
      ...updated,
      updated_at: updated.updatedAt,
    };
  }

  async deleteTeamUser(id: string) {
    await this.prisma.teamUser.delete({ where: { id } });
    return { deleted: true };
  }

  async resetTeamUserPassword(id: string, dto: AdminResetPasswordDto) {
    const passwordHash = await bcrypt.hash(dto.password, 12);
    await this.prisma.teamUser.update({
      where: { id },
      data: { passwordHash },
    });
    return { ok: true };
  }

  private assertSuperAdmin(actor: AuthActor) {
    if (actor.actorType !== 'super_admin' && actor.role !== 'super_admin') {
      throw new ForbiddenException('Super admin access required');
    }
  }
}
