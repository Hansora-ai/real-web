-- One free 30⚡ gift per phone, and the daily number of ads counted per phone (Android app).
-- Only a hash of the phone's number is stored. Only the server (service role) can use this.
create table if not exists public.app_devices (
  device_hash text not null check (length(device_hash) = 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  gift text not null default 'kept' check (gift in ('kept', 'removed')),
  created_at timestamptz not null default now(),
  primary key (device_hash, user_id)
);
create index if not exists app_devices_user_idx on public.app_devices (user_id);
alter table public.app_devices enable row level security;
revoke all on public.app_devices from anon, authenticated;

create or replace function public.app_device_sign_in(p_device text, p_user uuid, p_limit boolean default true)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  others boolean;
  made timestamptz;
  taken integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('app_device:' || p_device));
  if exists (select 1 from public.app_devices where device_hash = p_device and user_id = p_user) then
    return jsonb_build_object('gift', 'known');
  end if;
  select exists (select 1 from public.app_devices where device_hash = p_device) into others;
  select created_at into made from auth.users where id = p_user;
  -- Only a brand-new account that still has exactly the untouched gift, never bought, and was never on another phone.
  if p_limit and others and made > now() - interval '30 minutes'
     and not exists (select 1 from public.app_devices where user_id = p_user)
     and not exists (select 1 from public.payments where uid = p_user) then
    update public.profiles set credits = 0, payg_credits = 0, updated_at = now()
      where user_id = p_user and credits = 3.0 and payg_credits = 3.0 and coalesce(monthly_credits, 0) = 0;
    get diagnostics taken = row_count;
  end if;
  insert into public.app_devices (device_hash, user_id, gift)
    values (p_device, p_user, case when taken > 0 then 'removed' else 'kept' end) on conflict do nothing;
  return jsonb_build_object('gift', case when taken > 0 then 'removed' else 'kept' end);
end;
$function$;

-- True when the accounts used on this phone together already watched today's ads.
create or replace function public.app_device_ads_full(p_device text, p_user uuid, p_country text default null)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare
  watched integer;
  allowed integer;
begin
  insert into public.app_devices (device_hash, user_id) values (p_device, p_user) on conflict do nothing;
  select daily_ads into allowed from public.free_gen_offer_numbers(p_country);
  select count(*) into watched from public.free_gen_ad_rewards r
    where r.reward_day = (now() at time zone 'utc')::date
      and r.user_id in (select user_id from public.app_devices where device_hash = p_device);
  return coalesce(watched >= allowed, false);
end;
$function$;

revoke all on function public.app_device_sign_in(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.app_device_ads_full(text, uuid, text) from public, anon, authenticated;
grant execute on function public.app_device_sign_in(text, uuid, boolean) to service_role;
grant execute on function public.app_device_ads_full(text, uuid, text) to service_role;

-- The steps people took in the Android app (sessions "app-…"), for the owner's private report (business-app).
create or replace function public.app_activity_rows(p_from timestamptz, p_to timestamptz)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  with rows as (
    (select created_at, user_id, visitor_id, session_id, element_type, element_id, element_label, page_path
       from public.click_events where created_at >= p_from and created_at < p_to and session_id like 'app-%' order by created_at desc limit 20000)
    union all
    (select created_at, null::uuid, visitor_id, session_id, element_type, element_id, element_label, page_path
       from public.anonymous_click_events where created_at >= p_from and created_at < p_to and session_id like 'app-%' order by created_at desc limit 20000)
  ), people as (select distinct user_id from rows where user_id is not null)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_array(created_at, user_id, visitor_id, session_id, element_type, element_id, element_label, page_path) order by created_at) from rows), '[]'::jsonb),
    'made', coalesce((select jsonb_object_agg(user_id, n) from (select g.user_id, count(*) n from public.user_generations g join people using (user_id) where g.created_at >= p_from and g.created_at < p_to group by 1) x), '{}'::jsonb),
    'paid', coalesce((select jsonb_agg(distinct p.uid) from public.payments p join people on people.user_id = p.uid where p.transaction_id like 'app:%' and p.status = 'succeeded' and p.paid_at >= p_from and p.paid_at < p_to), '[]'::jsonb),
    'signed_up', coalesce((select jsonb_agg(u.id) from auth.users u join people on people.user_id = u.id where u.created_at >= p_from and u.created_at < p_to), '[]'::jsonb));
$function$;
revoke all on function public.app_activity_rows(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.app_activity_rows(timestamptz, timestamptz) to service_role;
