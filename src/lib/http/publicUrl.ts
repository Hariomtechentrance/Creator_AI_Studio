/**
 * The address people reach this site on. Behind Render's proxy, a route
 * handler's `request.url` is the internal one (https://localhost:10000), so a
 * redirect built from it sends the browser to a dead page. NEXT_PUBLIC_APP_URL
 * is the public address (the Render build refuses to run without it); the
 * request's own address is only the fallback for local runs that lack it.
 */
export function publicOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // A malformed setting falls back to the request's own address.
    }
  }
  return new URL(request.url).origin;
}

/** A URL on this site for a redirect, e.g. appUrl("/social-accounts?error=x", request). */
export function appUrl(path: string, request: Request): URL {
  return new URL(path, publicOrigin(request));
}
