-- Payments move from Stripe to Razorpay.
--
-- profiles.razorpay_subscription_id: the user's current plan subscription
-- (sub_…), used to cancel it and to match webhooks. Not in the authenticated
-- update grant from 003, so only the server can set it.
--
-- payment_events: one row per grant (a paid order, or one billing cycle of a
-- subscription). The browser callback and Razorpay's webhook both try to
-- grant the same payment; the primary key makes the second one a no-op.

alter table public.profiles add column if not exists razorpay_subscription_id text;
create index if not exists profiles_razorpay_subscription_id_idx on public.profiles (razorpay_subscription_id);

create table if not exists public.payment_events (
  event_key  text primary key,
  kind       text not null,
  created_at timestamptz not null default now()
);
alter table public.payment_events enable row level security;
-- No policies: only the service-role client (which bypasses RLS) touches this.
