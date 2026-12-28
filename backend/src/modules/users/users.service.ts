import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
      const [freelancers, teamUsers, clients, projectMemberRows] = await Promise.all([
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
          where: {
            NOT: { passwordHash: { startsWith: 'synced-disabled:' } },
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
        this.prisma.projectMember.findMany({
          select: {
            userId: true,
            project: { select: { id: true, name: true } },
          },
        }),
      ]);

      const memberProjectsByUser = new Map<string, Array<{ id: string; name: string }>>();
      for (const pm of projectMemberRows) {
        const list = memberProjectsByUser.get(pm.userId) ?? [];
        list.push(pm.project);
        memberProjectsByUser.set(pm.userId, list);
      }

      for (const fp of freelancers) {
        const isSuper = fp.role === 'super_admin';
        const combined = [
          ...(ownedByFreelancer.get(fp.id) ?? []),
          ...(memberProjectsByUser.get(fp.id) ?? []),
        ];
        const projects = Array.from(new Map(combined.map((p) => [p.id, p])).values());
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
          NOT: { passwordHash: { startsWith: 'synced-disabled:' } },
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
    const resolvedType =
      dto.userType ?? (dto.username ? 'team_user' : 'freelancer');

    if (resolvedType === 'team_user') {
      const name = dto.name?.trim();
      const username = dto.username?.trim().toLowerCase();
      if (!name) throw new BadRequestException('Name is required.');
      if (!username || username.length < 3) {
        throw new BadRequestException('Username must be at least 3 characters.');
      }
      if (!dto.password || dto.password.length < 6) {
        throw new BadRequestException('Password must be at least 6 characters.');
      }

      const created = await this.createTeamUser(
        {
          userType: 'team_user',
          name,
          username,
          email: dto.email ?? null,
          role: 'team_member',
          status: dto.status ?? 'active',
          projectId: dto.projectId,
          projectIds: dto.projectIds,
          password: dto.password,
        },
        actor,
      );

      return {
        success: true,
        user: {
          id: created.id,
          userType: 'team_user',
          name: created.name,
          email: created.email,
          username: created.username,
          loginId: null,
          role: created.role,
          roleDisplay: 'Team Member',
          status: created.status,
          created_at: created.createdAt,
          projects: created.projects ?? [],
          project_ids: created.project_ids ?? [],
          owner_id: null,
        },
        userId: created.id,
      };
    }

    this.assertSuperAdmin(actor);
    const email = dto.email?.trim().toLowerCase();
    if (!email) {
      throw new BadRequestException('Valid email is required.');
    }

    const existing = await this.prisma.freelancerProfile.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A user with this email already exists.');
    }

    const role =
      resolvedType === 'super_admin' || dto.role === 'super_admin'
        ? 'super_admin'
        : 'freelancer';
    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 12) : null;

    const created = await this.prisma.freelancerProfile.create({
      data: {
        email,
        name: dto.name?.trim() || email.split('@')[0],
        role,
        status: dto.status ?? 'active',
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

    const projectIds = dto.projectIds?.length
      ? [...new Set(dto.projectIds)]
      : dto.projectId
        ? [dto.projectId]
        : [];
    let assignedProjects: Array<{ id: string; name: string }> = [];

    if (projectIds.length > 0) {
      await this.prisma.project.updateMany({
        where: { id: { in: projectIds } },
        data: { ownerId: created.id },
      });
      assignedProjects = await this.prisma.project.findMany({
        where: { id: { in: projectIds } },
        select: { id: true, name: true },
      });
    }

    const isSuper = created.role === 'super_admin';
    return {
      success: true,
      userId: created.id,
      user: {
        id: created.id,
        userType: isSuper ? 'super_admin' : 'freelancer',
        name: created.name || email.split('@')[0],
        email: created.email,
        username: null,
        loginId: null,
        role: created.role,
        roleDisplay: isSuper ? 'Super Admin' : 'Freelancer',
        status: created.status,
        created_at: created.createdAt,
        projects: assignedProjects,
        project_ids: assignedProjects.map((p) => p.id),
        owner_id: created.id,
      },
    };
  }

  async updateUser(id: string, dto: UpdateFreelancerUserDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    const updated = await this.prisma.freelancerProfile.update({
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

    if (dto.projectIds) {
      const uniqueIds = [...new Set(dto.projectIds)];
      if (uniqueIds.length > 0) {
        await this.prisma.project.updateMany({
          where: { id: { in: uniqueIds } },
          data: { ownerId: id },
        });
      }
    }

    return updated;
  }

  async deleteUser(id: string, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    await this.prisma.freelancerProfile.delete({ where: { id } });
    return { deleted: true };
  }

  async resetUserPassword(id: string, dto: AdminResetPasswordDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);
    const pwd = dto.password ?? dto.newPassword;
    if (!pwd || pwd.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters.');
    }
    const passwordHash = await bcrypt.hash(pwd, 12);
    await this.prisma.freelancerProfile.update({
      where: { id },
      data: { passwordHash },
    });
    return { ok: true, new_password: pwd };
  }

  async switchRole(dto: SwitchRoleDto, actor: AuthActor) {
    this.assertSuperAdmin(actor);

    const targetType = dto.targetType ?? dto.role;
    if (!targetType) {
      throw new BadRequestException('targetType or role is required.');
    }

    // Simple role toggle on FreelancerProfile
    if (!dto.currentType || (dto.currentType !== 'team_user' && targetType !== 'team_user')) {
      if (targetType === 'team_user') {
        throw new BadRequestException('Cannot switch to team_user without currentType.');
      }
      return this.prisma.freelancerProfile.update({
        where: { id: dto.userId },
        data: { role: targetType },
        select: { id: true, email: true, role: true },
      });
    }

    if (dto.currentType === 'team_user' && (targetType === 'freelancer' || targetType === 'super_admin')) {
      const tu = await this.prisma.teamUser.findUnique({ where: { id: dto.userId } });
      if (!tu) throw new NotFoundException('Team user not found');

      const email = (dto.email ?? tu.email)?.trim().toLowerCase();
      if (!email) throw new BadRequestException('Email is required to convert to freelancer/admin.');

      const existingFp = await this.prisma.freelancerProfile.findUnique({ where: { email } });
      if (existingFp) throw new ConflictException('A freelancer with this email already exists.');

      const passwordHash = dto.password
        ? await bcrypt.hash(dto.password, 12)
        : tu.passwordHash;

      const created = await this.prisma.freelancerProfile.create({
        data: {
          email,
          name: dto.name?.trim() || tu.name,
          role: targetType,
          status: dto.status ?? tu.status,
          passwordHash,
        },
        select: { id: true, email: true, name: true, role: true },
      });

      if (dto.projectIds?.length) {
        await this.prisma.project.updateMany({
          where: { id: { in: [...new Set(dto.projectIds)] } },
          data: { ownerId: created.id },
        });
      }

      await this.prisma.teamUser.delete({ where: { id: tu.id } });
      return {
        message: 'User converted successfully',
        user: created,
        credentials: dto.password
          ? {
              name: created.name ?? email,
              identifier: created.email,
              userType: targetType === 'super_admin' ? 'Super Admin' : 'Freelancer',
              password: dto.password,
            }
          : undefined,
      };
    }

    if ((dto.currentType === 'freelancer' || dto.currentType === 'super_admin') && targetType === 'team_user') {
      const fp = await this.prisma.freelancerProfile.findUnique({ where: { id: dto.userId } });
      if (!fp) throw new NotFoundException('Freelancer user not found');

      const username = (dto.username ?? fp.email.split('@')[0]).trim().toLowerCase();
      const existingTu = await this.prisma.teamUser.findUnique({ where: { username } });
      if (existingTu) throw new ConflictException('Username is already taken.');

      const passwordHash = dto.password
        ? await bcrypt.hash(dto.password, 12)
        : fp.passwordHash;
      if (!passwordHash) {
        throw new BadRequestException('Password is required to convert to team member.');
      }

      const projectIds = dto.projectIds?.length ? [...new Set(dto.projectIds)] : [];
      const created = await this.prisma.teamUser.create({
        data: {
          name: dto.name?.trim() || fp.name || username,
          username,
          email: (dto.email ?? fp.email)?.trim().toLowerCase() || null,
          role: 'team_member',
          status: dto.status ?? fp.status,
          projectId: projectIds[0] ?? null,
          passwordHash,
        },
        select: { id: true, name: true, username: true, email: true, role: true },
      });

      if (projectIds.length > 0) {
        await this.prisma.projectTeamMember.createMany({
          data: projectIds.map((pid) => ({ projectId: pid, teamUserId: created.id })),
          skipDuplicates: true,
        });
      }

      await this.prisma.freelancerProfile.delete({ where: { id: fp.id } });
      return {
        message: 'User converted successfully',
        user: created,
        credentials: dto.password
          ? {
              name: created.name,
              identifier: `@${created.username}`,
              userType: 'Team Member',
              password: dto.password,
            }
          : undefined,
      };
    }

    throw new BadRequestException('Invalid role switch request.');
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

  async createTeamUser(dto: CreateTeamUserDto, actor: AuthActor) {
    const username = dto.username.trim().toLowerCase();
    const existing = await this.prisma.teamUser.findUnique({
      where: { username },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Username is already taken.');
    }

    const projectIds = dto.projectIds?.length
      ? [...new Set(dto.projectIds)]
      : dto.projectId
        ? [dto.projectId]
        : [];
    const primaryProjectId = projectIds[0] ?? null;

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin && projectIds.length > 0) {
      const ownedCount = await this.prisma.project.count({
        where: { id: { in: projectIds }, ownerId: actor.id },
      });
      if (ownedCount !== projectIds.length) {
        throw new ForbiddenException('You can only assign team members to your own projects.');
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const created = await this.prisma.teamUser.create({
      data: {
        name: dto.name,
        username,
        email: dto.email ? dto.email.trim().toLowerCase() || null : null,
        role: dto.role ?? 'team_member',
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

    let assignedProjects: Array<{ id: string; name: string }> = [];
    if (projectIds.length > 0) {
      await this.prisma.projectTeamMember.createMany({
        data: projectIds.map((pid) => ({ projectId: pid, teamUserId: created.id })),
        skipDuplicates: true,
      });
      assignedProjects = await this.prisma.project.findMany({
        where: { id: { in: projectIds } },
        select: { id: true, name: true },
      });
    }

    return {
      ...created,
      project_id: created.projectId,
      created_at: created.createdAt,
      projects: assignedProjects,
      project_ids: assignedProjects.map((p) => p.id),
    };
  }

  async updateTeamUser(id: string, dto: UpdateTeamUserDto, actor: AuthActor) {
    const existing = await this.prisma.teamUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Team user not found');

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin) {
      const hasAccess = await this.prisma.projectTeamMember.findFirst({
        where: { teamUserId: id, project: { ownerId: actor.id } },
      });
      const ownsPrimary = existing.projectId
        ? await this.prisma.project.findFirst({
            where: { id: existing.projectId, ownerId: actor.id },
          })
        : null;
      if (!hasAccess && !ownsPrimary) {
        throw new ForbiddenException('You do not have permission to update this team member.');
      }
    }

    const uniqueProjectIds = dto.projectIds ? [...new Set(dto.projectIds)] : undefined;
    if (!isAdmin && uniqueProjectIds && uniqueProjectIds.length > 0) {
      const ownedCount = await this.prisma.project.count({
        where: { id: { in: uniqueProjectIds }, ownerId: actor.id },
      });
      if (ownedCount !== uniqueProjectIds.length) {
        throw new ForbiddenException('You can only assign team members to your own projects.');
      }
    }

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
        ...(uniqueProjectIds !== undefined
          ? { projectId: uniqueProjectIds[0] ?? null }
          : {}),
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

    if (uniqueProjectIds !== undefined) {
      await this.prisma.projectTeamMember.deleteMany({
        where: {
          teamUserId: id,
          ...(isAdmin ? {} : { project: { ownerId: actor.id } }),
        },
      });
      if (uniqueProjectIds.length > 0) {
        await this.prisma.projectTeamMember.createMany({
          data: uniqueProjectIds.map((pid) => ({ projectId: pid, teamUserId: id })),
          skipDuplicates: true,
        });
      }
    }

    return {
      ...updated,
      updated_at: updated.updatedAt,
    };
  }

  async deleteTeamUser(id: string, actor: AuthActor) {
    const existing = await this.prisma.teamUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Team user not found');

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin) {
      const ownsProject = await this.prisma.projectTeamMember.findFirst({
        where: { teamUserId: id, project: { ownerId: actor.id } },
      });
      if (!ownsProject) {
        throw new ForbiddenException('You do not have permission to delete this team member.');
      }
    }

    await this.prisma.teamUser.delete({ where: { id } });
    return { deleted: true };
  }

  async resetTeamUserPassword(id: string, dto: AdminResetPasswordDto, actor: AuthActor) {
    const existing = await this.prisma.teamUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Team user not found');

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin) {
      const ownsProject = await this.prisma.projectTeamMember.findFirst({
        where: { teamUserId: id, project: { ownerId: actor.id } },
      });
      if (!ownsProject) {
        throw new ForbiddenException('You do not have permission to reset this password.');
      }
    }

    const pwd = dto.password ?? dto.newPassword;
    if (!pwd || pwd.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters.');
    }
    const passwordHash = await bcrypt.hash(pwd, 12);
    await this.prisma.teamUser.update({
      where: { id },
      data: { passwordHash },
    });
    return { ok: true, new_password: pwd };
  }

  private assertSuperAdmin(actor: AuthActor) {
    if (actor.actorType !== 'super_admin' && actor.role !== 'super_admin') {
      throw new ForbiddenException('Super admin access required');
    }
  }
}
