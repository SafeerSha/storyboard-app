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
import {
  AllowedActors,
  CurrentActor,
} from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import { ReleasesService } from './releases.service.js';
import {
  CreateReleaseDto,
  ListReleasesQueryDto,
  UpdateReleaseDto,
} from './releases.dto.js';

@Controller()
export class ReleasesController {
  constructor(private readonly releasesService: ReleasesService) {}

  @Get('releases')
  listPublished(
    @CurrentActor() actor: AuthActor,
    @Query() query: ListReleasesQueryDto,
  ) {
    return this.releasesService.listPublished(actor, query.limit ?? 20);
  }

  @Get('releases/latest')
  getLatest(@CurrentActor() actor: AuthActor) {
    return this.releasesService.getLatestPublished(actor);
  }

  @Get('releases/:version')
  getByVersion(
    @CurrentActor() actor: AuthActor,
    @Param('version') version: string,
  ) {
    return this.releasesService.getPublishedByVersion(actor, version);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Get('admin/releases')
  listAllAdmin(@CurrentActor() actor: AuthActor) {
    return this.releasesService.listAllAdmin(actor);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Post('admin/releases')
  create(@CurrentActor() actor: AuthActor, @Body() dto: CreateReleaseDto) {
    return this.releasesService.create(actor, dto);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Patch('admin/releases/:id')
  update(
    @CurrentActor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReleaseDto,
  ) {
    return this.releasesService.update(actor, id, dto);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Post('admin/releases/:id/publish')
  publish(
    @CurrentActor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.releasesService.publish(actor, id);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Post('admin/releases/:id/unpublish')
  unpublish(
    @CurrentActor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.releasesService.unpublish(actor, id);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Delete('admin/releases/:id')
  remove(
    @CurrentActor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.releasesService.remove(actor, id);
  }
}
