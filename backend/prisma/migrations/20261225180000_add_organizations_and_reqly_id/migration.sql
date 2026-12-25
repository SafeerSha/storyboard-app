-- Phase 1: Organizations (multi-tenant workspaces) + unique reqly_id handles
-- Idempotent and safe on both existing Supabase-baselined and fresh Prisma databases.
-- Does NOT modify the Client portal flow.

-- 1. Add unique reqly_id handle to freelancer_profiles
ALTER TABLE "public"."freelancer_profiles"
  ADD COLUMN IF NOT EXISTS "reqly_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "freelancer_profiles_reqly_id_key"
  ON "public"."freelancer_profiles"("reqly_id");

-- 2. Create organizations table
CREATE TABLE IF NOT EXISTS "public"."organizations" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "logo_url" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "organizations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organizations_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "public"."freelancer_profiles"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_key"
  ON "public"."organizations"("slug");
CREATE INDEX IF NOT EXISTS "idx_organizations_status"
  ON "public"."organizations"("status");
CREATE INDEX IF NOT EXISTS "idx_organizations_created_by"
  ON "public"."organizations"("created_by_id");

-- 3. Create organization_members table
CREATE TABLE IF NOT EXISTS "public"."organization_members" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_members_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_members_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "public"."freelancer_profiles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_members_org_user"
  ON "public"."organization_members"("organization_id", "user_id");
CREATE INDEX IF NOT EXISTS "idx_org_members_user"
  ON "public"."organization_members"("user_id");

-- 4. Create organization_invites table (stores only SHA-256 token_hash)
CREATE TABLE IF NOT EXISTS "public"."organization_invites" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "reqly_id" TEXT,
  "role" TEXT NOT NULL DEFAULT 'member',
  "token_hash" TEXT NOT NULL,
  "invited_by_id" UUID,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "accepted_at" TIMESTAMPTZ,
  "revoked_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "organization_invites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_invites_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "organization_invites_invited_by_id_fkey"
    FOREIGN KEY ("invited_by_id") REFERENCES "public"."freelancer_profiles"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_invites_token_hash_key"
  ON "public"."organization_invites"("token_hash");
CREATE INDEX IF NOT EXISTS "idx_org_invites_org_email"
  ON "public"."organization_invites"("organization_id", "email");
CREATE INDEX IF NOT EXISTS "idx_org_invites_expires"
  ON "public"."organization_invites"("expires_at");

-- 5. Add nullable organization_id on projects (zero-downtime transition)
ALTER TABLE "public"."projects"
  ADD COLUMN IF NOT EXISTS "organization_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'projects'
      AND c.conname = 'projects_organization_id_fkey'
  ) THEN
    ALTER TABLE "public"."projects"
      ADD CONSTRAINT "projects_organization_id_fkey"
      FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_projects_organization_id"
  ON "public"."projects"("organization_id");

-- 6. Idempotent backfill:
--    - Generate unique reqly_id for existing freelancer_profiles lacking one
--    - Create a default personal Organization per freelancer without any org membership
--    - Attach orphan projects (organization_id IS NULL) to their owner's default Organization
DO $$
DECLARE
  fp RECORD;
  base_handle TEXT;
  candidate_handle TEXT;
  org_id UUID;
  org_slug TEXT;
  suffix TEXT;
BEGIN
  -- 6a. Backfill reqly_id
  FOR fp IN
    SELECT id, name, email
    FROM "public"."freelancer_profiles"
    WHERE reqly_id IS NULL
  LOOP
    base_handle := lower(regexp_replace(COALESCE(NULLIF(trim(fp.name), ''), split_part(fp.email, '@', 1)), '[^a-z0-9]+', '-', 'g'));
    base_handle := trim(both '-' FROM left(base_handle, 20));
    IF length(base_handle) < 3 THEN
      base_handle := 'user';
    END IF;
    candidate_handle := base_handle;
    WHILE EXISTS (SELECT 1 FROM "public"."freelancer_profiles" WHERE reqly_id = candidate_handle)
       OR candidate_handle IN ('admin', 'super-admin', 'reqly', 'support', 'api', 'system', 'help', 'root')
    LOOP
      suffix := substr(md5(fp.id::text || clock_timestamp()::text), 1, 4);
      candidate_handle := left(base_handle, 25) || '-' || suffix;
    END LOOP;

    UPDATE "public"."freelancer_profiles"
    SET reqly_id = candidate_handle
    WHERE id = fp.id;
  END LOOP;

  -- 6b. Create default personal Organization for each freelancer without a membership
  FOR fp IN
    SELECT id, name, email, reqly_id
    FROM "public"."freelancer_profiles" fp2
    WHERE NOT EXISTS (
      SELECT 1 FROM "public"."organization_members" om WHERE om.user_id = fp2.id
    )
  LOOP
    org_id := gen_random_uuid();
    org_slug := COALESCE(fp.reqly_id, 'workspace') || '-ws';
    WHILE EXISTS (SELECT 1 FROM "public"."organizations" WHERE slug = org_slug) LOOP
      org_slug := COALESCE(fp.reqly_id, 'workspace') || '-' || substr(md5(gen_random_uuid()::text), 1, 5);
    END LOOP;

    INSERT INTO "public"."organizations" ("id", "name", "slug", "status", "created_by_id")
    VALUES (
      org_id,
      COALESCE(NULLIF(trim(fp.name), ''), split_part(fp.email, '@', 1)) || '''s Workspace',
      org_slug,
      'active',
      fp.id
    );

    INSERT INTO "public"."organization_members" ("id", "organization_id", "user_id", "role", "status")
    VALUES (gen_random_uuid(), org_id, fp.id, 'owner', 'active');
  END LOOP;

  -- 6c. Backfill projects.organization_id from owner's first active org membership
  UPDATE "public"."projects" p
  SET organization_id = om.organization_id
  FROM (
    SELECT DISTINCT ON (user_id) user_id, organization_id
    FROM "public"."organization_members"
    WHERE status = 'active'
    ORDER BY user_id,
      CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
      created_at ASC
  ) om
  WHERE p.organization_id IS NULL
    AND p.owner_id = om.user_id;
END $$;
