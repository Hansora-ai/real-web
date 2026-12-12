-- Free generations from rewarded ads in the Hansora phone app (lib/free-gen/*, netlify/functions/free-gen-*).
--
-- How a reward is earned (the app never grants anything itself):
--   1. The app asks free-gen-offer for a one-time ticket (free_gen_offers). It is refused while the feature is off
--      or the person reached today's limit.
--   2. The app shows the rewarded ad with the ticket as AdMob "custom data" and the person's id as "user id".
--   3. After the ad is watched to the end, Google calls free-gen-ssv. Its signature is checked with Google's public
--      keys, then free_gen_grant() adds the reward once: one row per Google transaction id (free_gen_ad_rewards).
--
-- free_gen_settings: one row. "enabled" is the emergency switch for new ads; "generation_enabled" for using free
--                    generations. Both start OFF.
-- free_gen_wallets:  each person's earned, not yet used, free images and videos, and progress toward a video.
-- Days are UTC days. Only the server (service role) reads or writes these tables.

create table if not exists public.free_gen_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  generation_enabled boolean not null default false,
  images_per_ad integer not null default 2 check (images_per_ad between 1 and 10),
  ads_per_video integer not null default 3 check (ads_per_video between 1 and 10),
  daily_ads integer not null default 4 check (daily_ads between 0 and 20),
  -- Different numbers for some countries, e.g. {"IN": {"ads_per_video": 4}} (ISO country codes, upper case).
  country_overrides jsonb not null default '{}'::jsonb,
  -- Rewards are accepted only from these AdMob ad units (empty = none accepted).
  ad_units text[] not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.free_gen_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.free_gen_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  images integer not null default 0 check (images >= 0),
  videos integer not null default 0 check (videos >= 0),
  video_progress integer not null default 0 check (video_progress >= 0),
  progress_day date not null default (now() at time zone 'utc')::date,
  updated_at timestamptz not null default now()
);

create table if not exists public.free_gen_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  country text,
  platform text check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  used_at timestamptz
);
create index if not exists free_gen_offers_user_idx on public.free_gen_offers (user_id, created_at desc);

create table if not exists public.free_gen_ad_rewards (
  transaction_id text primary key,
  offer_id uuid not null unique references public.free_gen_offers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  ad_unit text not null,
  ad_network text,
  reward_day date not null default (now() at time zone 'utc')::date,
  images_added integer not null default 0,
  videos_added integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists free_gen_ad_rewards_user_day_idx on public.free_gen_ad_rewards (user_id, reward_day);

alter table public.free_gen_settings enable row level security;
alter table public.free_gen_wallets enable row level security;
alter table public.free_gen_offers enable row level security;
alter table public.free_gen_ad_rewards enable row level security;
revoke all on public.free_gen_settings, public.free_gen_wallets, public.free_gen_offers, public.free_gen_ad_rewards from anon, authenticated;

-- The numbers that apply to one person (country overrides on top of the defaults).
create or replace function public.free_gen_offer_numbers(p_country text)
returns table (images_per_ad integer, ads_per_video integer, daily_ads integer)
language sql stable security definer set search_path = public as $$
  select
    coalesce((s.country_overrides -> upper(coalesce(p_country, '')) ->> 'images_per_ad')::integer, s.images_per_ad),
    coalesce((s.country_overrides -> upper(coalesce(p_country, '')) ->> 'ads_per_video')::integer, s.ads_per_video),
    coalesce((s.country_overrides -> upper(coalesce(p_country, '')) ->> 'daily_ads')::integer, s.daily_ads)
  from public.free_gen_settings s where s.id = 1;
$$;

-- What the app shows: switches, numbers, today's count and the person's free generations.
create or replace function public.free_gen_status(p_user uuid, p_country text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  n record;
  w public.free_gen_wallets;
  today date := (now() at time zone 'utc')::date;
  ads_today integer;
begin
  select * into s from public.free_gen_settings where id = 1;
  select * into n from public.free_gen_offer_numbers(p_country);
  select * into w from public.free_gen_wallets where user_id = p_user;
  select count(*) into ads_today from public.free_gen_ad_rewards where user_id = p_user and reward_day = today;
  return jsonb_build_object(
    'enabled', coalesce(s.enabled, false),
    'generation_enabled', coalesce(s.generation_enabled, false),
    'images_per_ad', n.images_per_ad, 'ads_per_video', n.ads_per_video, 'daily_ads', n.daily_ads,
    'ads_today', ads_today,
    'images', coalesce(w.images, 0), 'videos', coalesce(w.videos, 0),
    'video_progress', case when w.progress_day = today then coalesce(w.video_progress, 0) else 0 end
  );
end;
$$;

-- A one-time ticket for one ad. Refused while off, at today's limit, or with too many unused tickets.
create or replace function public.free_gen_issue_offer(p_user uuid, p_kind text, p_country text default null, p_platform text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  n record;
  today date := (now() at time zone 'utc')::date;
  ads_today integer;
  open_offers integer;
  offer_id uuid;
begin
  if p_kind not in ('image', 'video') then return jsonb_build_object('ok', false, 'reason', 'invalid_kind'); end if;
  select * into s from public.free_gen_settings where id = 1;
  if not coalesce(s.enabled, false) then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  select * into n from public.free_gen_offer_numbers(p_country);
  -- One person at a time (two taps at once can't both pass the limit check).
  perform pg_advisory_xact_lock(hashtext('free_gen:' || p_user::text));
  select count(*) into ads_today from public.free_gen_ad_rewards where user_id = p_user and reward_day = today;
  if ads_today >= n.daily_ads then return jsonb_build_object('ok', false, 'reason', 'daily_limit'); end if;
  select count(*) into open_offers from public.free_gen_offers
    where user_id = p_user and used_at is null and expires_at > now();
  if open_offers >= 3 then return jsonb_build_object('ok', false, 'reason', 'too_many_open'); end if;
  insert into public.free_gen_offers (user_id, kind, country, platform)
    values (p_user, p_kind, upper(nullif(p_country, '')), nullif(p_platform, ''))
    returning id into offer_id;
  return jsonb_build_object('ok', true, 'offer', offer_id);
end;
$$;

-- Adds the reward for one verified Google callback. Safe to call again with the same transaction: adds nothing.
-- The signature is checked BEFORE this is called (lib/free-gen/ssv.mjs).
create or replace function public.free_gen_grant(p_transaction text, p_offer uuid, p_user uuid, p_ad_unit text, p_ad_network text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  o public.free_gen_offers;
  n record;
  today date := (now() at time zone 'utc')::date;
  ads_today integer;
  add_images integer := 0;
  add_videos integer := 0;
  w public.free_gen_wallets;
  progress integer;
begin
  if coalesce(p_transaction, '') = '' then return jsonb_build_object('ok', false, 'reason', 'no_transaction'); end if;
  if exists (select 1 from public.free_gen_ad_rewards where transaction_id = p_transaction) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  select * into s from public.free_gen_settings where id = 1;
  if not (p_ad_unit = any(coalesce(s.ad_units, '{}'))) then return jsonb_build_object('ok', false, 'reason', 'unknown_ad_unit'); end if;

  perform pg_advisory_xact_lock(hashtext('free_gen:' || p_user::text));
  select * into o from public.free_gen_offers where id = p_offer for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_offer'); end if;
  if o.user_id <> p_user then return jsonb_build_object('ok', false, 'reason', 'wrong_user'); end if;
  if o.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'offer_used'); end if;
  -- A little extra time: Google's callback can arrive a few minutes after the ad.
  if o.expires_at + interval '30 minutes' < now() then return jsonb_build_object('ok', false, 'reason', 'offer_expired'); end if;

  select * into n from public.free_gen_offer_numbers(o.country);
  select count(*) into ads_today from public.free_gen_ad_rewards where user_id = p_user and reward_day = today;
  if ads_today >= n.daily_ads then
    update public.free_gen_offers set used_at = now() where id = o.id;
    return jsonb_build_object('ok', false, 'reason', 'daily_limit');
  end if;

  insert into public.free_gen_wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into w from public.free_gen_wallets where user_id = p_user for update;
  progress := case when w.progress_day = today then w.video_progress else 0 end;
  if o.kind = 'image' then
    add_images := n.images_per_ad;
  else
    progress := progress + 1;
    if progress >= n.ads_per_video then add_videos := 1; progress := 0; end if;
  end if;

  insert into public.free_gen_ad_rewards (transaction_id, offer_id, user_id, kind, ad_unit, ad_network, reward_day, images_added, videos_added)
    values (p_transaction, o.id, p_user, o.kind, p_ad_unit, p_ad_network, today, add_images, add_videos);
  update public.free_gen_offers set used_at = now() where id = o.id;
  update public.free_gen_wallets
    set images = images + add_images, videos = videos + add_videos, video_progress = progress, progress_day = today, updated_at = now()
    where user_id = p_user;
  return jsonb_build_object('ok', true, 'kind', o.kind, 'images_added', add_images, 'videos_added', add_videos);
end;
$$;

revoke all on function public.free_gen_offer_numbers(text) from public, anon, authenticated;
revoke all on function public.free_gen_status(uuid, text) from public, anon, authenticated;
revoke all on function public.free_gen_issue_offer(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.free_gen_grant(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.free_gen_status(uuid, text) to service_role;
grant execute on function public.free_gen_issue_offer(uuid, text, text, text) to service_role;
grant execute on function public.free_gen_grant(text, uuid, uuid, text, text) to service_role;
grant execute on function public.free_gen_offer_numbers(text) to service_role;
