/**
 * Who may open which page, decided from the session alone (it runs in the
 * proxy on every request). Each API route still checks its own access; this
 * only routes people and keeps half-registered accounts off the paid APIs.
 */

/** Registration isn't finished until the mobile number is verified. Off until SMS works in Supabase. */
export const REQUIRE_PHONE_VERIFICATION = process.env.NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION === "true";

export const VERIFY_PHONE_PATH = "/auth/verify-phone";

export type GateUser = { phoneConfirmed: boolean } | null;

export type GateResult =
  | { type: "next" }
  | { type: "redirect"; to: string }
  | { type: "deny"; status: number; error: string };

const NEXT: GateResult = { type: "next" };
const to = (path: string): GateResult => ({ type: "redirect", to: path });

const PUBLIC_PAGES = new Set(["/", "/terms", "/privacy"]);
/** Pages under /auth a signed-in person still needs: finishing a link, setting a new password, verifying a mobile. */
const SIGNED_IN_AUTH_PAGES = new Set(["/auth/callback", "/auth/reset-password", VERIFY_PHONE_PATH]);
/** APIs an account without a verified mobile may call: the verification itself, and machine-to-machine routes. */
const UNVERIFIED_OK_API = /^\/api\/(auth\/|health$|webhooks\/|cron\/|public\/)/;

export function authGate(path: string, user: GateUser, requirePhone = REQUIRE_PHONE_VERIFICATION): GateResult {
  const isApi = path === "/api" || path.startsWith("/api/");
  const isAuthPage = path === "/auth" || path.startsWith("/auth/");
  const isPublic = PUBLIC_PAGES.has(path) || path.startsWith("/lp/");

  if (!user) {
    if (isApi || isPublic) return NEXT; // API routes answer 401 themselves
    if (path === VERIFY_PHONE_PATH) return to("/auth/login");
    if (path === "/auth/reset-password") return to("/auth/forgot-password?expired=1");
    if (isAuthPage) return NEXT;
    return to("/auth/login");
  }

  if (requirePhone && !user.phoneConfirmed) {
    if (isApi) {
      return UNVERIFIED_OK_API.test(path)
        ? NEXT
        : { type: "deny", status: 403, error: "Verify your mobile number to finish setting up your account." };
    }
    if (isPublic || SIGNED_IN_AUTH_PAGES.has(path)) return NEXT;
    return to(VERIFY_PHONE_PATH);
  }

  if (isAuthPage) {
    if (path === "/auth/callback" || path === "/auth/reset-password") return NEXT;
    return to("/dashboard"); // login, signup, forgot-password, and verify-phone once done
  }
  return NEXT;
}
