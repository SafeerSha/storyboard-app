# Feature Specification: Users & Team Users Management (`008-users`)

**Feature Branch**: `008-users`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/users/*`, `app/(dashboard)/users/page.tsx`

## User Scenarios & Testing

### User Story 1 - Freelancer & Super Admin User Management (Priority: P1)
A `super_admin` (or scoped `freelancer`) lists freelancer profiles, creates new freelancer/super_admin users, updates roles/status (`active` | `disabled`), switches roles (`POST /api/users/switch-role`), resets passwords, or deletes users.

**Why this priority**: Governs platform-level user provisioning and role elevation.

**Independent Test**: Call `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/switch-role`, `POST /api/users/:id/reset-password`, and `DELETE /api/users/:id`.

---

### User Story 2 - Team User (Collaborator) Provisioning (Priority: P1)
A freelancer or super admin lists, creates, updates, resets passwords for, and deletes `TeamUser` accounts (with optional initial `projectId` / `projectIds` assignment).

**Why this priority**: Enables onboarding developers/reviewers into the Team Portal (`/team`).

**Independent Test**: Call `GET /api/team-users`, `POST /api/team-users`, `PATCH /api/team-users/:id`, `POST /api/team-users/:id/reset-password`, and `DELETE /api/team-users/:id`.

---

### Edge Cases
- **Team user ownership scoping**: `createTeamUser`, `updateTeamUser`, `deleteTeamUser`, and `resetTeamUserPassword` in `UsersController` do not pass `actor` to `UsersService`. [NEEDS CLARIFICATION: Confirm whether `freelancer` actors should only manage `TeamUser` records linked to their own projects, or if any `freelancer` can manage all `TeamUser` records.]
- **Credential redaction**: `passwordHash` MUST never be returned in `/api/users` or `/api/team-users` responses.

## Requirements
- **FR-001**: System MUST restrict `/api/users*` and `/api/team-users*` to `@AllowedActors('freelancer', 'super_admin')`.
- **FR-002**: System MUST hash passwords with `bcryptjs` and enforce minimum 6-character length via DTOs.
- **FR-003**: System MUST validate UUIDs on `:id`, `userId`, `projectId`, and `projectIds` (`@IsUUID('all', { each: true })`).

### Key Entities
- **`FreelancerProfile`**: `id`, `email`, `name`, `fullName`, `role` (`freelancer` | `super_admin`), `status` (`active` | `disabled`).
- **`TeamUser`**: `id`, `name`, `username` (unique), `email`, `role`, `status`, `passwordHash`.

## Success Criteria
- **SC-001**: `client` and `team_user` actors receive `403 Forbidden` on all `/api/users*` and `/api/team-users*` endpoints.
- **SC-002**: `passwordHash` is omitted from all user and team-user responses.
