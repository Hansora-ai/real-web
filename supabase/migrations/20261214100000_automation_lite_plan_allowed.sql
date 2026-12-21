-- The Automation Lite plan ($25/month) is sold on the pricing page, but the plan table only accepted the older plans,
-- so a Lite subscription could not be saved. Allow it (nothing else changes).
alter table automation.automation_subscriptions drop constraint if exists automation_subscriptions_plan_id_check;
alter table automation.automation_subscriptions add constraint automation_subscriptions_plan_id_check
  check (plan_id = any (array['automation_lite_monthly', 'automation_starter_monthly', 'automation_growth_monthly', 'automation_business_monthly', 'automation_scale_monthly']));
