-- Phone (push) notifications for the Android app, through Firebase Cloud Messaging.
--
-- * device_tokens: one row per phone where someone is signed in to the app.
-- * After a new inbox message (staff), community notification or chat message,
--   a trigger calls the send-push Edge Function with only the row's id.
--   The function loads the row itself, so nothing can be faked from outside,
--   and push_log makes sure each row is pushed at most once.
-- Secret needed by the function: FCM_SERVICE_ACCOUNT (Firebase service account JSON).

create table if not exists public.device_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'android',
  updated_at timestamptz not null default now()
);
create index if not exists device_tokens_user_idx on public.device_tokens (user_id);
alter table public.device_tokens enable row level security;

drop policy if exists "own device tokens" on public.device_tokens;
create policy "own device tokens" on public.device_tokens
  for select using (user_id = auth.uid());

-- Save this phone for the signed-in user (a phone moves to whoever signs in last).
create or replace function public.register_device(p_token text, p_platform text default 'android')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(length(p_token), 0) < 20 or length(p_token) > 4096 then raise exception 'Bad token'; end if;
  insert into public.device_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), left(coalesce(p_platform, 'android'), 20), now())
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

-- Stop notifications on this phone (called on sign out).
create or replace function public.unregister_device(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.device_tokens where token = p_token and user_id = auth.uid();
$$;

revoke all on function public.register_device(text, text) from public, anon;
revoke all on function public.unregister_device(text) from public, anon;
grant execute on function public.register_device(text, text) to authenticated;
grant execute on function public.unregister_device(text) to authenticated;

-- Each row is pushed once.
create table if not exists public.push_log (
  source text not null,
  row_id uuid not null,
  sent_at timestamptz not null default now(),
  primary key (source, row_id)
);
alter table public.push_log enable row level security;

create or replace function public.queue_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://xjrfonlhpnbmwifqzvrx.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('source', tg_table_name, 'id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  return new; -- never block the insert because of a push problem
end;
$$;

drop trigger if exists push_inbox_trg on public.inbox_messages;
create trigger push_inbox_trg after insert on public.inbox_messages
  for each row execute function public.queue_push();

drop trigger if exists push_notifications_trg on public.notifications;
create trigger push_notifications_trg after insert on public.notifications
  for each row execute function public.queue_push();

drop trigger if exists push_messages_trg on public.messages;
create trigger push_messages_trg after insert on public.messages
  for each row when (new.kind <> 'system') execute function public.queue_push();
