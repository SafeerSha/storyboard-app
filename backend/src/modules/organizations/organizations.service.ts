import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  AcceptOrgInviteDto,
  AddOrgMemberDto,
  CreateOrganizationDto,
  CreateOrgInviteDto,
  UpdateMyReqlyIdDto,
  UpdateOrganizationDto,
  UpdateOrgMemberDto,
} from './organizations.dto.js';

const RESERVED_REQLY_IDS = new Set([
  'admin',
  'super-admin',
  'reqly',
  'support',
  'api',
  'system',
  'help',
  'root',
  'login',
  'settings',
  'organizations',
]);

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orgAccess: OrganizationAccessService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private normalizeSlug(input: string): string {
    const cleaned = input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 44);
    return cleaned.length >= 3 ? cleaned : `org-${randomBytes(3).toString('hex')}`;
  }

  private normalizeReqlyId(input: string): string {
    return input.trim().replace(/^@+/, '').toLowerCase();
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async ensureUniqueSlug(base: string): Promise<string> {
    const normalized = this.normalizeSlug(base);
    let candidate = normalized;
    for (let i = 0; i < 10; i++) {
      const existing = await this.prisma.organization.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
      candidate = `${normalized.slice(0, 40)}-${randomBytes(2).toString('hex')}`;
    }
    return `org-${randomBytes(4).toString('hex')}`;
  }

  private async recordAudit(
    action: string,
    actor: AuthActor,
    targetId: string,
    details?: Record<string, unknown>,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          action,
          actorId: actor.id,
          actorType: actor.actorType,
          actorName: actor.name,
          targetType: 'organization',
          targetId,
          details: (details ?? {}) as any,
        },
      })
      .catch(() => undefined);
  }

  async list(actor: AuthActor) {
    if (this.orgAccess.isSuperAdmin(actor)) {
      const orgs = await this.prisma.organization.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          members: {
            where: { userId: actor.id, status: 'active' },
            select: { role: true },
          },
          _count: { select: { members: true, projects: true } },
        },
      });
      return {
        organizations: orgs.map(({ members, _count, ...o }) => ({
          ...o,
          role: members[0]?.role ?? null,
          memberCount: _count.members,
          projectCount: _count.projects,
        })),
      };
    }

    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: actor.id, status: 'active' },
      include: {
        organization: {
          include: {
            _count: { select: { members: true, projects: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      organizations: memberships.map((m) => ({
        ...m.organization,
        role: m.role,
        memberCount: m.organization._count.members,
        projectCount: m.organization._count.projects,
      })),
    };
  }

  async create(dto: CreateOrganizationDto, actor: AuthActor) {
    const slug = dto.slug
      ? await this.ensureUniqueSlug(dto.slug)
      : await this.ensureUniqueSlug(dto.name);

    const org = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          slug,
          logoUrl: dto.logoUrl?.trim() || null,
          status: 'active',
          createdById: actor.id,
        },
      });
      await tx.organizationMember.create({
        data: {
          organizationId: created.id,
          userId: actor.id,
          role: 'owner',
          status: 'active',
        },
      });
      return created;
    });

    await this.recordAudit('org.created', actor, org.id, { slug: org.slug });
    return { ...org, role: 'owner' };
  }

  async findOne(orgId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    const counts = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { _count: { select: { members: true, projects: true } } },
    });
    return {
      ...access.organization,
      role: access.role,
      memberCount: counts?._count.members ?? 0,
      projectCount: counts?._count.projects ?? 0,
    };
  }

  async update(orgId: string, dto: UpdateOrganizationDto, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgAdmin(orgId, actor);
    if (dto.status !== undefined && !access.isSuperAdmin && access.role !== 'owner') {
      throw new ForbiddenException('Only organization owner or super admin can change status');
    }

    if (dto.slug) {
      const existing = await this.prisma.organization.findFirst({
        where: { slug: dto.slug, id: { not: orgId } },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Organization slug is already taken');
    }

    const updated = await this.prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });

    await this.recordAudit('org.updated', actor, orgId);
    return updated;
  }

  async remove(orgId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgOwner(orgId, actor);

    const projectCount = await this.prisma.project.count({
      where: { organizationId: orgId },
    });
    if (projectCount > 0) {
      throw new BadRequestException(
        `Cannot delete this organization while it has ${projectCount} linked project${projectCount === 1 ? '' : 's'}. Move or remove those projects first.`,
      );
    }

    await this.prisma.organization.delete({ where: { id: orgId } });
    await this.recordAudit('org.deleted', actor, orgId, {
      slug: access.organization.slug,
      name: access.organization.name,
    });
    return { deleted: true };
  }

  async updateMyReqlyId(dto: UpdateMyReqlyIdDto, actor: AuthActor) {
    const normalized = this.normalizeReqlyId(dto.reqlyId);
    if (RESERVED_REQLY_IDS.has(normalized)) {
      throw new BadRequestException('This REQly ID is reserved.');
    }

    const existing = await this.prisma.freelancerProfile.findFirst({
      where: { reqlyId: normalized, id: { not: actor.id } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('This REQly ID is already taken.');
    }

    const updated = await this.prisma.freelancerProfile.update({
      where: { id: actor.id },
      data: { reqlyId: normalized },
      select: { id: true, reqlyId: true, name: true },
    });
    return updated;
  }

  /**
   * Lookup active REQly users by exact email or partial @reqlyId (min 2 chars, capped at 8).
   * Never exposes a user's email address in lookup results.
   */
  async lookupMember(orgId: string, rawQuery: string, actor: AuthActor) {
    await this.orgAccess.assertOrgAdmin(orgId, actor);
    const q = rawQuery.trim();
    if (!q) {
      return { found: false, user: null, users: [] };
    }

    const isEmail = q.includes('@') && !q.startsWith('@');

    if (isEmail) {
      const profile = await this.prisma.freelancerProfile.findUnique({
        where: { email: q.toLowerCase() },
        select: { id: true, reqlyId: true, name: true, status: true },
      });

      if (!profile || profile.status !== 'active') {
        return { found: false, user: null, users: [] };
      }

      const membership = await this.prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: orgId, userId: profile.id } },
        select: { id: true, role: true, status: true },
      });

      const user = {
        id: profile.id,
        reqlyId: profile.reqlyId,
        name: profile.name || profile.reqlyId || 'REQly User',
        alreadyMember: Boolean(membership && membership.status === 'active'),
        currentRole: membership?.status === 'active' ? membership.role : null,
      };

      return { found: true, user, users: [user] };
    }

    const needle = this.normalizeReqlyId(q);
    if (needle.length < 2) {
      return { found: false, user: null, users: [] };
    }

    const profiles = await this.prisma.freelancerProfile.findMany({
      where: {
        status: 'active',
        reqlyId: { contains: needle, mode: 'insensitive' },
      },
      select: { id: true, reqlyId: true, name: true },
      orderBy: { reqlyId: 'asc' },
      take: 8,
    });

    if (profiles.length === 0) {
      return { found: false, user: null, users: [] };
    }

    const memberships = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: orgId,
        userId: { in: profiles.map((p) => p.id) },
      },
      select: { userId: true, role: true, status: true },
    });
    const membershipByUserId = new Map(memberships.map((m) => [m.userId, m]));

    const users = profiles
      .map((profile) => {
        const m = membershipByUserId.get(profile.id);
        return {
          id: profile.id,
          reqlyId: profile.reqlyId,
          name: profile.name || profile.reqlyId || 'REQly User',
          alreadyMember: Boolean(m && m.status === 'active'),
          currentRole: m?.status === 'active' ? m.role : null,
        };
      })
      .sort((a, b) => {
        const aExact = a.reqlyId?.toLowerCase() === needle ? 0 : 1;
        const bExact = b.reqlyId?.toLowerCase() === needle ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return (a.reqlyId ?? '').localeCompare(b.reqlyId ?? '');
      });

    return {
      found: true,
      user: users[0],
      users,
    };
  }

  async addMember(orgId: string, dto: AddOrgMemberDto, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgAdmin(orgId, actor);
    const role = dto.role ?? 'member';

    if (role === 'admin' && !access.isSuperAdmin && access.role !== 'owner') {
      throw new ForbiddenException('Only organization owner or super admin can add admins');
    }

    const rawUserId = dto.userId?.trim() || '';
    const rawEmail = dto.email?.trim().toLowerCase() || '';
    const rawReqlyId = dto.reqlyId ? this.normalizeReqlyId(dto.reqlyId) : '';

    if (!rawUserId && !rawEmail && !rawReqlyId) {
      throw new BadRequestException('Please specify a userId, @reqlyId, or email.');
    }

    const targetUser = rawUserId
      ? await this.prisma.freelancerProfile.findUnique({
          where: { id: rawUserId },
          select: { id: true, reqlyId: true, name: true, status: true },
        })
      : rawEmail
        ? await this.prisma.freelancerProfile.findUnique({
            where: { email: rawEmail },
            select: { id: true, reqlyId: true, name: true, status: true },
          })
        : await this.prisma.freelancerProfile.findUnique({
            where: { reqlyId: rawReqlyId },
            select: { id: true, reqlyId: true, name: true, status: true },
          });

    if (!targetUser || targetUser.status !== 'active') {
      throw new NotFoundException('No active REQly user found with that ID or email.');
    }

    const existing = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId: orgId, userId: targetUser.id },
      },
      select: { id: true, status: true },
    });

    if (existing?.status === 'active') {
      throw new ConflictException('User is already an active member of this organization.');
    }

    const membership = await this.prisma.organizationMember.upsert({
      where: {
        organizationId_userId: { organizationId: orgId, userId: targetUser.id },
      },
      create: {
        organizationId: orgId,
        userId: targetUser.id,
        role,
        status: 'active',
      },
      update: {
        role,
        status: 'active',
      },
    });

    if (this.realtime) {
      await this.realtime.notifyUser({
        userId: targetUser.id,
        title: `Added to ${access.organization.name}`,
        message: `${actor.name} added you to ${access.organization.name} as ${role}.`,
        type: 'organization_member_added',
        link: '/organizations',
      });
    } else {
      await this.prisma.notification
        .create({
          data: {
            userId: targetUser.id,
            title: `Added to ${access.organization.name}`,
            message: `${actor.name} added you to ${access.organization.name} as ${role}.`,
            type: 'organization_member_added',
            linkUrl: '/organizations',
          },
        })
        .catch(() => undefined);
    }

    await this.recordAudit('org.member_added', actor, orgId, {
      memberId: membership.id,
      userId: targetUser.id,
      role,
    });

    return {
      added: true,
      member: {
        id: membership.id,
        userId: membership.userId,
        role: membership.role,
        status: membership.status,
        createdAt: membership.createdAt,
        user: {
          id: targetUser.id,
          reqlyId: targetUser.reqlyId,
          name: targetUser.name || targetUser.reqlyId || 'Member',
        },
      },
    };
  }

  async leaveOrganization(orgId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);

    if (access.role === 'owner') {
      throw new ForbiddenException('Organization owners cannot leave the organization.');
    }

    if (!access.membership) {
      throw new BadRequestException('You are not a member of this organization.');
    }

    await this.prisma.organizationMember.delete({
      where: { id: access.membership.id },
    });

    await this.recordAudit('org.member_left', actor, orgId, {
      memberId: access.membership.id,
    });

    return { left: true };
  }

  async listMembers(orgId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: {
        user: {
          select: {
            id: true,
            reqlyId: true,
            name: true,
            email: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const isAdmin = access.isSuperAdmin || access.role === 'owner' || access.role === 'admin';
    const pendingInvites = isAdmin
      ? await this.prisma.organizationInvite.findMany({
          where: {
            organizationId: orgId,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            email: true,
            reqlyId: true,
            role: true,
            expiresAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    return {
      members: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        status: m.status,
        createdAt: m.createdAt,
        user: {
          id: m.user.id,
          reqlyId: m.user.reqlyId,
          name: m.user.name || m.user.reqlyId || 'Member',
          ...(isAdmin ? { email: m.user.email } : {}),
        },
      })),
      pendingInvites,
    };
  }

  async createInvite(orgId: string, dto: CreateOrgInviteDto, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgAdmin(orgId, actor);
    const role = dto.role ?? 'member';

    if (role === 'admin' && !access.isSuperAdmin && access.role !== 'owner') {
      throw new ForbiddenException('Only organization owner or super admin can invite admins');
    }

    const rawEmail = dto.email?.trim().toLowerCase() || '';
    const rawReqlyId = dto.reqlyId ? this.normalizeReqlyId(dto.reqlyId) : '';
    if (!rawEmail && !rawReqlyId) {
      throw new BadRequestException('Either email or reqlyId is required.');
    }

    let resolvedEmail = rawEmail;
    let resolvedReqlyId: string | null = rawReqlyId || null;

    if (!resolvedEmail && rawReqlyId) {
      const targetUser = await this.prisma.freelancerProfile.findUnique({
        where: { reqlyId: rawReqlyId },
        select: { id: true, email: true, reqlyId: true, status: true },
      });
      if (!targetUser || targetUser.status !== 'active') {
        throw new NotFoundException('No active REQly user found with that REQly ID.');
      }
      resolvedEmail = targetUser.email.toLowerCase();
      resolvedReqlyId = targetUser.reqlyId;
    }

    const existingUser = await this.prisma.freelancerProfile.findUnique({
      where: { email: resolvedEmail },
      select: { id: true, reqlyId: true },
    });

    if (existingUser) {
      const alreadyMember = await this.prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId: orgId, userId: existingUser.id },
        },
        select: { status: true },
      });
      if (alreadyMember?.status === 'active') {
        throw new ConflictException('User is already an active member of this organization.');
      }
      if (!resolvedReqlyId) resolvedReqlyId = existingUser.reqlyId;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const invite = await this.prisma.organizationInvite.create({
      data: {
        organizationId: orgId,
        email: resolvedEmail,
        reqlyId: resolvedReqlyId,
        role,
        tokenHash,
        invitedById: actor.id,
        expiresAt,
      },
      select: {
        id: true,
        organizationId: true,
        role: true,
        reqlyId: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    if (existingUser) {
      await this.prisma.notification
        .create({
          data: {
            userId: existingUser.id,
            title: `Invited to ${access.organization.name}`,
            message: `${actor.name} invited you to join ${access.organization.name} as ${role}.`,
            type: 'organization_invite',
            link: `/organizations/invite?token=${rawToken}`,
          },
        })
        .catch(() => undefined);
    }

    await this.recordAudit('org.member_invited', actor, orgId, {
      inviteId: invite.id,
      role,
    });

    // Generic message avoids account enumeration while returning invite metadata
    return {
      ok: true,
      message: 'Invitation created successfully.',
      invite,
    };
  }

  async revokeInvite(orgId: string, inviteId: string, actor: AuthActor) {
    await this.orgAccess.assertOrgAdmin(orgId, actor);
    const updated = await this.prisma.organizationInvite.updateMany({
      where: {
        id: inviteId,
        organizationId: orgId,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Pending invite not found');
    }
    await this.recordAudit('org.invite_revoked', actor, orgId, { inviteId });
    return { revoked: true };
  }

  async acceptInvite(dto: AcceptOrgInviteDto, actor: AuthActor) {
    if (actor.actorType !== 'freelancer' && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only freelancer accounts can accept organization invites');
    }

    const tokenHash = this.hashToken(dto.token.trim());
    const invite = await this.prisma.organizationInvite.findUnique({
      where: { tokenHash },
      include: { organization: { select: { id: true, name: true, slug: true, status: true } } },
    });

    if (
      !invite ||
      invite.acceptedAt ||
      invite.revokedAt ||
      invite.expiresAt <= new Date() ||
      invite.organization.status !== 'active'
    ) {
      throw new BadRequestException('Invalid or expired invitation token.');
    }

    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { id: actor.id },
      select: { id: true, email: true },
    });
    if (!profile || profile.email.toLowerCase() !== invite.email.toLowerCase()) {
      throw new ForbiddenException('This invitation was sent to a different email address.');
    }

    const membership = await this.prisma.$transaction(async (tx) => {
      const m = await tx.organizationMember.upsert({
        where: {
          organizationId_userId: {
            organizationId: invite.organizationId,
            userId: actor.id,
          },
        },
        create: {
          organizationId: invite.organizationId,
          userId: actor.id,
          role: invite.role,
          status: 'active',
        },
        update: {
          role: invite.role,
          status: 'active',
        },
      });
      await tx.organizationInvite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });
      return m;
    });

    await this.recordAudit('org.member_joined', actor, invite.organizationId, {
      memberId: membership.id,
      role: membership.role,
    });

    return {
      joined: true,
      organization: invite.organization,
      role: membership.role,
    };
  }

  private async assertNotLastOwner(orgId: string, targetMemberId: string) {
    const activeOwners = await this.prisma.organizationMember.count({
      where: {
        organizationId: orgId,
        role: 'owner',
        status: 'active',
        id: { not: targetMemberId },
      },
    });
    if (activeOwners === 0) {
      throw new BadRequestException('Cannot remove or demote the last active owner of the organization.');
    }
  }

  async updateMember(
    orgId: string,
    memberId: string,
    dto: UpdateOrgMemberDto,
    actor: AuthActor,
  ) {
    const access = await this.orgAccess.assertOrgAdmin(orgId, actor);
    const target = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: orgId },
    });
    if (!target) throw new NotFoundException('Organization member not found');

    if (
      (target.role === 'owner' || target.role === 'admin' || dto.role === 'owner' || dto.role === 'admin') &&
      !access.isSuperAdmin &&
      access.role !== 'owner'
    ) {
      throw new ForbiddenException('Only organization owner or super admin can manage owner/admin roles');
    }

    const demotingOrDisablingOwner =
      target.role === 'owner' &&
      ((dto.role !== undefined && dto.role !== 'owner') ||
        (dto.status !== undefined && dto.status !== 'active'));

    if (demotingOrDisablingOwner) {
      await this.assertNotLastOwner(orgId, target.id);
    }

    const updated = await this.prisma.organizationMember.update({
      where: { id: memberId },
      data: {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });

    await this.recordAudit('org.member_role_changed', actor, orgId, {
      memberId,
      role: updated.role,
      status: updated.status,
    });
    return updated;
  }

  async removeMember(orgId: string, memberId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgAdmin(orgId, actor);
    const target = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: orgId },
    });
    if (!target) throw new NotFoundException('Organization member not found');

    if (
      (target.role === 'owner' || target.role === 'admin') &&
      !access.isSuperAdmin &&
      access.role !== 'owner'
    ) {
      throw new ForbiddenException('Only organization owner or super admin can remove owners/admins');
    }

    if (target.role === 'owner' && target.status === 'active') {
      await this.assertNotLastOwner(orgId, target.id);
    }

    const orgProjects = await this.prisma.project.findMany({
      where: { organizationId: orgId },
      select: { id: true, ownerId: true },
    });
    const orgProjectIds = orgProjects.map((p) => p.id);
    const nonOwnedProjectIds = orgProjects
      .filter((p) => p.ownerId !== target.userId)
      .map((p) => p.id);

    const removedProfile = await this.prisma.freelancerProfile.findUnique({
      where: { id: target.userId },
      select: { email: true, reqlyId: true },
    });

    const syncedTeamUsers = removedProfile
      ? await this.prisma.teamUser.findMany({
          where: {
            OR: [
              ...(removedProfile.email
                ? [{ email: { equals: removedProfile.email, mode: 'insensitive' as const } }]
                : []),
              ...(removedProfile.reqlyId ? [{ username: removedProfile.reqlyId }] : []),
            ],
          },
          select: { id: true },
        })
      : [];
    const removedAssigneeIds = new Set<string>([
      target.userId,
      ...syncedTeamUsers.map((t) => t.id),
    ]);

    await this.prisma.$transaction(async (tx) => {
      // Remove organization membership (audit logs & historical tracking are preserved)
      await tx.organizationMember.delete({ where: { id: memberId } });

      // Remove from non-owned projects in this organization
      if (nonOwnedProjectIds.length > 0) {
        await tx.projectMember.deleteMany({
          where: { projectId: { in: nonOwnedProjectIds }, userId: target.userId },
        });
      }

      // Unassign from stories in this organization's projects
      if (orgProjectIds.length > 0 && syncedTeamUsers.length > 0) {
        await tx.storyReviewer.deleteMany({
          where: {
            teamUserId: { in: syncedTeamUsers.map((t) => t.id) },
            story: { projectId: { in: orgProjectIds } },
          },
        });
      }

      // Unassign from tasks in this organization's projects (keep task records & audit history)
      if (orgProjectIds.length > 0) {
        const tasks = await tx.task.findMany({
          where: { projectId: { in: orgProjectIds } },
          select: { id: true, assigneeId: true, assignees: true },
        });
        for (const task of tasks) {
          const currentAssignees = Array.isArray(task.assignees)
            ? (task.assignees as Array<Record<string, unknown>>)
            : [];
          const filteredAssignees = currentAssignees.filter(
            (a) => !removedAssigneeIds.has(String(a?.id ?? '')),
          );
          const primaryRemoved = Boolean(task.assigneeId && removedAssigneeIds.has(task.assigneeId));
          if (primaryRemoved || filteredAssignees.length !== currentAssignees.length) {
            const nextPrimary = primaryRemoved ? filteredAssignees[0] : undefined;
            await tx.task.update({
              where: { id: task.id },
              data: {
                assignees: filteredAssignees as any,
                ...(primaryRemoved
                  ? {
                      assigneeId: nextPrimary?.id ? String(nextPrimary.id) : null,
                      assigneeType: nextPrimary?.type ? String(nextPrimary.type) : null,
                      assigneeName: nextPrimary?.name ? String(nextPrimary.name) : null,
                      assigneeEmail: nextPrimary?.email ? String(nextPrimary.email) : null,
                    }
                  : {}),
              },
            });
          }
        }
      }
    });

    await this.recordAudit('org.member_removed', actor, orgId, {
      memberId,
      removedUserId: target.userId,
      cleanedProjects: nonOwnedProjectIds.length,
    });

    for (const pid of orgProjectIds) {
      this.realtime?.emitToProject(pid, 'project:members_updated', { projectId: pid });
    }
    this.realtime?.emitToUser(target.userId, 'project:list_updated', {
      organizationId: orgId,
      action: 'removed',
    });

    return { removed: true };
  }
}
