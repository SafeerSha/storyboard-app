import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AiService } from '../../common/services/ai.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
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

@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
  ) {}

  private async assertInboxAccess(itemId: string, actor: AuthActor) {
    const item = await this.prisma.projectInboxItem.findUnique({
      where: { id: itemId },
    });
    if (!item) throw new NotFoundException('Inbox item not found');

    if (
      actor.actorType === 'super_admin' ||
      actor.role === 'super_admin' ||
      item.ownerId === actor.id
    ) {
      return item;
    }

    const member = await this.prisma.projectInboxMember.findUnique({
      where: { inboxItemId_userId: { inboxItemId: itemId, userId: actor.id } },
    });
    if (!member) {
      throw new ForbiddenException('You do not have access to this inbox item');
    }
    return item;
  }

  async list(actor: AuthActor) {
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    const rawItems = await this.prisma.projectInboxItem.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { ownerId: actor.id },
              { members: { some: { userId: actor.id } } },
            ],
          },
      include: {
        convertedProject: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const items = rawItems.map((item) => ({
      ...item,
      owner_id: item.ownerId,
      converted_project_id: item.convertedProjectId,
      converted_at: item.convertedAt,
      converted_project: item.convertedProject ?? null,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    }));

    return { items };
  }

  async create(dto: CreateInboxItemDto, actor: AuthActor) {
    return this.prisma.projectInboxItem.create({
      data: {
        ownerId: actor.id,
        title: dto.title,
        description: dto.description ?? '',
        type: dto.type ?? 'idea',
        priority: dto.priority ?? 'medium',
        status: dto.status ?? 'inbox',
        members: {
          create: {
            userId: actor.id,
            userType: 'freelancer',
            role: 'owner',
          },
        },
        conversations: {
          create: { title: 'General Discussion', createdBy: actor.id },
        },
      },
    });
  }

  async findOne(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxItem.findUnique({
      where: { id },
      include: {
        links: true,
        members: true,
        conversations: { orderBy: { updatedAt: 'desc' } },
        insights: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async update(id: string, dto: UpdateInboxItemDto, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxItem.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string, actor: AuthActor) {
    const item = await this.assertInboxAccess(id, actor);
    if (item.ownerId !== actor.id && actor.actorType !== 'super_admin') {
      throw new ForbiddenException('Only owner can delete inbox item');
    }
    await this.prisma.projectInboxItem.delete({ where: { id } });
    return { deleted: true };
  }

  async convertToProject(id: string, actor: AuthActor) {
    const item = await this.assertInboxAccess(id, actor);
    const project = await this.prisma.project.create({
      data: {
        ownerId: item.ownerId,
        name: item.title,
        description: item.description,
      },
    });
    await this.prisma.projectInboxItem.update({
      where: { id },
      data: { convertedProjectId: project.id, convertedAt: new Date() },
    });
    return project;
  }

  async listLinks(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxLink.findMany({ where: { inboxItemId: id } });
  }

  async addLink(id: string, dto: CreateInboxLinkDto, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxLink.create({
      data: { inboxItemId: id, title: dto.title, url: dto.url },
    });
  }

  async removeLink(id: string, linkId: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    await this.prisma.projectInboxLink.deleteMany({
      where: { id: linkId, inboxItemId: id },
    });
    return { deleted: true };
  }

  async listMembers(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxMember.findMany({ where: { inboxItemId: id } });
  }

  async addMember(id: string, dto: AddInboxMemberDto, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxMember.upsert({
      where: { inboxItemId_userId: { inboxItemId: id, userId: dto.userId } },
      create: {
        inboxItemId: id,
        userId: dto.userId,
        userType: dto.userType ?? 'team_user',
        addedBy: actor.id,
      },
      update: {},
    });
  }

  async removeMember(id: string, memberId: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    await this.prisma.projectInboxMember.deleteMany({
      where: { id: memberId, inboxItemId: id },
    });
    return { deleted: true };
  }

  async listConversations(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxConversation.findMany({
      where: { inboxItemId: id },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createConversation(id: string, dto: CreateConversationDto, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxConversation.create({
      data: {
        inboxItemId: id,
        title: dto.title ?? 'General Discussion',
        createdBy: actor.id,
      },
    });
  }

  async listMessages(id: string, convId: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxMessage.findMany({
      where: { conversationId: convId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addMessage(
    id: string,
    convId: string,
    dto: CreateInboxMessageDto,
    actor: AuthActor,
  ) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxMessage.create({
      data: {
        conversationId: convId,
        senderType: 'user',
        userId: actor.id,
        userType: actor.actorType === 'team_user' ? 'team_user' : 'freelancer',
        userName: actor.name,
        message: dto.message,
      },
    });
  }

  async listInsights(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxInsight.findMany({
      where: { inboxItemId: id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createInsight(id: string, dto: CreateInboxInsightDto, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    return this.prisma.projectInboxInsight.create({
      data: {
        inboxItemId: id,
        conversationId: dto.conversationId,
        messageId: dto.messageId,
        type: dto.type ?? 'insight',
        title: dto.title ?? '',
        question: dto.question,
        aiResponse: dto.aiResponse,
        savedBy: actor.id,
        savedByName: actor.name,
        savedByType: actor.actorType === 'team_user' ? 'team_user' : 'freelancer',
      },
    });
  }

  async updateInsight(
    id: string,
    insightId: string,
    dto: UpdateInboxInsightDto,
    actor: AuthActor,
  ) {
    const item = await this.assertInboxAccess(id, actor);
    const insight = await this.prisma.projectInboxInsight.findFirst({
      where: { id: insightId, inboxItemId: id },
    });
    if (!insight) throw new NotFoundException('Insight not found.');

    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin && item.ownerId !== actor.id && insight.savedBy !== actor.id) {
      throw new ForbiddenException('You can only edit insights you saved.');
    }

    const updated = await this.prisma.projectInboxInsight.update({
      where: { id: insightId },
      data: {
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.ai_response_summary !== undefined
          ? { aiResponseSummary: dto.ai_response_summary.trim() }
          : {}),
        ...(dto.question_summary !== undefined
          ? { questionSummary: dto.question_summary.trim() }
          : {}),
      },
    });
    return { success: true, insight: updated };
  }

  async removeInsight(id: string, insightId: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    await this.prisma.projectInboxInsight.deleteMany({
      where: { id: insightId, inboxItemId: id },
    });
    return { deleted: true };
  }

  async listCollaboratorCandidates(
    id: string,
    query: string | undefined,
    actor: AuthActor,
  ) {
    const item = await this.assertInboxAccess(id, actor);
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin && item.ownerId !== actor.id) {
      throw new ForbiddenException('Only the item owner can manage collaborators.');
    }

    const currentMembers = await this.prisma.projectInboxMember.findMany({
      where: { inboxItemId: id },
      select: { userId: true },
    });
    const excludedIds = new Set<string>(currentMembers.map((m) => m.userId));
    excludedIds.add(item.ownerId);

    const actorProjects = await this.prisma.project.findMany({
      where: { ownerId: item.ownerId },
      select: { id: true },
    });
    const projectIds = actorProjects.map((p) => p.id);
    if (projectIds.length === 0) return { candidates: [] };

    const search = (query ?? '').trim().toLowerCase();
    const teamUsers = await this.prisma.teamUser.findMany({
      where: {
        status: 'active',
        OR: [
          { projectId: { in: projectIds } },
          { projectMembers: { some: { projectId: { in: projectIds } } } },
        ],
      },
      select: { id: true, name: true, username: true },
      orderBy: { name: 'asc' },
      take: 50,
    });

    const candidates = teamUsers
      .filter((u) => !excludedIds.has(u.id))
      .filter(
        (u) =>
          !search ||
          u.name.toLowerCase().includes(search) ||
          u.username.toLowerCase().includes(search),
      )
      .slice(0, 25)
      .map((u) => ({
        id: u.id,
        name: u.name,
        username: u.username,
        type: 'team_user' as const,
        roleTitle: 'Team Member',
      }));

    return { candidates };
  }

  async listAiThreads(id: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    const threads = await this.prisma.projectInboxAiThread.findMany({
      where: { inboxItemId: id },
      orderBy: { createdAt: 'asc' },
    });
    return { threads };
  }

  async createAiThread(id: string, dto: CreateAiThreadDto, actor: AuthActor) {
    const item = await this.assertInboxAccess(id, actor);
    const isAdmin = actor.actorType === 'super_admin' || actor.role === 'super_admin';
    if (!isAdmin && item.ownerId !== actor.id) {
      throw new ForbiddenException('Only the item owner can create discussion threads.');
    }

    const thread = await this.prisma.projectInboxAiThread.create({
      data: {
        inboxItemId: id,
        title: dto.title?.trim() || 'New Discussion',
      },
    });
    return { thread };
  }

  async listAiThreadMessages(id: string, threadId: string, actor: AuthActor) {
    await this.assertInboxAccess(id, actor);
    const thread = await this.prisma.projectInboxAiThread.findFirst({
      where: { id: threadId, inboxItemId: id },
      select: { id: true },
    });
    if (!thread) throw new NotFoundException('Thread not found.');

    const messages = await this.prisma.projectInboxAiMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'asc' },
    });
    return { messages };
  }

  async sendAiThreadMessage(
    id: string,
    threadId: string,
    dto: CreateAiThreadMessageDto,
    actor: AuthActor,
  ) {
    const item = await this.assertInboxAccess(id, actor);
    const thread = await this.prisma.projectInboxAiThread.findFirst({
      where: { id: threadId, inboxItemId: id },
      select: { id: true },
    });
    if (!thread) throw new NotFoundException('Thread not found.');

    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('Message content cannot be empty.');
    }

    const links = await this.prisma.projectInboxLink.findMany({
      where: { inboxItemId: id },
      select: { title: true, url: true },
    });

    const userMessage = await this.prisma.projectInboxAiMessage.create({
      data: {
        threadId,
        role: 'user',
        content,
      },
    });

    const historyRows = await this.prisma.projectInboxAiMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'asc' },
      take: 20,
      select: { role: true, content: true },
    });
    const history = historyRows
      .slice(0, -1)
      .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)
      .join('\n\n');

    const linkLines = links.length
      ? links.map((l) => `- ${l.title}: ${l.url}`).join('\n')
      : 'None';

    const prompt = [
      'You are a concise, practical product thinking partner helping refine a project idea.',
      `Idea Title: ${item.title}`,
      item.description ? `Description: ${item.description}` : '',
      item.notes ? `Notes: ${item.notes}` : '',
      `Reference Links:\n${linkLines}`,
      history ? `Conversation History:\n${history}` : '',
      `User Message: ${content}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const aiText = await this.aiService.generateText(prompt);
    if (!aiText) {
      throw new BadGatewayException("AI couldn't respond right now. Please try again.");
    }

    const assistantMessage = await this.prisma.projectInboxAiMessage.create({
      data: {
        threadId,
        role: 'assistant',
        content: aiText,
      },
    });

    const now = new Date();
    await Promise.all([
      this.prisma.projectInboxAiThread.update({
        where: { id: threadId },
        data: { updatedAt: now },
      }),
      this.prisma.projectInboxItem.update({
        where: { id },
        data: { updatedAt: now },
      }),
    ]);

    return { userMessage, assistantMessage };
  }
}
