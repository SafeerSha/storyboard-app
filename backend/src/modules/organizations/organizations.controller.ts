import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  AcceptOrgInviteDto,
  AddOrgMemberDto,
  CreateOrganizationDto,
  CreateOrgInviteDto,
  UpdateMyReqlyIdDto,
  UpdateOrganizationDto,
  UpdateOrgMemberDto,
} from './organizations.dto.js';
import { OrganizationsService } from './organizations.service.js';

@Controller('organizations')
@AllowedActors('freelancer', 'super_admin')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  list(@CurrentActor() actor: AuthActor) {
    return this.organizationsService.list(actor);
  }

  @Post()
  create(@Body() dto: CreateOrganizationDto, @CurrentActor() actor: AuthActor) {
    return this.organizationsService.create(dto, actor);
  }

  @Patch('me/reqly-id')
  updateMyReqlyId(@Body() dto: UpdateMyReqlyIdDto, @CurrentActor() actor: AuthActor) {
    return this.organizationsService.updateMyReqlyId(dto, actor);
  }

  @Post('invites/accept')
  acceptInvite(@Body() dto: AcceptOrgInviteDto, @CurrentActor() actor: AuthActor) {
    return this.organizationsService.acceptInvite(dto, actor);
  }

  @Get(':orgId')
  findOne(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.findOne(orgId, actor);
  }

  @Patch(':orgId')
  update(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: UpdateOrganizationDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.update(orgId, dto, actor);
  }

  @Delete(':orgId')
  remove(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.remove(orgId, actor);
  }

  @Get(':orgId/members')
  listMembers(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.listMembers(orgId, actor);
  }

  @Get(':orgId/member-lookup')
  lookupMember(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Query('q') q: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.lookupMember(orgId, q ?? '', actor);
  }

  @Post(':orgId/members')
  addMember(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: AddOrgMemberDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.addMember(orgId, dto, actor);
  }

  @Post(':orgId/leave')
  leave(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.leaveOrganization(orgId, actor);
  }

  @Post(':orgId/invites')
  createInvite(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: CreateOrgInviteDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.createInvite(orgId, dto, actor);
  }

  @Delete(':orgId/invites/:inviteId')
  revokeInvite(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.revokeInvite(orgId, inviteId, actor);
  }

  @Patch(':orgId/members/:memberId')
  updateMember(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: UpdateOrgMemberDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.updateMember(orgId, memberId, dto, actor);
  }

  @Delete(':orgId/members/:memberId')
  removeMember(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.organizationsService.removeMember(orgId, memberId, actor);
  }
}
