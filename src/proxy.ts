import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { checkAndIncrement, clientIp } from "@/lib/rateLimit";
import { authGate } from "@/lib/auth/gate";

const AI_COST_PATH = /^\/api\/(ai\/|website\/understand|gbp\/(info\/suggest|posts\/compose|reviews\/draft)|ads\/(google\/)?create-from-prompt)/;

export async function proxy(request: NextRequest) {
  // Skip auth when Supabase is not yet configured (allows UI preview)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();

  // A refreshed session arrives as cookies on supabaseResponse. Any other
  // response must carry them too, or the browser keeps the spent refresh token
  // and is signed out on its next request.
  const withSession = <T extends NextResponse>(res: T): T => {
    supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  // AI text endpoints that don't charge credits would otherwise let any free
  // account spend the Anthropic budget without limit.
  if (request.method === "POST" && AI_COST_PATH.test(request.nextUrl.pathname)) {
    const key = `ai:${user?.id ?? clientIp(request.headers)}`;
    const { ok } = await checkAndIncrement(key, { max: 40, windowMs: 10 * 60_000 });
    if (!ok) return withSession(NextResponse.json({ error: "You're going a bit fast. Wait a few minutes and try again." }, { status: 429 }));
  }

  const gate = authGate(request.nextUrl.pathname, user ? { phoneConfirmed: Boolean(user.phone_confirmed_at) } : null);
  if (gate.type === "redirect") return withSession(NextResponse.redirect(new URL(gate.to, request.url)));
  if (gate.type === "deny") return withSession(NextResponse.json({ error: gate.error }, { status: gate.status }));

  // A/B variant assignment for public landing pages. Server Components can't
  // set response cookies during render, so a sticky per-visitor variant has
  // to be assigned here (where NextResponse can set cookies) and handed to
  // the page via a request header instead of the page reading cookies itself.
  const slug = request.nextUrl.pathname.startsWith("/lp/") ? request.nextUrl.pathname.split("/lp/")[1]?.split("/")[0] : undefined;
  if (slug) {
    const cookieName = `lp_variant_${slug}`;
    const existing = request.cookies.get(cookieName)?.value;
    const variant = existing === "a" || existing === "b" ? existing : Math.random() < 0.5 ? "b" : "a";

    const headers = new Headers(request.headers);
    headers.set("x-lp-variant", variant);
    const response = withSession(NextResponse.next({ request: { headers } }));
    if (!existing) {
      response.cookies.set(cookieName, variant, { path: "/", maxAge: 31536000, sameSite: "lax" });
    }
    return response;
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
