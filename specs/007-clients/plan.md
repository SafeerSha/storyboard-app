# Implementation Plan: Client Management (`007-clients`)

**Branch**: `007-clients` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller('clients')`, `@AllowedActors('freelancer', 'super_admin')`, prefix `/api`)

| Method & Route | Request DTO / Params | Response / Status |
|---|---|---|
| `GET /api/clients` | — | `200` `Client[]` (without `passwordHash`) |
| `POST /api/clients` | `CreateClientDto` | `201` `Client` + generated credentials |
| `GET /api/clients/:id` | `id: UUID` | `200` `Client` |
| `PATCH /api/clients/:id` | `UpdateClientDto` | `200` `Client` |
| `DELETE /api/clients/:id` | `id: UUID` | `200` `{ ok: true }` |
| `POST /api/clients/:id/reset-password` | `ResetClientPasswordDto` | `201` `{ ok: true, ... }` |

## Frontend Architecture
- **Routes**: `/clients` (`app/(dashboard)/clients/page.tsx`, CSR) with `ClientActions` and `ClientPortalShareModal`.
