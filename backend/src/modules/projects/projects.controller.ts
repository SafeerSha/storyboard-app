import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  AddProjectMemberDto,
  AddProjectTeamMemberDto,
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
import { ProjectsService } from './projects.service.js';
import { parseCursorPagination } from '../../common/utils/pagination.js';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  list(
    @CurrentActor() actor: AuthActor,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const pagination = parseCursorPagination(limit, cursor);
    return this.projectsService.list(actor, pagination);
  }

  @Post()
  @AllowedActors('freelancer', 'super_admin')
  create(@Body() dto: CreateProjectDto, @CurrentActor() actor: AuthActor) {
    return this.projectsService.create(dto, actor);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.findOne(id, actor);
  }

  @Patch(':id')
  @AllowedActors('freelancer', 'super_admin')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.update(id, dto, actor);
  }

  @Delete(':id')
  @AllowedActors('freelancer', 'super_admin')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.remove(id, actor);
  }

  @Get(':id/assignees')
  getAssignees(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.getAssignees(id, actor);
  }

  @Get(':id/feedback-counts')
  getFeedbackCounts(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.getFeedbackCounts(id, actor);
  }

  @Get(':id/stories/options')
  getStoryOptions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.getStoryOptions(id, actor);
  }

  @Get(':id/remuneration')
  getProjectRemuneration(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.getProjectRemuneration(id, actor);
  }

  @Get(':id/team-members')
  listTeamMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.listTeamMembers(id, actor);
  }

  @Post(':id/team-members')
  @AllowedActors('freelancer', 'super_admin')
  addTeamMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddProjectTeamMemberDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.addTeamMember(id, dto.teamUserId, actor);
  }

  @Delete(':id/team-members')
  @AllowedActors('freelancer', 'super_admin')
  removeTeamMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('teamUserId', ParseUUIDPipe) teamUserId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.removeTeamMember(id, teamUserId, actor);
  }

  @Post(':id/members')
  @AllowedActors('freelancer', 'super_admin')
  addProjectMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddProjectMemberDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.addProjectMember(id, dto.userId, actor);
  }

  @Delete(':id/members')
  @AllowedActors('freelancer', 'super_admin')
  removeProjectMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('userId', ParseUUIDPipe) userId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.removeProjectMember(id, userId, actor);
  }

  @Get(':id/notes')
  listNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.listNotes(id, actor);
  }

  @Post(':id/notes')
  createNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProjectNoteDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.createNote(id, dto, actor);
  }

  @Patch(':id/notes/:noteId')
  updateNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: UpdateProjectNoteDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.updateNote(id, noteId, dto, actor);
  }

  @Delete(':id/notes/:noteId')
  @AllowedActors('freelancer', 'super_admin')
  deleteNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.deleteNote(id, noteId, actor);
  }

  @Post(':id/notes/:noteId/convert/preview')
  convertNotePreview(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: ConvertNotePreviewDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.convertNotePreview(id, noteId, dto, actor);
  }

  @Post(':id/notes/:noteId/convert/commit')
  convertNoteCommit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: ConvertNoteCommitDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.convertNoteCommit(id, noteId, dto, actor);
  }

  @Post(':id/notes/:noteId/images')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadNoteImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @UploadedFile()
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    @Body() body: { name?: string; width?: string; height?: string; originalSize?: string },
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.uploadNoteImage(id, noteId, file, body ?? {}, actor);
  }

  @Delete(':id/notes/:noteId/images')
  deleteNoteImageByQuery(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Query('imageId') imageIdQuery: string | undefined,
    @Body() body: { imageId?: string } | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    const imageId = imageIdQuery || body?.imageId;
    if (!imageId) throw new BadRequestException('Valid Image ID is required');
    return this.projectsService.deleteNoteImage(id, noteId, imageId, actor);
  }

  @Get(':id/notes/:noteId/images/:imageId')
  async getNoteImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentActor() actor: AuthActor,
    @Res() res: Response,
  ) {
    const data = await this.projectsService.getNoteImage(id, noteId, imageId, actor);
    res.setHeader('Content-Type', data.contentType);
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.send(data.body);
  }

  @Delete(':id/notes/:noteId/images/:imageId')
  deleteNoteImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.deleteNoteImage(id, noteId, imageId, actor);
  }

  @Get(':id/meetings')
  listMeetings(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.listMeetings(id, actor);
  }

  @Post(':id/meetings')
  createMeeting(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProjectMeetingDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.createMeeting(id, dto, actor);
  }

  @Patch(':id/meetings/:meetingId')
  updateMeeting(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() dto: UpdateProjectMeetingDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.updateMeeting(id, meetingId, dto, actor);
  }

  @Delete(':id/meetings/:meetingId')
  @AllowedActors('freelancer', 'super_admin')
  deleteMeeting(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.deleteMeeting(id, meetingId, actor);
  }

  @Post(':id/meetings/:meetingId/share')
  shareMeeting(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body() dto: ShareMeetingDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.projectsService.shareMeeting(id, meetingId, dto, actor);
  }
}
