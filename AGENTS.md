# REQly (StoryBoard) — Repository Rules

This repository contains:
- **Root (`/`)**: Next.js 15 frontend + legacy `/api/*` Route Handlers (currently backed by Supabase).
- **`backend/`**: NestJS + Prisma 7 backend (target API & ORM).
- **`packages/mcp/`**: MCP server package.

## Non-Negotiable Guardrails
1. **Do not break Supabase routes prematurely:** Leave `supabase/*.sql` and existing `app/api/*` routes intact until explicit module-by-module cutover.
2. **Prisma 7 rules (`backend/`):** Keep `backend/prisma.config.ts` and `@prisma/adapter-pg`. Never put `url = env(...)` in `backend/prisma/schema.prisma`. Always run `npx prisma validate && npx prisma generate` after schema edits.
3. **Security & Auth:** Keep `AuthGuard` global (`APP_GUARD`), enforce `@AllowedActors(...)` and `ProjectAccessService` on every protected route, and validate all payloads with `class-validator` DTOs (`whitelist: true`, `forbidNonWhitelisted: true`).
4. **ESM Imports (`backend/`):** `backend/tsconfig.json` uses `"module": "nodenext"` — always use `.js` extensions on relative imports.
5. **Verification:** After any change in `backend/`, run `npm run build`, `npm test`, and `npm run test:e2e`.
