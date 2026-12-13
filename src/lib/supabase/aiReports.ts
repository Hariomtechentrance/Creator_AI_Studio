import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, AIReport } from "@/types/database";

export async function getLatestReport(
  supabase: SupabaseClient<Database>,
  orgId: string,
  types?: AIReport["report_type"][],
): Promise<AIReport | null> {
  let query = supabase
    .from("ai_reports")
    .select("*")
    .eq("org_id", orgId);
  if (types?.length) query = query.in("report_type", types);
  const { data } = await query
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data;
}
