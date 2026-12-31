import { jwtVerify } from 'jose';
import type { Socket } from 'socket.io';
import type { ActorType, AuthActor } from './auth.types.js';

export function parseSocketCookies(header?: string): Record<string, string> {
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

export function getAllowedSocketOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

async function verifyJwt(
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

export async function resolveSocketActor(
  client: Socket,
): Promise<AuthActor | null> {
  const cookies = parseSocketCookies(client.handshake.headers.cookie);

  const sessionToken = cookies['storyboard_session'];
  if (sessionToken && process.env.JWT_SECRET) {
    const verified = await verifyJwt(sessionToken, process.env.JWT_SECRET);
    if (verified) return verified;
  }

  const clientToken = cookies['storyboard_client_session'];
  if (clientToken && process.env.CLIENT_SESSION_SECRET) {
    const verified = await verifyJwt(
      clientToken,
      process.env.CLIENT_SESSION_SECRET,
      'client',
    );
    if (verified) return verified;
  }

  const teamToken = cookies['storyboard_team_session'];
  if (teamToken && process.env.TEAM_SESSION_SECRET) {
    const verified = await verifyJwt(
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
    const verified = await verifyJwt(authToken, process.env.JWT_SECRET);
    if (verified) return verified;
  }

  return null;
}
