# Tasks: Users & Team Users Management (`008-users`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

- [ ] **T001** [P] Write/verify unit tests for `UsersService` (freelancer CRUD, `switchRole`, `team-users` CRUD, password hashing, `passwordHash` omission) in `backend/src/modules/users/users.service.spec.ts`.
- [ ] **T002** Write e2e tests for `/api/users*` and `/api/team-users*` including `403` for `client`/`team_user` in `backend/test/`.
- [ ] **T003** Resolve `[NEEDS CLARIFICATION]` on `freelancer` scoping for `TeamUser` mutations (`createTeamUser`, `updateTeamUser`, `deleteTeamUser`, `resetTeamUserPassword`).
