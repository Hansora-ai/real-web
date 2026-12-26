-- New accounts get 20 free credits (2.0 stored) instead of 30 (3.0), on the website, in ChatGPT and in the phone
-- app alike: 1 Muse Video 2 of 10 s or 2 of 5 s, then they run out. Accounts that already exist keep what they have.
-- Same functions as 20261209100000_new_users_get_payg_bucket.sql, only the amount changes: the free credits stay in
-- payg_credits too, or the first generation fails.
create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into public.profiles (user_id, email, credits, payg_credits, monthly_credits, updated_at)
  values (new.id, new.email, 2.0, 2.0, 0, now())
  on conflict (user_id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$function$;

create or replace function public.handle_new_user_profile()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into public.profiles (user_id, email, credits, payg_credits, monthly_credits, updated_at)
  values (new.id, new.email, 2.0, 2.0, 0, now())
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

-- The phone app takes the free gift back from a second account on the same phone only while the account still has
-- exactly the untouched gift. That gift is now 2.0; 3.0 still counts for accounts made just before this change.
-- Everything else is as in 20261225190000_app_devices.sql.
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
      where user_id = p_user and credits in (2.0, 3.0) and payg_credits = credits and coalesce(monthly_credits, 0) = 0;
    get diagnostics taken = row_count;
  end if;
  insert into public.app_devices (device_hash, user_id, gift)
    values (p_device, p_user, case when taken > 0 then 'removed' else 'kept' end) on conflict do nothing;
  return jsonb_build_object('gift', case when taken > 0 then 'removed' else 'kept' end);
end;
$function$;

revoke all on function public.app_device_sign_in(text, uuid, boolean) from public, anon, authenticated;
