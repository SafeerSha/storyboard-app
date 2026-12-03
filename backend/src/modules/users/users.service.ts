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
    this.assertSuperAdmin(actor);
    return this.prisma.freelancerProfile.findMany({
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
    });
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
    if (actor.actorType === 'super_admin' || actor.role === 'super_admin') {
      return this.prisma.teamUser.findMany({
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
    }

    return this.prisma.teamUser.findMany({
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
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTeamUser(dto: CreateTeamUserDto) {
    const passwordHash = await bcrypt.hash(dto.password, 12);
    return this.prisma.teamUser.create({
      data: {
        name: dto.name,
        username: dto.username.trim().toLowerCase(),
        email: dto.email?.trim().toLowerCase() ?? null,
        role: dto.role ?? 'member',
        projectId: dto.projectId ?? null,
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
  }

  async updateTeamUser(id: string, dto: UpdateTeamUserDto) {
    const existing = await this.prisma.teamUser.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Team user not found');

    return this.prisma.teamUser.update({
      where: { id },
      data: {
        name: dto.name,
        email: dto.email?.trim().toLowerCase(),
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
