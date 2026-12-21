# REQly (StoryBoard) Specifications Index

**Constitution**: [memory/constitution.md](../memory/constitution.md)  
**Generated**: 2026-12-22

---

## 1. Feature Module Specs (Backend & Frontend)

| # | Module | Backend (`backend/src/`) | Frontend (`app/`, `components/`) | Spec | Plan | Tasks |
|---|---|---|---|---|---|---|
| 001 | **Auth & Sessions** | `modules/auth/*`, `common/guards/auth.guard.ts` | `middleware.ts`, `app/login`, `app/reset-password`, `AuthForm` | [spec.md](./001-auth/spec.md) | [plan.md](./001-auth/plan.md) | [tasks.md](./001-auth/tasks.md) |
| 002 | **Projects, Notes & Meetings** | `modules/projects/*`, `common/auth/project-access.service.ts` | `app/(dashboard)/projects*`, `project/[id]`, `meetings`, `ProjectWorkspace` | [spec.md](./002-projects/spec.md) | [plan.md](./002-projects/plan.md) | [tasks.md](./002-projects/tasks.md) |
| 003 | **User Stories & Feedback** | `modules/stories/*` | `StoryCard`, `StoryEditor`, `ContextualFeedbackThread`, `components/stories/*` | [spec.md](./003-stories/spec.md) | [plan.md](./003-stories/plan.md) | [tasks.md](./003-stories/tasks.md) |
| 004 | **Epics & Discussions** | `modules/epics/*` | `project/[id]/epics/[epicId]/discussion`, `team/epics/[epicId]/discussion`, `components/epics/*` | [spec.md](./004-epics/spec.md) | [plan.md](./004-epics/plan.md) | [tasks.md](./004-epics/tasks.md) |
| 005 | **Tasks & Global Meetings** | `modules/tasks/*` | `app/(dashboard)/tasks`, `components/tasks/*` | [spec.md](./005-tasks/spec.md) | [plan.md](./005-tasks/plan.md) | [tasks.md](./005-tasks/tasks.md) |
| 006 | **Project Inbox & Ideation** | `modules/inbox/*` | `app/(dashboard)/inbox*`, `components/inbox/*` | [spec.md](./006-inbox/spec.md) | [plan.md](./006-inbox/plan.md) | [tasks.md](./006-inbox/tasks.md) |
| 007 | **Client Management** | `modules/clients/*` | `app/(dashboard)/clients`, `ClientActions`, `ClientPortalShareModal` | [spec.md](./007-clients/spec.md) | [plan.md](./007-clients/plan.md) | [tasks.md](./007-clients/tasks.md) |
| 008 | **Users & Team Users** | `modules/users/*` | `app/(dashboard)/users` | [spec.md](./008-users/spec.md) | [plan.md](./008-users/plan.md) | [tasks.md](./008-users/tasks.md) |
| 009 | **Remuneration & Estimates** | `modules/remuneration/*` | `app/(dashboard)/remuneration*`, `components/remuneration/*` | [spec.md](./009-remuneration/spec.md) | [plan.md](./009-remuneration/plan.md) | [tasks.md](./009-remuneration/tasks.md) |
| 010 | **Client & Team Portals** | `modules/portals/*` | `app/client/*`, `app/team/*`, `ClientLayout*`, `TeamLayout*` | [spec.md](./010-portals/spec.md) | [plan.md](./010-portals/plan.md) | [tasks.md](./010-portals/tasks.md) |
| 011 | **Workspace, AI & Media** | `modules/workspace/*`, `common/services/*` | `app/(dashboard)/page.tsx`, `settings`, `WorkspaceCopilot`, `NotificationCenter`, `MediaUploadZone` | [spec.md](./011-workspace/spec.md) | [plan.md](./011-workspace/plan.md) | [tasks.md](./011-workspace/tasks.md) |

---

## 2. Cross-Cutting Specs

| Spec | Scope | Link |
|---|---|---|
| **Auth & Authorization Flow** | Multi-portal JWT cookies, `middleware.ts`, `AuthGuard`, `ProjectAccessService` | [spec.md](./cross-cutting-auth-flow/spec.md) |
| **API Contract Conventions** | `/api` prefix, `ValidationPipe`, `AllExceptionsFilter`, error & pagination rules | [spec.md](./cross-cutting-api-contract/spec.md) |
| **Shared Types & API Client** | `lib/types*`, `lib/backend-server.ts`, `lib/nest-route.ts`, `next.config.mjs` rewrites | [spec.md](./cross-cutting-types-and-client/spec.md) |
| **Config, Env & Deployment** | `lib/env.ts`, `prisma.config.ts`, Docker/Coolify, OpenNext Cloudflare, CSP | [spec.md](./cross-cutting-config-deployment/spec.md) |

---

## 3. Module Dependency Map

```mermaid
flowchart TD
  Auth["001-auth (AuthGuard + AuthModule)"] --> Projects["002-projects (ProjectAccessService)"]
  Auth --> Users["008-users"]
  Auth --> Clients["007-clients"]
  Auth --> Inbox["006-inbox"]
  Auth --> Portals["010-portals (Client + Team)"]
  Auth --> Workspace["011-workspace (AI, Media, Overview)"]

  Projects --> Epics["004-epics"]
  Projects --> Stories["003-stories"]
  Projects --> Tasks["005-tasks"]
  Projects --> Remuneration["009-remuneration"]
  Epics --> Stories
  Stories --> Tasks
  Inbox -->|convert| Projects
  Clients -->|projectId| Portals
  Users -->|TeamUser| Portals
```

---

## 4. Step 5 Quality Checks: Mismatches, Gaps & Uncovered Code

### A. Frontend Calls Missing in NestJS Backend (Legacy Supabase Only)
1. **Client Portal**: `GET /api/client/feedback/inbox`, `POST /api/client/remuneration/action`, `GET /api/client/stories/paginated`
2. **Inbox**: `GET /api/inbox/:id/collaborator-candidates`
3. **Project Notes**: `GET/POST/DELETE /api/projects/:id/notes/:noteId/images`, `/api/projects/:id/notes/:noteId/convert/*`
4. **Remuneration**: `GET /api/remuneration/clients`, `GET/POST /api/remuneration/discussions`, `POST /api/remuneration/publish`, `POST /api/remuneration/recall`, `POST /api/remunerations/:id/completions`, `POST /api/remunerations/:id/requests`, `POST /api/remunerations/:id/send-agreement-email`, `POST /api/remunerations/:id/send-team-email`

### B. Contract & Validation Mismatches
1. **`AuthForm.tsx` vs `AuthService.login`**: `AuthForm` omits `portal`, causing NestJS to default to `'freelancer'` even for client `loginId` and team `username` logins.
2. **Missing `class-validator` DTOs under `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`**:
   - `WorkspaceController` (`PATCH /api/settings`, `POST /api/bot/chat`, `POST /api/generate-stories`, `POST /api/ai/agent-prompt`, `POST /api/ai/epic-agent-prompt`)
   - `EpicsController.correctName` (`POST /api/epics/correct-name`)
   - `TasksController.aiSuggest` (`POST /api/tasks/ai-suggest` — also a stub)
   - `RemunerationController.generateEstimate` (`POST /api/remuneration/estimate` — also a stub)
3. **DTO casing inconsistency**: `UpdateClientDto` uses `project_id` / `login_id` while `CreateClientDto` uses `projectId` / `loginId`.
4. **SSR Supabase bypass**: `app/(dashboard)/project/[id]/page.tsx` queries Supabase directly via `createAdminClient()` instead of checking `isNestBackendEnabled()`.

### C. Code Without Spec Coverage
- `packages/mcp/` (standalone MCP server package, Supabase-backed) and `app/api/mcp/route.ts`.
- `lib/email/templates/*` (Next.js email templates used by legacy `app/api/*` routes).
