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
import { jwtVerify } from 'jose';
import { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { ActorType, AuthActor } from '../../common/auth/auth.types.js';
import { RealtimeService } from './realtime.service.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function getAllowedOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Allow non-browser clients (no Origin header) and configured origins dynamically
      // so ConfigModule / .env values are always respected after module load.
      if (!origin || getAllowedOrigins().includes(origin)) {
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
    const actor = await this.resolveSocketActor(client);
    if (!actor) {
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
      const resolved = await this.resolveSocketActor(client);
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

  private async resolveSocketActor(client: Socket): Promise<AuthActor | null> {
    const cookies = parseCookies(client.handshake.headers.cookie);

    const sessionToken = cookies['storyboard_session'];
    if (sessionToken && process.env.JWT_SECRET) {
      const verified = await this.verifyJwt(sessionToken, process.env.JWT_SECRET);
      if (verified) return verified;
    }

    const clientToken = cookies['storyboard_client_session'];
    if (clientToken && process.env.CLIENT_SESSION_SECRET) {
      const verified = await this.verifyJwt(
        clientToken,
        process.env.CLIENT_SESSION_SECRET,
        'client',
      );
      if (verified) return verified;
    }

    const teamToken = cookies['storyboard_team_session'];
    if (teamToken && process.env.TEAM_SESSION_SECRET) {
      const verified = await this.verifyJwt(
        teamToken,
        process.env.TEAM_SESSION_SECRET,
        'team_user',
      );
      if (verified) return verified;
    }

    const authToken =
      typeof client.handshake.auth?.token === 'string'
        ? client.handshake.auth.token.trim()
        : '';
    if (authToken && process.env.JWT_SECRET) {
      const verified = await this.verifyJwt(authToken, process.env.JWT_SECRET);
      if (verified) return verified;
    }

    this.logger.debug(`Rejected unauthenticated socket ${client.id}`);
    return null;
  }

  private async verifyJwt(
    token: string,
    secret: string,
    fallbackActorType?: ActorType,
  ): Promise<AuthActor | null> {
    try {
      const { payload } = await jwtVerify(
        token,
        new TextEncoder().encode(secret),
      );
      const id = typeof payload.sub === 'string' ? payload.sub : null;
      if (!id) return null;

      const actorType =
        (payload.actorType as ActorType | undefined) ??
        fallbackActorType ??
        'freelancer';

      return {
        id,
        actorType,
        role: typeof payload.role === 'string' ? payload.role : actorType,
        name: typeof payload.name === 'string' ? payload.name : 'User',
        email: typeof payload.email === 'string' ? payload.email : null,
        projectId:
          typeof payload.projectId === 'string' ? payload.projectId : undefined,
      };
    } catch {
      return null;
    }
  }
}
