# Implementation Plan: Projects, Team Members, Notes & Meetings (`002-projects`)

**Branch**: `002-projects` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary
Covers the NestJS `ProjectsModule` and `ProjectAccessService`, plus the Next.js projects list, project workspace, notes, and meetings UI.

## Technical Context
- **Backend**: NestJS 12 (`backend/src/modules/projects/`), Prisma 7 (`Project`, `ProjectTeamMember`, `ProjectNote`, `ProjectMeeting`, `ProjectMeetingEvent`, `Story`, `Epic`, `FreelancerProfile`), `ProjectAccessService`.
- **Frontend**: Next.js 15 App Router (`app/(dashboard)/projects/page.tsx`, `app/(dashboard)/project/[id]/page.tsx`, `app/(dashboard)/projects/[id]/page.tsx`, `app/(dashboard)/meetings/page.tsx`), `ProjectWorkspace.tsx`, `ProjectNotesWorkspace.tsx`, `ProjectMeetingsTab.tsx`, `AdminMeetingsWorkspace.tsx`.
- **Testing**: Vitest unit + e2e (`backend/test/`).

## Backend Architecture

### Endpoints (`@Controller('projects')`, global prefix `/api`)

| Method & Route | Auth / Actors | Request DTO | Response / Status |
|---|---|---|---|
| `GET /api/projects` | `AuthGuard` (all actors, scoped) | — | `200` `{ projects, isSuperAdmin, freelancers }` |
| `POST /api/projects` | `freelancer`, `super_admin` | `CreateProjectDto` | `201` `Project` |
| `GET /api/projects/:id` | `AuthGuard` + `assertProjectAccess` | — | `200` `Project` (with relations) |
| `PATCH /api/projects/:id` | `freelancer`, `super_admin` + owner/admin | `UpdateProjectDto` | `200` `Project` |
| `DELETE /api/projects/:id` | `freelancer`, `super_admin` + owner/admin | — | `200` `{ ok: true }` |
| `GET /api/projects/:id/assignees` | `AuthGuard` + `assertProjectAccess` | — | `200` assignees list |
| `GET /api/projects/:id/feedback-counts` | `AuthGuard` + `assertProjectAccess` | — | `200` feedback counts |
| `GET /api/projects/:id/stories/options` | `AuthGuard` + `assertProjectAccess` | — | `200` story options |
| `GET /api/projects/:id/remuneration` | `AuthGuard` + `assertProjectAccess` | — | `200` project remuneration |
| `GET /api/projects/:id/team-members` | `AuthGuard` + `assertProjectAccess` | — | `200` team members |
| `POST /api/projects/:id/team-members` | `freelancer`, `super_admin` + owner/admin | `AddProjectTeamMemberDto` | `201` `ProjectTeamMember` |
| `DELETE /api/projects/:id/team-members` | `freelancer`, `super_admin` + owner/admin | `?teamUserId=UUID` | `200` `{ ok: true }` |
| `GET /api/projects/:id/notes` | `AuthGuard` + `assertProjectAccess` | — | `200` `ProjectNote[]` |
| `POST /api/projects/:id/notes` | `AuthGuard` + `assertProjectAccess` | `CreateProjectNoteDto` | `201` `ProjectNote` |
| `PATCH /api/projects/:id/notes/:noteId` | `AuthGuard` + `assertProjectAccess` | `UpdateProjectNoteDto` | `200` `ProjectNote` |
| `DELETE /api/projects/:id/notes/:noteId` | `freelancer`, `super_admin` + owner/admin | — | `200` `{ ok: true }` |
| `GET /api/projects/:id/meetings` | `AuthGuard` + `assertProjectAccess` | — | `200` `ProjectMeeting[]` |
| `POST /api/projects/:id/meetings` | `AuthGuard` + `assertProjectAccess` | `CreateProjectMeetingDto` | `201` `ProjectMeeting` |
| `PATCH /api/projects/:id/meetings/:meetingId` | `AuthGuard` + `assertProjectAccess` | `UpdateProjectMeetingDto` | `200` `ProjectMeeting` |
| `DELETE /api/projects/:id/meetings/:meetingId` | `freelancer`, `super_admin` + owner/admin | — | `200` `{ ok: true }` |
| `POST /api/projects/:id/meetings/:meetingId/share` | `AuthGuard` + `assertProjectAccess` | `ShareMeetingDto` | `201` share result |

### Providers & Module Dependencies
- `ProjectsModule` exports `ProjectsService`; depends on global `PrismaModule` and `CommonAuthModule` (`ProjectAccessService`).

## Frontend Architecture
- **Routes**:
  - `/projects` (`app/(dashboard)/projects/page.tsx`): **CSR** (`"use client"`) — fetches `/api/projects`, supports card/table view, search/filter/sort, create/edit/delete modals, `ProjectCardSkeleton` loading state, `EmptyState`, and `toast` notifications.
  - `/project/[id]` (`app/(dashboard)/project/[id]/page.tsx`) & `/projects/[id]`: **SSR** shell loading project, stories, epics, notes, and reviewers, passing initial data to `ProjectWorkspace` (CSR).
  - `/meetings` (`app/(dashboard)/meetings/page.tsx`): **CSR** `AdminMeetingsWorkspace`.
