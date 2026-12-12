-- Creem requires every customer to generate through a Customer Credits wallet. A generation by a user who has no
-- wallet yet is recorded without one; creem-credits-sync creates the wallet before the debit (creem-account.mjs).
alter table public.creem_spends alter column account_id drop not null;
