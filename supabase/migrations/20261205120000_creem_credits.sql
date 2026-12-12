-- Creem Customer Credits (lib/payments/creem*.mjs).
-- creem_accounts: each user's Creem customer and "generation" credit wallet.
-- creem_spends:   each paid generation by a user with a Creem wallet, with the moderation ID that cleared it.
--                 creem-credits-sync debits the wallet from these rows (status pending -> debited) and reverses
--                 the debit when the generation was refunded (debited -> reversed).
-- Only the server (service role) reads or writes these tables.

create table if not exists public.creem_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  customer_id text not null unique,
  account_id text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.creem_spends (
  moderation_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  cost numeric not null check (cost > 0),
  tool text,
  run_id text,
  status text not null default 'pending'
    check (status in ('pending', 'debited', 'reversed', 'no_creem_balance', 'expired', 'failed')),
  debit_id text,
  debited_units integer,
  attempts integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists creem_spends_pending_idx on public.creem_spends (created_at) where status = 'pending';
create index if not exists creem_spends_debited_idx on public.creem_spends (created_at) where status = 'debited';

alter table public.creem_accounts enable row level security;
alter table public.creem_spends enable row level security;
revoke all on public.creem_accounts from anon, authenticated;
revoke all on public.creem_spends from anon, authenticated;
