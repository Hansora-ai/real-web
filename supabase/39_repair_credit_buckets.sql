-- One-time repair: accounts whose total credits are more than their two credit buckets (monthly + pay-as-you-go),
-- for example credits added by hand. The website/app used to repair this from the browser at login; since
-- 37_block_client_credit_changes.sql only the server may change credit columns, so the login stopped there and the
-- header stayed on "Login" for these accounts. Run once in the Supabase SQL editor (it runs as the database owner,
-- which the trigger allows). Credits themselves are not changed; only the missing amount is put into payg_credits.

update public.profiles
set payg_credits = round((credits - coalesce(monthly_credits, 0))::numeric, 2)
where credits - coalesce(monthly_credits, 0) - coalesce(payg_credits, 0) > 0.001;

-- Check: should return 0 rows.
select user_id, email, credits, monthly_credits, payg_credits
from public.profiles
where credits - coalesce(monthly_credits, 0) - coalesce(payg_credits, 0) > 0.001;
