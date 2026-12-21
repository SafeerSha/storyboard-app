# Tasks: Projects, Team Members, Notes & Meetings (`002-projects`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

## Phase 1: Contract & Security Verification Tasks
- [ ] **T001** [P] Write/verify unit tests for `ProjectAccessService` (`assertProjectAccess`, `assertProjectOwnerOrAdmin`) across `super_admin`, `freelancer` owner, non-owner `freelancer`, `team_user` (member vs non-member), and `client` (matching vs mismatched `projectId`) in `backend/src/common/auth/project-access.service.spec.ts`.
- [ ] **T002** [P] Write/verify unit tests for `ProjectsService` (`list` count aggregation, `create` `owner_id` spoofing protection, `notes`, `meetings`, `team-members`) in `backend/src/modules/projects/projects.service.spec.ts`.
- [ ] **T003** Write e2e tests for `/api/projects*` endpoints including UUID validation and `403` portal boundaries in `backend/test/`.

## Phase 2: Clarification & Cutover Tasks (Pending User Decision)
- [ ] **T004** Resolve `[NEEDS CLARIFICATION]` on migrating SSR data fetching in `app/(dashboard)/project/[id]/page.tsx` from `createAdminClient()` to `backendFetchJson` when `USE_NEST_BACKEND=true`.
- [ ] **T005** Resolve `[NEEDS CLARIFICATION]` on whether legacy note conversion (`/notes/[noteId]/convert/*`) and note image routes belong in `ProjectsModule` or `WorkspaceModule`.
