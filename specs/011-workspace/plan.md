# Implementation Plan: Workspace Overview, Notifications, Settings, AI & Media (`011-workspace`)

**Branch**: `011-workspace` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller()`, prefix `/api`)

| Method & Route | Auth / Actors | Body / Params | Response / Status |
|---|---|---|---|
| `GET /api/overview` | `freelancer`, `super_admin` | — | `200` `{ projects, stories, epics, openTasks, upcomingMeetings }` |
| `GET /api/notifications` | `AuthGuard` | — | `200` `{ notifications, unreadCount }` |
| `PATCH /api/notifications/:id/read` | `AuthGuard` | `id: UUID` | `200` update count |
| `GET /api/settings` | `freelancer`, `super_admin` | — | `200` profile settings |
| `PATCH /api/settings` | `freelancer`, `super_admin` | inline `{ name?, fullName?, emailFrom? }` | `200` updated profile |
| `GET /api/bot/conversations` | `AuthGuard` | — | `200` `WorkspaceBotConversation[]` |
| `POST /api/bot/chat` | `AuthGuard` | inline `{ conversationId?, message, projectId? }` | `201` `{ conversationId, status, reply }` |
| `POST /api/generate-stories` | `freelancer`, `super_admin` | inline `{ requirement, projectId }` | `201` `{ projectId, requirement, stories }` |
| `POST /api/ai/agent-prompt` | `freelancer`, `super_admin` | inline `{ storyId }` | `201` `{ storyId, prompt }` |
| `POST /api/ai/epic-agent-prompt` | `freelancer`, `super_admin` | inline `{ epicId }` | `201` `{ epicId, prompt }` |
| `POST /api/media/upload` | `AuthGuard` | multipart `file` + `{ folder? }` | `201` uploaded URL/key |

## Frontend Architecture
- **Routes**: `/` (`app/(dashboard)/page.tsx` -> `OverviewWorkspace`), `/settings` (`app/(dashboard)/settings/page.tsx`), plus global `NotificationCenter`, `WorkspaceCopilot`, `GenerateStoriesModal`, `MediaUploadZone`.
