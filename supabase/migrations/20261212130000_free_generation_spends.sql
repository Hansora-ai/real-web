-- Free generations, part 2: using the free images and videos earned from rewarded ads
-- (netlify/functions/free-gen-create.mjs and free-gen-check.mjs). Builds on 20261212120000_free_generations.sql.
--
-- free_gen_spends: one row per free generation (its run id). A free image or video is taken from the wallet when the
--                  generation starts ('reserved'), and given back exactly once if it fails or its result is blocked
--                  ('refunded'); 'done' when the result was saved. Credits are never involved.
-- video_enabled:   separate switch for free videos (OFF): while off, nobody can earn or use a free video.
-- Only the server (service role) reads or writes these.

alter table public.free_gen_settings add column if not exists video_enabled boolean not null default false;

create table if not exists public.free_gen_spends (
  run_id text primary key check (length(run_id) between 8 and 120),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  status text not null default 'reserved' check (status in ('reserved', 'done', 'refunded')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists free_gen_spends_user_idx on public.free_gen_spends (user_id, created_at desc);
alter table public.free_gen_spends enable row level security;
revoke all on public.free_gen_spends from anon, authenticated;

-- Takes one free image or video for a new generation. Safe to repeat with the same run id (takes nothing again).
create or replace function public.free_gen_spend(p_user uuid, p_kind text, p_run text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  existing public.free_gen_spends;
  w public.free_gen_wallets;
begin
  if p_kind not in ('image', 'video') then return jsonb_build_object('ok', false, 'reason', 'invalid_kind'); end if;
  select * into s from public.free_gen_settings where id = 1;
  if not coalesce(s.generation_enabled, false) then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if p_kind = 'video' and not coalesce(s.video_enabled, false) then return jsonb_build_object('ok', false, 'reason', 'video_off'); end if;
  perform pg_advisory_xact_lock(hashtext('free_gen:' || p_user::text));
  select * into existing from public.free_gen_spends where run_id = p_run;
  if found then
    if existing.user_id <> p_user or existing.kind <> p_kind then return jsonb_build_object('ok', false, 'reason', 'run_conflict'); end if;
    return jsonb_build_object('ok', true, 'already', true, 'status', existing.status);
  end if;
  select * into w from public.free_gen_wallets where user_id = p_user for update;
  if not found or (p_kind = 'image' and w.images < 1) or (p_kind = 'video' and w.videos < 1) then
    return jsonb_build_object('ok', false, 'reason', 'none_left');
  end if;
  update public.free_gen_wallets
    set images = images - case when p_kind = 'image' then 1 else 0 end,
        videos = videos - case when p_kind = 'video' then 1 else 0 end,
        updated_at = now()
    where user_id = p_user;
  insert into public.free_gen_spends (run_id, user_id, kind) values (p_run, p_user, p_kind);
  return jsonb_build_object('ok', true);
end;
$$;

-- Gives the free image or video back (failed or blocked generation). Only once, only while 'reserved'.
create or replace function public.free_gen_refund(p_run text, p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare sp public.free_gen_spends;
begin
  perform pg_advisory_xact_lock(hashtext('free_gen:' || p_user::text));
  select * into sp from public.free_gen_spends where run_id = p_run and user_id = p_user for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_run'); end if;
  if sp.status <> 'reserved' then return jsonb_build_object('ok', true, 'already', true, 'status', sp.status); end if;
  insert into public.free_gen_wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  update public.free_gen_wallets
    set images = images + case when sp.kind = 'image' then 1 else 0 end,
        videos = videos + case when sp.kind = 'video' then 1 else 0 end,
        updated_at = now()
    where user_id = p_user;
  update public.free_gen_spends set status = 'refunded', settled_at = now() where run_id = p_run;
  return jsonb_build_object('ok', true, 'refunded', true, 'kind', sp.kind);
end;
$$;

-- The result was saved: the free generation is used for good.
create or replace function public.free_gen_settle(p_run text, p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  update public.free_gen_spends set status = 'done', settled_at = now()
    where run_id = p_run and user_id = p_user and status = 'reserved';
  return jsonb_build_object('ok', true);
end;
$$;

-- Status now also says whether free videos are on.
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
    'video_enabled', coalesce(s.video_enabled, false),
    'images_per_ad', n.images_per_ad, 'ads_per_video', n.ads_per_video, 'daily_ads', n.daily_ads,
    'ads_today', ads_today,
    'images', coalesce(w.images, 0), 'videos', coalesce(w.videos, 0),
    'video_progress', case when w.progress_day = today then coalesce(w.video_progress, 0) else 0 end
  );
end;
$$;

-- No tickets for video ads while free videos are off (nobody earns what they can't use).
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
  if p_kind = 'video' and not coalesce(s.video_enabled, false) then return jsonb_build_object('ok', false, 'reason', 'video_off'); end if;
  select * into n from public.free_gen_offer_numbers(p_country);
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

revoke all on function public.free_gen_spend(uuid, text, text) from public, anon, authenticated;
revoke all on function public.free_gen_refund(text, uuid) from public, anon, authenticated;
revoke all on function public.free_gen_settle(text, uuid) from public, anon, authenticated;
revoke all on function public.free_gen_status(uuid, text) from public, anon, authenticated;
revoke all on function public.free_gen_issue_offer(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.free_gen_spend(uuid, text, text) to service_role;
grant execute on function public.free_gen_refund(text, uuid) to service_role;
grant execute on function public.free_gen_settle(text, uuid) to service_role;
grant execute on function public.free_gen_status(uuid, text) to service_role;
grant execute on function public.free_gen_issue_offer(uuid, text, text, text) to service_role;
