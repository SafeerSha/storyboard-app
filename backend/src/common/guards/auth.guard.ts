import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { jwtVerify } from 'jose';
import {
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from '../decorators/auth.decorators.js';
import type { ActorType, AuthActor } from '../auth/auth.types.js';
import { resolveSocketActor } from '../auth/socket-auth.js';
import type { Socket } from 'socket.io';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    if (context.getType() === 'ws') {
      const client = context.switchToWs().getClient<Socket>();
      const actor =
        (client.data?.actor as AuthActor | undefined) ??
        (await resolveSocketActor(client));
      if (!actor) {
        throw new UnauthorizedException('Authentication required');
      }
      client.data.actor = actor;

      const allowedActors = this.reflector.getAllAndOverride<ActorType[]>(
        ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (allowedActors && allowedActors.length > 0) {
        if (!allowedActors.includes(actor.actorType)) {
          throw new ForbiddenException('Insufficient permissions');
        }
      }
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { actor?: AuthActor }>();
    const actor = await this.resolveActor(request);
    if (!actor) {
      throw new UnauthorizedException('Authentication required');
    }

    request.actor = actor;

    const allowedActors = this.reflector.getAllAndOverride<ActorType[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowedActors && allowedActors.length > 0) {
      if (!allowedActors.includes(actor.actorType)) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }

    return true;
  }

  private async resolveActor(request: Request): Promise<AuthActor | null> {
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const secret = process.env.JWT_SECRET;
      if (secret && token) {
        const verified = await this.verifyJwt(token, secret);
        if (verified) return verified;
      }
    }

    const cookies = (request.cookies ?? {}) as Record<string, string | undefined>;
    const sessionToken = cookies['storyboard_session'];
    if (sessionToken && process.env.JWT_SECRET) {
      const verified = await this.verifyJwt(
        sessionToken,
        process.env.JWT_SECRET,
      );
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
          typeof payload.projectId === 'string' ? payload.projectId : null,
      };
    } catch {
      return null;
    }
  }
}
