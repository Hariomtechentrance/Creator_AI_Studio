import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runGbpAutomation, publishDuePosts } from "@/lib/gbp/service";

export const maxDuration = 300;

// Google Business Profile automation for every connected profile: sync new
// reviews, draft replies, auto-reply where the owner turned it on, notify, and
// publish scheduled posts. Service-role client, so CRON_SECRET is required.

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  if (request.headers.get("authorization") === `Bearer ${secret}`) return true; // Vercel Cron
  return request.headers.get("x-cron-secret") === secret; // Render / curl
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const started = Date.now();

  // Scheduled posts first: they're time-sensitive and quick.
  const posts = await publishDuePosts(admin);

  const { data: accounts, error } = await admin.from("social_accounts").select("*").eq("platform", "google_business").eq("is_active", true);
  if (error) return Response.json({ error: error.message, posts }, { status: 500 });

  const profiles: Array<{ accountId: string; ok: boolean; error?: string; [k: string]: unknown }> = [];
  for (const account of accounts ?? []) {
    if (Date.now() - started > 240_000) {
      profiles.push({ accountId: account.id, ok: false, error: "skipped: time budget used" });
      continue;
    }
    try {
      profiles.push({ ...(await runGbpAutomation(admin, account)), ok: true });
    } catch (err) {
      profiles.push({ accountId: account.id, ok: false, error: err instanceof Error ? err.message : "failed" });
    }
  }
  return Response.json({ posts, profiles });
}
