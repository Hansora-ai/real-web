-- Security fix (2026-12-02): signed-in users could change their own credit balance through the Supabase API.
--
-- The old guard (block_client_credit_updates) never blocked anything: it was SECURITY DEFINER, so inside it
-- current_user was always the owner 'postgres', which it allowed; it read the request role from
-- request.jwt.claim.role, which current PostgREST no longer sets; and it only watched `credits`, not the
-- payg_credits / monthly_credits buckets the balance is computed from. Profiles could also be inserted with any
-- balance, and two refund functions that pay credits back were callable by any signed-in user.
--
-- Now: requests made with a user's own login (role authenticated or anon) cannot change credits, payg_credits or
-- monthly_credits; a profile they create starts with the normal 3 credits. Server functions use the service role
-- and are not affected. The refund functions are for the service role only.

create or replace function public.block_client_credit_updates()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  request_role text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''),
    ''
  );
begin
  if request_role in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      -- The same starting balance the site gives every new account (public/header.js getOrCreateProfile).
      new.credits := 3.0;
      new.payg_credits := 3;
      new.monthly_credits := 0;
    elsif new.credits is distinct from old.credits
       or new.payg_credits is distinct from old.payg_credits
       or new.monthly_credits is distinct from old.monthly_credits then
      raise exception 'Direct credits updates are not allowed' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_block_client_credit_updates on public.profiles;
create trigger trg_block_client_credit_updates
  before insert or update on public.profiles
  for each row execute function public.block_client_credit_updates();

revoke execute on function public.refund_generation_once(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.refund_on_timeout(text, text) from public, anon, authenticated;
grant execute on function public.refund_generation_once(uuid, text, text) to service_role;
grant execute on function public.refund_on_timeout(text, text) to service_role;

-- Generation rows that users insert themselves (the "Generating…" placeholders) cannot carry billing fields: the
-- refund checkers trust meta.charged / meta.refund_amount, so a fake "charged" row could otherwise be refunded.
-- Server functions add the billing fields with the service role, which is not affected.
create or replace function public.strip_client_generation_billing_meta()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  request_role text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''),
    ''
  );
begin
  if request_role in ('authenticated', 'anon') and new.meta is not null and jsonb_typeof(new.meta) = 'object' then
    new.meta := new.meta - array['charged','charged_cost','charge_cost','charged_at','debited','debit_cost','cost',
      'refund_amount','refunded','refunded_cost','refunded_at','refund_claim','charge_claim','charge_claimed_at',
      'credits_before','credits_after','subscription_unlimited','provider_cost_usd','unlimited'];
  end if;
  return new;
end;
$$;

drop trigger if exists a_strip_client_generation_billing_meta on public.user_generations;
create trigger a_strip_client_generation_billing_meta
  before insert on public.user_generations
  for each row execute function public.strip_client_generation_billing_meta();

-- Cleanup functions are for the database schedule and servers only: any signed-in user could call them, and
-- delete_user_generations_older_than_30d deletes every user's generations older than 30 days.
revoke execute on function public.delete_user_generations_older_than_30d() from public, anon, authenticated;
revoke execute on function public.expire_finished_subscriptions() from public, anon, authenticated;
grant execute on function public.delete_user_generations_older_than_30d() to service_role;
grant execute on function public.expire_finished_subscriptions() to service_role;
