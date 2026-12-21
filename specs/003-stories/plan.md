# Implementation Plan: User Stories, Revisions, Feedback & Reviewers (`003-stories`)

**Branch**: `003-stories` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary
Covers the NestJS `StoriesModule` (`StoriesController`, `StoriesService`) and frontend story cards, editor, git links, and contextual feedback components.

## Technical Context
- **Backend**: NestJS 12 (`backend/src/modules/stories/`), Prisma 7 (`Story`, `StoryRevision`, `StoryFeedbackThread`, `StoryFeedbackMessage`, `StoryReviewer`, `StoryComment`), `ProjectAccessService`.
- **Frontend**: Client Components (`StoryCard.tsx`, `StoryEditor.tsx`, `ContextualFeedbackThread.tsx`, `StoryGitLinksModal.tsx`, `AiAgentPromptModal.tsx`) inside `ProjectWorkspace.tsx` and `TeamWorkspace.tsx`.
- **Testing**: Vitest unit + e2e (`backend/test/`).

## Backend Architecture

### Endpoints (`@Controller()`, global prefix `/api`)

| Method & Route | Auth | Request DTO / Params | Response / Status |
|---|---|---|---|
| `GET /api/stories` | `AuthGuard` + `assertProjectAccess` | `?projectId=UUID&epicId?` | `200` `Story[]` |
| `POST /api/stories` | `AuthGuard` + `assertProjectAccess` | `CreateStoryDto` | `201` `Story` |
| `GET /api/stories/:id` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `Story` + `comments` + `reviewers` |
| `PATCH /api/stories/:id` | `AuthGuard` + `assertProjectAccess` | `UpdateStoryDto` | `200` `Story` (creates `StoryRevision`) |
| `DELETE /api/stories/:id` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `{ ok: true }` |
| `GET /api/stories/:id/feedback` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `StoryFeedbackThread[]` |
| `POST /api/stories/:id/feedback` | `AuthGuard` + `assertProjectAccess` | `CreateStoryFeedbackDto` | `201` thread/message |
| `DELETE /api/stories/:id/feedback/messages/:messageId` | `AuthGuard` + `assertProjectAccess` | `id: UUID`, `messageId: UUID` | `200` `{ ok: true }` |
| `GET /api/stories/:id/reviewers` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `StoryReviewer[]` |
| `POST /api/stories/:id/reviewers` | `AuthGuard` + `assertProjectAccess` | `AssignStoryReviewerDto` | `201` `StoryReviewer` |
| `DELETE /api/stories/:id/reviewers` | `AuthGuard` + `assertProjectAccess` | `?teamUserId=UUID` | `200` `{ ok: true }` |
| `GET /api/feedback/:threadId` | `AuthGuard` + `assertProjectAccess` | `threadId: UUID` | `200` `StoryFeedbackThread` |
| `PATCH /api/feedback/:threadId` | `AuthGuard` + `assertProjectAccess` | `UpdateFeedbackThreadDto` | `200` `StoryFeedbackThread` |
| `POST /api/feedback/:threadId/messages` | `AuthGuard` + `assertProjectAccess` | `AddFeedbackMessageDto` | `201` `StoryFeedbackMessage` |

### Providers & Module Dependencies
- `StoriesModule` exports `StoriesService`; depends on global `PrismaModule` and `CommonAuthModule` (`ProjectAccessService`).

## Frontend Architecture
- **Rendering**: CSR components (`StoryCard`, `StoryEditor`, `ContextualFeedbackThread`, `StoryGitLinksModal`) hydrated from `ProjectWorkspace` or `TeamWorkspace`.
- **Data Fetching & States**: `fetch('/api/stories...')` and `fetch('/api/feedback/...')` with optimistic/local loading states and `toast` error handling.
