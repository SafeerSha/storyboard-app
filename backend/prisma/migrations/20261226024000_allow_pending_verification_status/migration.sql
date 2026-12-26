-- Allow 'pending_verification' status on freelancer_profiles for self-service email OTP signup.
ALTER TABLE public.freelancer_profiles
  DROP CONSTRAINT IF EXISTS freelancer_profiles_status_check;

ALTER TABLE public.freelancer_profiles
  ADD CONSTRAINT freelancer_profiles_status_check
  CHECK (status IN ('active', 'disabled', 'pending_verification'));
