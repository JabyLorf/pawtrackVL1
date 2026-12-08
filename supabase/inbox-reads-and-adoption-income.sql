-- PawTrack: per-account inbox read status, and monthly income on adoption
-- applications. Safe to run more than once. (Also appended to schema.sql.)

-- ---- Adoption applications: monthly income and accepted terms -------------
-- Not enforced in the insert policy, so older app versions can still apply;
-- the website and app 2.2 require both before an application is sent.
alter table public.adoptions add column if not exists monthly_income text not null default '';
alter table public.adoptions add column if not exists terms_accepted_at timestamptz;

create or replace function public.on_adoption_inserted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  dog_name text;
begin
  select name into dog_name from public.dogs where id = new.dog_id;
  update public.dogs
    set status = 'Pending Adoption'
    where id = new.dog_id and status = 'Available';
  insert into public.inbox_messages (name, email, subject, body, kind, dog_id)
  values (
    new.applicant,
    new.email,
    'Adoption application: ' || coalesce(dog_name, 'a dog'),
    new.applicant || ' wants to adopt ' || coalesce(dog_name, 'a dog') ||
      '. Phone: ' || new.phone ||
      '. Monthly income: ' || coalesce(nullif(new.monthly_income, ''), 'not given') ||
      '. Who wants to adopt: ' || new.note,
    'adoption',
    new.dog_id
  );
  insert into public.activity_log (text)
  values ('Adoption application for ' || coalesce(dog_name, 'a dog'));
  return new;
end;
$$;

-- ---- Inbox: read status per staff account ---------------------------------
-- Each staff member or administrator has their own "unread". Opening the
-- Inbox marks every message as read for that account only.
create table if not exists public.inbox_reads (
  message_id uuid not null references public.inbox_messages (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.inbox_reads enable row level security;
drop policy if exists "own inbox reads" on public.inbox_reads;
create policy "own inbox reads" on public.inbox_reads for select using (user_id = auth.uid() and public.is_staff());
revoke all on public.inbox_reads from anon, authenticated;
grant select on public.inbox_reads to authenticated;

create or replace function public.mark_inbox_read()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'Staff only.'; end if;
  insert into public.inbox_reads (message_id, user_id)
  select m.id, auth.uid() from public.inbox_messages m
  on conflict do nothing;
end;
$$;

create or replace function public.my_unread_inbox()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case when public.is_staff() then (
    select count(*)::int from public.inbox_messages m
    where not exists (select 1 from public.inbox_reads r where r.message_id = m.id and r.user_id = auth.uid())
  ) else 0 end;
$$;

revoke execute on function public.mark_inbox_read() from public, anon;
revoke execute on function public.my_unread_inbox() from public, anon;
grant execute on function public.mark_inbox_read() to authenticated;
grant execute on function public.my_unread_inbox() to authenticated;

-- Messages already marked read before this change count as read for every
-- current staff account, so nobody starts with old messages flagged as new.
insert into public.inbox_reads (message_id, user_id)
select m.id, p.id
from public.inbox_messages m
cross join public.profiles p
where m.read and p.role in ('staff', 'admin')
on conflict do nothing;
