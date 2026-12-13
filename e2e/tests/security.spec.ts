import { createHmac } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { test, expect } from "@playwright/test";
import { safeRedirectUrl } from "../../src/lib/auth/safeNext";
import { createOAuthState, parseOAuthState } from "../../src/lib/social/oauthState";
import { normalizeWebsiteUrl, isPublicIp } from "../../src/lib/web/safeFetch";

// Pre-launch security regressions. Nothing here signs in or writes data:
// the HTTP checks are unauthenticated or deliberately invalid requests.

test.describe("unit: redirect after sign-in stays on this site", () => {
  const origin = "https://app.example";
  for (const evil of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "@evil.com"]) {
    test(`rejects ${JSON.stringify(evil)}`, () => {
      expect(safeRedirectUrl(evil, origin).origin).toBe(origin);
    });
  }
  test("keeps a normal path", () => {
    expect(safeRedirectUrl("/settings?tab=team", origin).toString()).toBe(`${origin}/settings?tab=team`);
  });
  test("falls back to the dashboard", () => {
    expect(safeRedirectUrl(null, origin).pathname).toBe("/dashboard");
  });
});

test.describe("unit: OAuth state can't be edited", () => {
  test.beforeAll(() => {
    process.env.OAUTH_STATE_SECRET = "test-secret-for-unit-tests";
  });
  test("round-trips", () => {
    const { state, nonce } = createOAuthState("org-a", "analytics");
    expect(parseOAuthState(state)).toEqual({ orgId: "org-a", nonce, purpose: "analytics" });
  });
  test("rejects a state whose orgId was changed", () => {
    const { state } = createOAuthState("org-a");
    const [payload, sig] = state.split(".");
    const edited = JSON.parse(Buffer.from(payload, "base64url").toString());
    edited.orgId = "org-b";
    const forged = `${Buffer.from(JSON.stringify(edited)).toString("base64url")}.${sig}`;
    expect(parseOAuthState(forged)).toBeNull();
  });
  test("rejects the old unsigned format", () => {
    const unsigned = Buffer.from(JSON.stringify({ orgId: "org-b", nonce: "n" })).toString("base64url");
    expect(parseOAuthState(unsigned)).toBeNull();
  });
});

test.describe("unit: server-side fetches can't reach private networks", () => {
  for (const bad of ["http://localhost", "http://127.0.0.1", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5", "http://192.168.1.1", "http://[::1]", "http://user:pass@example.com", "ftp://example.com", "http://example.com:8080", "http://intranet"]) {
    test(`rejects ${bad}`, () => {
      expect(() => normalizeWebsiteUrl(bad)).toThrow();
    });
  }
  test("accepts a public site", () => {
    expect(normalizeWebsiteUrl("example.com").toString()).toBe("https://example.com/");
  });
  test("classifies IPs", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("172.16.0.1")).toBe(false);
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
  });
});

test.describe("http: unauthenticated access is refused", () => {
  test("dashboard redirects to sign-in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("auth callback with a bad code never leaves the site", async ({ request }) => {
    const res = await request.get("/auth/callback?code=invalid&next=//evil.com", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toContain("/auth/login?error=auth");
  });

  for (const path of ["/api/cron/gbp", "/api/cron/daily-performance", "/api/social/publish-scheduled"]) {
    test(`${path} needs the cron secret`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(401);
      expect((await request.get(path, { headers: { "x-cron-secret": "wrong" } })).status()).toBe(401);
    });
  }

  test("WhatsApp webhook rejects unsigned and wrongly signed posts", async ({ request }) => {
    const body = JSON.stringify({ entry: [] });
    const unsigned = await request.post("/api/webhooks/whatsapp", { data: body, headers: { "content-type": "application/json" } });
    expect(unsigned.status()).toBe(401);
    const wrongSig = `sha256=${createHmac("sha256", "not-the-secret").update(body).digest("hex")}`;
    const forged = await request.post("/api/webhooks/whatsapp", { data: body, headers: { "content-type": "application/json", "x-hub-signature-256": wrongSig } });
    expect(forged.status()).toBe(401);
  });

  test("Stripe webhook rejects an unsigned event", async ({ request }) => {
    const res = await request.post("/api/webhooks/stripe", { data: { type: "checkout.session.completed" } });
    expect(res.status()).toBe(400);
  });

  for (const [method, path] of [
    ["GET", "/api/avatar-studio/options"],
    ["GET", "/api/website?orgId=00000000-0000-4000-8000-000000000000"],
    ["GET", "/api/ads/insights?campaignId=00000000-0000-4000-8000-000000000000"],
    ["GET", "/api/gbp/overview?accountId=00000000-0000-4000-8000-000000000000"],
    ["POST", "/api/content-posts/00000000-0000-4000-8000-000000000000/approve"],
  ] as const) {
    test(`${method} ${path} needs sign-in`, async ({ request }) => {
      const res = method === "GET" ? await request.get(path) : await request.post(path, { data: {} });
      expect(res.status()).toBe(401);
    });
  }

  test("the removed session-setting endpoint is gone", async ({ request }) => {
    const res = await request.post("/api/auth/session", { data: { access_token: "x", refresh_token: "y" } });
    expect(res.status()).toBe(404);
  });

  test("OTP send validates the number before sending anything", async ({ request }) => {
    const res = await request.post("/api/auth/otp/send", { data: { phone: "12345" } });
    expect(res.status()).toBe(400);
  });
});

test.describe("http: security headers", () => {
  test("pages can't be framed and don't advertise the stack", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("the browser bundle carries no server secrets", async ({ request, page }) => {
    const sources: string[] = [];
    for (const path of ["/", "/auth/login", "/auth/signup"]) {
      await page.goto(path);
      sources.push(await page.content());
      const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).src));
      for (const src of scripts) sources.push(await (await request.get(src)).text());
    }
    const all = sources.join("\n");

    for (const marker of ["sk-ant-", "sk_live_", "sk_test_", "whsec_", "GOCSPX-"]) {
      expect(all.includes(marker), `bundle contains ${marker}`).toBe(false);
    }
    // The real values of every server-only variable, when run where .env.local exists.
    // Failures name the variable, never its value.
    const envFile = join(__dirname, "../../.env.local");
    if (existsSync(envFile)) {
      for (const line of readFileSync(envFile, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
        if (!m || m[1].startsWith("NEXT_PUBLIC_") || m[2].length < 12 || m[2].startsWith("your_")) continue;
        expect(all.includes(m[2]), `browser bundle contains the value of ${m[1]}`).toBe(false);
      }
    }
  });
});
