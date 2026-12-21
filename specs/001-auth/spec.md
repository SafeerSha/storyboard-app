# Feature Specification: Authentication & Session Management (`001-auth`)

**Feature Branch**: `001-auth`  
**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/modules/auth/*`, `backend/src/common/guards/auth.guard.ts`, `middleware.ts`, `app/login/page.tsx`, `app/reset-password/page.tsx`, `components/AuthForm.tsx`, `components/ForgotPasswordModal.tsx`, `components/ChangePasswordModal.tsx`

## User Scenarios & Testing

### User Story 1 - Multi-Portal Login (Priority: P1)
A freelancer, super admin, client, or team user signs in via `/login` using their portal-specific identifier (email for freelancers/super admins, 6-digit `loginId` for clients, `username` for team users) and password, receiving an `HttpOnly` session cookie and redirecting to their respective portal (`/`, `/client`, or `/team`).

**Why this priority**: Entry point for all authenticated users across all three portals.

**Independent Test**: Submit valid credentials for each actor type to `POST /api/auth/login` and verify the response payload, JWT `Set-Cookie` header, and subsequent `GET /api/auth/me` resolution.

**Acceptance Scenarios**:
1. **Given** an active `FreelancerProfile` with a valid `passwordHash`, **When** `POST /api/auth/login` is called with `{ identifier, password, portal: "freelancer" }` (or omitted `portal`), **Then** the backend returns `{ actorType: "freelancer" | "super_admin", token, user }` and sets `storyboard_session` (`HttpOnly`, `SameSite=lax`, 24h `maxAge`).
2. **Given** an active `Client` with a valid `passwordHash`, **When** `POST /api/auth/login` is called with `{ identifier: loginId, password, portal: "client" }`, **Then** the backend returns `{ actorType: "client", token, user }` and sets `storyboard_client_session` (7d `maxAge`).
3. **Given** an active `TeamUser` with a valid `passwordHash`, **When** `POST /api/auth/login` is called with `{ identifier: username, password, portal: "team" }`, **Then** the backend returns `{ actorType: "team_user", token, user }` and sets `storyboard_team_session` (7d `maxAge`).
4. **Given** invalid credentials or a disabled account (`status !== 'active'`), **When** `POST /api/auth/login` is called, **Then** the backend returns `401 Unauthorized` with `"Invalid credentials"`.

---

### User Story 2 - Session Inspection & Logout (Priority: P1)
An authenticated user's session is inspected on page load (`GET /api/auth/me` or Next.js `middleware.ts`) to hydrate user context and enforce portal route protection, and cleared on logout (`POST /api/auth/logout`).

**Why this priority**: Required on every navigation and sign-out action.

**Independent Test**: Call `GET /api/auth/me` with a valid cookie/Bearer token (returns `200` with actor info), then call `POST /api/auth/logout` and verify all three session cookies are cleared.

**Acceptance Scenarios**:
1. **Given** a valid JWT in `Authorization: Bearer <token>` or one of the three session cookies, **When** `GET /api/auth/me` is called, **Then** the backend returns `{ actorType, user }`.
2. **Given** no valid token, **When** `GET /api/auth/me` is called, **Then** `AuthGuard` returns `401 Unauthorized`.
3. **Given** any user (authenticated or not), **When** `POST /api/auth/logout` is called, **Then** the backend clears `storyboard_session`, `storyboard_client_session`, and `storyboard_team_session` and returns `{ ok: true }`.

---

### User Story 3 - OTP Password Reset & Authenticated Password Change (Priority: P2)
A freelancer/super admin can request a 6-digit OTP via email, verify the OTP to obtain a `resetToken`, verify the token on `/reset-password`, and set a new password (min 8 characters). Authenticated users can also request a change-password OTP or update their password directly.

**Why this priority**: Self-service account recovery and credential rotation.

**Independent Test**: Request an OTP (`POST /api/auth/forgot-password/request-otp`), verify it (`POST /api/auth/forgot-password/verify-otp`), validate the returned `resetToken` (`POST /api/auth/reset-password/verify-token`), and reset the password (`POST /api/auth/forgot-password/reset-password`).

**Acceptance Scenarios**:
1. **Given** an email address (existing or non-existing), **When** `POST /api/auth/forgot-password/request-otp` is called, **Then** the backend always returns `{ ok: true, message: "If the account exists, an OTP has been sent." }` to prevent account enumeration, while creating a hashed 6-digit `PasswordResetOtp` (15-minute expiry) and emailing it if the profile is active.
2. **Given** an unverified, unexpired OTP with `< 5` attempts, **When** `POST /api/auth/forgot-password/verify-otp` is called with the matching 6-digit code, **Then** `isVerified` is set to `true` and `{ ok: true, resetToken }` is returned.
3. **Given** a wrong OTP, **When** `verify-otp` is called, **Then** `attempts` is incremented and `400 Bad Request` (`"Invalid or expired OTP"`) is returned.
4. **Given** a valid verified `resetToken` and `newPassword` (>= 8 chars), **When** `POST /api/auth/forgot-password/reset-password` is called, **Then** `freelancerProfile.passwordHash` is updated (bcrypt cost 12) and the `PasswordResetOtp` record is deleted in a transaction.

---

### Edge Cases
- **Frontend `AuthForm` vs NestJS `portal` parameter**: [AuthForm.tsx](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/components/AuthForm.tsx) submits `{ identifier, password }` without `portal`, whereas NestJS `AuthService.login` defaults `portal` to `'freelancer'` and only queries `freelancerProfile`. [NEEDS CLARIFICATION: Should `AuthService.login` auto-detect client `loginId` / team `username` when `portal` is omitted, or should `AuthForm.tsx` send `portal`?]
- **`forgot-password/send-link` behavior**: `POST /api/auth/forgot-password/send-link` currently delegates to `authService.requestOtp(dto)` (sends an OTP, not a magic link). [NEEDS CLARIFICATION: Is `send-link` intentionally an alias for `requestOtp` or should it email a `/reset-password?token=...` link?]
- **OTP / Reset scope**: `requestOtp` and `resetPassword` currently only query/update `FreelancerProfile` (not `Client` or `TeamUser`). [NEEDS CLARIFICATION: Are client/team password resets intentionally admin-only via `ClientsModule`/`UsersModule`?]
- **Signing secret fallback**: `AuthService` falls back to `'dev-secret'` if `JWT_SECRET` / `CLIENT_SESSION_SECRET` / `TEAM_SESSION_SECRET` is unset, whereas `AuthGuard` returns `null` if the corresponding secret env var is unset.

## Requirements

### Functional Requirements
- **FR-001**: System MUST authenticate `freelancer`/`super_admin` (by email), `client` (by `loginId`), and `team_user` (by `username`) using `bcryptjs` password verification against active accounts.
- **FR-002**: System MUST issue HS256 JWTs via `jose` and set `HttpOnly`, `SameSite=lax` cookies (`storyboard_session`, `storyboard_client_session`, `storyboard_team_session`).
- **FR-003**: System MUST enforce authentication globally via `AuthGuard` (`APP_GUARD`), allowing unauthenticated access only to `@Public()` routes.
- **FR-004**: System MUST prevent account enumeration on OTP requests by returning a generic `200`/`201` response regardless of email existence.
- **FR-005**: System MUST rate-limit OTP verification per record (`attempts >= 5` locks out the OTP) and expire OTPs after 15 minutes.
- **FR-006**: Next.js `middleware.ts` MUST protect `/`, `/clients`, `/projects`, `/project`, `/settings`, `/users`, `/inbox`, and `/team` routes and forward verified `x-user-*` headers to Server Components when `USE_NEST_BACKEND=true`.

### Key Entities
- **`FreelancerProfile`**: `id`, `email`, `name`, `fullName`, `passwordHash`, `role` (`freelancer` | `super_admin`), `status` (`active` | `disabled`), `emailFrom`.
- **`PasswordResetOtp`**: `id`, `email`, `otpHash` (SHA-256), `resetToken` (UUID), `expiresAt`, `attempts`, `isVerified`, `verifiedAt`.
- **`Client`** & **`TeamUser`**: Authenticated via `AuthService.login` for `client` and `team` portals.

## Success Criteria

### Measurable Outcomes
- **SC-001**: All 3 portal login flows issue valid JWTs accepted by `AuthGuard` and `GET /api/auth/me`.
- **SC-002**: Invalid credentials, disabled accounts, and expired/over-attempted OTPs are rejected with `401` or `400` without leaking `passwordHash` or `otpHash`.
- **SC-003**: `POST /api/auth/logout` clears all portal session cookies.
