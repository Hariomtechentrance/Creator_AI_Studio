import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database, OrgMemberRole } from "@/types/database";

/** Can change ads, tracking and websites. */
export const MARKETING_ROLES: OrgMemberRole[] = ["owner", "admin", "manager", "marketing"];
/** Can connect accounts that grant access to the business's Google/Meta data. */
export const ADMIN_ROLES: OrgMemberRole[] = ["owner", "admin"];

export type OrgAccess =
  | { ok: true; supabase: SupabaseClient<Database>; userId: string; role: OrgMemberRole }
  | { ok: false; response: Response };

function deny(status: number, error: string): OrgAccess {
  return { ok: false, response: Response.json({ error }, { status }) };
}

/** Signed-in member of the org, optionally with one of `roles`. Returns a ready error Response otherwise. */
export async function requireOrgAccess(orgId: string | null | undefined, roles?: OrgMemberRole[]): Promise<OrgAccess> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return deny(400, "Not available yet");
  if (!orgId) return deny(400, "orgId is required");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return deny(401, "Sign in required");

  const { data: membership } = await supabase.from("org_members").select("role").eq("org_id", orgId).eq("user_id", user.id).maybeSingle();
  let role = membership?.role ?? null;
  if (!role) {
    const { data: org } = await supabase.from("organizations").select("owner_id").eq("id", orgId).maybeSingle();
    if (org?.owner_id === user.id) role = "owner";
  }
  if (!role) return deny(403, "You're not a member of this business");
  if (roles && !roles.includes(role)) return deny(403, `Your role (${role}) can't do this. Ask an owner or admin.`);

  return { ok: true, supabase, userId: user.id, role };
}
