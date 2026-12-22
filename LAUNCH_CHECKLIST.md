# Launch checklist

Saved 2026-12-13, updated 2026-12-21. There are no secrets in this file. The secret values are in `.env.render`, which git ignores, so it never goes to GitHub.

## Where things stand

- **Branch:** `validate/generation-pipelines`. Security fixes (`64fdd20`), Razorpay (`49e71e1`) and sign-in (`8d39a63`) are committed and pushed. The learning loop and the 2026-12-21 review fixes are on disk.
- **Checked 2026-12-21:** 119 of 119 tests pass against a production build (`next start`); type check, lint and build pass.
- **Production:** Render deploys from `main`, which is still the 2026-12-06 code (old dark design). Both live services were checked on 2026-12-21: `creator-ai-studio-4hkh` has its Supabase settings; `creator-ai-studio-mtmy` was built without them, which is the "@supabase/ssr: Your project's URL and API key are required" error.
- **Build guard:** on Render, the build now stops with a plain message if `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or `NEXT_PUBLIC_APP_URL` is missing, so a broken site is never published. After adding a missing setting, use **Manual Deploy → Clear build cache & deploy**: `NEXT_PUBLIC_*` values are baked in when the site is built.
- **Prices:**
  - Plans are ₹999, ₹1,999 and ₹3,999 a month.
  - Credit packs are ₹399, ₹1,599, ₹3,999, ₹12,499, ₹10,000 and ₹25,000.

## A. Code (ask Claude)

- [ ] **Write three policy pages:** Refund & Cancellation, Contact Us, and Shipping & Delivery. Link them from the site footer. Razorpay won't approve the website without them.
  - Decide what the Contact page shows. Razorpay usually wants a business address and phone number as well as the email.
  - Proposed refund terms:
    - Used credits aren't refunded.
    - Cancelled plans stay active until the end of the paid month.
    - Duplicate or failed charges are refunded within 7 days.
- [ ] **Commit the Razorpay switch** and the policy pages, and push them to `validate/generation-pipelines`.
- [ ] **Merge into `main`.** This deploys to production, so do it only when you're ready to go live.
- [ ] **Decide what to do about the "Full-Service Growth Packages"** (₹10k, ₹15k and ₹25k a month) on `/pricing`. Right now they only open `/claude-studio` and collect no money.

## B. Razorpay, test mode

- [x] Account created.
- [x] Test API keys generated, without an IP whitelist.
- [x] Test keys added to `.env.local`.
- [ ] **Turn on Subscriptions.** Click Subscriptions in the dashboard's left menu, or ask Razorpay support. The plans API currently answers "Unauthorized".
- [ ] **Create the 3 monthly test plans:** ₹999 Apprentice, ₹1,999 Artisan, ₹3,999 Maestro. Claude can create them through the API once Subscriptions is on. Then put the `plan_...` IDs in `.env.local` as `RAZORPAY_APPRENTICE_PLAN_ID`, `RAZORPAY_ARTISAN_PLAN_ID` and `RAZORPAY_MAESTRO_PLAN_ID`.
- [ ] **Test locally** (`npm run dev`):
  - Buy the ₹399 pack and check the credits arrive.
  - Upgrade a plan.
  - Cancel the plan.

## C. Razorpay, going live

- [ ] Get the policy pages from section A deployed on the live site.
- [ ] Submit the website: **Account & Settings → Website/app details → Add website/app**. Review takes 24–48 hours.
- [ ] Finish KYC: the "Activate your account" banner.
- [ ] **Switch the dashboard to LIVE mode** and set it up again. Test-mode keys, plans and webhooks don't carry over.
  - [ ] Generate live API keys, again without an IP whitelist.
  - [ ] Check that Subscriptions is on in live mode.
  - [ ] Create the 3 plans again (₹999, ₹1,999, ₹3,999).
  - [ ] Add the webhook:
    - **URL:** `https://creator-ai-studio-4hkh.onrender.com/api/webhooks/razorpay`
    - **Secret:** the `RAZORPAY_WEBHOOK_SECRET` value in section 4 of `.env.render`.
    - **Events:** `order.paid`, `subscription.activated`, `subscription.charged`, `subscription.cancelled`, `subscription.completed`, `subscription.halted`.
- [ ] Fill the live keys and plan IDs into section 4 of `.env.render`, then add that section to the Render web service.
- [ ] **Never put `rzp_test_` keys on Render.** Anyone could use Razorpay's test cards to get free credits.

## D. Render (`.env.render` has copy-paste blocks)

- [ ] **Web service `creatorai-studio`:** go to Environment → **Add from .env** and paste section 1 (5 settings).
- [ ] **Each cron job:** paste section 2 (2 settings) into all three: `publish-scheduled-worker`, `daily-performance-review` and `gbp-automation`.
- [ ] **Web service:** delete the 6 old `STRIPE_*` settings (section 3).
- [ ] Sync the Blueprint so the cron jobs pick up the changes.
- [ ] Move off the free plan. The free plan goes to sleep when idle, so the first visit is slow (17–24 seconds measured on 2026-12-21; ad visitors leave before the page opens).
- [ ] `ANTHROPIC_API_KEY`: the current one is rejected (401), so every AI step falls back to Groq. Put a valid `sk-ant-api…` key on Render and in `.env.local`.
- [ ] Settings the code reads that aren't in `render.yaml` yet; add those you use: `ANTHROPIC_API_KEY`, `OAUTH_STATE_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `WHATSAPP_VERIFY_TOKEN`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`.

## E. Supabase SQL editor

Checked against the live database on 2026-12-21: everything up to `018` is in, except `013` and `016`. Each file below was test-run on a copy shaped like the live database, in this order, and is safe to run twice. Paste each file's whole contents into Supabase → SQL Editor → Run.

**Before merging into `main`** (they only add things, so the current live code keeps working):
- [ ] `013_social_account_default.sql`
- [ ] `016_atomic_credits_and_webhook_ledger.sql`. **Urgent:** the live code already needs it. Without it, every generation that spends credits fails, and a payment can't add credits.
- [ ] `019_website_and_performance.sql`
- [ ] `020_google_business_profile.sql`
- [ ] `022_razorpay_billing.sql`
- [ ] `023_learning_loop.sql`

**After the new code is live on Render:**
- [ ] `021_lock_social_tokens.sql`. This **must** come after the deploy, or the old code breaks. Until it runs, any member of a business can read its Meta/Google login tokens.

## F. Outside services

- [ ] **Meta WhatsApp webhook:** the app now checks every incoming message's signature, so `META_APP_SECRET` must be set on Render.
- [ ] **Supabase → Auth → Redirect URLs:** add the production URL.
- [ ] **Google, Meta and LinkedIn login settings:** add the production callback addresses.
- [ ] **Twilio:** allow sending to India (geo permissions).

## G. Security housekeeping

- [x] `CRON_SECRET` and `OAUTH_STATE_SECRET` replaced with fresh values (in `.env.render` and `.env.local`).
- [ ] The Razorpay **test** secret was pasted into chat. Low risk, but generate a new test key before going live.
- [ ] `META_APP_SECRET` was pasted into chat. Resetting it in the Meta dashboard is optional; if you do, update Render and `.env.local`.
- [ ] Never paste live keys into chat, email or screenshots.

## H. Final check on production

- [ ] Sign up, log in, connect accounts, generate content, buy a pack, upgrade a plan and cancel it, on the live site.
- [ ] Run the regression tests (`e2e/tests/security.spec.ts`) against a production build with `next start`.

## I. Sign-in and registration (added 2026-12-21)

Checked live on 2026-12-21: in Supabase, **Google sign-in is OFF** and **Phone sign-in is OFF**. Only email + password works. The code for the full flow (email code → mobile code → "Continue with Google" afterwards) is done; these dashboard steps switch it on. Do them in this order.

### 1. Website addresses (Supabase → Authentication → URL Configuration)
- [ ] **Site URL:** `https://creator-ai-studio-4hkh.onrender.com`
- [ ] **Redirect URLs:** add `https://creator-ai-studio-4hkh.onrender.com/**` and `http://localhost:3000/**`. Without these, confirmation, reset and Google links land on the home page instead of finishing.

### 2. Email (Supabase → Authentication → Emails, and Providers → Email)
- [ ] **Custom SMTP.** Supabase's built-in mailer sends only a few emails an hour for the whole project, so sign-ups stall after the first handful. Use Resend: host `smtp.resend.com`, port `465`, username `resend`, password = your Resend API key, sender = an address on your verified domain.
- [ ] **"Confirm signup" template:** add the code so people can type it. Paste into the body:
  ```html
  <h2>Confirm your email</h2>
  <p>Your CreatorAI Studio code is:</p>
  <p style="font-size:28px;font-weight:600;letter-spacing:6px">{{ .Token }}</p>
  <p>Or <a href="{{ .ConfirmationURL }}">click here to confirm</a>. The code expires in 10 minutes.</p>
  ```
- [ ] **Email OTP expiration:** `600` seconds (10 minutes).
- [ ] **Confirm email:** keep ON. **Secure email change:** ON.
- [ ] **Password requirements:** minimum length `8`, require letters and digits. (The app asks for the same; this enforces it server-side.)

### 3. Google sign-in
- [ ] Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** → Web application, name "CreatorAI sign-in". Keep it separate from the Ads/Analytics client so sign-in only asks for name and email.
  - Authorized JavaScript origins: `https://creator-ai-studio-4hkh.onrender.com`, `http://localhost:3000`
  - Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback` (Supabase shows the exact URL on the Google provider page)
- [ ] OAuth consent screen: app name, support email, logo, links to /privacy and /terms; scopes `openid`, `email`, `profile` only. **Publish the app** (Testing → In production), or only listed test users can sign in. These scopes don't need Google's review.
- [ ] Supabase → Authentication → Sign In / Providers → **Google → Enable**, paste the client ID and secret.
- [ ] Test: sign up with email, then sign out and use "Continue with Google" with the same Gmail. It must open the same account (Settings → Account shows Google "Connected").

### 4. Mobile codes (SMS)
- [ ] SMS to Indian numbers needs DLT registration. The easy way is **Twilio Verify**, which handles that for you: Twilio Console → Verify → Services → create one, and copy its Service SID.
- [ ] Supabase → Authentication → Sign In / Providers → **Phone → Enable**, SMS provider **Twilio Verify**, paste Account SID, Auth Token and Verify Service SID. Keep "Enable phone confirmations" ON.
- [ ] Supabase → Authentication → Rate Limits: "SMS messages sent per hour" defaults to 30 for the whole project. Raise it to what you expect (the app has its own caps too: 5/hour per number, 10/hour per IP, 300/hour overall via `OTP_SEND_HOURLY_CAP`).
- [ ] Test with your own number: sign in → Settings → Account & sign-in → Mobile → Add.
- [ ] **Only then** set `NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION=true` on Render (and in `.env.local`) and redeploy. From then on every account, including existing ones, verifies a mobile once before using the app, and sign-up asks for it.

### 5. Bot protection (recommended before launch)
- [ ] Cloudflare dashboard → Turnstile → Add widget for `creator-ai-studio-4hkh.onrender.com` and `localhost`. Mode: Managed.
- [ ] Put the **site key** in `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on Render and deploy.
- [ ] **Then** Supabase → Authentication → Attack Protection → Enable CAPTCHA → Turnstile → paste the **secret key**. Doing this before the deploy breaks every sign-in.
- [ ] Add `REDIS_URL` (for example Upstash's free tier). Without it, the app's rate-limit counters reset whenever the Render instance restarts or sleeps.
