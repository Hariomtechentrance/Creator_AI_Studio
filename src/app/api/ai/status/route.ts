import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkClaudeStatus, getAiProviderState } from "@/lib/ai/anthropic";

/** Whether Claude is really answering AI requests, or the backup model is. */
export async function GET(request: NextRequest) {
  if ((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  }

  const status = await checkClaudeStatus(request.nextUrl.searchParams.get("refresh") === "1");
  return Response.json({ ...status, lastCall: getAiProviderState() });
}
