import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectUrl } from "@/lib/auth/safeNext";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeRedirectUrl(searchParams.get("next"), origin);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(next);
    }
  }

  return NextResponse.redirect(`${origin}/auth/login?error=auth`);
}
