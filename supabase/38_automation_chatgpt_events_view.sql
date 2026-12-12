-- The Hansora Automation ChatGPT plugin's events, as their own table in the Supabase Table Editor: one row per
-- tool call (chatgpt_events rows whose tool starts with "automation:"), newest first, with the user's email.
-- Private: security_invoker and no access for anon / authenticated, so only the owner and the service role read it.
create or replace view public.automation_chatgpt_events
with (security_invoker = true) as
select e.created_at,
       p.email,
       replace(e.tool, 'automation:', '') as tool,
       e.outcome,
       e.details,
       e.user_id,
       e.id
from public.chatgpt_events e
left join public.profiles p on p.user_id = e.user_id
where e.tool like 'automation:%'
order by e.created_at desc;

comment on view public.automation_chatgpt_events is 'Hansora Automation ChatGPT plugin: one row per tool call (from chatgpt_events, tool starting with automation:), newest first, with the user''s email.';

revoke all on public.automation_chatgpt_events from public, anon, authenticated;
grant select on public.automation_chatgpt_events to service_role;

-- The same events inside the automation schema (where the Automation tables are), as automation.chatgpt_events.
create or replace view automation.chatgpt_events
with (security_invoker = true) as
select * from public.automation_chatgpt_events;

comment on view automation.chatgpt_events is 'Hansora Automation ChatGPT plugin events (same as public.automation_chatgpt_events), newest first.';

revoke all on automation.chatgpt_events from public, anon, authenticated;
grant select on automation.chatgpt_events to service_role;
