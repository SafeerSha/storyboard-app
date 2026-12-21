# Feature Specification: Remuneration & Estimates (`009-remuneration`)

**Feature Branch**: `009-remuneration`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/remuneration/*`, `app/(dashboard)/remuneration/*`, `app/(dashboard)/remunerations/*`, `components/remuneration/*`

## User Scenarios & Testing

### User Story 1 - Project Estimates (`/api/remuneration/*`) (Priority: P1)
A freelancer or super admin lists saved estimates (`GET /api/remuneration`), views a single estimate (`GET /api/remuneration/:id`), saves story-by-story hour/cost estimates (`POST /api/remuneration/save`), or deletes an estimate (`DELETE /api/remuneration/estimates/:id`).

**Why this priority**: Produces structured cost estimates from project stories and epics.

**Independent Test**: Save an estimate via `POST /api/remuneration/save`, fetch via `GET /api/remuneration/:id`, and delete via `DELETE /api/remuneration/estimates/:id`.

---

### User Story 2 - Remuneration Agreements & Installments (`/api/remunerations/*`) (Priority: P1)
A freelancer or super admin creates remuneration agreements (`single` or `installments`), updates agreement status (`new`, `requested`, `completed`) and `agreementStatus`, edits installment details, requests payment on an installment, and records received installment payments (`ReceiveInstallmentPaymentDto`).

**Why this priority**: Tracks billing, installments, and payment receipts.

**Independent Test**: Create a remuneration agreement (`POST /api/remunerations`), update an installment (`PATCH`), request payment (`POST .../request`), and record payment (`POST .../receive`).

---

### Edge Cases
- **`POST /api/remuneration/estimate` stub**: Currently uses inline `{ projectId: string }` (no DTO) and returns `{ projectId, storyEstimates: [] }`. [NEEDS CLARIFICATION: Should this endpoint invoke `AiService` (Gemini) to compute story hour estimates?]
- **Legacy Next.js routes not yet in NestJS**: `/api/remuneration/publish`, `/api/remuneration/recall`, `/api/remuneration/discussions`, `/api/remunerations/[id]/completions`, `/api/remunerations/[id]/payments/[paymentId]`, `/api/remunerations/[id]/requests`, `/api/remunerations/[id]/send-agreement-email`, `/api/remunerations/[id]/send-team-email`, and `/api/remunerations/[id]/installments/[installmentId]/proof` exist in `app/api/` but are not yet in `RemunerationController`. [NEEDS CLARIFICATION: Confirm cutover scope for these sub-routes.]

## Requirements
- **FR-001**: System MUST restrict `/api/remuneration*` and `/api/remunerations*` to `@AllowedActors('freelancer', 'super_admin')` and scope by project ownership.
- **FR-002**: System MUST validate monetary amounts (`@Min(0)` / `@Min(0.01)`), payment methods (`single` | `installments`), and statuses via `class-validator` DTOs.

### Key Entities
- **`RemunerationEstimate`** & **`RemunerationStoryEstimate`**: Hourly rate, currency, contingency, AI/final hours, per-story breakdown.
- **`Remuneration`**, **`RemunerationInstallment`**, **`RemunerationPayment`**: Agreements, installment schedule, and payment receipts.

## Success Criteria
- **SC-001**: `client` and `team_user` actors receive `403 Forbidden` on `/api/remuneration*` and `/api/remunerations*` (they use portal-specific read routes).
- **SC-002**: Installment payment receipts update installment/remuneration state accurately.
