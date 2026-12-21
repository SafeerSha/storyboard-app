# Feature Specification: Project Inbox & Ideation (`006-inbox`)

**Feature Branch**: `006-inbox`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/inbox/*`, `app/(dashboard)/inbox/page.tsx`, `app/(dashboard)/inbox/[id]/page.tsx`, `components/inbox/*`

## User Scenarios & Testing

### User Story 1 - Inbox Item Lifecycle & Project Conversion (Priority: P1)
Freelancers, super admins, and team users capture ideas/upcoming projects in the Inbox, update status (`inbox`, `exploring`, `researching`, `planned`, `ready`, `archived`) and research notes, and convert an inbox item into a full `Project` (`POST /api/inbox/:id/convert`).

**Why this priority**: Entry point for pre-project ideation and scoping.

**Independent Test**: Create an inbox item (`POST /api/inbox`), update it (`PATCH /api/inbox/:id`), and convert it (`POST /api/inbox/:id/convert`).

---

### User Story 2 - Collaborators, Reference Links, Discussions & AI Insights (Priority: P2)
Authorized inbox participants manage reference links (`/links`), collaborator members (`/members`), discussion threads/messages (`/conversations*`), and saved AI insights (`/insights`).

**Why this priority**: Supports collaborative discovery before committing to a project.

**Independent Test**: Add a link, add a member, create a conversation, post a message, and save/delete an insight.

---

### Edge Cases
- **Legacy AI threads & collaborator-candidates**: Legacy Next.js routes exist for `/api/inbox/[id]/ai/threads*` and `/api/inbox/[id]/collaborator-candidates`, which are not yet in `InboxController`. [NEEDS CLARIFICATION: Confirm whether these are replaced by `/conversations` or pending migration to `InboxModule`.]
- **Client access**: `@AllowedActors('freelancer', 'super_admin', 'team_user')` blocks `client` actors at the controller level (`403 Forbidden`).

## Requirements
- **FR-001**: System MUST restrict all `/api/inbox*` endpoints to `freelancer`, `super_admin`, and `team_user` actors.
- **FR-002**: System MUST validate `type`, `status`, `priority`, URLs (`@IsUrl()`), and UUIDs via `class-validator` DTOs and `ParseUUIDPipe`.
- **FR-003**: System MUST convert an inbox item into a `Project` atomically via `POST /api/inbox/:id/convert`.

### Key Entities
- **`ProjectInboxItem`**, **`ProjectInboxLink`**, **`ProjectInboxMember`**, **`ProjectInboxConversation`**, **`ProjectInboxMessage`**, **`ProjectInboxInsight`**.

## Success Criteria
- **SC-001**: `client` actors receive `403 Forbidden` on all `/api/inbox*` endpoints.
- **SC-002**: Converting an inbox item creates a `Project` linked to the inbox item.
