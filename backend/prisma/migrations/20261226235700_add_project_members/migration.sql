-- Additive table for assigning organization members (freelancer_profiles) to specific projects
CREATE TABLE IF NOT EXISTS "public"."project_members" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "project_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "assigned_by" UUID,
  CONSTRAINT "project_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_members_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_members_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "public"."freelancer_profiles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_project_members_project_user"
  ON "public"."project_members"("project_id", "user_id");

CREATE INDEX IF NOT EXISTS "idx_project_members_project_id"
  ON "public"."project_members"("project_id");

CREATE INDEX IF NOT EXISTS "idx_project_members_user_id"
  ON "public"."project_members"("user_id");
