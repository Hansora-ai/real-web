-- Real provider cost of each generation, as KIE and reAPI report it (netlify/functions/provider-cost-sync.mjs).
--   KIE:   GET /api/v1/jobs/recordInfo → data.creditsConsumed (Kie credits, ≈ $0.005 each)
--   reAPI: GET /v1/tasks/{id}          → usage.credits (1 credit = $0.001)
-- The profit dashboard uses this cost instead of its estimate whenever it is known (lib/business/costs.mjs runCost).
create table if not exists public.generation_provider_costs (
  generation_id uuid primary key,
  user_id uuid,
  provider text not null check (provider in ('kie', 'reapi')),
  task_id text not null,
  provider_credits numeric,
  usd numeric,
  status text not null check (status in ('ok', 'not_found', 'error')),
  attempts integer not null default 1,
  checked_at timestamptz not null default now()
);
alter table public.generation_provider_costs enable row level security;
revoke all on public.generation_provider_costs from anon, authenticated;
grant select, insert, update on public.generation_provider_costs to service_role;

-- Finished generations whose real cost has not been looked up yet (or whose lookup failed fewer than 4 times).
create or replace function public.provider_cost_candidates(p_since timestamptz, p_limit integer)
returns table (generation_id uuid, user_id uuid, provider text, task_id text, attempts integer)
language sql stable security definer set search_path to 'pg_catalog', 'public' as $$
  select g.id, g.user_id,
    case when g.meta->>'source' = 'reapi' or g.meta->>'checker' = 'reapi-check' or coalesce(g.meta->>'provider_api', '') like 'reapi%' then 'reapi' else 'kie' end,
    coalesce(g.meta->>'task_id', g.meta->>'taskId'),
    coalesce(c.attempts, 0)
  from public.user_generations g
  left join public.generation_provider_costs c on c.generation_id = g.id
  where g.created_at >= p_since and g.created_at < now() - interval '3 minutes'
    and coalesce(g.meta->>'task_id', g.meta->>'taskId', '') ~ '^[A-Za-z0-9_.-]{1,200}$'
    and coalesce(g.meta->>'provider_api', '') <> 'v3'
    and (lower(coalesce(g.meta->>'status', '')) in ('done', 'ready', 'completed', 'success', 'succeeded', 'failed', 'fail', 'error') or g.result_url is not null)
    and (c.generation_id is null or (c.status = 'error' and c.attempts < 4 and c.checked_at < now() - interval '30 minutes'))
  order by g.created_at desc
  limit greatest(1, least(p_limit, 500));
$$;
revoke all on function public.provider_cost_candidates(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.provider_cost_candidates(timestamptz, integer) to service_role;

-- The dashboard snapshot hands the real cost to the dashboard as provider_cost_usd.
do $$
declare d text;
begin
  select pg_get_functiondef('public.business_dashboard_snapshot(date,date)'::regprocedure) into d;
  if position('generation_provider_costs' in d) = 0 then
    d := replace(d, $r$'provider_cost_usd',g.meta->>'provider_cost_usd',$r$,
      $r$'provider_cost_usd',coalesce(g.meta->>'provider_cost_usd',(select pc.usd::text from public.generation_provider_costs pc where pc.generation_id=g.id and pc.status='ok')),$r$);
    if position('generation_provider_costs' in d) = 0 then raise exception 'business_dashboard_snapshot: provider_cost_usd anchor not found'; end if;
    execute d;
  end if;
end $$;
