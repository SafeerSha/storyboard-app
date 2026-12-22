-- ==========================================================
-- REQly: Story Type Support (feature | bug | improvement)
-- ==========================================================

ALTER TABLE public.stories
ADD COLUMN IF NOT EXISTS story_type TEXT NOT NULL DEFAULT 'feature'
CHECK (story_type IN ('feature', 'bug', 'improvement'));

CREATE INDEX IF NOT EXISTS idx_stories_story_type ON public.stories(story_type);
CREATE INDEX IF NOT EXISTS idx_stories_project_type ON public.stories(project_id, story_type);
