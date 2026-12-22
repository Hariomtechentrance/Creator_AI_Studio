import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, publishGbpPost } from "@/lib/gbp/service";

export const maxDuration = 60;

/** Publishes a saved draft (or retries a failed/scheduled post) right now. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; postId?: string };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account } = access;
  if (!body.postId) return Response.json({ error: "postId is required" }, { status: 400 });

  // Claim it so a double click can't publish twice.
  const { data: claimed } = await admin
    .from("gbp_posts")
    .update({ status: "publishing", error: null })
    .eq("id", body.postId)
    .eq("social_account_id", account.id)
    .in("status", ["draft", "scheduled", "failed"])
    .select("*");
  const post = claimed?.[0];
  if (!post) return Response.json({ error: "This post is already published or being published" }, { status: 409 });

  try {
    const token = await gbpToken(admin, account);
    return Response.json({ post: await publishGbpPost(admin, account, token, post) });
  } catch (err) {
    const { data: failed } = await admin.from("gbp_posts").select("*").eq("id", post.id).single();
    return Response.json({ post: failed, error: err instanceof Error ? err.message : "Publishing failed" }, { status: 502 });
  }
}
