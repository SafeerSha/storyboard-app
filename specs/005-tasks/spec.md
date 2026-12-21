# Feature Specification: Tasks & Global Meetings (`005-tasks`)

**Feature Branch**: `005-tasks`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/tasks/*`, `app/(dashboard)/tasks/page.tsx`, `components/tasks/*`

## User Scenarios & Testing

### User Story 1 - Task CRUD & Batch Updates (Priority: P1)
Authorized users list tasks (all accessible projects or filtered by `projectId`), create tasks linked to a project and optional story, update status/priority/category/dueDate/assignees, batch-update multiple tasks, or delete tasks.

**Why this priority**: Tracks execution work items across Kanban and Table views (`/tasks`).

**Independent Test**: Call `POST /api/tasks`, `GET /api/tasks`, `PATCH /api/tasks/:id`, `POST /api/tasks/batch`, and `DELETE /api/tasks/:id`.

---

### User Story 2 - Task Notes, Attachments & Cross-Project Meetings (Priority: P2)
Users add and view notes on a task, attach and remove file metadata (`fileUrl`, `fileKey`, `fileType`, `fileSize`), and list all meetings across accessible projects (`GET /api/meetings`).

**Why this priority**: Supports collaboration and file context on tasks and global meeting visibility.

**Independent Test**: Call `POST /api/tasks/:id/notes`, `POST /api/tasks/:id/attachments`, `DELETE /api/tasks/:id/attachments/:attachmentId`, and `GET /api/meetings`.

---

### Edge Cases
- **`POST /api/tasks/ai-suggest` stub**: Currently returns `{ suggestions: [], projectId, storyId }` without a `class-validator` DTO or AI call. [NEEDS CLARIFICATION: Should `ai-suggest` use `AiService` (Gemini) to generate task suggestions and validate input with a DTO?]
- **`BatchTasksDto.taskIds`**: Validated with `@IsArray()` without `@IsUUID('4', { each: true })`.

## Requirements
- **FR-001**: System MUST validate task statuses (`todo`, `in_progress`, `in_review`, `done`), priorities (`low`, `medium`, `high`, `urgent`), and categories (`frontend`, `backend`, `fullstack`, `test`).
- **FR-002**: System MUST enforce `ProjectAccessService.assertProjectAccess` on all task, note, attachment, and meeting queries/mutations.

### Key Entities
- **`Task`**: `id`, `projectId`, `storyId`, `title`, `description`, `status`, `priority`, `category`, `dueDate`, `assigneeId`, `assigneeType`, `assigneeName`, `assignees` (JSON).
- **`TaskNote`**, **`TaskAttachment`**, and **`ProjectMeeting`** (read via `GET /api/meetings`).

## Success Criteria
- **SC-001**: Batch updates atomically update all authorized `taskIds` and reject unauthorized project tasks.
- **SC-002**: `/tasks` Kanban and Table views reflect task status/priority updates immediately.
