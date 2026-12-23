-- Drop legacy Supabase auth.users FK on freelancer_profiles so NestJS/Prisma
-- can create freelancer and super_admin profiles independently.
ALTER TABLE "freelancer_profiles" DROP CONSTRAINT IF EXISTS "freelancer_profiles_id_fkey";
