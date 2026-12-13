import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { getSettings } from "@/lib/gbp/service";

/** Reviews as last synced, newest first. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;

  const [{ data, error }, settings] = await Promise.all([
    access.admin.from("gbp_reviews").select("*").eq("social_account_id", access.account.id).order("create_time", { ascending: false }).limit(300),
    getSettings(access.admin, access.account),
  ]);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ reviews: data ?? [], settings });
}
