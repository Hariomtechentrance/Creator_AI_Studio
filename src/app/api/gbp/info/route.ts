import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken } from "@/lib/gbp/service";
import { getGbpLocation, updateGbpLocation, GBP_LIMITS, type GbpServiceItem } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 60;

const BANNED_IN_DESCRIPTION = /(https?:\/\/|www\.)/i;

/** The profile's current details, read live from Google. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  try {
    const token = await gbpToken(access.admin, access.account);
    return Response.json({ location: await getGbpLocation(token, access.account.account_id) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't load the profile" }, { status: 502 });
  }
}

/** Saves the description and/or the free-form services list to Google. Google may review edits before they show. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; description?: string; services?: Array<{ name?: string; description?: string }> };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account } = access;

  const changes: { description?: string; serviceItems?: GbpServiceItem[] } = {};
  if (body.description !== undefined) {
    const description = body.description.trim();
    if (description.length > GBP_LIMITS.descriptionChars) return Response.json({ error: `Description is too long (${GBP_LIMITS.descriptionChars} characters max)` }, { status: 400 });
    if (BANNED_IN_DESCRIPTION.test(description)) return Response.json({ error: "Google doesn't allow links in the description" }, { status: 400 });
    changes.description = description;
  }

  try {
    const token = await gbpToken(admin, account);
    if (body.services !== undefined) {
      const location = await getGbpLocation(token, account.account_id);
      if (!location.canModifyServiceList) return Response.json({ error: "Google doesn't allow editing services for this business category" }, { status: 400 });
      if (!location.primaryCategory) return Response.json({ error: "Set a primary category on the profile first" }, { status: 400 });
      const custom = body.services
        .map((s) => ({ name: (s.name ?? "").trim().slice(0, 60), description: (s.description ?? "").trim().slice(0, GBP_LIMITS.serviceDescriptionChars) }))
        .filter((s) => s.name)
        .slice(0, 30);
      // Google's own predefined services stay; the custom (free-form) list is replaced with what was sent.
      const structured = location.services.filter((s) => s.structuredServiceItem);
      changes.serviceItems = [
        ...structured,
        ...custom.map((s) => ({
          freeFormServiceItem: {
            category: location.primaryCategory!.name,
            label: { displayName: s.name, ...(s.description ? { description: s.description } : {}), languageCode: "en" },
          },
        })),
      ];
    }
    await updateGbpLocation(token, account.account_id, changes);
    return Response.json({ success: true, location: await getGbpLocation(token, account.account_id) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Google rejected the change" }, { status: 502 });
  }
}
