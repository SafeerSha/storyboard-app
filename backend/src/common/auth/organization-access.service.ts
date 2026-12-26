import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthActor } from './auth.types.js';

export type OrgRole = 'owner' | 'admin' | 'member' | 'viewer';

@Injectable()
export class OrganizationAccessService {
  constructor(private readonly prisma: PrismaService) {}

  isSuperAdmin(actor: AuthActor): boolean {
    return actor.actorType === 'super_admin' || actor.role === 'super_admin';
  }

  async assertOrgMember(orgId: string, actor: AuthActor) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: actor.id } },
    });

    if (this.isSuperAdmin(actor)) {
      const activeMembership = membership?.status === 'active' ? membership : null;
      return {
        organization: org,
        membership: activeMembership,
        role: (activeMembership?.role as OrgRole | undefined) ?? null,
        isSuperAdmin: true,
      };
    }

    if (actor.actorType !== 'freelancer') {
      throw new ForbiddenException('Only organization members can access this workspace');
    }

    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException('You do not have access to this organization');
    }

    return {
      organization: org,
      membership,
      role: membership.role as OrgRole,
      isSuperAdmin: false,
    };
  }

  async assertOrgAdmin(orgId: string, actor: AuthActor) {
    const access = await this.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role !== 'owner' && access.role !== 'admin') {
      throw new ForbiddenException('Organization owner or admin access required');
    }
    return access;
  }

  async assertOrgOwner(orgId: string, actor: AuthActor) {
    const access = await this.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role !== 'owner') {
      throw new ForbiddenException('Organization owner access required');
    }
    return access;
  }
}
