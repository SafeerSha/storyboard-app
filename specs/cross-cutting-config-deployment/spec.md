# Cross-Cutting Specification: Configuration, Environments & Deployment

**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `lib/env.ts`, `.env.example`, `backend/prisma.config.ts`, `Dockerfile`, `docker-compose.yml`, `open-next.config.ts`, `wrangler.jsonc`, `next.config.mjs`

## 1. Environment Validation
- **Frontend/Next.js ([lib/env.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/lib/env.ts))**: Imported at the top of `middleware.ts`; validates env vars at startup with Zod.
  - Mode switch: `USE_NEST_BACKEND` (`"true"` | `"false"`).
  - When `USE_NEST_BACKEND === "true"`: Requires `BACKEND_URL`.
  - When `USE_NEST_BACKEND !== "true"`: Requires Supabase vars (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, etc.).
- **Backend (`backend/`)**:
  - `DATABASE_URL` configured in `backend/prisma.config.ts` (never in `schema.prisma`).
  - Auth secrets: `JWT_SECRET`, `CLIENT_SESSION_SECRET`, `TEAM_SESSION_SECRET`.
  - CORS: `CORS_ORIGIN` (comma-separated origins, defaults to `http://localhost:3000`, `credentials: true`).
  - Integrations: `GEMINI_API_KEY`, `GEMINI_MODEL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`.
  - Port: `PORT` (default `4000`).

## 2. Security Headers & Middleware
- **Next.js (`next.config.mjs`)**: Sets `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, `X-DNS-Prefetch-Control`.
- **NestJS (`main.ts`)**: Enables `helmet()`, `cookieParser()`, and `CORS` with explicit `allowedOrigins` and `credentials: true`.

## 3. Build & Deployment Targets
- **Docker / VPS / Coolify (`Dockerfile`, `docker-compose.yml`)**:
  - `web` service: Node 20 Alpine multi-stage build (`npm run build` -> `npm run start` as non-root `nextjs` user on port `3000`, healthcheck on `/`).
  - `backend` service (`profiles: ["backend"]`): Builds `./backend/Dockerfile` on port `4000`.
- **Cloudflare OpenNext (`open-next.config.ts`, `wrangler.jsonc`)**: `build:cf` / `deploy:cf` scripts in root `package.json` (not used for VPS/Coolify Node deployments).
