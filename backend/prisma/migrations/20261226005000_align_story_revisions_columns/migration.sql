-- Align public.story_revisions with Prisma StoryRevision model for Supabase-originated databases.
-- Existing rows only had (id, story_id, revision_number, snapshot, created_at).
ALTER TABLE public.story_revisions
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS epic_id uuid,
  ADD COLUMN IF NOT EXISTS acceptance_criteria jsonb,
  ADD COLUMN IF NOT EXISTS assumptions jsonb,
  ADD COLUMN IF NOT EXISTS clarifications jsonb,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS created_by uuid;

-- Allow snapshot to remain optional for compatibility with Prisma schema
ALTER TABLE public.story_revisions
  ALTER COLUMN snapshot DROP NOT NULL;

-- Backfill title/status from snapshot or fallback defaults for any existing rows
UPDATE public.story_revisions
SET
  title = COALESCE(title, snapshot->>'title', ''),
  status = COALESCE(status, snapshot->>'status', 'new')
WHERE title IS NULL OR status IS NULL;

-- Enforce non-null constraints matching Prisma schema after backfill
ALTER TABLE public.story_revisions
  ALTER COLUMN title SET NOT NULL,
  ALTER COLUMN status SET NOT NULL;

-- Ensure epic_id foreign key exists if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'story_revisions_epic_id_fkey'
      AND conrelid = 'public.story_revisions'::regclass
  ) THEN
    ALTER TABLE public.story_revisions
      ADD CONSTRAINT story_revisions_epic_id_fkey
      FOREIGN KEY (epic_id) REFERENCES public.epics(id) ON DELETE SET NULL;
  END IF;
END $$;
