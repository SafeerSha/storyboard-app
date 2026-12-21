# Tasks: Client Management (`007-clients`)

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

- [ ] **T001** [P] Write/verify unit tests for `ClientsService` (ownership scoping, password hashing, `passwordHash` redaction) in `backend/src/modules/clients/clients.service.spec.ts`.
- [ ] **T002** Write e2e tests for `/api/clients*` including `403` for `client`/`team_user` in `backend/test/`.
- [ ] **T003** Resolve `[NEEDS CLARIFICATION]` on `UpdateClientDto` snake_case (`project_id`, `login_id`) vs `CreateClientDto` camelCase (`projectId`, `loginId`).
