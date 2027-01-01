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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  buildAsciiDownloadFilename,
  MAX_ATTACHMENT_BYTES,
  type UploadedAttachmentFile,
} from '../../common/utils/attachments.js';
import { CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  BatchTasksDto,
  CreateManualTimeLogDto,
  CreateTaskAttachmentDto,
  CreateTaskDto,
  CreateTaskNoteDto,
  StartTimerDto,
  TaskAiSuggestDto,
  UpdateTaskDto,
  UpdateTaskNoteDto,
} from './tasks.dto.js';
import { TasksService } from './tasks.service.js';
import { parseCursorPagination } from '../../common/utils/pagination.js';

@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get('tasks')
  list(
    @CurrentActor() actor: AuthActor,
    @Query('projectId') projectId?: string,
    @Query('storyId') storyId?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const pagination = parseCursorPagination(limit, cursor);
    return this.tasksService.list(actor, projectId, storyId, pagination);
  }

  @Post('tasks')
  create(@Body() dto: CreateTaskDto, @CurrentActor() actor: AuthActor) {
    return this.tasksService.create(dto, actor);
  }

  @Post('tasks/batch')
  batch(@Body() dto: BatchTasksDto, @CurrentActor() actor: AuthActor) {
    return this.tasksService.batchUpdate(dto, actor);
  }

  @Get('tasks/timer/active')
  getActiveTimer(@CurrentActor() actor: AuthActor) {
    return this.tasksService.getActiveTimer(actor);
  }

  @Post('tasks/ai-suggest')
  aiSuggest(
    @Body() dto: TaskAiSuggestDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.aiSuggest(dto, actor);
  }

  @Get('tasks/:id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.findOne(id, actor);
  }

  @Patch('tasks/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.update(id, dto, actor);
  }

  @Delete('tasks/:id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.remove(id, actor);
  }

  @Get('tasks/:id/notes')
  listNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.listNotes(id, actor);
  }

  @Post('tasks/:id/notes')
  addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskNoteDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.addNote(id, dto, actor);
  }

  @Patch('tasks/:id/notes/:noteId')
  updateNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: UpdateTaskNoteDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.updateNote(id, noteId, dto, actor);
  }

  @Get('tasks/:id/attachments')
  listAttachments(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.listAttachments(id, actor);
  }

  @Get('tasks/:id/history')
  getHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.getHistory(id, actor);
  }

  @Post('tasks/:id/attachments')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_ATTACHMENT_BYTES } }),
  )
  addAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskAttachmentDto,
    @UploadedFile() file: UploadedAttachmentFile | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.addAttachment(id, dto, actor, file);
  }

  @Get('tasks/:id/attachments/:attachmentId/download')
  async downloadAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentActor() actor: AuthActor,
    @Res() res: Response,
  ) {
    const data = await this.tasksService.downloadAttachment(id, attachmentId, actor);
    const asciiSafeName = buildAsciiDownloadFilename(data.fileName);
    res.setHeader('Content-Type', data.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${asciiSafeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(data.body);
  }

  @Delete('tasks/:id/attachments/:attachmentId')
  removeAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.removeAttachment(id, attachmentId, actor);
  }

  @Get('tasks/:id/time-logs')
  listTimeLogs(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.listTimeLogs(id, actor);
  }

  @Post('tasks/:id/timer/start')
  startTimer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartTimerDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.startTimer(id, dto, actor);
  }

  @Post('tasks/:id/timer/stop')
  stopTimer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.stopTimer(id, actor);
  }

  @Post('tasks/:id/time-logs')
  addManualTimeLog(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateManualTimeLogDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.addManualTimeLog(id, dto, actor);
  }

  @Delete('tasks/:id/time-logs/:logId')
  removeTimeLog(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('logId', ParseUUIDPipe) logId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.removeTimeLog(id, logId, actor);
  }

  @Get('meetings')
  listAllMeetings(@CurrentActor() actor: AuthActor) {
    return this.tasksService.listAllMeetings(actor);
  }
}
