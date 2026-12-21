# Implementation Plan: Epics & Epic Discussions (`004-epics`)

**Branch**: `004-epics` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller('epics')`, prefix `/api`)

| Method & Route | Auth | Request DTO / Params | Response / Status |
|---|---|---|---|
| `GET /api/epics` | `AuthGuard` + `assertProjectAccess` | `?projectId=UUID` | `200` `Epic[]` |
| `POST /api/epics` | `AuthGuard` + `assertProjectAccess` | `CreateEpicDto` | `201` `Epic` |
| `POST /api/epics/correct-name` | `AuthGuard` | `{ name: string }` (no DTO) | `201` `{ name }` |
| `PATCH /api/epics/:id` | `AuthGuard` + `assertProjectAccess` | `UpdateEpicDto` | `200` `Epic` |
| `DELETE /api/epics/:id` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `{ ok: true }` |
| `GET /api/epics/:id/feedback` | `AuthGuard` + `assertProjectAccess` | `id: UUID` | `200` `EpicFeedbackThread[]` |
| `POST /api/epics/:id/feedback` | `AuthGuard` + `assertProjectAccess` | `CreateEpicFeedbackDto` | `201` thread/message |
| `PATCH /api/epics/:id/feedback/threads/:threadId` | `AuthGuard` + `assertProjectAccess` | `UpdateEpicFeedbackThreadDto` | `200` thread |
| `DELETE /api/epics/:id/feedback/messages/:messageId` | `AuthGuard` + `assertProjectAccess` | `id: UUID`, `messageId: UUID` | `200` `{ ok: true }` |

## Frontend Architecture
- **Routes**: `/project/[id]/epics/[epicId]/discussion` and `/team/epics/[epicId]/discussion` (SSR/CSR), plus `EpicFolder`, `EpicKanbanBoard`, `EpicKanbanCard`, `EpicFeedbackThread`, `EpicMediaModal`, `AiEpicAgentPromptModal` inside `ProjectWorkspace` / `TeamWorkspace`.
