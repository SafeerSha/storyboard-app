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
  CorrectEpicNameDto,
  CreateEpicDto,
  CreateEpicFeedbackDto,
  UpdateEpicDto,
  UpdateEpicFeedbackThreadDto,
} from './epics.dto.js';
import { EpicsService } from './epics.service.js';

@Controller('epics')
export class EpicsController {
  constructor(private readonly epicsService: EpicsService) {}

  @Get()
  list(
    @Query('projectId', ParseUUIDPipe) projectId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.list(projectId, actor);
  }

  @Post()
  create(@Body() dto: CreateEpicDto, @CurrentActor() actor: AuthActor) {
    return this.epicsService.create(dto, actor);
  }

  @Post('correct-name')
  correctName(@Body() dto: CorrectEpicNameDto) {
    return this.epicsService.correctName(dto.name, dto.description);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEpicDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.update(id, dto, actor);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.remove(id, actor);
  }

  @Get(':id/feedback')
  listFeedback(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.listFeedback(id, actor);
  }

  @Post(':id/feedback')
  addFeedback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateEpicFeedbackDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.addFeedback(id, dto, actor);
  }

  @Patch(':id/feedback/threads/:threadId')
  updateFeedbackThread(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: UpdateEpicFeedbackThreadDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.updateFeedbackThread(id, threadId, dto, actor);
  }

  @Delete(':id/feedback/messages/:messageId')
  deleteFeedbackMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.epicsService.deleteFeedbackMessage(id, messageId, actor);
  }
}
