# Feature Specification: Workspace Overview, Notifications, Settings, AI & Media (`011-workspace`)

**Feature Branch**: `011-workspace`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/workspace/*`, `backend/src/common/services/*`, `app/(dashboard)/page.tsx`, `app/(dashboard)/settings/page.tsx`, `components/overview/OverviewWorkspace.tsx`, `components/notifications/NotificationCenter.tsx`, `components/bot/WorkspaceCopilot.tsx`, `components/media/MediaUploadZone.tsx`, `components/GenerateStoriesModal.tsx`

## User Scenarios & Testing

### User Story 1 - Dashboard Overview, Notifications & Profile Settings (Priority: P1)
A freelancer/super admin loads the dashboard overview (`GET /api/overview`), views and updates their profile/email settings (`GET/PATCH /api/settings`), and any authenticated user lists and marks notifications as read (`GET /api/notifications`, `PATCH /api/notifications/:id/read`).

**Why this priority**: Powers the home dashboard (`/`) and global notification bell.

---

### User Story 2 - AI Copilot, Story Generation & Agent Prompts (Priority: P2)
Users chat with the Workspace Copilot (`GET /api/bot/conversations`, `POST /api/bot/chat`), and freelancers/super admins generate user stories from requirements (`POST /api/generate-stories`) or generate coding-agent prompts for stories/epics (`POST /api/ai/agent-prompt`, `POST /api/ai/epic-agent-prompt`) via `AiService` (Gemini).

**Why this priority**: Core AI-assisted requirements authoring.

---

### User Story 3 - Media Upload to Cloudflare R2 (Priority: P2)
Authenticated users upload images (up to 15MB: JPEG, PNG, WebP, GIF) or videos (up to 100MB: MP4, WebM, MOV, OGG, MKV) via `POST /api/media/upload` (`StorageService` -> Cloudflare R2).

**Why this priority**: Supports visual attachments in notes, epics, and stories.

---

### Edge Cases
- **Missing `class-validator` DTOs in `WorkspaceController`**: `PATCH /api/settings`, `POST /api/bot/chat`, `POST /api/generate-stories`, `POST /api/ai/agent-prompt`, and `POST /api/ai/epic-agent-prompt` use inline TypeScript body types without `class-validator` decorators. Under global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, properties on plain inline types are stripped/rejected! [NEEDS CLARIFICATION / BUG: Confirm adding dedicated `class-validator` DTOs for `WorkspaceController`.]
- **Unauthenticated/unscoped `media/upload`**: `POST /api/media/upload` allows any authenticated actor (`client`, `team_user`, `freelancer`, `super_admin`) and accepts an arbitrary `folder` body field.

## Requirements
- **FR-001**: System MUST enforce `@AllowedActors('freelancer', 'super_admin')` on `/api/overview`, `/api/settings`, `/api/generate-stories`, and `/api/ai/*`.
- **FR-002**: System MUST enforce MIME type allowlists and file size limits (`15MB` images, `100MB` videos) on `/api/media/upload`.
- **FR-003**: System MUST scope notifications and bot conversations to `actor.id`.

### Key Entities
- **`Notification`**, **`WorkspaceBotConversation`**, **`WorkspaceBotMessage`**, **`FreelancerProfile`**.

## Success Criteria
- **SC-001**: Unsupported MIME types or oversized files on `/api/media/upload` return `400 Bad Request`.
- **SC-002**: `overview`, `settings`, `generate-stories`, and `ai/*` return `403` for `client` and `team_user`.
