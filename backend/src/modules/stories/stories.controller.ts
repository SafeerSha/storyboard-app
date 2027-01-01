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
import { CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  buildAsciiDownloadFilename,
  MAX_ATTACHMENT_BYTES,
  type UploadedAttachmentFile,
} from '../../common/utils/attachments.js';
import {
  AddFeedbackMessageDto,
  AssignStoryReviewerDto,
  CreateStoryAttachmentDto,
  CreateStoryDto,
  CreateStoryFeedbackDto,
  UpdateFeedbackThreadDto,
  UpdateStoryDto,
} from './stories.dto.js';
import { StoriesService } from './stories.service.js';
import { parseCursorPagination } from '../../common/utils/pagination.js';

@Controller()
export class StoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Get('stories')
  list(
    @Query('projectId', ParseUUIDPipe) projectId: string,
    @Query('epicId') epicId: string | undefined,
    @Query('limit') limit: string | undefined,
    @Query('cursor') cursor: string | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    const pagination = parseCursorPagination(limit, cursor);
    return this.storiesService.list(projectId, actor, epicId, pagination);
  }

  @Post('stories')
  create(@Body() dto: CreateStoryDto, @CurrentActor() actor: AuthActor) {
    return this.storiesService.create(dto, actor);
  }

  @Get('stories/:id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.findOne(id, actor);
  }

  @Patch('stories/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoryDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.update(id, dto, actor);
  }

  @Delete('stories/:id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.remove(id, actor);
  }

  @Get('stories/:id/feedback')
  listFeedback(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.listFeedback(id, actor);
  }

  @Post('stories/:id/feedback')
  addFeedback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateStoryFeedbackDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.addFeedback(id, dto, actor);
  }

  @Delete('stories/:id/feedback/messages/:messageId')
  deleteFeedbackMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.deleteFeedbackMessage(id, messageId, actor);
  }

  @Get('stories/:id/attachments')
  listAttachments(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.listAttachments(id, actor);
  }

  @Get('stories/:id/history')
  getHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.getHistory(id, actor);
  }

  @Post('stories/:id/attachments')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_ATTACHMENT_BYTES } }),
  )
  addAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateStoryAttachmentDto,
    @UploadedFile() file: UploadedAttachmentFile | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.addAttachment(id, dto, actor, file);
  }

  @Get('stories/:id/attachments/:attachmentId/download')
  async downloadAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentActor() actor: AuthActor,
    @Res() res: Response,
  ) {
    const data = await this.storiesService.downloadAttachment(id, attachmentId, actor);
    const asciiSafeName = buildAsciiDownloadFilename(data.fileName);
    res.setHeader('Content-Type', data.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${asciiSafeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(data.body);
  }

  @Delete('stories/:id/attachments/:attachmentId')
  removeAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.removeAttachment(id, attachmentId, actor);
  }

  @Get('stories/:id/reviewers')
  listReviewers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.listReviewers(id, actor);
  }

  @Post('stories/:id/reviewers')
  assignReviewer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignStoryReviewerDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.assignReviewer(id, dto.teamUserId, actor);
  }

  @Delete('stories/:id/reviewers')
  removeReviewer(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('teamUserId', ParseUUIDPipe) teamUserId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.removeReviewer(id, teamUserId, actor);
  }

  @Get('feedback/:threadId')
  getFeedbackThread(
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.getFeedbackThread(threadId, actor);
  }

  @Patch('feedback/:threadId')
  updateFeedbackThread(
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: UpdateFeedbackThreadDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.updateFeedbackThread(threadId, dto, actor);
  }

  @Post('feedback/:threadId/messages')
  addFeedbackMessage(
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: AddFeedbackMessageDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.storiesService.addFeedbackMessage(threadId, dto, actor);
  }
}
