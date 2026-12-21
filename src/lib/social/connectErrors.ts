// Plain messages for the error codes the connect and callback routes put in the URL.
// Kept apart from oauthCallback.ts, which is server-only, so pages can import it.
const MESSAGES: Record<string, string> = {
  invalid_state: "The sign-in took too long, was opened in another browser, or was started by someone else. Start it again from here.",
  signed_out: "You were signed out during the connection. Sign in and start it again.",
  not_allowed: "Only an owner or admin of this business can connect accounts.",
  missing_org: "Pick a business first.",
  missing_code: "The sign-in didn't finish. Try again.",
  access_denied: "Access was cancelled.",
};

export function connectErrorMessage(code: string): string {
  return MESSAGES[code] ?? code.replace(/_/g, " ");
}
