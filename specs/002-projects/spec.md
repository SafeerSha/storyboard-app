# Feature Specification: Projects, Team Members, Notes & Meetings (`002-projects`)

**Feature Branch**: `002-projects`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/projects/*`, `backend/src/common/auth/project-access.service.ts`, `app/(dashboard)/projects/page.tsx`, `app/(dashboard)/projects/[id]/page.tsx`, `app/(dashboard)/project/[id]/page.tsx`, `app/(dashboard)/meetings/page.tsx`, `components/ProjectWorkspace.tsx`, `components/notes/*`, `components/meetings/*`

## User Scenarios & Testing

### User Story 1 - Project List & Lifecycle Management (Priority: P1)
A freelancer or super admin views their projects with aggregated story/epic counts, creates a new project, updates project metadata/status, or deletes a project.

**Why this priority**: Projects are the top-level container for epics, stories, notes, meetings, tasks, and remuneration.

**Independent Test**: Call `POST /api/projects`, `GET /api/projects`, `GET /api/projects/:id`, `PATCH /api/projects/:id`, and `DELETE /api/projects/:id` as an authenticated freelancer/super admin and verify scoping and aggregated counts.

**Acceptance Scenarios**:
1. **Given** an authenticated freelancer, **When** `GET /api/projects` is called, **Then** only projects owned by that freelancer are returned with `total`, `approved`, `review`, `epics` counts and `owner` metadata.
2. **Given** a `super_admin`, **When** `GET /api/projects` is called, **Then** all projects are returned along with `isSuperAdmin: true` and `freelancers` list.
3. **Given** a `team_user` or `client`, **When** `GET /api/projects` is called, **Then** only assigned projects (`ProjectTeamMember` or `actor.projectId`) are returned.
4. **Given** a freelancer creating a project with `owner_id` set, **When** `POST /api/projects` is called, **Then** `owner_id` is ignored and `actor.id` is used (only `super_admin` may assign another `owner_id`).

---

### User Story 2 - Project Team Membership & Workspace Metadata (Priority: P2)
A project owner or super admin assigns or removes `TeamUser` members on a project and reads project assignees, feedback counts, story options, and remuneration summary.

**Why this priority**: Controls who can access the project in the Team Portal and populates workspace selectors.

**Independent Test**: Call `POST /api/projects/:id/team-members`, `GET /api/projects/:id/team-members`, and `DELETE /api/projects/:id/team-members?teamUserId=...`.

**Acceptance Scenarios**:
1. **Given** a project owner or `super_admin`, **When** `POST /api/projects/:id/team-members` is called with a valid `teamUserId`, **Then** the `ProjectTeamMember` link is created.
2. **Given** a non-owner freelancer, **When** attempting to add/remove team members or update/delete the project, **Then** `ProjectAccessService.assertProjectOwnerOrAdmin` returns `403 Forbidden`.

---

### User Story 3 - Project Notes & Meetings (Priority: P2)
Authorized project participants create, view, update, and delete project notes (`isClientVisible`, `tags`, `epicId`, `status`) and schedule, update, share, or delete project meetings (`demo`, `planning`, `discussion`).

**Why this priority**: Captures client/team requirements and meeting schedules directly inside the project workspace.

**Independent Test**: Create, list, update, and delete a project note (`/api/projects/:id/notes*`) and meeting (`/api/projects/:id/meetings*`).

**Acceptance Scenarios**:
1. **Given** an actor with project access, **When** `POST /api/projects/:id/notes` is called, **Then** a `ProjectNote` is created under the project.
2. **Given** an actor with project access, **When** `POST /api/projects/:id/meetings` is called with valid `meetingType`, `platform`, `startAt`, `endAt`, **Then** a `ProjectMeeting` is created.
3. **Given** a `team_user` or `client`, **When** `DELETE /api/projects/:id/notes/:noteId` or `DELETE /api/projects/:id/meetings/:meetingId` is called, **Then** `AuthGuard` returns `403 Forbidden` (restricted to `freelancer` / `super_admin`).

---

### Edge Cases
- **SSR Supabase bypass on `/project/[id]`**: [app/(dashboard)/project/[id]/page.tsx](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/app/(dashboard)/project/[id]/page.tsx) currently queries Supabase directly via `createAdminClient()` instead of checking `isNestBackendEnabled()` + `backendFetchJson`. [NEEDS CLARIFICATION: Confirm cutover timeline for migrating `/project/[id]/page.tsx` SSR data loading to NestJS.]
- **Legacy Note Conversion & Note Images**: Legacy Next.js routes exist for `/api/projects/[id]/notes/[noteId]/convert/preview`, `convert/commit`, and `images`, which are not yet in `ProjectsController`. [NEEDS CLARIFICATION: Are note-to-story AI conversion and note image endpoints planned for `ProjectsModule` or `WorkspaceModule`?]
- **Non-UUID `:id` params**: All `:id`, `:noteId`, `:meetingId`, and `teamUserId` params use `ParseUUIDPipe`, returning `400 Bad Request` for malformed UUIDs.

## Requirements

### Functional Requirements
- **FR-001**: System MUST scope project listing and access by actor type (`super_admin`, `freelancer` owner, `team_user` via `ProjectTeamMember`, `client` via `actor.projectId`).
- **FR-002**: System MUST enforce `ProjectAccessService.assertProjectOwnerOrAdmin` on project mutations (`PATCH`, `DELETE`, team-member management).
- **FR-003**: System MUST validate all project, note, and meeting payloads with `class-validator` DTOs.
- **FR-004**: System MUST aggregate story counts (`total`, `approved`, `review`) and epic counts per project in `GET /api/projects`.

### Key Entities
- **`Project`**: `id`, `ownerId`, `name`, `description`, `status`, `createdAt`, `updatedAt`.
- **`ProjectTeamMember`**: Join table linking `Project` and `TeamUser` (`@@unique([projectId, teamUserId])`).
- **`ProjectNote`**: `id`, `projectId`, `epicId`, `title`, `content`, `tags`, `status` (`active` | `converted` | `archived`), `isClientVisible`.
- **`ProjectMeeting`** & **`ProjectMeetingEvent`**: `id`, `projectId`, `title`, `agenda`, `meetingType`, `platform`, `meetingUrl`, `startAt`, `endAt`, `timezone`, `invitationMessage`, `internalNote`.

## Success Criteria

### Measurable Outcomes
- **SC-001**: Unauthorized cross-tenant project access returns `403 Forbidden` (or `404` when project does not exist).
- **SC-002**: `GET /api/projects` returns accurate story/epic counts matching `Story` and `Epic` table rows.
