import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, postReviewReply } from "@/lib/gbp/service";
import { GBP_LIMITS } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 30;

/** Posts the owner's public reply (the AI draft or an edited version), or marks the review as not needing one. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; reviewId?: string; comment?: string; action?: "reply" | "skip" };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account, userId } = access;
  if (!body.reviewId) return Response.json({ error: "reviewId is required" }, { status: 400 });

  const { data: row } = await admin.from("gbp_reviews").select("*").eq("id", body.reviewId).eq("social_account_id", account.id).maybeSingle();
  if (!row) return Response.json({ error: "Review not found" }, { status: 404 });

  if (body.action === "skip") {
    const { data } = await admin.from("gbp_reviews").update({ status: "skipped" }).eq("id", row.id).select("*").single();
    return Response.json({ review: data });
  }

  const comment = (body.comment ?? "").trim();
  if (!comment) return Response.json({ error: "Reply can't be empty" }, { status: 400 });
  if (Buffer.byteLength(comment, "utf8") > GBP_LIMITS.replyBytes) return Response.json({ error: "Reply is too long for Google" }, { status: 400 });

  try {
    const token = await gbpToken(admin, account);
    const review = await postReviewReply(admin, token, row, comment, { userId, auto: false });
    return Response.json({ review });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Reply failed" }, { status: 502 });
  }
}
