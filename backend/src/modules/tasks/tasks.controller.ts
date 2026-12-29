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
import { CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  BatchTasksDto,
  CreateManualTimeLogDto,
  CreateTaskAttachmentDto,
  CreateTaskDto,
  CreateTaskNoteDto,
  StartTimerDto,
  UpdateTaskDto,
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
  aiSuggest(@Body() body: { projectId: string; storyId?: string }) {
    return {
      suggestions: [],
      projectId: body.projectId,
      storyId: body.storyId ?? null,
    };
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

  @Get('tasks/:id/attachments')
  listAttachments(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.listAttachments(id, actor);
  }

  @Post('tasks/:id/attachments')
  addAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskAttachmentDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.tasksService.addAttachment(id, dto, actor);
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
