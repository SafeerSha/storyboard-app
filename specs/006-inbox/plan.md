# Implementation Plan: Project Inbox & Ideation (`006-inbox`)

**Branch**: `006-inbox` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller('inbox')`, `@AllowedActors('freelancer', 'super_admin', 'team_user')`, prefix `/api`)

| Method & Route | Request DTO / Params | Response / Status |
|---|---|---|
| `GET /api/inbox` | — | `200` `ProjectInboxItem[]` |
| `POST /api/inbox` | `CreateInboxItemDto` | `201` `ProjectInboxItem` |
| `GET /api/inbox/:id` | `id: UUID` | `200` `ProjectInboxItem` |
| `PATCH /api/inbox/:id` | `UpdateInboxItemDto` | `200` `ProjectInboxItem` |
| `DELETE /api/inbox/:id` | `id: UUID` | `200` `{ ok: true }` |
| `POST /api/inbox/:id/convert` | `id: UUID` | `201` converted `Project` |
| `GET /api/inbox/:id/links` | `id: UUID` | `200` `ProjectInboxLink[]` |
| `POST /api/inbox/:id/links` | `CreateInboxLinkDto` | `201` `ProjectInboxLink` |
| `DELETE /api/inbox/:id/links/:linkId` | `id: UUID`, `linkId: UUID` | `200` `{ ok: true }` |
| `GET /api/inbox/:id/members` | `id: UUID` | `200` `ProjectInboxMember[]` |
| `POST /api/inbox/:id/members` | `AddInboxMemberDto` | `201` `ProjectInboxMember` |
| `DELETE /api/inbox/:id/members/:memberId` | `id: UUID`, `memberId: UUID` | `200` `{ ok: true }` |
| `GET /api/inbox/:id/conversations` | `id: UUID` | `200` `ProjectInboxConversation[]` |
| `POST /api/inbox/:id/conversations` | `CreateConversationDto` | `201` `ProjectInboxConversation` |
| `GET /api/inbox/:id/conversations/:convId/messages` | `id: UUID`, `convId: UUID` | `200` `ProjectInboxMessage[]` |
| `POST /api/inbox/:id/conversations/:convId/messages` | `CreateInboxMessageDto` | `201` `ProjectInboxMessage` |
| `GET /api/inbox/:id/insights` | `id: UUID` | `200` `ProjectInboxInsight[]` |
| `POST /api/inbox/:id/insights` | `CreateInboxInsightDto` | `201` `ProjectInboxInsight` |
| `DELETE /api/inbox/:id/insights/:insightId` | `id: UUID`, `insightId: UUID` | `200` `{ ok: true }` |

## Frontend Architecture
- **Routes**: `/inbox` (`app/(dashboard)/inbox/page.tsx`) and `/inbox/[id]` (`app/(dashboard)/inbox/[id]/page.tsx`) using CSR workspaces (`InboxCard`, `CaptureIdeaModal`, `ConvertToProjectModal`, `AddCollaboratorModal`, `InboxAiWorkspace`, `InboxDiscussionWorkspace`, `InboxInsightsWorkspace`, `InboxPeopleWorkspace`).
