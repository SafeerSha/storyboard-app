# Cross-Cutting Specification: Shared Types & API Client Layer

**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `lib/types.ts`, `lib/types/*.ts`, `lib/backend-server.ts`, `lib/nest-route.ts`, `next.config.mjs`

## 1. Shared Type Definitions (`lib/`)
- [lib/types.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/lib/types.ts): Core frontend domain types (`Story`, `ProjectNote`, etc.).
- Domain-specific type modules: `lib/types/epic.ts`, `lib/types/meeting.ts`, `lib/types/remuneration.ts`, `lib/types/task.ts`.
- **Naming Convention Gap**: Legacy Supabase types and some frontend components use `snake_case` (`owner_id`, `created_at`, `is_read`, `project_id`), whereas Prisma/NestJS models default to `camelCase` (`ownerId`, `createdAt`, `isRead`, `projectId`). Several NestJS services (`ProjectsService.list`, `WorkspaceController.listNotifications`) explicitly duplicate both `camelCase` and `snake_case` fields for backwards compatibility.

## 2. Server-Side API Client (`lib/backend-server.ts`)
- `isNestBackendEnabled()`: Returns `true` only when `USE_NEST_BACKEND === "true"` and `BACKEND_URL` is non-empty.
- `getBackendBaseUrl()`: Normalizes `BACKEND_URL` (trims quotes/slashes, infers `http://` for localhost/IPs or `https://` otherwise).
- `backendFetchJson<T>(path, cookieHeader?)` & `nestFetchJson<T>(path, init)`:
  - Forwards incoming `cookie` header from `next/headers` `cookies()`.
  - Uses `cache: "no-store"` on all requests.
  - Returns `{ ok, status, data, error }` (`nestFetchJson`) or `T | null` (`backendFetchJson`).

## 3. Route Proxy & Rewrites
- **`next.config.mjs` `beforeFiles` rewrites**: When `USE_NEST_BACKEND === "true"` and `BACKEND_URL` is set, Next.js rewrites 22 `/api/*` prefixes directly to `${BACKEND_URL}/api/...` before checking `app/api/*` Route Handlers.
- **`lib/nest-route.ts` (`nestProxy`)**: Used by [app/api/auth/login/route.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/app/api/auth/login/route.ts) to proxy request method/body/cookies and forward `set-cookie` headers back to the browser (`503` if `BACKEND_URL` unset, `502` if unreachable).
- **Client-Side Fetching**: Client Components call relative `/api/*` endpoints via `fetch()`, relying on `beforeFiles` rewrites in NestJS mode or `app/api/*` in Supabase mode.
