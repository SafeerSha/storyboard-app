# Tasks: User Stories, Revisions, Feedback & Reviewers (`003-stories`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

## Phase 1: Contract & Security Verification Tasks
- [ ] **T001** [P] Write/verify unit tests for `StoriesService` (`list`, `create`, `update` transaction + `StoryRevision` increment, `remove`) in `backend/src/modules/stories/stories.service.spec.ts`.
- [ ] **T002** [P] Write/verify unit tests for story feedback threads (`addFeedback`, `updateFeedbackThread`, `addFeedbackMessage`, `deleteFeedbackMessage`) and reviewers (`assignReviewer`, `removeReviewer`) in `backend/src/modules/stories/stories.service.spec.ts`.
- [ ] **T003** Write e2e tests for `/api/stories*` and `/api/feedback/*` endpoints including cross-project `403` isolation in `backend/test/`.

## Phase 2: Clarification & Security Hardening Tasks (Pending User Decision)
- [ ] **T004** Resolve `[NEEDS CLARIFICATION]` on whether `client` actors should be blocked via `@AllowedActors(...)` from `POST/PATCH/DELETE /api/stories` and `/api/stories/:id/reviewers`.
