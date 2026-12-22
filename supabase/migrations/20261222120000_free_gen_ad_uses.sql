-- Free generations, part 3: one shared balance of "ad uses" (owner's decision, Dec 2026).
-- The app now has ONE "Watch ad" button. Every ad watched to the end adds 1 use (kind 'use'). Uses are kept for 24 hours
-- after the last ad, then they expire. What a use buys is decided when it is spent (free_gen_spend):
--   image    -> 1 use becomes images_per_ad free images (taken one by one)
--   video    -> ads_per_video uses become 1 free video
--   template -> 1 use unlocks one video template export (made on the phone, no AI)
--   captions -> 1 use = auto captions for up to 2 minutes of video (speech to text)
-- The old per-kind offers ('image', 'video') keep working exactly as before. Credits are never involved.

alter table public.free_gen_wallets add column if not exists uses integer not null default 0 check (uses >= 0);
alter table public.free_gen_wallets add column if not exists uses_expire_at timestamptz;
alter table public.free_gen_ad_rewards add column if not exists uses_added integer not null default 0;

alter table public.free_gen_offers drop constraint if exists free_gen_offers_kind_check;
alter table public.free_gen_offers add constraint free_gen_offers_kind_check check (kind in ('image', 'video', 'use'));
alter table public.free_gen_ad_rewards drop constraint if exists free_gen_ad_rewards_kind_check;
alter table public.free_gen_ad_rewards add constraint free_gen_ad_rewards_kind_check check (kind in ('image', 'video', 'use'));
alter table public.free_gen_spends drop constraint if exists free_gen_spends_kind_check;
alter table public.free_gen_spends add constraint free_gen_spends_kind_check check (kind in ('image', 'video', 'template', 'captions'));
-- How many uses a spend took (0 for spends paid from free images/videos already in the wallet).
alter table public.free_gen_spends add column if not exists uses_taken integer not null default 0;

-- Uses still valid right now.
create or replace function public.free_gen_live_uses(w public.free_gen_wallets)
returns integer language sql stable as $$
  select case when w.uses_expire_at is not null and w.uses_expire_at > now() then coalesce(w.uses, 0) else 0 end;
$$;

create or replace function public.free_gen_status(p_user uuid, p_country text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  n record;
  w public.free_gen_wallets;
  today date := (now() at time zone 'utc')::date;
  ads_today integer;
  live integer := 0;
begin
  select * into s from public.free_gen_settings where id = 1;
  select * into n from public.free_gen_offer_numbers(p_country);
  select * into w from public.free_gen_wallets where user_id = p_user;
  if found then live := public.free_gen_live_uses(w); end if;
  select count(*) into ads_today from public.free_gen_ad_rewards where user_id = p_user and reward_day = today;
  return jsonb_build_object(
    'enabled', coalesce(s.enabled, false),
    'generation_enabled', coalesce(s.generation_enabled, false),
    'video_enabled', coalesce(s.video_enabled, false),
    'images_per_ad', n.images_per_ad, 'ads_per_video', n.ads_per_video, 'daily_ads', n.daily_ads,
    'ads_per_template', 1,
    'ads_today', ads_today,
    'uses', live, 'uses_expire_at', case when live > 0 then w.uses_expire_at else null end,
    'images', coalesce(w.images, 0), 'videos', coalesce(w.videos, 0),
    'video_progress', case when w.progress_day = today then coalesce(w.video_progress, 0) else 0 end
  );
end;
$$;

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
  if p_kind not in ('image', 'video', 'use') then return jsonb_build_object('ok', false, 'reason', 'invalid_kind'); end if;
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

-- Same checks as before; a 'use' offer adds 1 use and keeps all uses for 24 hours from now.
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
  add_uses integer := 0;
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
  if o.kind = 'use' then
    add_uses := 1;
  elsif o.kind = 'image' then
    add_images := n.images_per_ad;
  else
    progress := progress + 1;
    if progress >= n.ads_per_video then add_videos := 1; progress := 0; end if;
  end if;

  insert into public.free_gen_ad_rewards (transaction_id, offer_id, user_id, kind, ad_unit, ad_network, reward_day, images_added, videos_added, uses_added)
    values (p_transaction, o.id, p_user, o.kind, p_ad_unit, p_ad_network, today, add_images, add_videos, add_uses);
  update public.free_gen_offers set used_at = now() where id = o.id;
  update public.free_gen_wallets
    set images = images + add_images, videos = videos + add_videos, video_progress = progress, progress_day = today,
        uses = case when add_uses > 0 then public.free_gen_live_uses(w) + add_uses else uses end,
        uses_expire_at = case when add_uses > 0 then now() + interval '24 hours' else uses_expire_at end,
        updated_at = now()
    where user_id = p_user;
  return jsonb_build_object('ok', true, 'kind', o.kind, 'images_added', add_images, 'videos_added', add_videos, 'uses_added', add_uses);
end;
$$;

-- Takes one free image, video or template export. Free images/videos already in the wallet are used first; otherwise
-- uses are turned into them. Safe to repeat with the same run id (takes nothing again).
drop function if exists public.free_gen_spend(uuid, text, text);
create or replace function public.free_gen_spend(p_user uuid, p_kind text, p_run text, p_country text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.free_gen_settings;
  n record;
  existing public.free_gen_spends;
  w public.free_gen_wallets;
  live integer;
  need integer := 0;
  add_images integer := 0;
  add_videos integer := 0;
begin
  if p_kind not in ('image', 'video', 'template', 'captions') then return jsonb_build_object('ok', false, 'reason', 'invalid_kind'); end if;
  select * into s from public.free_gen_settings where id = 1;
  if not coalesce(s.generation_enabled, false) then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if p_kind = 'video' and not coalesce(s.video_enabled, false) then return jsonb_build_object('ok', false, 'reason', 'video_off'); end if;
  select * into n from public.free_gen_offer_numbers(p_country);
  perform pg_advisory_xact_lock(hashtext('free_gen:' || p_user::text));
  select * into existing from public.free_gen_spends where run_id = p_run;
  if found then
    if existing.user_id <> p_user or existing.kind <> p_kind then return jsonb_build_object('ok', false, 'reason', 'run_conflict'); end if;
    return jsonb_build_object('ok', true, 'already', true, 'status', existing.status);
  end if;
  select * into w from public.free_gen_wallets where user_id = p_user for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none_left'); end if;
  live := public.free_gen_live_uses(w);
  if p_kind = 'image' and w.images < 1 then need := 1; add_images := greatest(1, n.images_per_ad); end if;
  if p_kind = 'video' and w.videos < 1 then need := greatest(1, n.ads_per_video); add_videos := 1; end if;
  if p_kind in ('template', 'captions') then need := 1; end if;
  if live < need then return jsonb_build_object('ok', false, 'reason', 'none_left', 'uses', live, 'needed', need); end if;
  update public.free_gen_wallets
    set images = images + add_images - case when p_kind = 'image' then 1 else 0 end,
        videos = videos + add_videos - case when p_kind = 'video' then 1 else 0 end,
        uses = live - need,
        updated_at = now()
    where user_id = p_user;
  -- Template exports and captions start right away on the phone: nothing to wait for.
  insert into public.free_gen_spends (run_id, user_id, kind, uses_taken, status, settled_at)
    values (p_run, p_user, p_kind, need, case when p_kind in ('template', 'captions') then 'done' else 'reserved' end, case when p_kind in ('template', 'captions') then now() else null end);
  return jsonb_build_object('ok', true, 'uses_taken', need, 'uses', live - need);
end;
$$;

-- Gives back what a failed generation took (as a free image or video, the same as before).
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

revoke all on function public.free_gen_live_uses(public.free_gen_wallets) from public, anon, authenticated;
revoke all on function public.free_gen_spend(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.free_gen_refund(text, uuid) from public, anon, authenticated;
revoke all on function public.free_gen_status(uuid, text) from public, anon, authenticated;
revoke all on function public.free_gen_issue_offer(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.free_gen_grant(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.free_gen_live_uses(public.free_gen_wallets) to service_role;
grant execute on function public.free_gen_spend(uuid, text, text, text) to service_role;
grant execute on function public.free_gen_refund(text, uuid) to service_role;
grant execute on function public.free_gen_status(uuid, text) to service_role;
grant execute on function public.free_gen_issue_offer(uuid, text, text, text) to service_role;
grant execute on function public.free_gen_grant(text, uuid, uuid, text, text) to service_role;

-- Video templates bought with credits (20⚡) stay unlocked for that person for good (template-unlock).
create table if not exists public.template_unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  template text not null check (length(template) between 2 and 40),
  run_id text,
  created_at timestamptz not null default now(),
  primary key (user_id, template)
);
alter table public.template_unlocks enable row level security;
revoke all on public.template_unlocks from anon, authenticated;
