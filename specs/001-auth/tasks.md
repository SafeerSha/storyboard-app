# Tasks: Authentication & Session Management (`001-auth`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

## Phase 1: Contract & Security Verification Tasks
- [ ] **T001** [P] Write/verify unit tests for `AuthService.login` covering `freelancer`, `super_admin`, `client`, and `team` portals, disabled accounts, and invalid passwords in `backend/src/modules/auth/auth.service.spec.ts`.
- [ ] **T002** [P] Write/verify unit tests for `AuthService` OTP lifecycle (`requestOtp` non-enumeration, `verifyOtp` 5-attempt lockout & expiry, `verifyResetToken`, `resetPassword` transaction) in `backend/src/modules/auth/auth.service.spec.ts`.
- [ ] **T003** [P] Write/verify unit tests for `AuthGuard` cookie and Bearer token resolution across all 3 session cookies and secret env vars in `backend/src/common/guards/auth.guard.spec.ts`.
- [ ] **T004** Write e2e tests for `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, and `/api/auth/forgot-password/*` in `backend/test/`.

## Phase 2: Clarification & Mismatch Resolution Tasks (Pending User Decision)
- [ ] **T005** Resolve `[NEEDS CLARIFICATION]` on `AuthForm.tsx` omitting `portal` when calling `POST /api/auth/login` (either auto-detect identifier in `AuthService.login` or pass `portal` from `AuthForm.tsx`).
- [ ] **T006** Resolve `[NEEDS CLARIFICATION]` on `POST /api/auth/forgot-password/send-link` (confirm whether it should send a reset link or remain an OTP alias).
- [ ] **T007** Resolve `[NEEDS CLARIFICATION]` on `AuthService` fallback `'dev-secret'` when JWT secret env vars are missing in non-dev environments.
