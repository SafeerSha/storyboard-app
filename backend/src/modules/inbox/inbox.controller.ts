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
  AddInboxMemberDto,
  CreateAiThreadDto,
  CreateAiThreadMessageDto,
  CreateConversationDto,
  CreateInboxInsightDto,
  CreateInboxItemDto,
  CreateInboxLinkDto,
  CreateInboxMessageDto,
  UpdateInboxInsightDto,
  UpdateInboxItemDto,
} from './inbox.dto.js';
import { InboxService } from './inbox.service.js';

@Controller('inbox')
@AllowedActors('freelancer', 'super_admin', 'team_user')
export class InboxController {
  constructor(private readonly inboxService: InboxService) {}

  @Get()
  list(@CurrentActor() actor: AuthActor) {
    return this.inboxService.list(actor);
  }

  @Post()
  create(@Body() dto: CreateInboxItemDto, @CurrentActor() actor: AuthActor) {
    return this.inboxService.create(dto, actor);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.findOne(id, actor);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInboxItemDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.update(id, dto, actor);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.remove(id, actor);
  }

  @Post(':id/convert')
  convert(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.convertToProject(id, actor);
  }

  @Get(':id/links')
  listLinks(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listLinks(id, actor);
  }

  @Post(':id/links')
  addLink(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateInboxLinkDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.addLink(id, dto, actor);
  }

  @Delete(':id/links/:linkId')
  removeLink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.removeLink(id, linkId, actor);
  }

  @Get(':id/members')
  listMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listMembers(id, actor);
  }

  @Post(':id/members')
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddInboxMemberDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.addMember(id, dto, actor);
  }

  @Delete(':id/members/:memberId')
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.removeMember(id, memberId, actor);
  }

  @Get(':id/conversations')
  listConversations(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listConversations(id, actor);
  }

  @Post(':id/conversations')
  createConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateConversationDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.createConversation(id, dto, actor);
  }

  @Get(':id/conversations/:convId/messages')
  listMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('convId', ParseUUIDPipe) convId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listMessages(id, convId, actor);
  }

  @Post(':id/conversations/:convId/messages')
  addMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('convId', ParseUUIDPipe) convId: string,
    @Body() dto: CreateInboxMessageDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.addMessage(id, convId, dto, actor);
  }

  @Get(':id/insights')
  listInsights(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listInsights(id, actor);
  }

  @Post(':id/insights')
  createInsight(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateInboxInsightDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.createInsight(id, dto, actor);
  }

  @Patch(':id/insights/:insightId')
  updateInsight(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('insightId', ParseUUIDPipe) insightId: string,
    @Body() dto: UpdateInboxInsightDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.updateInsight(id, insightId, dto, actor);
  }

  @Delete(':id/insights/:insightId')
  removeInsight(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('insightId', ParseUUIDPipe) insightId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.removeInsight(id, insightId, actor);
  }

  @Get(':id/collaborator-candidates')
  listCollaboratorCandidates(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('query') query: string | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listCollaboratorCandidates(id, query, actor);
  }

  @Get(':id/ai/threads')
  listAiThreads(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listAiThreads(id, actor);
  }

  @Post(':id/ai/threads')
  createAiThread(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAiThreadDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.createAiThread(id, dto, actor);
  }

  @Get(':id/ai/threads/:threadId/messages')
  listAiThreadMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.listAiThreadMessages(id, threadId, actor);
  }

  @Post(':id/ai/threads/:threadId/messages')
  sendAiThreadMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: CreateAiThreadMessageDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.inboxService.sendAiThreadMessage(id, threadId, dto, actor);
  }
}
