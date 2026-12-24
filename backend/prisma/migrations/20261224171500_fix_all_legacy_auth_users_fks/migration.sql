-- Fix all remaining legacy Supabase auth.users(id) foreign key constraints so
-- freelancers (and other non-Supabase actors) created directly by NestJS/Prisma
-- do not hit P2003 ("Referenced record does not exist.") across workspace modules.
--
-- Safe and idempotent on both Supabase-originated and fresh Prisma databases:
-- queries pg_constraint dynamically by table, column, and auth.users target.
DO $$
DECLARE
  rec RECORD;
BEGIN
  -- 1. Re-point tables whose Prisma schema defines a FreelancerProfile FK
  FOR rec IN
    SELECT
      c.conname,
      n.nspname AS table_schema,
      t.relname AS table_name,
      a.attname AS column_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY (c.conkey)
    JOIN pg_class rt ON rt.oid = c.confrelid
    JOIN pg_namespace rn ON rn.oid = rt.relnamespace
    WHERE c.contype = 'f'
      AND n.nspname = 'public'
      AND rn.nspname = 'auth'
      AND rt.relname = 'users'
      AND (t.relname, a.attname) IN (
        ('project_inbox_items', 'owner_id'),
        ('remuneration_estimates', 'created_by'),
        ('remunerations', 'created_by')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      rec.table_schema, rec.table_name, rec.conname
    );
    EXECUTE format(
      'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.freelancer_profiles(id) ON DELETE CASCADE ON UPDATE CASCADE NOT VALID',
      rec.table_schema, rec.table_name, rec.table_name || '_' || rec.column_name || '_fkey', rec.column_name
    );
  END LOOP;

  -- 2. Drop legacy auth.users FKs on columns with no FK relation in Prisma schema
  --    (nullable or multi-actor UUIDs such as freelancer/team_user/client).
  FOR rec IN
    SELECT
      c.conname,
      n.nspname AS table_schema,
      t.relname AS table_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY (c.conkey)
    JOIN pg_class rt ON rt.oid = c.confrelid
    JOIN pg_namespace rn ON rn.oid = rt.relnamespace
    WHERE c.contype = 'f'
      AND n.nspname = 'public'
      AND rn.nspname = 'auth'
      AND rt.relname = 'users'
      AND (t.relname, a.attname) IN (
        ('story_revisions', 'created_by'),
        ('recurring_tasks', 'created_by'),
        ('project_inbox_members', 'added_by'),
        ('remuneration_payments', 'recorded_by'),
        ('remuneration_proofs', 'uploaded_by'),
        ('remuneration_events', 'actor_id'),
        ('notifications', 'user_id')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT %I',
      rec.table_schema, rec.table_name, rec.conname
    );
  END LOOP;
END $$;
