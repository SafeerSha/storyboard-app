import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  CreateProjectDto,
  CreateProjectMeetingDto,
  CreateProjectNoteDto,
  ShareMeetingDto,
  UpdateProjectDto,
  UpdateProjectMeetingDto,
  UpdateProjectNoteDto,
} from './projects.dto.js';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly orgAccess: OrganizationAccessService,
  ) {}

  async list(actor: AuthActor) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';

    const orgInclude = {
      organization: { select: { id: true, name: true, slug: true } },
    } as const;

    let projects;
    if (isSuperAdmin) {
      projects = await this.prisma.project.findMany({
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    } else if (actor.actorType === 'team_user') {
      projects = await this.prisma.project.findMany({
        where: { projectTeamMembers: { some: { teamUserId: actor.id } } },
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    } else if (actor.actorType === 'client' && actor.projectId) {
      projects = await this.prisma.project.findMany({
        where: { id: actor.projectId },
        include: orgInclude,
      });
    } else {
      projects = await this.prisma.project.findMany({
        where: { ownerId: actor.id },
        include: orgInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    }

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

    return {
      projects: projects.map((p) => ({
        ...p,
        owner_id: p.ownerId,
        organization_id: p.organizationId ?? null,
        organization: p.organization ?? null,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
        ...(counts[p.id] ?? { total: 0, approved: 0, review: 0, epics: 0 }),
        owner: p.ownerId ? freelancerMap.get(p.ownerId) ?? null : null,
      })),
      isSuperAdmin,
      freelancers,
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

    return {
      ...updated,
      organization_id: updated.organizationId ?? null,
      organization: updated.organization ?? null,
    };
  }

  async remove(id: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(id, actor);
    await this.prisma.project.delete({ where: { id } });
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
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const [legacyRows, orgMemberRows] = await Promise.all([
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
    ]);
    return {
      teamMembers: legacyRows.map((r) => r.teamUser),
      members: orgMemberRows.map((r) => r.user),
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

    return this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { projectId, userId, assignedBy: actor.id },
      update: {},
      include: {
        user: {
          select: { id: true, name: true, reqlyId: true, email: true, role: true, status: true },
        },
      },
    });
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
    const note = this.normalizeNote(updated);
    return { ...note, note };
  }

  async deleteNote(projectId: string, noteId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    await this.prisma.projectNote.deleteMany({ where: { id: noteId, projectId } });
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
    const meeting = this.normalizeMeeting(updated);
    return { ...meeting, meeting };
  }

  async deleteMeeting(projectId: string, meetingId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    await this.prisma.projectMeeting.deleteMany({ where: { id: meetingId, projectId } });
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
}
