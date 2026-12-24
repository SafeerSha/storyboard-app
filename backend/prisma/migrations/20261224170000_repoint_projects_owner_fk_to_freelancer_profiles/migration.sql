-- Re-point legacy Supabase auth.users FK on projects.owner_id to freelancer_profiles(id)
-- so freelancers created directly by NestJS/Prisma (without an auth.users row) can create projects.
-- Safe and idempotent: no-op if projects_owner_id_fkey already references public.freelancer_profiles.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class rt ON rt.oid = c.confrelid
    JOIN pg_namespace rn ON rn.oid = rt.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'projects'
      AND c.conname = 'projects_owner_id_fkey'
      AND rn.nspname = 'auth'
      AND rt.relname = 'users'
  ) THEN
    ALTER TABLE "public"."projects" DROP CONSTRAINT "projects_owner_id_fkey";
    ALTER TABLE "public"."projects"
      ADD CONSTRAINT "projects_owner_id_fkey"
      FOREIGN KEY ("owner_id") REFERENCES "public"."freelancer_profiles"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
