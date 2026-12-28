-- Replace legacy 'improvement' with 'test' in stories_story_type_check constraint.
UPDATE public.stories
SET story_type = 'test'
WHERE story_type = 'improvement';

ALTER TABLE public.stories
  DROP CONSTRAINT IF EXISTS stories_story_type_check;

ALTER TABLE public.stories
  ADD CONSTRAINT stories_story_type_check
  CHECK (story_type IN ('feature', 'bug', 'test'));
