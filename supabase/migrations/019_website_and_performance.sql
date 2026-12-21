-- Website connection + automatic ad-performance analysis + full Google Ads.
--
-- 1. org_websites: a client's own website. Holds the latest tracking scan
--    (which GTM / GA4 / Google Ads / Meta Pixel tags are really installed),
--    the AI summary of what the business sells, and which GA4 property,
--    Search Console site and GTM container it maps to once Google is
--    connected (social_accounts.platform = 'google_analytics').
-- 2. ad_insights_daily: per-day, per-ad metrics pulled from Meta / Google Ads
--    by the daily job (/api/cron/daily-performance), so trends can be
--    compared week over week instead of only lifetime totals.
-- 3. ad_recommendations: what the daily review suggests (pause an ad, change
--    a budget, ...). Nothing is changed on an ad platform until an
--    owner/admin/manager/marketing member approves it.
-- 4. campaigns.target_cpl: the cost per lead a campaign is judged against.
-- 5. organizations.google_ads_*: the chosen Google Ads account and the
--    conversion action whose tag fires on qualified landing-page leads.
--
-- Members can read all of this through RLS. Writes go through API routes
-- that check the member's role and then use the service-role client, same
-- pattern as 017_tracking_settings.sql.

create table if not exists org_websites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  url text not null,
  domain text not null,
  scan jsonb not null default '{}'::jsonb,
  scanned_at timestamptz,
  ai_summary jsonb,
  ga4_property_id text,
  ga4_property_name text,
  gsc_site_url text,
  gtm_container_path text,
  gtm_public_id text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, domain)
);

create index if not exists idx_org_websites_org on org_websites(org_id);
alter table org_websites enable row level security;
drop policy if exists "org_read_websites" on org_websites;
create policy "org_read_websites" on org_websites for select using (is_org_member(org_id));

create table if not exists ad_insights_daily (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete cascade,
  platform text not null check (platform in ('meta', 'google')),
  level text not null check (level in ('campaign', 'ad_group', 'ad')),
  external_id text not null,
  external_name text,
  parent_external_id text,
  date date not null,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  spend numeric(14, 2) not null default 0,
  reach bigint not null default 0,
  leads integer not null default 0,
  landing_page_views integer not null default 0,
  conversions numeric(12, 2) not null default 0,
  raw jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  unique (platform, level, external_id, date)
);

create index if not exists idx_ad_insights_daily_org_date on ad_insights_daily(org_id, date);
create index if not exists idx_ad_insights_daily_campaign_date on ad_insights_daily(campaign_id, date);
alter table ad_insights_daily enable row level security;
drop policy if exists "org_read_ad_insights_daily" on ad_insights_daily;
create policy "org_read_ad_insights_daily" on ad_insights_daily for select using (is_org_member(org_id));

create table if not exists ad_recommendations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  campaign_id uuid references campaigns(id) on delete cascade,
  platform text not null check (platform in ('meta', 'google')),
  action text not null check (action in ('pause_ad', 'pause_campaign', 'change_budget', 'refresh_creative', 'review_targeting', 'fix_tracking', 'other')),
  target_external_id text,
  target_name text,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  title text not null,
  detail text not null,
  params jsonb not null default '{}'::jsonb,
  source text not null default 'ai' check (source in ('ai', 'rule')),
  status text not null default 'pending' check (status in ('pending', 'applied', 'dismissed', 'failed')),
  result text,
  analysis_date date not null default current_date,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_ad_recommendations_org_status on ad_recommendations(org_id, status, created_at desc);
alter table ad_recommendations enable row level security;
drop policy if exists "org_read_ad_recommendations" on ad_recommendations;
create policy "org_read_ad_recommendations" on ad_recommendations for select using (is_org_member(org_id));

alter table campaigns add column if not exists target_cpl numeric(12, 2);

-- Not added to the authenticated column grant from 005 — set via API routes only.
alter table organizations add column if not exists google_ads_customer_id text;
alter table organizations add column if not exists google_ads_conversion_action text;
alter table organizations add column if not exists google_ads_conversion_send_to text;
