import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import { AiService } from '../../common/services/ai.service.js';
import {
  buildEntityText,
  EmbeddingsService,
} from '../../common/services/embeddings.service.js';
import { StorageService } from '../../common/services/storage.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { generateUniqueTrackingCode } from '../../common/utils/tracking-code.js';
import {
  buildCursorPage,
  type ParsedCursorPagination,
} from '../../common/utils/pagination.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  ConvertNoteCommitDto,
  ConvertNotePreviewDto,
  CreateProjectDto,
  CreateProjectMeetingDto,
  CreateProjectNoteDto,
  ShareMeetingDto,
  UpdateProjectDto,
  UpdateProjectMeetingDto,
  UpdateProjectNoteDto,
} from './projects.dto.js';

const MAX_NOTE_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/jpg']);

function isValidImageBuffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  const isWebp =
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50;
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  return isWebp || isPng || isJpeg;
}

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly orgAccess: OrganizationAccessService,
    private readonly aiService: AiService,
    private readonly storageService: StorageService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly embeddings?: EmbeddingsService,
  ) {}

  async list(actor: AuthActor, pagination?: ParsedCursorPagination) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';

    const orgInclude = {
      organization: { select: { id: true, name: true, slug: true } },
    } as const;

    const queryLimit = pagination?.limit;
    const paginationArgs = {
      ...(queryLimit !== undefined ? { take: queryLimit + 1 } : {}),
      ...(pagination?.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
    };

    let rawProjects;
    if (isSuperAdmin) {
      rawProjects = await this.prisma.project.findMany({
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...paginationArgs,
      });
    } else if (actor.actorType === 'team_user') {
      rawProjects = await this.prisma.project.findMany({
        where: { projectTeamMembers: { some: { teamUserId: actor.id } } },
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...paginationArgs,
      });
    } else if (actor.actorType === 'client' && actor.projectId) {
      rawProjects = await this.prisma.project.findMany({
        where: { id: actor.projectId },
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...paginationArgs,
      });
    } else {
      rawProjects = await this.prisma.project.findMany({
        where: {
          OR: [
            { ownerId: actor.id },
            { projectMembers: { some: { userId: actor.id } } },
          ],
        },
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...paginationArgs,
      });
    }

    const page =
      queryLimit !== undefined ? buildCursorPage(rawProjects, queryLimit) : null;
    const projects = page ? page.items : rawProjects;

    const projectIds = projects.map((p) => p.id);
    const ownerIds = [
      ...new Set(projects.map((p) => p.ownerId).filter((id): id is string => Boolean(id))),
    ];

    const [storyGroups, epicGroups, freelancers, owners] = await Promise.all([
      projectIds.length > 0
        ? this.prisma.story.groupBy({
            by: ['projectId', 'status', 'clientReviewStatus', 'teamReviewStatus'],
            where: { projectId: { in: projectIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      projectIds.length > 0
        ? this.prisma.epic.groupBy({
            by: ['projectId'],
            where: { projectId: { in: projectIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      isSuperAdmin
        ? this.prisma.freelancerProfile.findMany({
            where: { status: 'active' },
            select: { id: true, name: true, email: true, role: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
      !isSuperAdmin && ownerIds.length > 0
        ? this.prisma.freelancerProfile.findMany({
            where: { id: { in: ownerIds } },
            select: { id: true, name: true, email: true, role: true },
          })
        : Promise.resolve([]),
    ]);

    const freelancerMap = new Map(
      (isSuperAdmin ? freelancers : owners).map((f) => [f.id, f]),
    );

    const counts: Record<
      string,
      { total: number; approved: number; review: number; epics: number }
    > = {};

    for (const g of storyGroups) {
      const c = counts[g.projectId] ?? {
        total: 0,
        approved: 0,
        review: 0,
        epics: 0,
      };
      const n = g._count._all;
      const normalizedStatus = (g.status || '').toLowerCase();
      const isApproved =
        normalizedStatus === 'approved' ||
        normalizedStatus === 'done' ||
        normalizedStatus === 'completed' ||
        g.clientReviewStatus === 'approved';
      const isInReview =
        !isApproved &&
        (normalizedStatus === 'review' ||
          normalizedStatus === 'active' ||
          normalizedStatus === 'in_development' ||
          normalizedStatus === 'changes_requested' ||
          g.teamReviewStatus === 'approved');

      c.total += n;
      if (isApproved) c.approved += n;
      else if (isInReview) c.review += n;
      counts[g.projectId] = c;
    }

    for (const g of epicGroups) {
      const c = counts[g.projectId] ?? {
        total: 0,
        approved: 0,
        review: 0,
        epics: 0,
      };
      c.epics += g._count._all;
      counts[g.projectId] = c;
    }

    const mappedProjects = projects.map((p) => ({
      ...p,
      owner_id: p.ownerId,
      organization_id: p.organizationId ?? null,
      organization: p.organization ?? null,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
      ...(counts[p.id] ?? { total: 0, approved: 0, review: 0, epics: 0 }),
      owner: p.ownerId ? freelancerMap.get(p.ownerId) ?? null : null,
    }));

    return {
      projects: mappedProjects,
      isSuperAdmin,
      freelancers,
      ...(page ? { pagination: page.pagination } : {}),
    };
  }

  async create(dto: CreateProjectDto, actor: AuthActor) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const ownerId = isSuperAdmin && dto.owner_id ? dto.owner_id : actor.id;

    const explicitOrgId =
      dto.organizationId !== undefined ? dto.organizationId : dto.organization_id;

    let organizationId: string | null = null;
    if (explicitOrgId !== undefined) {
      if (explicitOrgId !== null) {
        await this.orgAccess.assertOrgMember(explicitOrgId, actor);
        organizationId = explicitOrgId;
      }
    } else {
      // Auto-attach to the owner's earliest active organization when one exists
      const defaultMembership = await this.prisma.organizationMember.findFirst({
        where: { userId: ownerId, status: 'active' },
        orderBy: { createdAt: 'asc' },
        select: { organizationId: true },
      });
      organizationId = defaultMembership?.organizationId ?? null;
    }

    const created = await this.prisma.project.create({
      data: {
        ownerId,
        organizationId,
        name: dto.name,
        description: dto.description ?? null,
        status: dto.status ?? 'active',
      },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: created.id,
      entityType: 'project',
      entityId: created.id,
      visibility: 'client',
      text: buildEntityText('project', {
        name: created.name,
        description: created.description,
      }),
    });
    const project = {
      ...created,
      owner_id: created.ownerId,
      organization_id: created.organizationId ?? null,
      organization: created.organization ?? null,
      created_at: created.createdAt,
      updated_at: created.updatedAt,
    };
    return { ...project, project };
  }

  async findOne(id: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(id, actor);
    return this.prisma.project.findUnique({
      where: { id },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        epics: { orderBy: { sortOrder: 'asc' } },
        clients: { select: { id: true, name: true, email: true, loginId: true, status: true } },
      },
    });
  }

  async update(id: string, dto: UpdateProjectDto, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(id, actor);
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';

    const orgIdInput =
      dto.organizationId !== undefined ? dto.organizationId : dto.organization_id;

    let organizationUpdate: { organizationId: string | null } | Record<string, never> = {};
    if (orgIdInput !== undefined) {
      if (orgIdInput === null) {
        organizationUpdate = { organizationId: null };
      } else {
        await this.orgAccess.assertOrgMember(orgIdInput, actor);
        organizationUpdate = { organizationId: orgIdInput };
      }
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        status: dto.status,
        ...organizationUpdate,
        ...(isSuperAdmin && dto.owner_id ? { ownerId: dto.owner_id } : {}),
      },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: updated.id,
      entityType: 'project',
      entityId: updated.id,
      visibility: 'client',
      text: buildEntityText('project', {
        name: updated.name,
        description: updated.description,
      }),
    });

    return {
      ...updated,
      organization_id: updated.organizationId ?? null,
      organization: updated.organization ?? null,
    };
  }

  async remove(id: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(id, actor);
    await this.prisma.$transaction(async (tx) => {
      await tx.teamUser.updateMany({
        where: { projectId: id },
        data: { projectId: null },
      });
      await tx.project.delete({ where: { id } });
    });
    return { deleted: true };
  }

  async getAssignees(projectId: string, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectAccess(projectId, actor);

    // When a project belongs to an organization, list ONLY active members of that organization
    if (project.organizationId) {
      const orgMembers = await this.prisma.organizationMember.findMany({
        where: {
          organizationId: project.organizationId,
          status: 'active',
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'asc' },
      });

      const assignees = orgMembers.map((m) => ({
        id: m.user.id,
        type: 'freelancer' as const,
        name: m.user.name || m.user.email || 'Member',
        email: m.user.email ?? undefined,
        role: m.role,
      }));

      return {
        organizationId: project.organizationId,
        assignees,
        owner: null,
        teamMembers: [],
        clients: [],
      };
    }

    const [owner, teamMembers, clients] = await Promise.all([
      project.ownerId
        ? this.prisma.freelancerProfile.findUnique({
            where: { id: project.ownerId },
            select: { id: true, name: true, email: true },
          })
        : null,
      this.prisma.projectTeamMember.findMany({
        where: { projectId },
        include: {
          teamUser: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
      this.prisma.client.findMany({
        where: { projectId, status: 'active' },
        select: { id: true, name: true, email: true },
      }),
    ]);

    return {
      organizationId: null,
      owner,
      teamMembers: teamMembers.map((m) => m.teamUser),
      clients,
    };
  }

  async getFeedbackCounts(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const [storyGroups, openEpicThreads] = await Promise.all([
      this.prisma.storyFeedbackThread.groupBy({
        by: ['storyId'],
        where: { status: 'open', story: { projectId } },
        _count: { _all: true },
      }),
      this.prisma.epicFeedbackThread.count({
        where: { status: 'open', epic: { projectId } },
      }),
    ]);

    const counts: Record<string, number> = {};
    let openStoryThreads = 0;
    for (const g of storyGroups) {
      counts[g.storyId] = g._count._all;
      openStoryThreads += g._count._all;
    }

    return {
      counts,
      openStoryThreads,
      openEpicThreads,
      total: openStoryThreads + openEpicThreads,
    };
  }

  async getStoryOptions(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.story.findMany({
      where: { projectId },
      select: { id: true, title: true, status: true, epicId: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getProjectRemuneration(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.remuneration.findMany({
      where: { projectId },
      include: { installments: { orderBy: { installmentNumber: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listTeamMembers(projectId: string, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectAccess(projectId, actor);
    const [legacyRows, orgMemberRows, activeOrgMemberIds] = await Promise.all([
      this.prisma.projectTeamMember.findMany({
        where: { projectId },
        include: {
          teamUser: {
            select: { id: true, name: true, username: true, email: true, role: true, status: true },
          },
        },
      }),
      this.prisma.projectMember.findMany({
        where: { projectId },
        include: {
          user: {
            select: { id: true, name: true, reqlyId: true, email: true, role: true, status: true },
          },
        },
        orderBy: { assignedAt: 'asc' },
      }),
      project.organizationId
        ? this.prisma.organizationMember.findMany({
            where: { organizationId: project.organizationId, status: 'active' },
            select: { userId: true },
          })
        : Promise.resolve(null),
    ]);

    const allowedOrgIds = activeOrgMemberIds
      ? new Set<string>([
          ...activeOrgMemberIds.map((m) => m.userId),
          ...(project.ownerId ? [project.ownerId] : []),
        ])
      : null;

    const filteredMembers = allowedOrgIds
      ? orgMemberRows.filter((r) => allowedOrgIds.has(r.userId)).map((r) => r.user)
      : orgMemberRows.map((r) => r.user);

    return {
      teamMembers: legacyRows.map((r) => r.teamUser),
      members: filteredMembers,
    };
  }

  async addTeamMember(projectId: string, teamUserId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    return this.prisma.projectTeamMember.upsert({
      where: { projectId_teamUserId: { projectId, teamUserId } },
      create: { projectId, teamUserId, assignedBy: actor.id },
      update: {},
    });
  }

  async removeTeamMember(projectId: string, teamUserId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    await this.prisma.projectTeamMember.deleteMany({
      where: { projectId, teamUserId },
    });
    return { removed: true };
  }

  async addProjectMember(projectId: string, userId: string, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    if (!project.organizationId) {
      throw new BadRequestException(
        'Project must belong to an organization before adding organization members.',
      );
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: project.organizationId,
          userId,
        },
      },
      select: { status: true },
    });

    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException(
        'Only active members of the project organization can be added to this project.',
      );
    }

    const memberRow = await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { projectId, userId, assignedBy: actor.id },
      update: {},
      include: {
        user: {
          select: { id: true, name: true, reqlyId: true, email: true, role: true, status: true },
        },
      },
    });
    this.realtime?.emitToProject(projectId, 'project:members_updated', { projectId });
    this.realtime?.emitToUser(userId, 'project:list_updated', { projectId, action: 'added' });
    if (userId !== actor.id) {
      await this.realtime?.notifyUser({
        userId,
        type: 'project_member_added',
        title: 'Added to Project',
        message: `${actor.name} added you to project "${project.name}".`,
        link: `/project/${projectId}`,
      });
    }
    return memberRow;
  }

  async removeProjectMember(projectId: string, userId: string, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    if (project.ownerId && userId === project.ownerId) {
      throw new BadRequestException(
        'Project owner is always included in the project and cannot be removed.',
      );
    }
    await this.prisma.projectMember.deleteMany({
      where: { projectId, userId },
    });
    this.realtime?.emitToProject(projectId, 'project:members_updated', { projectId });
    this.realtime?.emitToUser(userId, 'project:list_updated', { projectId, action: 'removed' });
    return { removed: true };
  }

  private normalizeNote(n: any) {
    return {
      ...n,
      project_id: n.projectId,
      epic_id: n.epicId ?? null,
      is_client_visible: n.isClientVisible ?? false,
      created_by_id: n.createdById ?? null,
      created_by_name: n.createdByName ?? null,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    };
  }

  private normalizeMeeting(m: any) {
    return {
      ...m,
      project_id: m.projectId,
      meeting_type: m.meetingType,
      meeting_url: m.meetingUrl ?? null,
      start_at: m.startAt,
      end_at: m.endAt,
      invitation_message: m.invitationMessage ?? null,
      internal_note: m.internalNote ?? null,
      cancellation_reason: m.cancellationReason ?? null,
      created_by_id: m.createdById ?? null,
      created_by_name: m.createdByName ?? null,
      created_by_type: m.createdByType ?? null,
      created_at: m.createdAt,
      updated_at: m.updatedAt,
    };
  }

  async listNotes(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const rows = await this.prisma.projectNote.findMany({
      where: {
        projectId,
        ...(actor.actorType === 'client' ? { isClientVisible: true } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return { notes: rows.map((n) => this.normalizeNote(n)) };
  }

  async createNote(projectId: string, dto: CreateProjectNoteDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const created = await this.prisma.projectNote.create({
      data: {
        projectId,
        epicId: dto.epicId ?? dto.epic_id ?? null,
        title: dto.title ?? 'Untitled Note',
        content: dto.content ?? '',
        tags: dto.tags ?? [],
        isClientVisible: dto.isClientVisible ?? dto.is_client_visible ?? false,
        createdById: actor.id,
        createdByName: actor.name,
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: created.projectId,
      entityType: 'note',
      entityId: created.id,
      visibility: created.isClientVisible ? 'client' : 'internal',
      text: buildEntityText('note', {
        title: created.title,
        content: created.content,
        tags: created.tags,
      }),
    });
    const note = this.normalizeNote(created);
    return { ...note, note };
  }

  async updateNote(projectId: string, noteId: string, dto: UpdateProjectNoteDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const existing = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!existing) throw new NotFoundException('Note not found');

    const epicIdVal = dto.epicId !== undefined ? dto.epicId : dto.epic_id;
    const clientVisibleVal =
      dto.isClientVisible !== undefined ? dto.isClientVisible : dto.is_client_visible;

    const updated = await this.prisma.projectNote.update({
      where: { id: noteId },
      data: {
        title: dto.title,
        content: dto.content,
        tags: dto.tags,
        ...(dto.images !== undefined ? { images: dto.images as Prisma.InputJsonValue } : {}),
        ...(epicIdVal !== undefined ? { epicId: epicIdVal } : {}),
        status: dto.status,
        ...(clientVisibleVal !== undefined ? { isClientVisible: clientVisibleVal } : {}),
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: updated.projectId,
      entityType: 'note',
      entityId: updated.id,
      visibility: updated.isClientVisible ? 'client' : 'internal',
      text: buildEntityText('note', {
        title: updated.title,
        content: updated.content,
        tags: updated.tags,
      }),
    });
    const note = this.normalizeNote(updated);
    return { ...note, note };
  }

  async deleteNote(projectId: string, noteId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    const result = await this.prisma.projectNote.deleteMany({ where: { id: noteId, projectId } });
    if (result.count > 0) {
      this.embeddings?.deleteEntitySafe('note', noteId);
    }
    return { deleted: true };
  }

  async listMeetings(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const rows = await this.prisma.projectMeeting.findMany({
      where: { projectId },
      orderBy: { startAt: 'asc' },
    });
    return { meetings: rows.map((m) => this.normalizeMeeting(m)) };
  }

  async createMeeting(projectId: string, dto: CreateProjectMeetingDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const meetingType = dto.meetingType ?? dto.meeting_type;
    const startAt = dto.startAt ?? dto.start_at;
    const endAt = dto.endAt ?? dto.end_at;
    if (!meetingType || !startAt || !endAt) {
      throw new BadRequestException('meetingType, startAt, and endAt are required.');
    }

    const created = await this.prisma.projectMeeting.create({
      data: {
        projectId,
        title: dto.title,
        agenda: dto.agenda,
        meetingType,
        platform: dto.platform,
        meetingUrl: (dto.meetingUrl ?? dto.meeting_url) ?? null,
        startAt: new Date(startAt),
        endAt: new Date(endAt),
        timezone: dto.timezone ?? 'UTC',
        invitationMessage: (dto.invitationMessage ?? dto.invitation_message) ?? null,
        internalNote: (dto.internalNote ?? dto.internal_note) ?? null,
        createdById: actor.id,
        createdByName: actor.name,
        createdByType: actor.actorType,
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: created.projectId,
      entityType: 'meeting',
      entityId: created.id,
      visibility: 'internal',
      text: buildEntityText('meeting', {
        title: created.title,
        agenda: created.agenda,
      }),
    });
    const meeting = this.normalizeMeeting(created);
    return { ...meeting, meeting };
  }

  async updateMeeting(
    projectId: string,
    meetingId: string,
    dto: UpdateProjectMeetingDto,
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const existing = await this.prisma.projectMeeting.findFirst({
      where: { id: meetingId, projectId },
    });
    if (!existing) throw new NotFoundException('Meeting not found');

    const startAt = dto.startAt ?? dto.start_at;
    const endAt = dto.endAt ?? dto.end_at;
    const meetingType = dto.meetingType ?? dto.meeting_type;
    const meetingUrl = dto.meetingUrl !== undefined ? dto.meetingUrl : dto.meeting_url;
    const cancellationReason =
      dto.cancellationReason !== undefined ? dto.cancellationReason : dto.cancellation_reason;
    const internalNote = dto.internalNote !== undefined ? dto.internalNote : dto.internal_note;

    const updated = await this.prisma.projectMeeting.update({
      where: { id: meetingId },
      data: {
        title: dto.title,
        agenda: dto.agenda,
        meetingType,
        platform: dto.platform,
        meetingUrl,
        startAt: startAt ? new Date(startAt) : undefined,
        endAt: endAt ? new Date(endAt) : undefined,
        status: dto.status,
        cancellationReason,
        internalNote,
        updatedById: actor.id,
        updatedByName: actor.name,
      },
    });
    this.embeddings?.syncEntitySafe({
      projectId: updated.projectId,
      entityType: 'meeting',
      entityId: updated.id,
      visibility: 'internal',
      text: buildEntityText('meeting', {
        title: updated.title,
        agenda: updated.agenda,
      }),
    });
    const meeting = this.normalizeMeeting(updated);
    return { ...meeting, meeting };
  }

  async deleteMeeting(projectId: string, meetingId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    const result = await this.prisma.projectMeeting.deleteMany({
      where: { id: meetingId, projectId },
    });
    if (result.count > 0) {
      this.embeddings?.deleteEntitySafe('meeting', meetingId);
    }
    return { deleted: true };
  }

  async shareMeeting(
    projectId: string,
    meetingId: string,
    dto: ShareMeetingDto,
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.projectMeeting.update({
      where: { id: meetingId },
      data: {
        lastSharedAt: new Date(),
        lastSharedChannel: dto.channel,
      },
    });
  }

  async convertNotePreview(
    projectId: string,
    noteId: string,
    dto: ConvertNotePreviewDto,
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const note = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!note) throw new NotFoundException('Note not found.');
    if (!note.content && !note.title) {
      throw new BadRequestException(
        'Note is empty. Please add discussion points before converting.',
      );
    }

    let targetEpicName = '';
    if (dto.targetEpicId) {
      const epic = await this.prisma.epic.findFirst({
        where: { id: dto.targetEpicId, projectId },
        select: { name: true },
      });
      if (epic) targetEpicName = epic.name;
    }

    const prompt = [
      'Convert the following project discussion note into structured software requirements.',
      'Return ONLY valid JSON with shape:',
      '{ "epic": { "name": string, "description": string }, "stories": [{ "title": string, "description": string, "acceptanceCriteria": string[], "assumptions": string[], "clarifications": string[] }], "meetingActionItems": string[] }',
      targetEpicName ? `Target Epic: ${targetEpicName}` : '',
      `Note Title: ${note.title || 'Discussion Note'}`,
      `Note Content:\n${note.content || note.title}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const raw = await this.aiService.generateText(prompt);
    if (!raw) {
      throw new InternalServerErrorException(
        'Failed to generate conversion preview. Please verify AI configuration.',
      );
    }

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    } catch {
      throw new InternalServerErrorException('AI returned an invalid JSON preview.');
    }

    const stories = Array.isArray(parsed.stories)
      ? parsed.stories.map((s: any) => ({ ...s, enabled: true }))
      : [];

    return {
      epic: parsed.epic ?? {
        name: targetEpicName || note.title || 'New Epic',
        description: note.content || '',
      },
      stories,
      meetingActionItems: Array.isArray(parsed.meetingActionItems)
        ? parsed.meetingActionItems
        : [],
    };
  }

  async convertNoteCommit(
    projectId: string,
    noteId: string,
    dto: ConvertNoteCommitDto,
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const note = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!note) throw new NotFoundException('Note not found.');

    const mode = dto.mode ?? 'new_epic_and_stories';
    let finalEpic: any = null;
    let finalEpicId: string | null = null;

    if (mode === 'existing_epic_stories') {
      if (!dto.targetEpicId) {
        throw new BadRequestException(
          'Target Epic ID is required for existing epic conversion.',
        );
      }
      const existingEpic = await this.prisma.epic.findFirst({
        where: { id: dto.targetEpicId, projectId },
      });
      if (!existingEpic) {
        throw new NotFoundException('Target Epic not found in this project.');
      }
      finalEpic = existingEpic;
      finalEpicId = existingEpic.id;
    } else {
      const epicName = String(dto.epic?.name || note.title || 'New Epic').trim();
      const epicDescription = String(dto.epic?.description || note.content || '').trim();
      finalEpic = await this.prisma.epic.create({
        data: {
          projectId,
          name: epicName,
          description: epicDescription || null,
          status: 'active',
          sortOrder: 0,
        },
      });
      finalEpicId = finalEpic.id;
    }

    const insertedStories: any[] = [];
    if (mode !== 'epic_only' && Array.isArray(dto.stories) && dto.stories.length > 0) {
      for (const s of dto.stories) {
        if (!s || !String(s.title || '').trim()) continue;
        const trackingCode = await generateUniqueTrackingCode(async (code) =>
          Boolean(await this.prisma.story.findUnique({ where: { trackingCode: code }, select: { id: true } })),
        );
        const created = await this.prisma.story.create({
          data: {
            projectId,
            trackingCode,
            epicId: s.epic_id !== undefined ? s.epic_id : finalEpicId,
            title: String(s.title).trim(),
            description: String(s.description || '').trim(),
            acceptanceCriteria: Array.isArray(s.acceptanceCriteria)
              ? s.acceptanceCriteria
              : [],
            assumptions: Array.isArray(s.assumptions) ? s.assumptions : [],
            clarifications: Array.isArray(s.clarifications) ? s.clarifications : [],
            rawRequirement: note.content || note.title,
            status: typeof s.status === 'string' && s.status ? s.status : 'draft',
          },
        });
        insertedStories.push(created);
      }
    }

    const updatedNote = await this.prisma.projectNote.update({
      where: { id: noteId },
      data: {
        status: 'converted',
        convertedEpicId: finalEpicId,
        convertedAt: new Date(),
      },
    });

    return {
      epic: finalEpic,
      stories: insertedStories,
      note: updatedNote,
    };
  }

  async uploadNoteImage(
    projectId: string,
    noteId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    meta: { name?: string; width?: string; height?: string; originalSize?: string },
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    if (!file) throw new BadRequestException('No image file provided');
    if (file.size > MAX_NOTE_IMAGE_BYTES) {
      throw new BadRequestException('File size exceeds the 5MB limit');
    }
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype.toLowerCase())) {
      throw new BadRequestException(
        'Invalid file type. Only WebP, PNG, and JPEG images are allowed',
      );
    }
    if (!isValidImageBuffer(file.buffer)) {
      throw new BadRequestException('Corrupted or invalid image content');
    }

    const note = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!note) throw new NotFoundException('Note not found');

    const safeName = path
      .basename(meta.name || file.originalname || 'discussion-note-image.webp')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const imageId = randomUUID();
    const storageKey = `Project-Notes/${projectId}/${noteId}/${imageId}.webp`;

    let imageUrl = '';
    if (this.storageService.isConfigured()) {
      try {
        const uploaded = await this.storageService.uploadObject(
          storageKey,
          file.buffer,
          'image/webp',
        );
        const publicUrl = (process.env.R2_PUBLIC_URL ?? '').trim();
        if (uploaded && publicUrl && !publicUrl.includes('r2.cloudflarestorage.com')) {
          imageUrl = uploaded.url;
        } else if (uploaded) {
          imageUrl = `/api/projects/${projectId}/notes/${noteId}/images/${imageId}`;
        }
      } catch (err) {
        this.logger.warn(
          `R2 note image upload failed: ${err instanceof Error ? err.message : 'unknown'}`,
        );
      }
    }

    if (!imageUrl) {
      const baseDir = path.resolve(process.cwd(), 'uploads', 'notes');
      const targetDir = path.resolve(baseDir, projectId, noteId);
      if (!targetDir.startsWith(baseDir + path.sep)) {
        throw new BadRequestException('Invalid destination directory');
      }
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(path.join(targetDir, `${imageId}.webp`), file.buffer);
      imageUrl = `/api/projects/${projectId}/notes/${noteId}/images/${imageId}`;
    }

    const width = meta.width ? parseInt(meta.width, 10) : undefined;
    const height = meta.height ? parseInt(meta.height, 10) : undefined;
    const originalSize = meta.originalSize ? parseInt(meta.originalSize, 10) : file.size;

    const newImage = {
      id: imageId,
      name: safeName,
      url: imageUrl,
      key: storageKey,
      size: file.buffer.length,
      originalSize: Number.isFinite(originalSize) ? originalSize : file.size,
      type: 'image/webp',
      ...(Number.isFinite(width) ? { width } : {}),
      ...(Number.isFinite(height) ? { height } : {}),
      created_at: new Date().toISOString(),
    };

    const currentImages = Array.isArray(note.images) ? (note.images as any[]) : [];
    const updatedImages = [...currentImages, newImage];

    await this.prisma.projectNote.update({
      where: { id: noteId },
      data: { images: updatedImages as Prisma.InputJsonValue },
    });

    return { success: true, image: newImage, images: updatedImages };
  }

  async deleteNoteImage(
    projectId: string,
    noteId: string,
    imageId: string,
    actor: AuthActor,
  ) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const note = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!note) throw new NotFoundException('Note not found');

    const currentImages = Array.isArray(note.images) ? (note.images as any[]) : [];
    const imageToDelete = currentImages.find((img) => img?.id === imageId);

    if (imageToDelete?.key && this.storageService.isConfigured()) {
      await this.storageService.deleteObject(imageToDelete.key).catch(() => {});
    }

    const baseDir = path.resolve(process.cwd(), 'uploads', 'notes');
    const localPath = path.resolve(baseDir, projectId, noteId, `${imageId}.webp`);
    if (localPath.startsWith(baseDir + path.sep)) {
      await fs.unlink(localPath).catch(() => {});
    }

    const remainingImages = currentImages.filter((img) => img?.id !== imageId);
    await this.prisma.projectNote.update({
      where: { id: noteId },
      data: { images: remainingImages as Prisma.InputJsonValue },
    });

    return { success: true, images: remainingImages };
  }

  async getNoteImage(
    projectId: string,
    noteId: string,
    imageId: string,
    actor: AuthActor,
  ): Promise<{ body: Buffer; contentType: string }> {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const storageKey = `Project-Notes/${projectId}/${noteId}/${imageId}.webp`;

    const r2Obj = await this.storageService.getObject(storageKey);
    if (r2Obj) {
      return { body: Buffer.from(r2Obj.body), contentType: r2Obj.contentType || 'image/webp' };
    }

    const baseDir = path.resolve(process.cwd(), 'uploads', 'notes');
    const localPath = path.resolve(baseDir, projectId, noteId, `${imageId}.webp`);
    if (localPath.startsWith(baseDir + path.sep)) {
      try {
        const buffer = await fs.readFile(localPath);
        return { body: buffer, contentType: 'image/webp' };
      } catch {
        // Not found locally
      }
    }

    throw new NotFoundException('Image not found');
  }
}
