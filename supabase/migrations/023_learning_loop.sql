-- The learning loop: the daily ad review remembers what it suggested, checks
-- whether each change worked, keeps a per-business memory of what works, and
-- plans campaigns from a written strategy instead of a blank prompt.
--
-- 1. ad_recommendations.outcome*: seven days after a suggestion is applied,
--    the review compares the 7 days before with the 7 days after and stores
--    the verdict (improved / worse / no_change / too_little_data).
-- 2. ad_recommendations.decided_via: 'autopilot' when the business let the
--    review apply a safe, rule-based change without a click.
-- 3. ad_recommendations.action: adds resume_campaign (a built campaign that
--    was never switched on) and launch_campaign (the weekly planner's next
--    campaign; approving it opens the builder, it never spends on its own).
-- 4. brand_learnings: short statements of what worked or didn't for this
--    business, each with the numbers behind it. Given to the AI in every
--    review, campaign plan and next-step plan.
-- 5. marketing_plans: the structured strategy (channels, order, budgets,
--    target cost per lead). One active plan per business.
-- 6. organizations.autopilot: off by default. See src/lib/ads/autopilot.ts
--    for exactly what it may do on its own.
--
-- Requires 019_website_and_performance.sql. Members read through RLS; writes
-- go through API routes that check the member's role, then use the
-- service-role client (same pattern as 017 and 019). Safe to run before the
-- code that uses it is deployed: everything here is additive.

alter table ad_recommendations add column if not exists outcome jsonb;
alter table ad_recommendations add column if not exists outcome_verdict text
  check (outcome_verdict in ('improved', 'worse', 'no_change', 'too_little_data'));
alter table ad_recommendations add column if not exists outcome_checked_at timestamptz;
alter table ad_recommendations add column if not exists decided_via text not null default 'person'
  check (decided_via in ('person', 'autopilot'));

alter table ad_recommendations drop constraint if exists ad_recommendations_action_check;
alter table ad_recommendations add constraint ad_recommendations_action_check
  check (action in ('pause_ad', 'pause_campaign', 'change_budget', 'refresh_creative', 'review_targeting', 'fix_tracking', 'resume_campaign', 'launch_campaign', 'other'));

create index if not exists idx_ad_recommendations_outcome_due
  on ad_recommendations(org_id, decided_at) where status = 'applied' and outcome_checked_at is null;

create table if not exists brand_learnings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete set null,
  recommendation_id uuid references ad_recommendations(id) on delete set null,
  topic text not null check (topic in ('audience', 'creative', 'budget', 'offer', 'channel', 'tracking', 'landing_page', 'timing', 'other')),
  statement text not null,
  evidence jsonb not null default '{}'::jsonb,
  confidence text not null default 'medium' check (confidence in ('low', 'medium', 'high')),
  source text not null check (source in ('outcome', 'campaign_result', 'person')),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_brand_learnings_org on brand_learnings(org_id, status, created_at desc);
-- One learning per judged recommendation, however often the review runs.
create unique index if not exists brand_learnings_recommendation_uniq on brand_learnings(recommendation_id) where recommendation_id is not null;
alter table brand_learnings enable row level security;
drop policy if exists "org_read_brand_learnings" on brand_learnings;
create policy "org_read_brand_learnings" on brand_learnings for select using (is_org_member(org_id));

create table if not exists marketing_plans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'archived')),
  plan jsonb not null,
  generated_by text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists marketing_plans_one_active on marketing_plans(org_id) where status = 'active';
alter table marketing_plans enable row level security;
drop policy if exists "org_read_marketing_plans" on marketing_plans;
create policy "org_read_marketing_plans" on marketing_plans for select using (is_org_member(org_id));

-- Not added to the authenticated column grant from 005: set via /api/ads/autopilot only.
alter table organizations add column if not exists autopilot jsonb not null default '{"enabled": false}'::jsonb;
