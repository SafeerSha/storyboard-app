# Feature Specification: User Stories, Revisions, Feedback & Reviewers (`003-stories`)

**Feature Branch**: `003-stories`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/stories/*`, `components/StoryCard.tsx`, `components/StoryEditor.tsx`, `components/ContextualFeedbackThread.tsx`, `components/stories/StoryGitLinksModal.tsx`, `components/stories/AiAgentPromptModal.tsx`

## User Scenarios & Testing

### User Story 1 - Story CRUD & Revision History (Priority: P1)
Authorized project participants list stories (optionally filtered by `epicId`), create new stories, view a single story with comments and reviewers, update story fields (recording a `StoryRevision` snapshot), or delete a story.

**Why this priority**: Stories are the core requirement artifact in REQly.

**Independent Test**: Create a story (`POST /api/stories`), update it (`PATCH /api/stories/:id`) and verify a `StoryRevision` is created, then fetch (`GET /api/stories/:id`) and delete (`DELETE /api/stories/:id`).

**Acceptance Scenarios**:
1. **Given** an actor with access to `projectId`, **When** `GET /api/stories?projectId=...` (with optional `epicId`) is called, **Then** matching stories are returned ordered by `createdAt` ascending.
2. **Given** a valid `CreateStoryDto`, **When** `POST /api/stories` is called, **Then** a `Story` is created with `createdById = actor.id`, default `status = 'new'`, and empty arrays for omitted `acceptanceCriteria`, `assumptions`, `clarifications`.
3. **Given** an existing story, **When** `PATCH /api/stories/:id` is called, **Then** the story is updated and a new `StoryRevision` (`revisionNumber = latest + 1`) is persisted atomically in a Prisma transaction.

---

### User Story 2 - Contextual Story Feedback Threads (Priority: P2)
Project participants create, list, resolve/reopen, and reply to contextual feedback threads anchored to `acceptance_criteria`, `assumption`, `clarification`, or `general` sections of a story, and delete feedback messages.

**Why this priority**: Enables structured requirement review between freelancers, team members, and clients.

**Independent Test**: Post feedback (`POST /api/stories/:id/feedback`), reply (`POST /api/feedback/:threadId/messages`), toggle thread status (`PATCH /api/feedback/:threadId`), and delete a message.

**Acceptance Scenarios**:
1. **Given** a story, **When** `POST /api/stories/:id/feedback` is called without `threadId`, **Then** a new `StoryFeedbackThread` and initial `StoryFeedbackMessage` are created.
2. **Given** an existing `threadId`, **When** `PATCH /api/feedback/:threadId` is called with `status: 'open' | 'resolved'`, **Then** the thread status is updated.

---

### User Story 3 - Story Reviewer Assignment (Priority: P2)
Project participants list, assign (`teamUserId`), and remove team reviewers on a story.

**Why this priority**: Connects stories to the Team Portal review workflow (`/team/reviews`).

**Independent Test**: Assign a `teamUserId` via `POST /api/stories/:id/reviewers`, verify via `GET /api/stories/:id/reviewers`, and remove via `DELETE /api/stories/:id/reviewers?teamUserId=...`.

---

### Edge Cases
- **Actor permissions on story mutations**: `StoriesController` does not currently restrict `POST /api/stories`, `PATCH /api/stories/:id`, `DELETE /api/stories/:id`, or `POST/DELETE /api/stories/:id/reviewers` with `@AllowedActors(...)`; `StoriesService` only calls `ProjectAccessService.assertProjectAccess`. [NEEDS CLARIFICATION: Should `client` actors be blocked from creating/updating/deleting stories and assigning reviewers?]
- **`epicId` filter validation**: `GET /api/stories` validates `projectId` with `ParseUUIDPipe`, while `epicId` is an optional unvalidated string query param.

## Requirements

### Functional Requirements
- **FR-001**: System MUST enforce `ProjectAccessService.assertProjectAccess` on all story, feedback, and reviewer endpoints.
- **FR-002**: System MUST record an incremented `StoryRevision` on every `PATCH /api/stories/:id` within a database transaction.
- **FR-003**: System MUST validate story, feedback, and reviewer payloads with `class-validator` DTOs.

### Key Entities
- **`Story`**: `id`, `projectId`, `epicId`, `rawRequirement`, `title`, `description`, `acceptanceCriteria` (JSON), `assumptions` (JSON), `clarifications` (JSON), `status`, `featureBranch`, `pullRequestUrl`, `clientReviewStatus`, `teamReviewStatus`.
- **`StoryRevision`**: `id`, `storyId`, `revisionNumber`, snapshot fields.
- **`StoryFeedbackThread`** & **`StoryFeedbackMessage`**: Contextual threads (`sectionType`, `itemId`, `itemText`, `status`) and replies.
- **`StoryReviewer`**: Join table linking `Story` and `TeamUser`.

## Success Criteria

### Measurable Outcomes
- **SC-001**: Every story update increments `StoryRevision.revisionNumber` atomically.
- **SC-002**: Cross-project story, feedback, and reviewer access is rejected with `403 Forbidden`.
