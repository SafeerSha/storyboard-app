-- ==========================================================
-- REQly: Task Blocker Status & Optional Reason
-- ==========================================================

ALTER TABLE public.tasks
ADD COLUMN IF NOT EXISTS blocker_reason TEXT;

ALTER TABLE public.tasks
DROP CONSTRAINT IF EXISTS tasks_status_check;

ALTER TABLE public.tasks
ADD CONSTRAINT tasks_status_check
CHECK (status IN ('todo', 'in_progress', 'blocked', 'in_review', 'done'));
