-- New accounts were created with their free credits in `credits` only and empty buckets, so the first charge
-- (taken from payg_credits by sync_profile_credit_buckets) failed with insufficient_credits. Since PR 430 the
-- browser no longer filled the bucket at login. New profiles now start with the bucket filled, and the accounts
-- made in between are repaired (visible total unchanged). Applied to Supabase on 2026-12-09.
create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into public.profiles (user_id, email, credits, payg_credits, monthly_credits, updated_at)
  values (new.id, new.email, 3.0, 3.0, 0, now())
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
  values (new.id, new.email, 3.0, 3.0, 0, now())
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

update public.profiles
set payg_credits = credits, monthly_credits = 0, updated_at = now()
where coalesce(monthly_credits, 0) = 0 and coalesce(payg_credits, 0) = 0 and credits > 0;
