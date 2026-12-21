# Cross-Cutting Specification: Authentication & Authorization Flow

**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `middleware.ts`, `app/(dashboard)/layout.tsx`, `app/client/layout.tsx`, `app/team/layout.tsx`, `backend/src/common/guards/auth.guard.ts`, `backend/src/common/auth/*`, `backend/src/common/decorators/auth.decorators.ts`, `backend/src/modules/auth/*`

## 1. Actors & Session Cookies
The platform isolates four actor types across three portals:
- **`freelancer` / `super_admin`**: Cookie `storyboard_session` (`HttpOnly`, `SameSite=lax`, 24h `maxAge`), signed with `JWT_SECRET` (HS256 via `jose`).
- **`client`**: Cookie `storyboard_client_session` (`HttpOnly`, `SameSite=lax`, 7d `maxAge`), signed with `CLIENT_SESSION_SECRET` (fallback `JWT_SECRET` in `AuthService`).
- **`team_user`**: Cookie `storyboard_team_session` (`HttpOnly`, `SameSite=lax`, 7d `maxAge`), signed with `TEAM_SESSION_SECRET` (fallback `JWT_SECRET` in `AuthService`).

## 2. End-to-End Flow
1. **Login (`POST /api/auth/login`)**:
   - In NestJS mode (`USE_NEST_BACKEND=true`), [app/api/auth/login/route.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/app/api/auth/login/route.ts) proxies to NestJS `AuthController.login`, which sets the portal-specific `HttpOnly` cookie and returns `{ actorType, token, user }`.
   - *Note*: No refresh token flow exists; sessions rely on JWT expiry (24h for freelancers/admins, 7d for clients/team users).
2. **Next.js Edge/Middleware Protection ([middleware.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/middleware.ts))**:
   - `/team/*`: Requires `storyboard_team_session` cookie presence (redirects to `/login` if absent).
   - `/client/*`: Passes through to `app/client/layout.tsx` for session validation.
   - `/inbox/*`: Requires `nestUser` (or Supabase user) OR `storyboard_team_session`.
   - `/`, `/clients`, `/projects`, `/project`, `/settings`, `/users`: Requires `nestUser` (verified via `JWT_SECRET` or `GET ${BACKEND_URL}/api/auth/me` when `USE_NEST_BACKEND=true`, else Supabase Auth). Verified identity is forwarded via `x-user-id`, `x-user-email`, `x-user-role`, `x-user-name` request headers.
3. **NestJS Global Guard ([auth.guard.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/common/guards/auth.guard.ts))**:
   - Registered globally via `APP_GUARD` in `AppModule`.
   - Skips routes decorated with `@Public()`.
   - Resolves `AuthActor` from `Authorization: Bearer <token>` (`JWT_SECRET`) or cookies (`storyboard_session`, `storyboard_client_session`, `storyboard_team_session`), throwing `401 Unauthorized` if none verify.
   - Checks `@AllowedActors(...)` metadata (`ROLES_KEY`), throwing `403 Forbidden` if `actor.actorType` is not permitted.
4. **Project-Level Authorization ([project-access.service.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/common/auth/project-access.service.ts))**:
   - `assertProjectAccess(projectId, actor)`: Permits `super_admin`, `freelancer` (`project.ownerId === actor.id`), `client` (`actor.projectId === project.id`), or `team_user` (row in `ProjectTeamMember`); otherwise throws `403 Forbidden` (`404` if project missing).
   - `assertProjectOwnerOrAdmin(projectId, actor)`: Permits only `super_admin` or `freelancer` owner.
