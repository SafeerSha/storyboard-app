-- Additive short random 6-digit tracking codes for stories and tasks
ALTER TABLE "public"."stories"
  ADD COLUMN IF NOT EXISTS "tracking_code" VARCHAR(6);

ALTER TABLE "public"."tasks"
  ADD COLUMN IF NOT EXISTS "tracking_code" VARCHAR(6);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_stories_tracking_code"
  ON "public"."stories"("tracking_code");

CREATE UNIQUE INDEX IF NOT EXISTS "uq_tasks_tracking_code"
  ON "public"."tasks"("tracking_code");

-- Backfill existing stories with unique random 6-digit codes
DO $$
DECLARE
  r RECORD;
  candidate TEXT;
BEGIN
  FOR r IN SELECT id FROM "public"."stories" WHERE tracking_code IS NULL LOOP
    LOOP
      candidate := LPAD((floor(random() * 900000) + 100000)::int::text, 6, '0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "public"."stories" WHERE tracking_code = candidate);
    END LOOP;
    UPDATE "public"."stories" SET tracking_code = candidate WHERE id = r.id;
  END LOOP;
END $$;

-- Backfill existing tasks with unique random 6-digit codes
DO $$
DECLARE
  r RECORD;
  candidate TEXT;
BEGIN
  FOR r IN SELECT id FROM "public"."tasks" WHERE tracking_code IS NULL LOOP
    LOOP
      candidate := LPAD((floor(random() * 900000) + 100000)::int::text, 6, '0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "public"."tasks" WHERE tracking_code = candidate);
    END LOOP;
    UPDATE "public"."tasks" SET tracking_code = candidate WHERE id = r.id;
  END LOOP;
END $$;
