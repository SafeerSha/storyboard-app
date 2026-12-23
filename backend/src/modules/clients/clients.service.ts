import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  CreateClientDto,
  ResetClientPasswordDto,
  UpdateClientDto,
} from './clients.dto.js';

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  async list(actor: AuthActor) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const rawClients = await this.prisma.client.findMany({
      where: isAdmin ? undefined : { project: { ownerId: actor.id } },
      select: {
        id: true,
        projectId: true,
        name: true,
        email: true,
        loginId: true,
        status: true,
        isPasswordChanged: true,
        createdAt: true,
        updatedAt: true,
        project: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const clients = rawClients.map((c) => ({
      ...c,
      project_id: c.projectId,
      login_id: c.loginId,
      is_password_changed: c.isPasswordChanged,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    }));

    return { clients };
  }

  async create(dto: CreateClientDto, actor: AuthActor) {
    const projectId = dto.projectId ?? dto.project_id;
    if (!projectId) {
      throw new BadRequestException('projectId is required');
    }
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    const loginId = (dto.loginId ?? dto.login_id)?.trim() || String(randomInt(100000, 999999));

    const existingLogin = await this.prisma.client.findUnique({
      where: { loginId },
      select: { id: true },
    });
    if (existingLogin) {
      throw new ConflictException('Login ID is already in use');
    }

    const plainPassword = dto.password ?? String(randomInt(10000000, 99999999));
    const passwordHash = await bcrypt.hash(plainPassword, 12);

    const client = await this.prisma.client.create({
      data: {
        projectId,
        name: dto.name,
        email: dto.email?.trim().toLowerCase() || null,
        loginId,
        passwordHash,
      },
      select: {
        id: true,
        projectId: true,
        name: true,
        email: true,
        loginId: true,
        status: true,
        createdAt: true,
      },
    });

    return {
      client: {
        ...client,
        project_id: client.projectId,
        login_id: client.loginId,
        created_at: client.createdAt,
      },
      temporaryPassword: plainPassword,
      initialPassword: plainPassword,
      generatedPassword: plainPassword,
    };
  }

  async findOne(id: string, actor: AuthActor) {
    const client = await this.prisma.client.findUnique({
      where: { id },
      select: {
        id: true,
        projectId: true,
        name: true,
        email: true,
        loginId: true,
        status: true,
        isPasswordChanged: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!client) throw new NotFoundException('Client not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(client.projectId, actor);
    return client;
  }

  async update(id: string, dto: UpdateClientDto, actor: AuthActor) {
    const existing = await this.prisma.client.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Client not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);

    if (dto.project_id && dto.project_id !== existing.projectId) {
      await this.projectAccess.assertProjectOwnerOrAdmin(dto.project_id, actor);
    }

    const updated = await this.prisma.client.update({
      where: { id },
      data: {
        name: dto.name,
        email:
          dto.email === null
            ? null
            : dto.email !== undefined
              ? dto.email.trim().toLowerCase() || null
              : undefined,
        projectId: dto.project_id,
        loginId: dto.login_id?.trim() || undefined,
        status: dto.status,
      },
      select: {
        id: true,
        projectId: true,
        name: true,
        email: true,
        loginId: true,
        status: true,
        updatedAt: true,
      },
    });

    return {
      ...updated,
      project_id: updated.projectId,
      login_id: updated.loginId,
      updated_at: updated.updatedAt,
    };
  }

  async remove(id: string, actor: AuthActor) {
    const existing = await this.prisma.client.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Client not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);
    await this.prisma.client.delete({ where: { id } });
    return { deleted: true };
  }

  async resetPassword(id: string, dto: ResetClientPasswordDto, actor: AuthActor) {
    const existing = await this.prisma.client.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Client not found');
    await this.projectAccess.assertProjectOwnerOrAdmin(existing.projectId, actor);

    const plainPassword = dto.password ?? String(randomInt(10000000, 99999999));
    const passwordHash = await bcrypt.hash(plainPassword, 12);

    await this.prisma.client.update({
      where: { id },
      data: { passwordHash, isPasswordChanged: false },
    });
    return { ok: true, temporaryPassword: plainPassword };
  }
}
