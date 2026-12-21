# Implementation Plan: Tasks & Global Meetings (`005-tasks`)

**Branch**: `005-tasks` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller()`, prefix `/api`)

| Method & Route | Auth | Request DTO / Params | Response / Status |
|---|---|---|---|
| `GET /api/tasks` | `AuthGuard` | `?projectId?` | `200` `Task[]` |
| `POST /api/tasks` | `AuthGuard` + `assertProjectAccess` | `CreateTaskDto` | `201` `Task` |
| `POST /api/tasks/batch` | `AuthGuard` | `BatchTasksDto` | `201` batch result |
| `POST /api/tasks/ai-suggest` | `AuthGuard` | `{ projectId, storyId? }` (no DTO) | `201` `{ suggestions: [], projectId, storyId }` |
| `GET /api/tasks/:id` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `Task` |
| `PATCH /api/tasks/:id` | `AuthGuard` + `assertProjectAccess` | `UpdateTaskDto` | `200` `Task` |
| `DELETE /api/tasks/:id` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `{ ok: true }` |
| `GET /api/tasks/:id/notes` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `TaskNote[]` |
| `POST /api/tasks/:id/notes` | `AuthGuard` + `assertProjectAccess` | `CreateTaskNoteDto` | `201` `TaskNote` |
| `GET /api/tasks/:id/attachments` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `TaskAttachment[]` |
| `POST /api/tasks/:id/attachments` | `AuthGuard` + `assertProjectAccess` | `CreateTaskAttachmentDto` | `201` `TaskAttachment` |
| `DELETE /api/tasks/:id/attachments/:attachmentId` | `AuthGuard` + `assertProjectAccess` | `id: UUID`, `attachmentId: UUID` | `200` `{ ok: true }` |
| `GET /api/meetings` | `AuthGuard` | — | `200` `ProjectMeeting[]` |

## Frontend Architecture
- **Routes**: `/tasks` (`app/(dashboard)/tasks/page.tsx`, CSR) rendering `TasksWorkspace`, `TaskKanbanBoard`, `TaskTableView`, `TaskCard`, `TaskModal`, `TaskDetailDrawer`.
