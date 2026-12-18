-- EduConnect AI teacher profile access migration.
-- Run once in Supabase SQL Editor. This does not change student authentication.
-- Teachers can create/read/update only their own unverified profile.
-- Public users can read only profiles approved by an administrator.

ALTER TABLE public.teacher_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Teachers can read own teacher profile" ON public.teacher_profiles;
CREATE POLICY "Teachers can read own teacher profile"
ON public.teacher_profiles FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Teachers can create own teacher profile" ON public.teacher_profiles;
CREATE POLICY "Teachers can create own teacher profile"
ON public.teacher_profiles FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND verified = false
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'teacher'::public.app_role
  )
);

DROP POLICY IF EXISTS "Teachers can update own unverified profile" ON public.teacher_profiles;
CREATE POLICY "Teachers can update own unverified profile"
ON public.teacher_profiles FOR UPDATE TO authenticated
USING (
  auth.uid() = user_id
  AND verified = false
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'teacher'::public.app_role
  )
)
WITH CHECK (
  auth.uid() = user_id
  AND verified = false
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'teacher'::public.app_role
  )
);

-- Note: approval must be performed by a trusted administrator process.
-- Do not let a teacher set verified=true from the browser.
