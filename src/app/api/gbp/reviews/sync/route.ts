import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, getSettings, syncReviews, draftPendingReplies, businessContext, saveProfileLinks } from "@/lib/gbp/service";
import { getGbpLocation, type GbpLocationDetails } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 120;

/** Pulls the latest reviews from Google and drafts replies for the new ones. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account } = access;

  try {
    const token = await gbpToken(admin, account);
    const sync = await syncReviews(admin, account, token);

    let location: GbpLocationDetails | null = null;
    try {
      location = await getGbpLocation(token, account.account_id);
      await saveProfileLinks(admin, account, location);
    } catch {
      // Drafting still works with the business name alone.
    }
    let drafted = 0;
    let draftError: string | undefined;
    try {
      drafted = await draftPendingReplies(admin, account, await getSettings(admin, account), await businessContext(admin, account, location));
    } catch (err) {
      draftError = err instanceof Error ? err.message : "AI drafting failed";
    }

    const { data: reviews } = await admin.from("gbp_reviews").select("*").eq("social_account_id", account.id).order("create_time", { ascending: false }).limit(300);
    return Response.json({ reviews: reviews ?? [], synced: sync.total, totalReviewCount: sync.totalReviewCount, averageRating: sync.averageRating, drafted, draftError });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't sync reviews" }, { status: 502 });
  }
}
