# Implementation Plan: Authentication & Session Management (`001-auth`)

**Branch**: `001-auth` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary
Covers the NestJS `AuthModule` + global `AuthGuard` and the Next.js App Router authentication UI and `middleware.ts` session resolution.

## Technical Context
- **Backend**: NestJS 12 (`backend/src/modules/auth/`), Prisma 7 (`FreelancerProfile`, `PasswordResetOtp`, `Client`, `TeamUser`), `jose` (HS256 JWT), `bcryptjs`, `class-validator`, `MailService` (`nodemailer`).
- **Frontend**: Next.js 15 App Router (`app/login/page.tsx`, `app/reset-password/page.tsx`, `middleware.ts`), Client Components (`AuthForm.tsx`, `ForgotPasswordModal.tsx`, `ChangePasswordModal.tsx`).
- **Testing**: Vitest unit + e2e (`backend/test/`).

## Backend Architecture

### Endpoints (`@Controller('auth')`, global prefix `/api`)

| Method & Route | Auth | Request DTO | Response / Status |
|---|---|---|---|
| `POST /api/auth/login` | `@Public()` | `LoginDto` (`identifier`, `password`, `portal?`) | `201` `{ actorType, token, user }` + `Set-Cookie` (`storyboard_session` / `storyboard_client_session` / `storyboard_team_session`); `401` on invalid/disabled |
| `POST /api/auth/logout` | `@Public()` | — | `201` `{ ok: true }` + clears all 3 cookies |
| `GET /api/auth/me` | `AuthGuard` | — | `200` `{ actorType, user }`; `401` if unauthenticated |
| `POST /api/auth/change-password/request-otp` | `AuthGuard` | `RequestOtpDto` (`email`) | `201` `{ ok: true, message }` |
| `POST /api/auth/forgot-password/request-otp` | `@Public()` | `RequestOtpDto` (`email`) | `201` `{ ok: true, message }` |
| `POST /api/auth/forgot-password/verify-otp` | `@Public()` | `VerifyOtpDto` (`email`, `otp`) | `201` `{ ok: true, resetToken }`; `400` on invalid/expired/max attempts |
| `POST /api/auth/forgot-password/reset-password` | `@Public()` | `ResetPasswordDto` (`newPassword`, `resetToken?`, `email?`) | `201` `{ ok: true }`; `400` on invalid/missing token |
| `POST /api/auth/forgot-password/send-link` | `@Public()` | `RequestOtpDto` (`email`) | `201` `{ ok: true, message }` (delegates to `requestOtp`) |
| `POST /api/auth/reset-password` | `AuthGuard` | `ResetPasswordDto` | `201` `{ ok: true }` (updates authenticated freelancer/super_admin or consumes `resetToken`) |
| `POST /api/auth/reset-password/verify-token` | `@Public()` | `VerifyResetTokenDto` (`token`) | `201` `{ valid: boolean }` |

### Providers & Module Dependencies
- `AuthModule` exports `AuthService`; depends on global `PrismaModule` and `IntegrationsModule` (`MailService`).
- `AuthGuard` (`APP_GUARD` in `AppModule`) verifies Bearer token or portal cookies using `JWT_SECRET`, `CLIENT_SESSION_SECRET`, `TEAM_SESSION_SECRET`.

## Frontend Architecture
- **Routes**:
  - `/login` (`app/login/page.tsx`): Server wrapper rendering `AuthForm` (CSR).
  - `/reset-password` (`app/reset-password/page.tsx`): CSR token verification and password reset form.
- **Middleware (`middleware.ts`)**:
  - Enforces `/team/*` (`storyboard_team_session`), `/inbox/*` (freelancer or team), and freelancer dashboard routes (`/`, `/clients`, `/projects`, `/project`, `/settings`, `/users`).
  - When `USE_NEST_BACKEND=true`, `resolveNestSession` verifies `storyboard_session` via `JWT_SECRET` or falls back to `GET ${BACKEND_URL}/api/auth/me`, forwarding `x-user-id`, `x-user-email`, `x-user-role`, `x-user-name` headers.
- **Data Fetching & States**: `AuthForm` posts to `/api/auth/login` (proxied via `app/api/auth/login/route.ts` -> `nestProxy` when Nest backend is enabled), handles loading/redirecting/error toast states, and routes based on `actorType`.
