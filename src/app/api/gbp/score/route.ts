import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { gbpToken } from "@/lib/gbp/service";
import { computeGbpScore } from "@/lib/seo/gbpScore";

export const maxDuration = 60;

/** How complete and well-kept the profile is, as a 0-100 score with ranked to-dos. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;

  try {
    const token = await gbpToken(access.admin, access.account);
    const score = await computeGbpScore(token, access.account.account_id);
    return Response.json({ ...score, accountName: access.account.account_name ?? "" });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't compute score" }, { status: 502 });
  }
}
