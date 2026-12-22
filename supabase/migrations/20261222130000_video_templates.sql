-- Video templates you control from the database, like trends (tutorials):
--   published = shows in the app, home = shows in the Home row, sort = order (small first).
-- uses = how many videos were exported with it (counted by the server on every paid or ad export).
create table if not exists public.video_templates (
  id text primary key,
  name text not null,
  published boolean not null default true,
  home boolean not null default false,
  sort integer not null default 100,
  uses bigint not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.video_templates enable row level security;
drop policy if exists video_templates_read on public.video_templates;
create policy video_templates_read on public.video_templates for select to anon, authenticated using (published);
revoke insert, update, delete on public.video_templates from anon, authenticated;

create or replace function public.video_template_used(p_template text)
returns void language sql security definer set search_path = public as $$
  insert into public.video_templates (id, name, published, home, sort, uses, last_used_at)
  values (p_template, p_template, false, false, 100, 1, now())
  on conflict (id) do update set uses = video_templates.uses + 1, last_used_at = now();
$$;
revoke all on function public.video_template_used(text) from public, anon, authenticated;
grant execute on function public.video_template_used(text) to service_role;

insert into public.video_templates (id, name, home, sort) values
  ('monthly-dump', 'Monthly dump', true, 10), ('film-roll', 'Film roll', true, 20), ('product-mosaic', 'Product mosaic', true, 30),
  ('puzzle', 'Puzzle reveal', true, 40), ('christmas-card', 'Christmas card', true, 50), ('editorial', 'Editorial', true, 60),
  ('scrapbook', 'Scrapbook', false, 70), ('search', 'Search results', false, 80), ('cafe-steps', 'Coffee steps', false, 90),
  ('morning-phone', 'Morning routine', false, 100), ('my-year', 'My year', false, 110), ('big-sale', 'Big sale', false, 120)
on conflict (id) do nothing;
