# REQly (StoryBoard) Constitution

## 1. Architecture & Dual-Backend Boundary

### I. Module-by-Module Cutover
- The repository operates in a dual-backend transition: Next.js 15 (`app/`, `components/`, `lib/`) + legacy `/api/*` Route Handlers (Supabase) alongside the target NestJS 12 + Prisma 7 backend (`backend/`).
- Legacy `supabase/*.sql` and `app/api/*` routes MUST remain intact until an explicit per-module cutover is completed.
- When `USE_NEST_BACKEND=true` and `BACKEND_URL` is configured, [next.config.mjs](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/next.config.mjs) `beforeFiles` rewrites forward `/api/*` traffic to the NestJS backend.
- All new backend API endpoints, services, DTOs, and database models MUST be implemented in `backend/`.

---

## 2. Backend Principles (NestJS + Prisma 7)

### II. NestJS Module Boundaries & ESM Conventions
- Each domain capability lives in its own NestJS module under `backend/src/modules/<domain>/` (`<domain>.module.ts`, `<domain>.controller.ts`, `<domain>.service.ts`, `<domain>.dto.ts`).
- Cross-cutting infrastructure is isolated in `PrismaModule` (DB), `CommonAuthModule` (`ProjectAccessService`), and `IntegrationsModule` (`AiService`, `MailService`, `StorageService`) as `@Global()` modules.
- `backend/tsconfig.json` uses `"module": "nodenext"`; all relative imports in `backend/src/` MUST use `.js` extensions.

### III. Prisma 7 Schema Discipline
- `backend/prisma/schema.prisma` is the single source of truth for NestJS entities.
- Database connection configuration MUST stay in `backend/prisma.config.ts` with `@prisma/adapter-pg` in `PrismaService`; `url = env(...)` MUST NEVER be placed in `schema.prisma`.
- Every schema edit MUST be followed by `npx prisma validate` and `npx prisma generate` in `backend/`.

### IV. DTO Validation & Input Hygiene
- Every `POST`, `PATCH`, and `PUT` endpoint MUST validate request payloads using `class-validator` / `class-transformer` DTOs.
- The global `ValidationPipe` in `backend/src/main.ts` MUST enforce `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`.
- Never trust client-supplied `ownerId`, `role`, `status`, or `userId` for authorization or ownership decisions.

### V. Auth, Portal Isolation & Guards (Deny-by-Default)
- `AuthGuard` MUST remain registered globally via `APP_GUARD` in `backend/src/app.module.ts`.
- Only intentionally unauthenticated endpoints (`/api`, `/api/health`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/forgot-password/*`, `/api/auth/reset-password/verify-token`) may use `@Public()`.
- Every protected route MUST enforce actor boundaries with `@AllowedActors(...)` (`freelancer`, `super_admin`, `client`, `team_user`) and project-level access checks via `ProjectAccessService`.
- Session tokens are verified via `jose` JWTs from `Authorization: Bearer <token>` or `HttpOnly` cookies (`storyboard_session`, `storyboard_client_session`, `storyboard_team_session`).

### VI. Error Handling & Exception Filters
- `AllExceptionsFilter` MUST remain registered globally in `backend/src/main.ts`.
- Responses MUST NEVER leak `passwordHash`, `tokenHash`, `otpHash`, or stack traces.
- `HttpException` returns `{ statusCode, message, ... }`; Prisma connectivity/timeout errors (`P1001`, `P1002`, `P1008`, `P1017`, `P2024`) map to `503 Service Unavailable`; unhandled errors map to `500 Internal server error`.

### VII. API Naming & Versioning
- All NestJS endpoints are prefixed with `/api` via `app.setGlobalPrefix('api')`.
- Existing `/api/*` paths and field contracts consumed by the Next.js frontend and `packages/mcp` MUST be preserved.
- Swagger/OpenAPI documentation is mounted at `/docs` in non-production environments.

### VIII. Backend Testing Gate
- Backend unit tests (`vitest run`) and e2e tests (`vitest run --config ./vitest.config.e2e.ts`) MUST pass after any `backend/` change, along with `npm run build` and `npx prisma validate`.

---

## 3. Frontend Principles (Next.js 15 App Router)

### IX. Routing & Rendering Conventions
- Use the Next.js App Router (`app/`), grouped into `(dashboard)` (freelancer/super_admin), `client` (client portal), `team` (team portal), and public auth routes (`/login`, `/reset-password`).
- Layouts (`app/(dashboard)/layout.tsx`, `app/client/layout.tsx`, `app/team/layout.tsx`) and `middleware.ts` resolve server-side session identity (`x-user-*` headers or backend `/api/auth/me`) and pass initial props to Client Components (`"use client"`).
- Interactive workspaces, forms, modals, and real-time views use Client Components; keep Server Components for initial auth/data loading and route protection.

### X. Data Fetching & Caching Rules
- Server-side backend calls MUST use `backendFetchJson` / `nestFetchJson` (`cache: "no-store"`) in `lib/backend-server.ts` so authenticated portal data is never stale or leaked across users.
- Client Components call `/api/*` via `fetch` and rely on `next.config.mjs` `beforeFiles` rewrites when `USE_NEST_BACKEND=true`.

### XI. Component Structure & Styling
- Shared UI primitives live in `components/ui/` (`Button`, `Input`, `Modal`, `Badge`, `Toast`, `ConfirmDialog`, `Skeleton`, `EmptyState`, etc.) styled with Tailwind CSS 3.4 and `lucide-react` icons.
- Feature components are organized by domain (`components/epics/`, `components/inbox/`, `components/meetings/`, `components/notes/`, `components/remuneration/`, `components/stories/`, `components/tasks/`, `components/layout/`).

### XII. Accessibility, Performance & Testing
- Maintain responsive mobile + desktop navigation (`AppDock`, `MobileBottomDock`, `MobileNavigationSheet`), semantic HTML, keyboard-accessible modals/drawers, and loading skeletons (`loading.tsx`, `Skeleton`).
- Respect strict CSP and security headers configured in `next.config.mjs` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`).
- Verify frontend changes with `npm run build` and `npm run lint` (`next lint`).

---

## 4. Shared Standards

### XIII. TypeScript Strictness & Linting
- Both root (`tsconfig.json`) and `backend/` (`backend/tsconfig.json`) enforce `"strict": true`.
- Root uses `next lint`; `backend/` uses `oxlint --type-aware src/ test/` and `prettier`.

### XIV. Environment Variables & Secrets
- Frontend/server env vars are validated at startup via Zod in `lib/env.ts` (imported at top of `middleware.ts`).
- Never commit `.env` files or secrets; update `.env.example` when adding configuration keys.

### XV. Security Expectations
- CORS in `backend/src/main.ts` MUST restrict origins via `CORS_ORIGIN` with `credentials: true` (never wildcard with credentials).
- Helmet security headers and `cookie-parser` MUST remain enabled on the NestJS app.

---

## Governance
- This constitution supersedes ad-hoc conventions for all specifications, plans, and implementation tasks.
- Amendments require updating this file and synchronizing `.specify/memory/constitution.md`.

**Version**: 1.0.0 | **Ratified**: 2026-12-22 | **Last Amended**: 2026-12-22
