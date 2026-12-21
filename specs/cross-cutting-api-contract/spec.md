# Cross-Cutting Specification: API Contract Conventions

**Created**: 2026-12-22  
**Status**: Draft  
**Scope**: `backend/src/main.ts`, `backend/src/common/filters/all-exceptions.filter.ts`, `backend/src/modules/*/*.dto.ts`

## 1. Base Path & Routing
- All NestJS routes are mounted under global prefix `/api` (`app.setGlobalPrefix('api')` in [main.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/main.ts)).
- Swagger/OpenAPI docs are served at `/docs` when `NODE_ENV !== 'production'`.
- Public health endpoints: `GET /api` and `GET /api/health`.

## 2. Validation Errors
- Global `ValidationPipe` enforces `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- Unknown properties on DTO-backed `POST`/`PATCH`/`PUT` payloads return `400 Bad Request` (`{ statusCode: 400, message: string[], error: "Bad Request" }`).
- Route/query UUID parameters using `ParseUUIDPipe` return `400 Bad Request` on invalid UUIDs.
- **Known Gap**: Inline body types without `class-validator` DTOs (e.g., `WorkspaceController`, `EpicsController.correctName`, `TasksController.aiSuggest`, `RemunerationController.generateEstimate`) are incompatible with `whitelist: true`.

## 3. Error Response Format ([all-exceptions.filter.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/common/filters/all-exceptions.filter.ts))
- **`HttpException`**: Preserves HTTP status and forwards `exception.getResponse()` (or `{ statusCode, message }` for string responses).
- **Database unavailability / timeout** (Prisma codes `P1001`, `P1002`, `P1008`, `P1017`, `P2024` or `"operation has timed out"`): Returns `503 Service Unavailable` with `{ statusCode: 503, message: "Database is temporarily unavailable. Please try again shortly." }`.
- **Unhandled exceptions**: Logs stack server-side and returns `500 Internal server error` with `{ statusCode: 500, message: "Internal server error" }` (no stack traces or secrets leaked).

## 4. Pagination & List Conventions
- NestJS list endpoints currently return full arrays or wrapper objects (e.g., `{ projects, isSuperAdmin, freelancers }`, `{ notifications, unreadCount }`) without cursor/page parameters.
- Legacy Next.js `/api/client/stories/paginated` supports paginated client story loading; no equivalent NestJS paginated endpoint exists yet.
