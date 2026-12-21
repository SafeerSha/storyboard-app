# Implementation Plan: Client & Team Portals (`010-portals`)

**Branch**: `010-portals` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Backend Architecture

### Client Portal (`@Controller('client')`, `@AllowedActors('client')`, prefix `/api`)
- `GET /api/client/project` -> `Project` + `epics`
- `GET /api/client/stories` -> `Story[]`
- `GET /api/client/notes` -> `ProjectNote[]` (`isClientVisible: true`)
- `GET /api/client/remuneration` -> `Remuneration[]` + `installments`
- `GET /api/client/counts` -> `{ total, approved, changesRequested }`
- `POST /api/client/stories/:storyId/approve` -> `Story`
- `POST /api/client/stories/:storyId/request-changes` (`ClientRequestChangesDto`) -> `Story` + `StoryComment`
- `POST /api/client/set-password` (`ClientSetPasswordDto`) -> `{ ok: true }`
- `POST /api/client/logout` -> clears `storyboard_client_session`

### Team Portal (`@Controller('team')`, `@AllowedActors('team_user')`, prefix `/api`)
- `GET /api/team/projects` -> `Project[]`
- `GET /api/team/epics?projectId=UUID` -> `Epic[]`
- `GET /api/team/reviews` -> `StoryReviewer[]` + `story`
- `GET /api/team/reviews/count` -> `{ count }`
- `POST /api/team/stories/:storyId/approve` -> `Story`
- `GET /api/team/projects/:id/remuneration` -> `RemunerationSplit[]`
- `POST /api/team/logout` -> clears `storyboard_team_session`

## Frontend Architecture
- **Client Routes (`/client/*`)**: `page.tsx`, `stories`, `approved`, `changes`, `estimate`, `feedback`, `notes`, `reviews`, `set-password`, wrapped by `app/client/layout.tsx` + `ClientLayoutClient`.
- **Team Routes (`/team/*`)**: `page.tsx`, `projects`, `reviews`, `reviews/[id]`, `epics/[epicId]/discussion`, wrapped by `app/team/layout.tsx` + `TeamLayoutClient`.
