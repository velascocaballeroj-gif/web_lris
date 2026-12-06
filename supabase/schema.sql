-- =====================================================================
-- Le Régent Sports Hub — Supabase database (pilot)
-- Run this whole file once in Supabase: SQL Editor → New query → Run.
-- BEFORE running: replace ADMIN_EMAIL_HERE (bottom of the file) with
-- the email address you will use to sign in as administrator.
-- =====================================================================

-- 1. Tables ------------------------------------------------------------

-- Every record of the app (students, clubs, sessions, attendance…) is one row.
-- "collection" is the record type, "id" its identifier, "data" its content.
create table if not exists public.records (
  collection  text        not null,
  id          text        not null,
  data        jsonb       not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid        default auth.uid(),
  primary key (collection, id)
);

-- Who may use the app, with which role. Emails must match Supabase Auth users.
-- ref_id links the account to its coach / student / parent record in the app.
create table if not exists public.members (
  email   text primary key,
  role    text not null check (role in ('admin', 'coach', 'student', 'parent')),
  ref_id  text
);

-- 2. Helper functions (run with owner rights, so policies can use them) ----

create or replace function public.my_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where lower(email) = public.my_email()
$$;

create or replace function public.my_ref() returns text
language sql stable security definer set search_path = public as $$
  select ref_id from public.members where lower(email) = public.my_email()
$$;

-- Students the current user may see personally:
-- a student sees themself; a parent sees the children listed on their parent record.
create or replace function public.my_students() returns setof text
language sql stable security definer set search_path = public as $$
  select public.my_ref() where public.my_role() = 'student'
  union
  select jsonb_array_elements_text(r.data -> 'studentIds')
    from public.records r
   where public.my_role() = 'parent' and r.collection = 'parents' and r.id = public.my_ref()
$$;

create or replace function public.is_staff() returns boolean
language sql stable as $$ select coalesce(public.my_role() in ('admin', 'coach'), false) $$;

create or replace function public.is_admin() returns boolean
language sql stable as $$ select coalesce(public.my_role() = 'admin', false) $$;

-- Can the current (non-staff) user read this record?
create or replace function public.family_can_read(c text, rid text, d jsonb) returns boolean
language sql stable as $$
  select case
    -- general information every member may see
    when c in ('config', 'academicYears', 'terms', 'sports', 'venues', 'clubs', 'sessions', 'competitions', 'events', 'coaches') then true
    -- their own records only
    when c = 'students'      then rid in (select public.my_students())
    when c = 'parents'       then public.my_role() = 'parent' and rid = public.my_ref()
    when c = 'users'         then rid = 'u-' || public.my_ref() or rid in (select 'u-' || x from public.my_students() as x)
    when c = 'notifications' then d ->> 'userId' = 'u-' || public.my_ref()
    when c = 'nominations'   then d ->> 'studentId' in (select public.my_students()) and d ->> 'status' = 'approved'
    when c in ('enrolments', 'attendance', 'absences', 'selections', 'achievements')
                             then d ->> 'studentId' in (select public.my_students())
    else false
  end
$$;

-- Can the current (non-staff) user write this record?
create or replace function public.family_can_write(c text, d jsonb) returns boolean
language sql stable as $$
  select case
    when c = 'absences'      then d ->> 'studentId' in (select public.my_students())
                                  and d ->> 'submittedBy' = 'u-' || public.my_ref()
                                  and (d ->> 'status' = 'pending'
                                       or (d ->> 'status' = 'approved' and exists (
                                             select 1 from public.records s where s.collection = 'config' and s.id = 'settings'
                                              and coalesce((s.data -> 'value' ->> 'autoApproveAbsences')::boolean, false))))
    when c = 'notifications' then true   -- notifying staff, marking own notifications as read
    when c = 'audit'         then d ->> 'userId' = 'u-' || public.my_ref()
    else false
  end
$$;

-- 3. Row-level security ---------------------------------------------------

alter table public.records enable row level security;
alter table public.members enable row level security;

drop policy if exists records_read   on public.records;
drop policy if exists records_insert on public.records;
drop policy if exists records_update on public.records;
drop policy if exists records_delete on public.records;

create policy records_read on public.records for select to authenticated
  using (public.is_staff() or (public.my_role() is not null and public.family_can_read(collection, id, data)));

create policy records_insert on public.records for insert to authenticated
  with check (public.is_staff() or (public.my_role() is not null and public.family_can_write(collection, data)));

create policy records_update on public.records for update to authenticated
  using (public.is_staff()
         or (collection = 'notifications' and data ->> 'userId' = 'u-' || public.my_ref())
         or (collection = 'absences' and data ->> 'studentId' in (select public.my_students()) and data ->> 'status' = 'pending'))
  with check (public.is_staff() or (public.my_role() is not null and public.family_can_write(collection, data)));

create policy records_delete on public.records for delete to authenticated
  using (public.is_staff());

drop policy if exists members_read  on public.members;
drop policy if exists members_admin on public.members;
create policy members_read  on public.members for select to authenticated using (public.is_admin() or lower(email) = public.my_email());
create policy members_admin on public.members for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Nobody without an account gets anything.
revoke all on public.records, public.members from anon;
grant select, insert, update, delete on public.records, public.members to authenticated;

-- 4. Live updates (coach's register appears on the director's screen) -----
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when others then null; end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); new.updated_by = auth.uid(); return new; end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before update on public.records for each row execute function public.touch_updated_at();

revoke execute on function public.my_role(), public.my_ref(), public.my_students() from public, anon;
grant execute on function public.my_role(), public.my_ref(), public.my_students() to authenticated;

-- 5. First administrator ----------------------------------------------------
-- Replace the email below with yours (same email as your Supabase Auth user).
insert into public.members (email, role, ref_id)
values (lower('ADMIN_EMAIL_HERE'), 'admin', 'admin')
on conflict (email) do update set role = 'admin';
