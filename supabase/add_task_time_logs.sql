-- ==========================================================
-- REQly: Task Time Logs Support
-- ==========================================================

CREATE TABLE IF NOT EXISTS public.task_time_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  actor_id UUID NOT NULL,
  actor_type TEXT NOT NULL DEFAULT 'freelancer',
  actor_name TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  is_manual BOOLEAN NOT NULL DEFAULT false,
  billable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_time_logs_task_id ON public.task_time_logs(task_id);
CREATE INDEX IF NOT EXISTS idx_task_time_logs_project_id ON public.task_time_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_task_time_logs_actor_active ON public.task_time_logs(actor_id, ended_at);
