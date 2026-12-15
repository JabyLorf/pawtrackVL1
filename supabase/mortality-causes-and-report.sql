-- Cause of death, adoption date, and records copied from OSO's paper
-- "Dog Monitoring Report" (counts per day, no names).

-- Sex or size not written in the report.
alter type public.dog_sex add value if not exists 'Unknown';
alter type public.dog_size add value if not exists 'Unknown';

-- Why a dog died. Natural cause is the default when staff mark a dog deceased.
alter table public.dogs add column if not exists death_cause text
  check (death_cause in ('Natural cause', 'Old age', 'Hit and run / accident', 'Sickness / disease'));
update public.dogs set death_cause = 'Natural cause' where status = 'Deceased' and death_cause is null;

-- When a dog was adopted, for dogs marked adopted without an application.
alter table public.dogs add column if not exists adopted_at timestamptz;

-- Where a record came from when it wasn't entered as it happened,
-- e.g. 'Dog Monitoring Report'. Such dogs are not counted as new arrivals.
alter table public.dogs add column if not exists recorded_from text not null default ''
  check (length(recorded_from) <= 60);

-- Intake dogs that die keep a cause too.
drop function if exists public.finish_intake(uuid, text);
create or replace function public.finish_intake(p_id uuid, p_outcome text, p_cause text default 'Natural cause')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.intakes%rowtype;
  new_id uuid;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_outcome not in ('Available', 'Deceased') then raise exception 'Unknown outcome'; end if;
  select * into r from public.intakes where id = p_id for update;
  if r.id is null then raise exception 'Intake record not found'; end if;
  if r.moved_at is not null then raise exception '% already left intake', r.name; end if;

  insert into public.dogs (name, sex, age, breed, color, size, photo_url, status,
                           vax_5in1, anti_rabies, dewormed, spayed, temperament, story,
                           visible, intake_at, died_at, found_at, rescued_by, death_cause)
  values (r.name, r.sex, r.age, r.breed, r.color, r.size, r.photo_url, p_outcome::public.dog_status,
          r.vax_5in1, r.anti_rabies, r.dewormed, r.spayed, r.temperament, '',
          p_outcome = 'Available', r.intake_at, case when p_outcome = 'Deceased' then now() end, r.found_at, r.rescued_by,
          case when p_outcome = 'Deceased' then coalesce(nullif(p_cause, ''), 'Natural cause') end)
  returning id into new_id;

  update public.intakes
    set moved_at = now(), moved_to = p_outcome, moved_dog_id = new_id
    where id = p_id;

  update public.vet_services set dog_id = new_id, intake_id = null where intake_id = p_id;

  insert into public.activity_log (text)
  values (case when p_outcome = 'Available'
               then r.name || ' moved from intake to adoption'
               else r.name || ' died in intake' end);
  return new_id;
end;
$$;
revoke execute on function public.finish_intake(uuid, text, text) from public, anon;
grant execute on function public.finish_intake(uuid, text, text) to authenticated;
