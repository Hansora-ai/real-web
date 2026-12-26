-- The two places that still gave 3.0 after 20261226150000_new_users_get_20_credits.sql: the column default and a profile
-- row made by the signed-in person's own browser.
alter table public.profiles alter column credits set default 2.0;
do $$
declare body text; changed text;
begin
  body := pg_get_functiondef('public.block_client_credit_updates()'::regprocedure);
  changed := replace(replace(body, 'new.credits := 3.0;', 'new.credits := 2.0;'), 'new.payg_credits := 3;', 'new.payg_credits := 2;');
  if changed <> body then execute changed; end if;
end $$;
