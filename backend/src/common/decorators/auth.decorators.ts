import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { ActorType, AuthActor } from '../auth/auth.types.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const AllowedActors = (...actors: ActorType[]) =>
  SetMetadata(ROLES_KEY, actors);

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthActor | undefined => {
    const req = ctx.switchToHttp().getRequest<Request & { actor?: AuthActor }>();
    return req.actor;
  },
);
