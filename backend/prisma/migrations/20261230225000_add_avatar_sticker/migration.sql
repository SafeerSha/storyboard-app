-- Add optional user avatar sticker index (0..7) for freelancer_profiles and team_users
ALTER TABLE "freelancer_profiles" ADD COLUMN IF NOT EXISTS "avatar_sticker" INTEGER;
ALTER TABLE "team_users" ADD COLUMN IF NOT EXISTS "avatar_sticker" INTEGER;
