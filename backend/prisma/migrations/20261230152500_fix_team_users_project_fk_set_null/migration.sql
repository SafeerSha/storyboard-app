-- Align team_users.project_id foreign key with schema.prisma (ON DELETE SET NULL)
-- Prevents P2003 RESTRICT errors when deleting a project while preserving shared team_users accounts.
ALTER TABLE "team_users" DROP CONSTRAINT IF EXISTS "team_users_project_id_fkey";

ALTER TABLE "team_users"
  ADD CONSTRAINT "team_users_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
