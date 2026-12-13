-- Where a registered (adoption) dog was found and who brought it in. Staff only: shown on the staff
-- desk, never on the public Adopt page. Dogs that came from Intake keep the
-- place recorded there.
alter table public.dogs add column if not exists found_at text not null default ''
  check (length(found_at) <= 200);

alter table public.dogs add column if not exists rescued_by text not null default ''
  check (length(rescued_by) <= 200);

update public.dogs d set rescued_by = i.rescued_by
  from public.intakes i
  where i.moved_dog_id = d.id and d.rescued_by = '' and coalesce(i.rescued_by, '') <> '';

update public.dogs d set found_at = i.found_at
  from public.intakes i
  where i.moved_dog_id = d.id and d.found_at = '' and coalesce(i.found_at, '') <> '';

create or replace function public.finish_intake(p_id uuid, p_outcome text)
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
                           visible, intake_at, died_at, found_at, rescued_by)
  values (r.name, r.sex, r.age, r.breed, r.color, r.size, r.photo_url, p_outcome::public.dog_status,
          r.vax_5in1, r.anti_rabies, r.dewormed, r.spayed, r.temperament, '',
          p_outcome = 'Available', r.intake_at, case when p_outcome = 'Deceased' then now() end, r.found_at, r.rescued_by)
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
revoke execute on function public.finish_intake(uuid, text) from public, anon;
grant execute on function public.finish_intake(uuid, text) to authenticated;
