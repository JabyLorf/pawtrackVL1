-- Records copied from OSO's Dog Monitoring Report (REPORTS-OSO.xlsx), Dec 1-13, 2026.
-- Deliveries were left out on purpose. Already applied; safe to re-run (does nothing twice).
insert into public.dogs (name, sex, age, size, status, visible, intake_at, died_at, adopted_at, death_cause,
  breed, vax_5in1, anti_rabies, dewormed, spayed, recorded_from, story)
select v.name, v.sex::public.dog_sex, v.age::public.dog_age, v.size::public.dog_size, v.status::public.dog_status, v.visible,
  v.intake_at::timestamptz, v.died_at::timestamptz, v.adopted_at::timestamptz, v.death_cause,
  '', false, false, false, false, 'Dog Monitoring Report',
  'Copied from the OSO Dog Monitoring Report (December 2026). The report gives only the date and whether it was an adult or a puppy; name, sex, size, breed and health were not recorded.'
from (values
('Puppy 12/01-1','Unknown','Puppy','Unknown','Deceased',false,'2026-12-01 12:00:00+08','2026-12-01 12:00:00+08',null,'Natural cause'),
('Adult 12/01-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-01 12:00:00+08','2026-12-01 12:00:00+08',null,'Natural cause'),
('Adult 12/02-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-02 12:00:00+08','2026-12-02 12:00:00+08',null,'Natural cause'),
('Adult 12/02-2','Unknown','Adult','Unknown','Deceased',false,'2026-12-02 12:00:00+08','2026-12-02 12:00:00+08',null,'Natural cause'),
('Adult 12/03-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-03 12:00:00+08','2026-12-03 12:00:00+08',null,'Natural cause'),
('Adult 12/04-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-04 12:00:00+08','2026-12-04 12:00:00+08',null,'Natural cause'),
('Puppy 12/04-1','Unknown','Puppy','Unknown','Deceased',false,'2026-12-04 12:00:00+08','2026-12-04 12:00:00+08',null,'Natural cause'),
('Puppy 12/04-2','Unknown','Puppy','Unknown','Deceased',false,'2026-12-04 12:00:00+08','2026-12-04 12:00:00+08',null,'Natural cause'),
('Adult 12/05-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-05 12:00:00+08','2026-12-05 12:00:00+08',null,'Natural cause'),
('Adult 12/05-2','Unknown','Adult','Unknown','Deceased',false,'2026-12-05 12:00:00+08','2026-12-05 12:00:00+08',null,'Natural cause'),
('Adult 12/05-3','Unknown','Adult','Unknown','Deceased',false,'2026-12-05 12:00:00+08','2026-12-05 12:00:00+08',null,'Natural cause'),
('Puppy 12/05-1','Unknown','Puppy','Unknown','Adopted',false,'2026-12-05 12:00:00+08',null,'2026-12-05 12:00:00+08',null),
('Adult 12/06-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-06 12:00:00+08','2026-12-06 12:00:00+08',null,'Hit and run / accident'),
('Puppy 12/06-1','Unknown','Puppy','Unknown','Adopted',false,'2026-12-06 12:00:00+08',null,'2026-12-06 12:00:00+08',null),
('Puppy 12/06-2','Unknown','Puppy','Unknown','Adopted',false,'2026-12-06 12:00:00+08',null,'2026-12-06 12:00:00+08',null),
('Adult 12/07-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-07 12:00:00+08','2026-12-07 12:00:00+08',null,'Natural cause'),
('Puppy 12/07-1','Unknown','Puppy','Unknown','Deceased',false,'2026-12-07 12:00:00+08','2026-12-07 12:00:00+08',null,'Natural cause'),
('Adult 12/08-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-08 12:00:00+08','2026-12-08 12:00:00+08',null,'Natural cause'),
('Adult 12/08-2','Unknown','Adult','Unknown','Deceased',false,'2026-12-08 12:00:00+08','2026-12-08 12:00:00+08',null,'Natural cause'),
('Adult 12/09-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-09 12:00:00+08','2026-12-09 12:00:00+08',null,'Natural cause'),
('Adult 12/09-2','Unknown','Adult','Unknown','Deceased',false,'2026-12-09 12:00:00+08','2026-12-09 12:00:00+08',null,'Natural cause'),
('Adult 12/09-3','Unknown','Adult','Unknown','Deceased',false,'2026-12-09 12:00:00+08','2026-12-09 12:00:00+08',null,'Natural cause'),
('Puppy 12/09-1','Unknown','Puppy','Unknown','Deceased',false,'2026-12-09 12:00:00+08','2026-12-09 12:00:00+08',null,'Natural cause'),
('Adult 12/12-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-12 12:00:00+08','2026-12-12 12:00:00+08',null,'Natural cause'),
('Puppy 12/12-1','Unknown','Puppy','Unknown','Deceased',false,'2026-12-12 12:00:00+08','2026-12-12 12:00:00+08',null,'Natural cause'),
('Adult 12/13-1','Unknown','Adult','Unknown','Deceased',false,'2026-12-13 12:00:00+08','2026-12-13 12:00:00+08',null,'Natural cause'),
('Adult 12/13-2','Unknown','Adult','Unknown','Deceased',false,'2026-12-13 12:00:00+08','2026-12-13 12:00:00+08',null,'Natural cause'),
('Adult 12/13-3','Unknown','Adult','Unknown','Adopted',false,'2026-12-13 12:00:00+08',null,'2026-12-13 12:00:00+08',null),
('Adult 12/13-4','Unknown','Adult','Unknown','Adopted',false,'2026-12-13 12:00:00+08',null,'2026-12-13 12:00:00+08',null)
) as v(name, sex, age, size, status, visible, intake_at, died_at, adopted_at, death_cause)
where not exists (select 1 from public.dogs where recorded_from = 'Dog Monitoring Report')
;