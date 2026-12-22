"use client";

import { createClient } from "@/lib/supabase/client";

type Providers = { google: boolean; phone: boolean; email: boolean };
let providersPromise: Promise<Providers> | null = null;

/** Which sign-in methods are switched on in Supabase (public settings, cached per page load). */
export function getProviders(): Promise<Providers> {
  providersPromise ??= fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" },
  })
    .then((r) => r.json())
    .then((s) => ({ google: Boolean(s?.external?.google), phone: Boolean(s?.external?.phone), email: Boolean(s?.external?.email) }))
    .catch(() => ({ google: true, phone: true, email: true })); // unknown: let the real call report
  return providersPromise;
}

/**
 * Google sign-in. A Google account whose email matches an existing, verified
 * account opens that same account (Supabase links them), so people who
 * registered with email can use "Continue with Google" from then on.
 * Returns an error message, or null once the browser is on its way to Google.
 */
export async function startGoogleSignIn(next = "/dashboard"): Promise<string | null> {
  try {
    if (!(await getProviders()).google) return "Google sign-in isn't switched on yet. Use email for now.";
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : "Couldn't reach the server";
  }
}

/** Where email confirmation and password-reset links land. */
export function callbackUrl(next: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

/** Plain-language versions of the messages Supabase returns to the browser. */
export function friendlyAuthError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_not_confirmed":
      return "Confirm your email first. We can send you a new code.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many attempts. Wait a few minutes and try again.";
    case "weak_password":
      return error.message || "Choose a stronger password: at least 8 characters, mixing letters and numbers.";
    case "same_password":
      return "That's your current password. Choose a new one.";
    case "otp_expired":
      return "That code is wrong or has expired. Request a new one.";
    case "captcha_failed":
      return "Please complete the security check and try again.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in instead.";
    case "signup_disabled":
      return "New sign-ups are paused right now.";
    case "reauthentication_needed":
      return "For your security, sign out and sign in again, then change your password.";
    default:
      return error.message || "Something went wrong. Try again.";
  }
}
