-- OAuth tokens (Meta ads, Google Ads/Analytics/Business Profile, LinkedIn,
-- WhatsApp) were readable by any member of an organization straight from the
-- browser: the policy "org_access_social_accounts" is `for all using
-- (is_org_member(org_id))` and the anon key is public, so a signed-in member
-- could `select access_token, refresh_token` through the REST API.
--
-- Same column-grant pattern as 003 (credits) and 005 (organizations): the
-- signed-in role keeps every column except the tokens, and may only flip
-- is_active / is_default. Tokens are written and read by the server with the
-- service-role client after it has checked membership.
--
-- Deploy the app code first (it no longer reads tokens with the user's
-- client), then run this.

revoke select, insert, update, delete on public.social_accounts from anon, authenticated;

grant select (
  id, org_id, platform, account_id, account_name, account_username, account_avatar,
  account_type, token_expires_at, scopes, is_active, last_synced_at,
  follower_count, following_count, post_count, is_default, created_at
) on public.social_accounts to authenticated;

grant update (is_active, is_default) on public.social_accounts to authenticated;
