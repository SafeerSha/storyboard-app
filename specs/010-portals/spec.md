# Feature Specification: Client & Team Portals (`010-portals`)

**Feature Branch**: `010-portals`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/portals/*`, `app/client/*`, `app/team/*`, `components/ClientStoryReview.tsx`, `components/TeamWorkspace.tsx`, `components/layout/Client*`, `components/layout/Team*`

## User Scenarios & Testing

### User Story 1 - Client Portal Review & Self-Service Password (Priority: P1)
An authenticated `client` views their assigned project (`GET /api/client/project`), stories (`GET /api/client/stories`), client-visible notes (`GET /api/client/notes`), remuneration/installments (`GET /api/client/remuneration`), and review counts (`GET /api/client/counts`), approves stories or requests changes with a comment, sets their password (`/client/set-password`), and logs out.

**Why this priority**: Core client sign-off and visibility portal.

**Independent Test**: Authenticate as `client`, fetch `/api/client/project`, `/api/client/stories`, `/api/client/counts`, approve a story, request changes on a story, and call `/api/client/set-password`.

---

### User Story 2 - Team Portal Projects, Reviews & Splits (Priority: P1)
An authenticated `team_user` lists assigned projects (`GET /api/team/projects`), project epics (`GET /api/team/epics`), assigned story reviews (`GET /api/team/reviews`, `GET /api/team/reviews/count`), approves assigned stories (`POST /api/team/stories/:storyId/approve`), views their remuneration splits (`GET /api/team/projects/:id/remuneration`), and logs out.

**Why this priority**: Core developer/reviewer workspace.

**Independent Test**: Authenticate as `team_user`, fetch `/api/team/projects`, `/api/team/reviews`, approve an assigned story, and fetch `/api/team/projects/:id/remuneration`.

---

### Edge Cases
- **Legacy client portal routes not yet in NestJS**: `/api/client/action`, `/api/client/feedback/inbox`, `/api/client/stories/paginated`, and `/api/client/remuneration/action` exist in `app/api/client/*` but are not yet in `ClientPortalController`. [NEEDS CLARIFICATION: Confirm cutover plan for these endpoints.]
- **Portal cookie clearing**: `ClientPortalController.logout` and `TeamPortalController.logout` clear their respective cookies with `{ path: '/' }` (without `httpOnly`/`sameSite`/`secure` options unlike `AuthController.logout`).

## Requirements
- **FR-001**: System MUST isolate `ClientPortalController` to `@AllowedActors('client')` and scope all queries to `actor.projectId`.
- **FR-002**: System MUST isolate `TeamPortalController` to `@AllowedActors('team_user')` and scope queries to `ProjectTeamMember` and `StoryReviewer` (`actor.id`).
- **FR-003**: System MUST record `StoryComment` atomically in a transaction when a client requests changes.

### Key Entities
- **`Client`**, **`TeamUser`**, **`Project`**, **`Story`**, **`StoryComment`**, **`StoryReviewer`**, **`ProjectNote`**, **`Remuneration`**, **`RemunerationSplit`**.

## Success Criteria
- **SC-001**: `client` cannot access `/api/team/*` (`403`), and `team_user` cannot access `/api/client/*` (`403`).
- **SC-002**: A `client` can only approve/request-changes on stories belonging to `actor.projectId`.
