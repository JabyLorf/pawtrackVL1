-- =============================================================================
-- PawTrack — pet owner registration and vaccination & service records
-- Run once in the Supabase SQL Editor. New databases created from schema.sql
-- already have it.
--
-- Pet owner registration follows the Ormoc City Veterinary Office procedure
-- (Annex 3, 6 and 7): each registered pet gets an Animal Registration No. in the
-- form  BARANGAY CODE - SPECIES CODE - ANIMAL NUMBER - YEAR  (e.g. CGBU-D-0001-2026).
-- Dogs (D) and cats (C) have separate number series that never reset by year.
--
-- Vaccination & service records are a dated history for shelter dogs, intake
-- dogs and registered pets: vaccines, deworming, spay/neuter, check-ups and
-- treatments, with who gave them and when the next one is due.
-- Staff only: the public website never reads these tables.
-- =============================================================================

-- Barangays of Ormoc City and their official codes (Annex 6-A, Barangay Coding Guide).
-- Note: the guide gives Cabingtan and Cabaon-an the same code (CABN); they share one
-- number series so registration numbers stay unique.
create table if not exists public.barangays (
  no int primary key,
  name text not null unique,
  code text not null
);
insert into public.barangays (no, name, code) values
  (1, 'San Juan', 'SNJU'),
  (2, 'Margen', 'MARG'),
  (3, 'Mabato', 'MABT'),
  (4, 'Curva', 'CURV'),
  (5, 'Licuma', 'LICM'),
  (6, 'Domonar', 'DMNR'),
  (7, 'San Vicente', 'SVCN'),
  (8, 'Mas-in', 'MASN'),
  (9, 'Green Valley', 'GRVY'),
  (10, 'Esperanza', 'ESPR'),
  (11, 'R.M. Tan', 'RMTN'),
  (12, 'Nueva Sociedad', 'NUSO'),
  (13, 'Leondoni', 'LEON'),
  (14, 'Manlilinao', 'MANL'),
  (15, 'Liloan', 'LILO'),
  (16, 'Lao', 'LAO'),
  (17, 'Labrador', 'LABR'),
  (18, 'Sabang Bao', 'SABA'),
  (19, 'Bayog', 'BAYO'),
  (20, 'San Jose', 'SNJO'),
  (21, 'Monterico', 'MONT'),
  (22, 'Don Potenciano Larrazal', 'DPLA'),
  (23, 'Matica-a', 'MATI'),
  (24, 'Guintigui-an', 'GUIN'),
  (25, 'Kadaohan', 'KADA'),
  (26, 'Valencia', 'VALE'),
  (27, 'Cagbuhangin', 'CGBU'),
  (28, 'Hibuna-on', 'HBUN'),
  (29, 'Cabulihan', 'CBUL'),
  (30, 'Concepcion', 'CONC'),
  (31, 'Catmon', 'CTMN'),
  (32, 'Nasunugan', 'NASU'),
  (33, 'Airport', 'AIRP'),
  (34, 'Salvacion', 'SALV'),
  (35, 'Juaton', 'JUAT'),
  (36, 'Dayhagan', 'DYHG'),
  (37, 'San Pablo', 'SNPA'),
  (38, 'Sto. Niño', 'STNN'),
  (39, 'Libertad', 'LBRD'),
  (40, 'San Isidro', 'SNIS'),
  (41, 'Bagong Buhay', 'BGBH'),
  (42, 'DF Mejia', 'DFME'),
  (43, 'Linao', 'LINAO'),
  (44, 'Tambulilid', 'TAMB'),
  (45, 'Naungan', 'NAUN'),
  (46, 'Punta', 'PUNT'),
  (47, 'Batuan', 'BATU'),
  (48, 'Alegria', 'ALEG'),
  (49, 'Don Felipe Larrazabal', 'DFLA'),
  (50, 'Cogon', 'CGON'),
  (51, 'Liberty', 'LRTY'),
  (52, 'Gaas', 'GAAS'),
  (53, 'Lake Danao', 'LDAN'),
  (54, 'Cabingtan', 'CABN'),
  (55, 'Milagro', 'MILA'),
  (56, 'Cabaon-an', 'CABN'),
  (57, 'Nueva Vista', 'NUVI'),
  (58, 'Tongonan', 'TONG'),
  (59, 'Dolores', 'DOLO'),
  (60, 'Luna', 'LUNA'),
  (61, 'Bagong', 'BAGO'),
  (62, 'Magaswe', 'MAGS'),
  (63, 'Biliboy', 'BILI'),
  (64, 'Mahayag', 'MHYG'),
  (65, 'Patag', 'PATG'),
  (66, 'Donghol', 'DNGH'),
  (67, 'District 29 (Brgy. North)', 'BNOR'),
  (68, 'Alta Vista', 'AVIS'),
  (69, 'Sumangga', 'SUMA'),
  (70, 'Hugpa', 'HGPA'),
  (71, 'Quezon Jr.', 'QUJR'),
  (72, 'Can-untog', 'CNUT'),
  (73, 'Boroc', 'BORC'),
  (74, 'Mahayahay', 'MHYH'),
  (75, 'Mabini', 'MBNI'),
  (76, 'Macabug', 'MCBG'),
  (77, 'Danhug', 'DNHG'),
  (78, 'San Antonio', 'SNAN'),
  (79, 'Ipil', 'IPIL'),
  (80, 'Bantigue', 'BNTG'),
  (81, 'Camp Downes', 'CMPD'),
  (82, 'Can-adieng', 'CNAD'),
  (83, 'Brgy. East', 'BEAS'),
  (84, 'Brgy. West', 'BWES'),
  (85, 'Brgy. South', 'BSOU')
on conflict (no) do update set name = excluded.name, code = excluded.code;

alter table public.barangays enable row level security;
drop policy if exists "anyone reads barangays" on public.barangays;
create policy "anyone reads barangays" on public.barangays for select using (true);
revoke all on public.barangays from anon, authenticated;
grant select on public.barangays to anon, authenticated;

-- Pet owners (Pet Owner Registration Form).
create table if not exists public.pet_owners (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  age int check (age is null or age between 15 and 120),
  gender text not null default '' check (gender in ('', 'Male', 'Female')),
  phone text not null default '' check (length(phone) <= 40),
  barangay text not null references public.barangays (name) on update cascade,
  purok text not null default '' check (length(purok) <= 120),
  street text not null default '' check (length(street) <= 160),
  notes text not null default '' check (length(notes) <= 1000),
  adoption_id uuid references public.adoptions (id) on delete set null,
  registered_at date not null default (now() at time zone 'Asia/Manila')::date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pet_owners_name_idx on public.pet_owners (lower(full_name));
create index if not exists pet_owners_brgy_idx on public.pet_owners (barangay);

-- Running animal numbers per barangay code and species.
create table if not exists public.pet_reg_counters (
  code text not null,
  species text not null,
  last_no int not null default 0,
  primary key (code, species)
);
alter table public.pet_reg_counters enable row level security;
revoke all on public.pet_reg_counters from anon, authenticated;

-- Registered pets.
create table if not exists public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.pet_owners (id) on delete cascade,
  reg_no text unique,
  name text not null check (length(trim(name)) between 1 and 80),
  species text not null default 'Dog' check (species in ('Dog', 'Cat')),
  sex text not null default 'Male' check (sex in ('Male', 'Female')),
  age text not null default '' check (length(age) <= 40),
  birthday date check (birthday is null or birthday <= (now() at time zone 'Asia/Manila')::date),
  color text not null default '' check (length(color) <= 60),
  breed text not null default 'Aspin' check (length(breed) <= 80),
  microchip text not null default '' check (length(microchip) <= 40),
  spayed boolean not null default false,
  dog_id uuid references public.dogs (id) on delete set null,
  registered_at date not null default (now() at time zone 'Asia/Manila')::date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pets_owner_idx on public.pets (owner_id);

-- Gives a new pet its Animal Registration No. (never changes afterwards).
create or replace function public.pets_assign_reg_no()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b_code text;
  sp text := case when new.species = 'Cat' then 'C' else 'D' end;
  n int;
begin
  if tg_op = 'UPDATE' then
    new.reg_no := old.reg_no;
    new.owner_id := old.owner_id;
    new.species := old.species;
    new.registered_at := old.registered_at;
    return new;
  end if;
  select b.code into b_code
    from public.pet_owners o join public.barangays b on b.name = o.barangay
    where o.id = new.owner_id;
  if b_code is null then raise exception 'Owner not found'; end if;
  insert into public.pet_reg_counters (code, species, last_no) values (b_code, sp, 1)
    on conflict (code, species) do update set last_no = public.pet_reg_counters.last_no + 1
    returning last_no into n;
  new.reg_no := b_code || '-' || sp || '-' || lpad(n::text, 4, '0') || '-' || to_char(new.registered_at, 'YYYY');
  return new;
end;
$$;
drop trigger if exists pets_reg_no_trg on public.pets;
create trigger pets_reg_no_trg
before insert or update on public.pets
for each row execute function public.pets_assign_reg_no();
revoke execute on function public.pets_assign_reg_no() from public, anon, authenticated;

create or replace function public.pet_owners_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.registered_at := old.registered_at;
  return new;
end;
$$;
drop trigger if exists pet_owners_touch_trg on public.pet_owners;
create trigger pet_owners_touch_trg
before update on public.pet_owners
for each row execute function public.pet_owners_touch();
revoke execute on function public.pet_owners_touch() from public, anon, authenticated;

-- Vaccination & service records.
create table if not exists public.vet_services (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid references public.dogs (id) on delete cascade,
  intake_id uuid references public.intakes (id) on delete cascade,
  pet_id uuid references public.pets (id) on delete cascade,
  service text not null check (service in (
    'Anti-rabies vaccine', '5-in-1 vaccine', 'Other vaccine', 'Deworming',
    'Spay / neuter', 'Check-up', 'Treatment', 'Grooming', 'Other')),
  given_on date not null default (now() at time zone 'Asia/Manila')::date check (given_on <= (now() at time zone 'Asia/Manila')::date + 1),
  next_due date check (next_due is null or next_due >= given_on),
  given_by text not null default '' check (length(given_by) <= 120),
  notes text not null default '' check (length(notes) <= 1000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint vet_services_one_animal check (num_nonnulls(dog_id, intake_id, pet_id) = 1)
);
create index if not exists vet_services_dog_idx on public.vet_services (dog_id, given_on desc);
create index if not exists vet_services_intake_idx on public.vet_services (intake_id, given_on desc);
create index if not exists vet_services_pet_idx on public.vet_services (pet_id, given_on desc);
create index if not exists vet_services_due_idx on public.vet_services (next_due) where next_due is not null;

-- Recording a vaccine, deworming or spay/neuter ticks the matching checkbox.
create or replace function public.vet_services_sync_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.dog_id is not null then
    update public.dogs set
      anti_rabies = anti_rabies or new.service = 'Anti-rabies vaccine',
      vax_5in1 = vax_5in1 or new.service = '5-in-1 vaccine',
      dewormed = dewormed or new.service = 'Deworming',
      spayed = spayed or new.service = 'Spay / neuter'
    where id = new.dog_id;
  elsif new.intake_id is not null then
    update public.intakes set
      anti_rabies = anti_rabies or new.service = 'Anti-rabies vaccine',
      vax_5in1 = vax_5in1 or new.service = '5-in-1 vaccine',
      dewormed = dewormed or new.service = 'Deworming',
      spayed = spayed or new.service = 'Spay / neuter'
    where id = new.intake_id and moved_at is null;
  elsif new.pet_id is not null and new.service = 'Spay / neuter' then
    update public.pets set spayed = true where id = new.pet_id;
  end if;
  return new;
end;
$$;
drop trigger if exists vet_services_sync_trg on public.vet_services;
create trigger vet_services_sync_trg
after insert on public.vet_services
for each row execute function public.vet_services_sync_flags();
revoke execute on function public.vet_services_sync_flags() from public, anon, authenticated;

-- Row level security: staff only; only admins delete owners and pets.
alter table public.pet_owners enable row level security;
alter table public.pets enable row level security;
alter table public.vet_services enable row level security;

drop policy if exists "staff read owners" on public.pet_owners;
drop policy if exists "staff add owners" on public.pet_owners;
drop policy if exists "staff edit owners" on public.pet_owners;
drop policy if exists "admin delete owners" on public.pet_owners;
create policy "staff read owners" on public.pet_owners for select using (public.is_staff());
create policy "staff add owners" on public.pet_owners for insert with check (public.is_staff());
create policy "staff edit owners" on public.pet_owners for update using (public.is_staff()) with check (public.is_staff());
create policy "admin delete owners" on public.pet_owners for delete using (public.is_admin());

drop policy if exists "staff read pets" on public.pets;
drop policy if exists "staff add pets" on public.pets;
drop policy if exists "staff edit pets" on public.pets;
drop policy if exists "admin delete pets" on public.pets;
create policy "staff read pets" on public.pets for select using (public.is_staff());
create policy "staff add pets" on public.pets for insert with check (public.is_staff());
create policy "staff edit pets" on public.pets for update using (public.is_staff()) with check (public.is_staff());
create policy "admin delete pets" on public.pets for delete using (public.is_admin());

drop policy if exists "staff read services" on public.vet_services;
drop policy if exists "staff add services" on public.vet_services;
drop policy if exists "staff edit services" on public.vet_services;
drop policy if exists "staff delete services" on public.vet_services;
create policy "staff read services" on public.vet_services for select using (public.is_staff());
create policy "staff add services" on public.vet_services for insert with check (public.is_staff());
create policy "staff edit services" on public.vet_services for update using (public.is_staff()) with check (public.is_staff());
create policy "staff delete services" on public.vet_services for delete using (public.is_staff());

revoke all on public.pet_owners, public.pets, public.vet_services from anon;
grant select, insert, update, delete on public.pet_owners, public.pets, public.vet_services to authenticated;

-- When an intake dog moves to adoption or mortality, its service history moves with it.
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
                           visible, intake_at, died_at)
  values (r.name, r.sex, r.age, r.breed, r.color, r.size, r.photo_url, p_outcome::public.dog_status,
          r.vax_5in1, r.anti_rabies, r.dewormed, r.spayed, r.temperament, '',
          p_outcome = 'Available', r.intake_at, case when p_outcome = 'Deceased' then now() end)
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

-- Activity log entries for new owners and pets.
create or replace function public.log_pet_registration()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'pet_owners' then
    insert into public.activity_log (text) values ('Pet owner registered: ' || new.full_name || ' (' || new.barangay || ')');
  else
    insert into public.activity_log (text) values ('Pet registered: ' || new.name || ' · ' || new.reg_no);
  end if;
  return new;
end;
$$;
drop trigger if exists pet_owners_log_trg on public.pet_owners;
create trigger pet_owners_log_trg after insert on public.pet_owners for each row execute function public.log_pet_registration();
drop trigger if exists pets_log_trg on public.pets;
create trigger pets_log_trg after insert on public.pets for each row execute function public.log_pet_registration();
revoke execute on function public.log_pet_registration() from public, anon, authenticated;
