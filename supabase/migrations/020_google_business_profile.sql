-- Google Business Profile manager.
--
--  gbp_settings  one row per connected profile (social_accounts.platform =
--                'google_business'): auto-reply rules, reply voice, the public
--                "write a review" link.
--  gbp_reviews   Google reviews synced locally, with the AI-drafted reply and
--                who/what posted the final reply.
--  gbp_posts     "From the owner" updates: drafts, scheduled and published.
--  gbp_media     photos/videos added to the profile's gallery from this app.
--  gbp_review_requests  "please review us" emails sent to customers.
--
-- Members can read; every write goes through API routes that check the
-- member's role and then use the service-role client.

create table if not exists public.gbp_settings (
  social_account_id uuid primary key references public.social_accounts(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  auto_reply_enabled boolean not null default false,
  -- Reviews at or above this rating are answered without waiting for a person.
  auto_reply_min_stars smallint not null default 4 check (auto_reply_min_stars between 1 and 5),
  reply_tone text not null default 'warm and professional',
  reply_signature text,
  reply_instructions text,
  place_id text,
  review_link text,
  maps_link text,
  last_reviews_sync_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.gbp_reviews (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  review_name text not null,           -- accounts/{a}/locations/{l}/reviews/{r}
  review_id text not null,
  reviewer_name text,
  reviewer_photo_url text,
  star_rating smallint not null default 0,
  comment text,
  media_urls jsonb not null default '[]',
  create_time timestamptz,
  update_time timestamptz,
  reply_comment text,
  reply_update_time timestamptz,
  reply_state text,                    -- PENDING / REJECTED / APPROVED from Google
  ai_draft text,
  ai_draft_at timestamptz,
  status text not null default 'needs_reply'
    check (status in ('needs_reply', 'drafted', 'replied', 'auto_replied', 'skipped', 'failed')),
  reply_error text,
  replied_by uuid references auth.users(id),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  unique (social_account_id, review_id)
);
create index if not exists gbp_reviews_org_status_idx on public.gbp_reviews (org_id, status, create_time desc);

create table if not exists public.gbp_posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  topic_type text not null default 'STANDARD' check (topic_type in ('STANDARD', 'OFFER', 'EVENT')),
  summary text not null,
  cta_type text check (cta_type in ('BOOK', 'ORDER', 'SHOP', 'LEARN_MORE', 'SIGN_UP', 'CALL')),
  cta_url text,
  photo_url text,                      -- the image Google shows on the post (public URL)
  source_media_urls jsonb not null default '[]', -- what the owner uploaded
  offer jsonb,                         -- { couponCode, redeemOnlineUrl, termsConditions }
  event jsonb,                         -- { title, startDate, endDate }
  add_to_gallery boolean not null default false,
  gallery_category text not null default 'ADDITIONAL',
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'publishing', 'published', 'failed')),
  scheduled_for timestamptz,
  published_at timestamptz,
  google_post_name text,
  search_url text,
  error text,
  ai_written boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists gbp_posts_due_idx on public.gbp_posts (status, scheduled_for);

create table if not exists public.gbp_media (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  media_format text not null check (media_format in ('PHOTO', 'VIDEO')),
  category text not null,
  source_url text not null,
  description text,
  google_media_name text,
  google_url text,
  status text not null default 'uploaded' check (status in ('uploaded', 'failed')),
  error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- "Please review us" messages sent to customers, so nobody is asked twice.
create table if not exists public.gbp_review_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  channel text not null check (channel in ('email', 'whatsapp_link')),
  recipient text not null,
  status text not null default 'sent' check (status in ('sent', 'failed')),
  error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists gbp_review_requests_lead_idx on public.gbp_review_requests (org_id, lead_id);

alter table public.gbp_settings enable row level security;
alter table public.gbp_reviews enable row level security;
alter table public.gbp_posts enable row level security;
alter table public.gbp_media enable row level security;
alter table public.gbp_review_requests enable row level security;

drop policy if exists "members_read_gbp_settings" on public.gbp_settings;
create policy "members_read_gbp_settings" on public.gbp_settings for select using (is_org_member(org_id));
drop policy if exists "members_read_gbp_reviews" on public.gbp_reviews;
create policy "members_read_gbp_reviews" on public.gbp_reviews for select using (is_org_member(org_id));
drop policy if exists "members_read_gbp_posts" on public.gbp_posts;
create policy "members_read_gbp_posts" on public.gbp_posts for select using (is_org_member(org_id));
drop policy if exists "members_read_gbp_media" on public.gbp_media;
create policy "members_read_gbp_media" on public.gbp_media for select using (is_org_member(org_id));
drop policy if exists "members_read_gbp_review_requests" on public.gbp_review_requests;
create policy "members_read_gbp_review_requests" on public.gbp_review_requests for select using (is_org_member(org_id));
