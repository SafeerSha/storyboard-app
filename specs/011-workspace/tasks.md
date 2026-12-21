# Tasks: Workspace Overview, Notifications, Settings, AI & Media (`011-workspace`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

- [ ] **T001** [P] Write/verify unit & e2e tests for `WorkspaceController` (`overview`, `notifications`, `settings`, `media/upload` MIME/size limits) in `backend/test/`.
- [ ] **T002** Add `class-validator` DTOs (`workspace.dto.ts`) for `PATCH /api/settings`, `POST /api/bot/chat`, `POST /api/generate-stories`, `POST /api/ai/agent-prompt`, and `POST /api/ai/epic-agent-prompt` so `ValidationPipe` does not strip/reject fields.
- [ ] **T003** Resolve `[NEEDS CLARIFICATION]` on `POST /api/media/upload` folder sanitization and actor restrictions.
