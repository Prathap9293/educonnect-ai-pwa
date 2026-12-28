-- AcharyaVana AI: transactional class booking and teacher-managed availability.
-- Apply this migration to the intended Supabase project before enabling live booking.
create or replace function public.create_class_booking(p_availability_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid := auth.uid();
  v_slot public.teacher_availability%rowtype;
  v_teacher public.teacher_profiles%rowtype;
  v_booking_id uuid;
  v_duration integer;
begin
  if v_student_id is null then
    raise exception 'Please sign in to book a class.' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_student_id and role = 'student'::public.app_role
  ) then
    raise exception 'Only student accounts can book classes.' using errcode = '42501';
  end if;

  select * into v_slot
  from public.teacher_availability
  where id = p_availability_id
  for update;

  if not found or v_slot.is_booked then
    raise exception 'This time slot is no longer available. Please choose another.' using errcode = 'P0001';
  end if;

  if v_slot.starts_at <= now() or v_slot.ends_at <= v_slot.starts_at then
    raise exception 'Please choose a future available slot.' using errcode = '22023';
  end if;

  select * into v_teacher
  from public.teacher_profiles
  where user_id = v_slot.teacher_id and verified = true;

  if not found then
    raise exception 'This teacher is not currently bookable.' using errcode = '42501';
  end if;

  v_duration := greatest(1, ceil(extract(epoch from (v_slot.ends_at - v_slot.starts_at)) / 60.0)::integer);

  update public.teacher_availability
  set is_booked = true
  where id = v_slot.id and is_booked = false;

  if not found then
    raise exception 'This time slot was just booked. Please choose another.' using errcode = 'P0001';
  end if;

  insert into public.bookings (
    student_id, teacher_id, availability_id, subject, starts_at,
    duration_minutes, amount_paise, status
  ) values (
    v_student_id, v_slot.teacher_id, v_slot.id,
    coalesce(nullif(array_to_string(v_teacher.subjects, ', '), ''), 'Class'),
    v_slot.starts_at, v_duration,
    round(v_teacher.hourly_rate_paise * v_duration / 60.0)::integer,
    'pending'::public.booking_status
  )
  returning id into v_booking_id;

  return v_booking_id;
end;
$$;

revoke all on function public.create_class_booking(uuid) from public;
grant execute on function public.create_class_booking(uuid) to authenticated;

drop policy if exists "Teachers can add own availability" on public.teacher_availability;
create policy "Teachers can add own availability"
on public.teacher_availability for insert to authenticated
with check (
  auth.uid() = teacher_id
  and is_booked = false
  and exists (
    select 1 from public.teacher_profiles tp
    where tp.user_id = auth.uid() and tp.verified = true
  )
  and starts_at > now()
  and ends_at > starts_at
);

drop policy if exists "Teachers can remove own unbooked availability" on public.teacher_availability;
create policy "Teachers can remove own unbooked availability"
on public.teacher_availability for delete to authenticated
using (
  auth.uid() = teacher_id
  and is_booked = false
);
