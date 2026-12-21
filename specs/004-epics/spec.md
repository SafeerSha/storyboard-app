# Feature Specification: Epics & Epic Discussions (`004-epics`)

**Feature Branch**: `004-epics`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/epics/*`, `app/(dashboard)/project/[id]/epics/[epicId]/discussion/page.tsx`, `app/team/epics/[epicId]/discussion/page.tsx`, `components/epics/*`

## User Scenarios & Testing

### User Story 1 - Epic CRUD & Ordering (Priority: P1)
Authorized project participants list epics for a project, create new epics with priority and sort order, update epic details/status/priority/sortOrder, or delete an epic.

**Why this priority**: Epics group user stories into trackable feature areas and drive the Kanban board.

**Independent Test**: Call `POST /api/epics`, `GET /api/epics?projectId=...`, `PATCH /api/epics/:id`, and `DELETE /api/epics/:id`.

---

### User Story 2 - Epic Feedback & Discussion Threads (Priority: P2)
Project participants view, post, resolve/reopen, and delete messages in epic-level feedback threads (`/project/[id]/epics/[epicId]/discussion` and `/team/epics/[epicId]/discussion`).

**Why this priority**: Supports architectural/scope discussions at the epic level across freelancers and team members.

**Independent Test**: Call `POST /api/epics/:id/feedback`, `GET /api/epics/:id/feedback`, `PATCH /api/epics/:id/feedback/threads/:threadId`, and `DELETE /api/epics/:id/feedback/messages/:messageId`.

---

### Edge Cases
- **`POST /api/epics/correct-name` inline body**: `EpicsController.correctName` accepts `@Body() body: { name: string }` without a `class-validator` DTO (meaning `ValidationPipe` `whitelist: true` strips `name` unless a DTO is used). [NEEDS CLARIFICATION: Confirm if `correct-name` should use a `CorrectEpicNameDto` and whether AI name correction is expected.]
- **Actor permissions**: `EpicsController` relies solely on `ProjectAccessService.assertProjectAccess` without `@AllowedActors(...)`. [NEEDS CLARIFICATION: Should `client` actors be restricted from creating/updating/deleting epics?]

## Requirements
- **FR-001**: System MUST scope all epic and epic feedback operations to authorized project participants via `ProjectAccessService.assertProjectAccess`.
- **FR-002**: System MUST validate `projectId`, `id`, `threadId`, and `messageId` with `ParseUUIDPipe`.
- **FR-003**: System MUST support epic priorities (`low`, `medium`, `high`), `sortOrder`, and feedback thread statuses (`open`, `resolved`).

### Key Entities
- **`Epic`**: `id`, `projectId`, `name`, `description`, `status`, `priority` (`low` | `medium` | `high`), `sortOrder`.
- **`EpicFeedbackThread`** & **`EpicFeedbackMessage`**: Thread status (`open` | `resolved`) and messages.

## Success Criteria
- **SC-001**: Cross-project epic access returns `403 Forbidden`.
- **SC-002**: Epic feedback threads transition cleanly between `open` and `resolved`.
