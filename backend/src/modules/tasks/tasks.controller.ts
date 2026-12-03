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
  CreateTaskAttachmentDto,
  CreateTaskDto,
  CreateTaskNoteDto,
  UpdateTaskDto,
} from './tasks.dto.js';
import { TasksService } from './tasks.service.js';

@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get('tasks')
  list(@CurrentActor() actor: AuthActor, @Query('projectId') projectId?: string) {
    return this.tasksService.list(actor, projectId);
  }

  @Post('tasks')
  create(@Body() dto: CreateTaskDto, @CurrentActor() actor: AuthActor) {
    return this.tasksService.create(dto, actor);
  }

  @Post('tasks/batch')
  batch(@Body() dto: BatchTasksDto, @CurrentActor() actor: AuthActor) {
    return this.tasksService.batchUpdate(dto, actor);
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

  @Get('meetings')
  listAllMeetings(@CurrentActor() actor: AuthActor) {
    return this.tasksService.listAllMeetings(actor);
  }
}
