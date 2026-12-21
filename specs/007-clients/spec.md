# Feature Specification: Client Management (`007-clients`)

**Feature Branch**: `007-clients`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/clients/*`, `app/(dashboard)/clients/page.tsx`, `components/ClientActions.tsx`, `components/clients/ClientPortalShareModal.tsx`

## User Scenarios & Testing

### User Story 1 - Client Account CRUD & Portal Credentials (Priority: P1)
A freelancer or super admin lists clients for their projects, creates a new client linked to a `projectId` (generating/accepting `loginId` and password), updates client details/status (`active` | `disabled`), resets a client's password, or deletes a client.

**Why this priority**: Enables client portal onboarding and access revocation.

**Independent Test**: Call `POST /api/clients`, `GET /api/clients`, `GET /api/clients/:id`, `PATCH /api/clients/:id`, `POST /api/clients/:id/reset-password`, and `DELETE /api/clients/:id`.

---

### Edge Cases
- **Field naming inconsistency in DTOs**: `CreateClientDto` uses camelCase (`projectId`, `loginId`), whereas `UpdateClientDto` uses snake_case (`project_id`, `login_id`). [NEEDS CLARIFICATION: Confirm whether `UpdateClientDto` should accept both camelCase and snake_case or standardize on camelCase.]
- **Credential exposure**: Responses MUST never return `passwordHash`.

## Requirements
- **FR-001**: System MUST restrict `/api/clients*` to `@AllowedActors('freelancer', 'super_admin')` and scope client records by project ownership via `ProjectAccessService`.
- **FR-002**: System MUST hash client passwords with `bcryptjs` and enforce minimum length (`>= 6` chars).

### Key Entities
- **`Client`**: `id`, `projectId`, `name`, `email`, `loginId` (unique), `passwordHash`, `status` (`active` | `disabled`), `isPasswordChanged`.

## Success Criteria
- **SC-001**: `client` and `team_user` actors receive `403 Forbidden` on `/api/clients*`.
- **SC-002**: `passwordHash` is never returned in any `/api/clients*` response.
