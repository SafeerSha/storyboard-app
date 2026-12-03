import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

@Controller()
export class WorkspaceController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('notifications')
  listNotifications(@CurrentActor() actor: AuthActor) {
    return this.prisma.notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Patch('notifications/:id/read')
  markNotificationRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.prisma.notification.updateMany({
      where: { id, userId: actor.id },
      data: { isRead: true },
    });
  }

  @Get('settings')
  @AllowedActors('freelancer', 'super_admin')
  getSettings(@CurrentActor() actor: AuthActor) {
    return this.prisma.freelancerProfile.findUnique({
      where: { id: actor.id },
      select: { id: true, name: true, fullName: true, email: true, emailFrom: true },
    });
  }

  @Patch('settings')
  @AllowedActors('freelancer', 'super_admin')
  updateSettings(
    @Body() body: { name?: string; fullName?: string; emailFrom?: string },
    @CurrentActor() actor: AuthActor,
  ) {
    return this.prisma.freelancerProfile.update({
      where: { id: actor.id },
      data: {
        name: body.name,
        fullName: body.fullName,
        emailFrom: body.emailFrom,
      },
      select: { id: true, name: true, fullName: true, email: true, emailFrom: true },
    });
  }

  @Get('bot/conversations')
  listBotConversations(@CurrentActor() actor: AuthActor) {
    return this.prisma.workspaceBotConversation.findMany({
      where: { userId: actor.id },
      orderBy: { updatedAt: 'desc' },
    });
  }

  @Post('bot/chat')
  async botChat(
    @Body() body: { conversationId?: string; message: string; projectId?: string },
    @CurrentActor() actor: AuthActor,
  ) {
    const conv = body.conversationId
      ? await this.prisma.workspaceBotConversation.findFirst({
          where: { id: body.conversationId, userId: actor.id },
        })
      : await this.prisma.workspaceBotConversation.create({
          data: {
            userId: actor.id,
            userType: actor.actorType === 'team_user' ? 'team_user' : 'freelancer',
            projectId: body.projectId ?? null,
            title: body.message.slice(0, 60),
          },
        });

    if (!conv) {
      return { error: 'Conversation not found' };
    }

    await this.prisma.workspaceBotMessage.create({
      data: {
        conversationId: conv.id,
        senderType: 'user',
        content: body.message,
      },
    });

    return { conversationId: conv.id, status: 'received' };
  }

  @Post('generate-stories')
  @AllowedActors('freelancer', 'super_admin')
  generateStories(@Body() body: { requirement: string; projectId: string }) {
    return {
      projectId: body.projectId,
      requirement: body.requirement,
      stories: [],
    };
  }

  @Post('ai/agent-prompt')
  @AllowedActors('freelancer', 'super_admin')
  agentPrompt(@Body() body: { storyId: string }) {
    return { storyId: body.storyId, prompt: '' };
  }

  @Post('ai/epic-agent-prompt')
  @AllowedActors('freelancer', 'super_admin')
  epicAgentPrompt(@Body() body: { epicId: string }) {
    return { epicId: body.epicId, prompt: '' };
  }
}
