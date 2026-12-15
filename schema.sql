-- EduConnect AI: starter schema for Supabase PostgreSQL.
-- Review and apply in Supabase SQL Editor. Test policies before production.

create type public.app_role as enum ('student', 'teacher', 'admin');
create type public.booking_status as enum ('pending', 'accepted', 'rejected', 'completed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'student',
  email text,
  created_at timestamptz not null default now()
);

create table public.teacher_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  headline text,
  qualifications text,
  subjects text[] not null default '{}',
  experience_years integer not null default 0 check (experience_years >= 0),
  hourly_rate_paise integer not null default 0 check (hourly_rate_paise >= 0),
  verified boolean not null default false,
  bio text
);

create table public.teacher_availability (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teacher_profiles(user_id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_booked boolean not null default false,
  check (ends_at > starts_at),
  unique (teacher_id, starts_at)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  teacher_id uuid not null references public.teacher_profiles(user_id),
  availability_id uuid references public.teacher_availability(id),
  subject text not null,
  starts_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  amount_paise integer not null check (amount_paise >= 0),
  status public.booking_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  plan_code text not null check (plan_code in ('basic', 'plus', 'pro')),
  status text not null default 'pending',
  provider_subscription_id text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.teacher_profiles enable row level security;
alter table public.teacher_availability enable row level security;
alter table public.bookings enable row level security;
alter table public.subscriptions enable row level security;

create policy "Users can read own profile"
on public.profiles for select to authenticated
using (auth.uid() = id);

create policy "Users can update own profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Verified teacher profiles are discoverable"
on public.teacher_profiles for select
using (verified = true);

create policy "Availability of verified teachers is discoverable"
on public.teacher_availability for select
using (exists (
  select 1 from public.teacher_profiles t
  where t.user_id = teacher_id and t.verified = true
));

create policy "Students can view their bookings"
on public.bookings for select to authenticated
using (auth.uid() = student_id);

create policy "Teachers can view bookings assigned to them"
on public.bookings for select to authenticated
using (auth.uid() = teacher_id);

create policy "Students can create bookings for themselves"
on public.bookings for insert to authenticated
with check (auth.uid() = student_id);

create policy "Students can view their subscriptions"
on public.subscriptions for select to authenticated
using (auth.uid() = student_id);

-- IMPORTANT:
-- Production booking creation must run through a trusted server-side function
-- that locks/checks availability and prevents double-booking.
-- Never expose service-role keys in browser JavaScript.
-- Add carefully reviewed teacher/admin policies before enabling those workflows.
