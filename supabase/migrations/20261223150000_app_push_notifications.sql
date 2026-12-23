-- Phone notifications for the app (Android first). Only the server reads or writes these tables.
-- Nothing here touches user_generations, credits or payments: finished creations are only read.
create table if not exists public.app_push_devices (
  token text primary key check (length(token) between 20 and 4096),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index if not exists app_push_devices_user on public.app_push_devices (user_id);
create table if not exists public.app_push_sent (
  generation_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_push_devices enable row level security;
alter table public.app_push_sent enable row level security;
revoke all on public.app_push_devices, public.app_push_sent from anon, authenticated;
grant all on public.app_push_devices, public.app_push_sent to service_role;

-- One phone belongs to whoever signed in on it last.
create or replace function public.app_push_register(p_user uuid, p_token text, p_platform text)
returns void language sql security definer set search_path = '' as $$
  insert into public.app_push_devices as d (token, user_id, platform) values (p_token, p_user, p_platform)
  on conflict (token) do update set seen_at = now(), platform = excluded.platform, user_id = excluded.user_id,
    created_at = case when d.user_id = excluded.user_id then d.created_at else now() end;
$$;

-- Creations finished since the phone was registered (last 6 hours) that were not announced yet; each one is returned once.
create or replace function public.app_push_claim_results()
returns table (user_id uuid, images bigint, videos bigint, total bigint)
language sql security definer set search_path = '' as $$
  with claimed as (
    insert into public.app_push_sent (generation_id, user_id)
    select g.id, g.user_id from public.user_generations g
    where g.created_at > now() - interval '6 hours' and coalesce(g.result_url, '') <> ''
      and exists (select 1 from public.app_push_devices d where d.user_id = g.user_id and d.created_at <= g.created_at)
      and not exists (select 1 from public.app_push_sent s where s.generation_id = g.id)
    limit 500
    on conflict do nothing returning generation_id, app_push_sent.user_id
  )
  select c.user_id, count(*) filter (where g.kind = 'image'), count(*) filter (where g.kind = 'video'), count(*)
  from claimed c join public.user_generations g on g.id = c.generation_id group by c.user_id;
$$;
revoke all on function public.app_push_register(uuid, text, text) from public, anon, authenticated;
revoke all on function public.app_push_claim_results() from public, anon, authenticated;
grant execute on function public.app_push_register(uuid, text, text) to service_role;
grant execute on function public.app_push_claim_results() to service_role;

-- Automation alerts can now also be recorded as "push" next to WhatsApp and email.
alter table automation.automation_notification_deliveries drop constraint if exists automation_notification_deliveries_channel_check;
alter table automation.automation_notification_deliveries add constraint automation_notification_deliveries_channel_check check (channel in ('whatsapp', 'email', 'push'));
