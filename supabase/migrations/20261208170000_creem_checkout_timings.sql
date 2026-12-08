-- How long each step of opening a Creem checkout takes (netlify/functions/creem-checkout.mjs), to find what makes
-- the Buy button slow. Only the server writes or reads it.
create table if not exists public.creem_checkout_timings (
  id bigint generated always as identity primary key,
  user_id uuid,
  auth_ms integer,
  account_ms integer,
  creem_ms integer,
  total_ms integer,
  created_at timestamptz not null default now()
);
alter table public.creem_checkout_timings enable row level security;
revoke all on public.creem_checkout_timings from anon, authenticated;
