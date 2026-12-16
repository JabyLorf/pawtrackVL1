-- Staff and admins can record a donation by hand (cash handed over, a past
-- donation from a paper record). It is saved as confirmed straight away,
-- dated on the day it was received, with no inbox alert and no email.

alter table public.donations
  add column if not exists recorded_by uuid references public.profiles (id) on delete set null;

-- No "Donation to confirm" inbox message for donations staff record themselves.
-- (The public can only insert pending donations, so a confirmed insert always
-- comes from record_donation below.)
create or replace function public.on_donation_inserted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  amt text := trim(to_char(new.amount, '999,999,999.00'));
  goods boolean := new.method = 'In-kind Donation';
begin
  if new.status = 'confirmed' then
    return new;
  end if;

  if goods then
    insert into public.inbox_messages (name, email, subject, body, kind, dog_id)
    values (
      new.name,
      new.email,
      'Food & supplies donation: ' || left(new.items, 60) || case when length(new.items) > 60 then '…' else '' end,
      new.name || ' wants to donate: ' || new.items || '.' ||
        case when new.delivery = 'Pick up' then ' Please pick it up.' when new.delivery = 'Drop off' then ' They will drop it off at the shelter.' else '' end ||
        case when new.preferred_date is not null then ' Preferred date: ' || to_char(new.preferred_date, 'Mon DD, YYYY') || '.' else '' end ||
        case when new.phone <> '' then ' Phone: ' || new.phone || '.' else '' end ||
        case when new.amount > 0 then ' Estimated value: ₱' || amt || '.' else '' end ||
        case when new.message <> '' then ' Note: ' || new.message else '' end ||
        ' Confirm it on the Donations page once the items arrive.',
      'donation',
      new.dog_id
    );
    insert into public.activity_log (text) values ('Food & supplies donation offered by ' || new.name);
    return new;
  end if;

  insert into public.inbox_messages (name, email, subject, body, kind, dog_id)
  values (
    new.name,
    new.email,
    'Donation to confirm: ₱' || amt || ' via ' || new.method::text,
    new.name || ' says they sent ₱' || amt || ' via ' || new.method::text ||
      case when new.reference_no <> '' then ' (reference no. ' || new.reference_no || ')' else '' end ||
      ' for ' || new.purpose || '.' ||
      case when new.message <> '' then ' Note: ' || new.message else '' end ||
      ' Check the payment, then confirm or reject it on the Donations page.',
    'donation',
    new.dog_id
  );
  insert into public.activity_log (text)
  values ('Donation of ₱' || amt || ' waiting for confirmation');
  return new;
end;
$$;

create or replace function public.record_donation(
  p_name text,
  p_amount numeric,
  p_method public.donation_method,
  p_purpose text,
  p_received date,
  p_reference text default '',
  p_items text default '',
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  goods boolean := p_method = 'In-kind Donation';
  nm text := nullif(trim(coalesce(p_name, '')), '');
  new_id uuid;
begin
  if not public.is_staff() then raise exception 'Only staff can record donations'; end if;
  if p_amount is null or p_amount < 0 or p_amount > 999999.99 or (p_amount = 0 and not goods) then
    raise exception 'Amount must be between 1 and 999,999';
  end if;
  if goods and trim(coalesce(p_items, '')) = '' then raise exception 'List the food or supplies donated'; end if;
  if p_received is null or p_received > (now() at time zone 'Asia/Manila')::date then
    raise exception 'Date received cannot be in the future';
  end if;
  if length(coalesce(nm, '')) > 120 or length(coalesce(p_reference, '')) > 80
     or length(coalesce(p_items, '')) > 500 or length(coalesce(p_message, '')) > 500 then
    raise exception 'One of the fields is too long';
  end if;

  insert into public.donations
    (name, email, amount, purpose, method, message, status, reference_no, anonymous,
     items, decided_at, decided_by, recorded_by, created_at)
  values
    (coalesce(nm, 'Anonymous'), '', round(p_amount, 2),
     case when goods then 'Dog Food & Supplies' else coalesce(nullif(trim(p_purpose), ''), 'General Fund') end,
     p_method, trim(coalesce(p_message, '')), 'confirmed', trim(coalesce(p_reference, '')), nm is null,
     trim(coalesce(p_items, '')), now(), auth.uid(), auth.uid(),
     (p_received::timestamp + time '12:00') at time zone 'Asia/Manila')
  returning id into new_id;

  insert into public.activity_log (text)
  values ('Donation recorded by staff: ' ||
    case when goods then 'food & supplies' else '₱' || trim(to_char(p_amount, '999,999,999.00')) end ||
    ' from ' || coalesce(nm, 'Anonymous') || ', received ' || to_char(p_received, 'Mon DD, YYYY'));
  return new_id;
end;
$$;

revoke execute on function public.record_donation(text, numeric, public.donation_method, text, date, text, text, text) from public, anon;
grant execute on function public.record_donation(text, numeric, public.donation_method, text, date, text, text, text) to authenticated;
