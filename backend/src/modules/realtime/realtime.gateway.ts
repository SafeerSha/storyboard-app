import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  getAllowedSocketOrigins,
  resolveSocketActor,
} from '../../common/auth/socket-auth.js';
import { RealtimeService } from './realtime.service.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Allow non-browser clients (no Origin header) and configured origins dynamically
      // so ConfigModule / .env values are always respected after module load.
      if (!origin || getAllowedSocketOrigins().includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by Socket.IO CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST'],
  },
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly realtimeService: RealtimeService,
    private readonly projectAccess: ProjectAccessService,
  ) {}

  afterInit(server: Server): void {
    this.realtimeService.setServer(server);
  }

  async handleConnection(client: Socket): Promise<void> {
    const actor = await resolveSocketActor(client);
    if (!actor) {
      this.logger.debug(`Rejected unauthenticated socket ${client.id}`);
      client.disconnect(true);
      return;
    }
    client.data.actor = actor;
    await client.join(`user:${actor.id}`);
  }

  handleDisconnect(_client: Socket): void {
    // Socket.IO automatically leaves all rooms on disconnect
  }

  @SubscribeMessage('project:join')
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { projectId?: unknown },
  ) {
    // Guard against race where client emits project:join before async handleConnection finishes.
    let actor = client.data.actor as AuthActor | undefined;
    if (!actor) {
      const resolved = await resolveSocketActor(client);
      if (!resolved) {
        return { ok: false, error: 'Unauthorized' };
      }
      client.data.actor = resolved;
      await client.join(`user:${resolved.id}`);
      actor = resolved;
    }

    const projectId =
      typeof payload?.projectId === 'string' ? payload.projectId.trim() : '';

    if (!UUID_REGEX.test(projectId)) {
      return { ok: false, error: 'Invalid project id' };
    }

    try {
      await this.projectAccess.assertProjectAccess(projectId, actor);
      await client.join(`project:${projectId}`);
      return { ok: true, projectId };
    } catch {
      return { ok: false, error: 'Forbidden' };
    }
  }

  @SubscribeMessage('project:leave')
  async handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { projectId?: unknown },
  ) {
    const projectId =
      typeof payload?.projectId === 'string' ? payload.projectId.trim() : '';
    if (!UUID_REGEX.test(projectId)) {
      return { ok: false };
    }
    await client.leave(`project:${projectId}`);
    return { ok: true };
  }
}
