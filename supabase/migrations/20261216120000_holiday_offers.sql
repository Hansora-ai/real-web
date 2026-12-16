begin;
-- Christmas chance (lib/business/chatgpt-offer.mjs): during a holiday sale every signed-in person, buyers included,
-- gets one 8-hour window with +25% of a pack's base credits free on one purchase. One row per person per season;
-- the timer starts on their first look at the pricing page and never restarts. used_* is set by the payment webhook
-- whose purchase took the bonus. granted_credits is in stored credits (1 stored = 10 displayed).
-- Only the server (service role) reads or writes this table.
create table if not exists public.holiday_offers (
  user_id uuid not null references auth.users(id) on delete cascade,
  season text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_transaction_id text,
  used_product text,
  granted_credits integer check (granted_credits is null or granted_credits > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, season)
);
create index if not exists holiday_offers_started_idx on public.holiday_offers (season, started_at desc);
alter table public.holiday_offers enable row level security;
revoke all on public.holiday_offers from public, anon, authenticated;
grant all on public.holiday_offers to service_role;
comment on table public.holiday_offers is 'Holiday sale: one 8-hour +25% window per person per season, and the payment that used it. Deleted with the user account.';
notify pgrst, 'reload schema';
commit;
