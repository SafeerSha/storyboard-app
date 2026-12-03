---
trigger: always_on
description: Architecture, migration, security, and backward-compatibility guardrails for REQly (Next.js + NestJS/Prisma).
---

# REQly Architecture & Enhancement Guardrails

Follow these rules on every change to prevent breaking existing functionality or drifting from the current architecture:

## 1. Dual-Backend Migration Boundary
- **Do not break the live Supabase app:** Keep existing Next.js (`app/`, `components/`, `lib/`) and `supabase/*.sql` working until explicit per-module cutover. Do not delete or rewrite `app/api/*` routes unless migrating that specific route.
- **New backend code belongs in `backend/`:** Implement all new API endpoints, services, DTOs, and database models in `backend/` (NestJS + Prisma 7).

## 2. Prisma 7 & Schema Discipline
- `backend/prisma/schema.prisma` is the single source of truth for NestJS entities. Never alter DB tables without updating `schema.prisma` and creating a migration.
- Keep `backend/prisma.config.ts` and `@prisma/adapter-pg` in `PrismaService`. Do **not** add `url = env("DATABASE_URL")` inside `schema.prisma` (incompatible with Prisma 7).
- After any schema edit, run `npx prisma validate` and `npx prisma generate` in `backend/`.

## 3. Auth, Portal Isolation & Security (Deny-by-Default)
- Keep `AuthGuard` registered globally (`APP_GUARD` in `backend/src/app.module.ts`). Only use `@Public()` for intentionally unauthenticated endpoints (`/api/health`, `/api/auth/login`, `/api/auth/forgot-password/*`).
- Enforce portal boundaries with `@AllowedActors(...)` (`freelancer`, `super_admin`, `client`, `team_user`) and project-level access checks via `ProjectAccessService`.
- Never trust client-supplied `ownerId`, `role`, `status`, or `userId` for authorization.
- Never return `passwordHash`, `tokenHash`, `otpHash`, or stack traces in responses; keep `AllExceptionsFilter` active.

## 4. DTO Validation & NestJS Conventions
- Every `POST`, `PATCH`, and `PUT` endpoint must validate input with a `class-validator` DTO. Never weaken `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) in `backend/src/main.ts`.
- Keep ESM `nodenext` imports (`.js` extension on relative imports in `backend/src/`).

## 5. API Contract & Deployment Compatibility
- Preserve existing `/api/*` paths and field contracts used by the Next.js frontend and `packages/mcp`.
- For VPS / Coolify deployments, use standard Node builds (`npm run build && npm run start`), not Cloudflare OpenNext (`build:cf`).
- Never commit `.env` files or secrets; update `.env.example` when adding new config keys.

## 6. Mandatory Verification Gate
Before finishing any `backend/` task, run and verify all of:
1. `npx prisma validate`
2. `npm run build`
3. `npm test`
4. `npm run test:e2e`
