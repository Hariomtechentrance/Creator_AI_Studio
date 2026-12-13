import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, getSettings, draftPendingReplies, businessContext } from "@/lib/gbp/service";
import { getGbpLocation } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 120;

/** (Re)writes AI reply drafts — for specific reviews, or every review still waiting for one. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; reviewIds?: string[] };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account } = access;

  const reviewIds = Array.isArray(body.reviewIds) ? body.reviewIds.filter((id) => typeof id === "string").slice(0, 12) : undefined;
  try {
    const token = await gbpToken(admin, account);
    const location = await getGbpLocation(token, account.account_id).catch(() => null);
    const drafted = await draftPendingReplies(admin, account, await getSettings(admin, account), await businessContext(admin, account, location), { reviewIds });

    let query = admin.from("gbp_reviews").select("*").eq("social_account_id", account.id);
    if (reviewIds?.length) query = query.in("id", reviewIds);
    const { data: reviews } = await query.order("create_time", { ascending: false }).limit(300);
    return Response.json({ drafted, reviews: reviews ?? [] });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "AI drafting failed" }, { status: 500 });
  }
}
