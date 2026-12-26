-- The app saves the language of the person (now also 'es') so the server can write notifications and emails in it.
-- The old check allowed only en, arm and ru. Nothing already saved changes.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%language%';
  if c is not null then execute format('alter table public.profiles drop constraint %I', c); end if;
end $$;
alter table public.profiles add constraint profiles_language_check check (language is null or language ~ '^[a-z]{2,3}$');
