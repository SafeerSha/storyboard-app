import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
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
  ) {}

  async list(actor: AuthActor) {
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';

    let projects;
    if (isSuperAdmin) {
      projects = await this.prisma.project.findMany({
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    } else if (actor.actorType === 'team_user') {
      projects = await this.prisma.project.findMany({
        where: { projectTeamMembers: { some: { teamUserId: actor.id } } },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    } else if (actor.actorType === 'client' && actor.projectId) {
      projects = await this.prisma.project.findMany({
        where: { id: actor.projectId },
      });
    } else {
      projects = await this.prisma.project.findMany({
        where: { ownerId: actor.id },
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
    return this.prisma.project.create({
      data: {
        ownerId,
        name: dto.name,
        description: dto.description ?? null,
        status: dto.status ?? 'active',
      },
    });
  }

  async findOne(id: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(id, actor);
    return this.prisma.project.findUnique({
      where: { id },
      include: {
        epics: { orderBy: { sortOrder: 'asc' } },
        clients: { select: { id: true, name: true, email: true, loginId: true, status: true } },
      },
    });
  }

  async update(id: string, dto: UpdateProjectDto, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(id, actor);
    const isSuperAdmin =
      actor.actorType === 'super_admin' || actor.role === 'super_admin';
    return this.prisma.project.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        status: dto.status,
        ...(isSuperAdmin && dto.owner_id ? { ownerId: dto.owner_id } : {}),
      },
    });
  }

  async remove(id: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(id, actor);
    await this.prisma.project.delete({ where: { id } });
    return { deleted: true };
  }

  async getAssignees(projectId: string, actor: AuthActor) {
    const project = await this.projectAccess.assertProjectAccess(projectId, actor);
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
      owner,
      teamMembers: teamMembers.map((m) => m.teamUser),
      clients,
    };
  }

  async getFeedbackCounts(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const [openStoryThreads, openEpicThreads] = await Promise.all([
      this.prisma.storyFeedbackThread.count({
        where: { status: 'open', story: { projectId } },
      }),
      this.prisma.epicFeedbackThread.count({
        where: { status: 'open', epic: { projectId } },
      }),
    ]);
    return { openStoryThreads, openEpicThreads, total: openStoryThreads + openEpicThreads };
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
    return this.prisma.projectTeamMember.findMany({
      where: { projectId },
      include: {
        teamUser: {
          select: { id: true, name: true, username: true, email: true, role: true, status: true },
        },
      },
    });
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

  async listNotes(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.projectNote.findMany({
      where: {
        projectId,
        ...(actor.actorType === 'client' ? { isClientVisible: true } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createNote(projectId: string, dto: CreateProjectNoteDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.projectNote.create({
      data: {
        projectId,
        epicId: dto.epicId ?? null,
        title: dto.title ?? 'Untitled Note',
        content: dto.content ?? '',
        tags: dto.tags ?? [],
        isClientVisible: dto.isClientVisible ?? false,
        createdById: actor.id,
        createdByName: actor.name,
      },
    });
  }

  async updateNote(projectId: string, noteId: string, dto: UpdateProjectNoteDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    const existing = await this.prisma.projectNote.findFirst({
      where: { id: noteId, projectId },
    });
    if (!existing) throw new NotFoundException('Note not found');

    return this.prisma.projectNote.update({
      where: { id: noteId },
      data: {
        title: dto.title,
        content: dto.content,
        tags: dto.tags,
        status: dto.status,
        isClientVisible: dto.isClientVisible,
      },
    });
  }

  async deleteNote(projectId: string, noteId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectOwnerOrAdmin(projectId, actor);
    await this.prisma.projectNote.deleteMany({ where: { id: noteId, projectId } });
    return { deleted: true };
  }

  async listMeetings(projectId: string, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.projectMeeting.findMany({
      where: { projectId },
      orderBy: { startAt: 'asc' },
    });
  }

  async createMeeting(projectId: string, dto: CreateProjectMeetingDto, actor: AuthActor) {
    await this.projectAccess.assertProjectAccess(projectId, actor);
    return this.prisma.projectMeeting.create({
      data: {
        projectId,
        title: dto.title,
        agenda: dto.agenda,
        meetingType: dto.meetingType,
        platform: dto.platform,
        meetingUrl: dto.meetingUrl ?? null,
        startAt: new Date(dto.startAt),
        endAt: new Date(dto.endAt),
        timezone: dto.timezone ?? 'UTC',
        invitationMessage: dto.invitationMessage ?? null,
        internalNote: dto.internalNote ?? null,
        createdById: actor.id,
        createdByName: actor.name,
        createdByType: actor.actorType,
      },
    });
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

    return this.prisma.projectMeeting.update({
      where: { id: meetingId },
      data: {
        title: dto.title,
        agenda: dto.agenda,
        meetingType: dto.meetingType,
        platform: dto.platform,
        meetingUrl: dto.meetingUrl,
        startAt: dto.startAt ? new Date(dto.startAt) : undefined,
        endAt: dto.endAt ? new Date(dto.endAt) : undefined,
        status: dto.status,
        cancellationReason: dto.cancellationReason,
        internalNote: dto.internalNote,
        updatedById: actor.id,
        updatedByName: actor.name,
      },
    });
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
