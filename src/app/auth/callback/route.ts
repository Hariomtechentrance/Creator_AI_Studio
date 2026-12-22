import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectUrl } from "@/lib/auth/safeNext";
import { publicOrigin } from "@/lib/http/publicUrl";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // Not request.url's origin: on Render that is https://localhost:10000, which
  // would strand people after Google sign-in, email links and password reset.
  const origin = publicOrigin(request);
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
