# Implementation Plan: Remuneration & Estimates (`009-remuneration`)

**Branch**: `009-remuneration` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture (`@Controller()`, `@AllowedActors('freelancer', 'super_admin')`, prefix `/api`)

| Method & Route | Request DTO / Params | Response / Status |
|---|---|---|
| `GET /api/remuneration` | `?projectId?` | `200` `RemunerationEstimate[]` |
| `GET /api/remuneration/:id` | `id: UUID` | `200` `RemunerationEstimate` |
| `POST /api/remuneration/save` | `SaveEstimateDto` | `201` `RemunerationEstimate` |
| `POST /api/remuneration/estimate` | `{ projectId }` (no DTO) | `201` `{ projectId, storyEstimates: [] }` |
| `DELETE /api/remuneration/estimates/:id` | `id: UUID` | `200` `{ ok: true }` |
| `GET /api/remunerations` | `?projectId?` | `200` `Remuneration[]` |
| `POST /api/remunerations` | `CreateRemunerationDto` | `201` `Remuneration` |
| `GET /api/remunerations/:id` | `id: UUID` | `200` `Remuneration` |
| `PATCH /api/remunerations/:id` | `UpdateRemunerationDto` | `200` `Remuneration` |
| `DELETE /api/remunerations/:id` | `id: UUID` | `200` `{ ok: true }` |
| `PATCH /api/remunerations/:id/installments/:installmentId` | `UpdateInstallmentDto` | `200` `RemunerationInstallment` |
| `POST /api/remunerations/:id/installments/:installmentId/receive` | `ReceiveInstallmentPaymentDto` | `201` payment record |
| `POST /api/remunerations/:id/installments/:installmentId/request` | `id: UUID`, `installmentId: UUID` | `201` updated installment |

## Frontend Architecture
- **Routes**: `/remuneration` (`RemunerationClient.tsx`), `/remunerations`, `/remunerations/new`, `/remunerations/[id]`, `/remunerations/[id]/edit`, plus `ProjectRemunerationTab`, `PublishEstimateModal`, `RecallEstimateModal`, `SectionDiscussionDrawer`, `TeamMemberRemunerationTab`.
