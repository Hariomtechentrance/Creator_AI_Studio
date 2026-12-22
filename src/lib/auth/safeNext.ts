/**
 * Where to send someone after sign-in. `next` comes from the link, so it must
 * stay on this site: joined as-is, "@evil.com" or ".evil.com" would turn
 * `${origin}${next}` into another host (an open redirect out of the login
 * flow). Resolving and comparing origins also catches "/\t/evil.com" (the URL
 * parser drops tabs/newlines, leaving "//evil.com") and similar tricks.
 */
export function safeRedirectUrl(next: string | null | undefined, origin: string, fallback = "/dashboard"): URL {
  const home = new URL(fallback, origin);
  if (!next || !next.startsWith("/")) return home;
  try {
    const target = new URL(next, origin);
    return target.origin === home.origin ? target : home;
  } catch {
    return home;
  }
}
