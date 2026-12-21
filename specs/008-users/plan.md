# Implementation Plan: Users & Team Users Management (`008-users`)

**Branch**: `008-users` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller()`, `@AllowedActors('freelancer', 'super_admin')`, prefix `/api`)

| Method & Route | Request DTO / Params | Response / Status |
|---|---|---|
| `GET /api/users` | — | `200` `FreelancerProfile[]` (no `passwordHash`) |
| `POST /api/users` | `CreateFreelancerUserDto` | `201` `FreelancerProfile` |
| `PATCH /api/users/:id` | `UpdateFreelancerUserDto` | `200` `FreelancerProfile` |
| `DELETE /api/users/:id` | `id: UUID` | `200` `{ ok: true }` |
| `POST /api/users/:id/reset-password` | `AdminResetPasswordDto` | `201` `{ ok: true }` |
| `POST /api/users/switch-role` | `SwitchRoleDto` | `201` updated profile |
| `GET /api/team-users` | — | `200` `TeamUser[]` |
| `POST /api/team-users` | `CreateTeamUserDto` | `201` `TeamUser` |
| `PATCH /api/team-users/:id` | `UpdateTeamUserDto` | `200` `TeamUser` |
| `DELETE /api/team-users/:id` | `id: UUID` | `200` `{ ok: true }` |
| `POST /api/team-users/:id/reset-password` | `AdminResetPasswordDto` | `201` `{ ok: true }` |

## Frontend Architecture
- **Routes**: `/users` (`app/(dashboard)/users/page.tsx`, CSR) managing both freelancer/admin accounts and team collaborator accounts.
