import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { gbpToken, getSettings, saveProfileLinks } from "@/lib/gbp/service";
import { getGbpLocation, fetchGbpPerformance, fetchGbpSearchKeywords, fetchGbpMediaCounts, gbpIsoDaysAgo } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 60;

/** Profile details, 28-day views/actions vs the 28 before, top searches, gallery size. Each part fails on its own. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  const { admin, account } = access;

  let token: string;
  try {
    token = await gbpToken(admin, account);
  } catch (err) {
    return Response.json({ reconnect: true, error: err instanceof Error ? err.message : "Google connection expired" });
  }

  // Google's performance numbers land a few days late.
  const end = gbpIsoDaysAgo(3);
  const start = gbpIsoDaysAgo(30);
  const prevEnd = gbpIsoDaysAgo(31);
  const prevStart = gbpIsoDaysAgo(58);

  const settle = async <T,>(fn: () => Promise<T>): Promise<{ data: T | null; error?: string }> => {
    try {
      return { data: await fn() };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : "Request failed" };
    }
  };

  const [location, current, previous, keywords, media] = await Promise.all([
    settle(() => getGbpLocation(token, account.account_id)),
    settle(() => fetchGbpPerformance(token, account.account_id, start, end)),
    settle(() => fetchGbpPerformance(token, account.account_id, prevStart, prevEnd)),
    settle(() => fetchGbpSearchKeywords(token, account.account_id)),
    settle(() => fetchGbpMediaCounts(token, account.account_id)),
  ]);
  if (location.data) await saveProfileLinks(admin, account, location.data).catch(() => undefined);

  const [settings, { data: reviewRows }] = await Promise.all([
    getSettings(admin, account),
    admin.from("gbp_reviews").select("star_rating, status").eq("social_account_id", account.id),
  ]);
  const rows = reviewRows ?? [];
  const rated = rows.filter((r) => r.star_rating > 0);

  return Response.json({
    location,
    performance: { current, previous },
    keywords,
    media,
    settings,
    reviewStats: {
      synced: rows.length,
      awaitingReply: rows.filter((r) => r.status === "needs_reply" || r.status === "drafted" || r.status === "failed").length,
      averageRating: rated.length ? rated.reduce((s, r) => s + r.star_rating, 0) / rated.length : null,
    },
  });
}
