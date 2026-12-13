-- "Surrendered" replaces "Under Treatment" in the dog edit form.
-- A registered dog set to Surrendered leaves the adoption list and shows on the
-- Intake page (with the intake records) until it is ready for adoption again.
-- "Under Treatment" stays in the type so older records still load.
alter type public.dog_status add value if not exists 'Surrendered';

-- When the dog was surrendered, for the "In intake" days on the Intake page.
alter table public.dogs add column if not exists surrendered_at timestamptz;
