"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile, the check Supabase verifies when "CAPTCHA protection"
 * is on (Auth → Attack Protection). It stops bots trying passwords or sending
 * codes straight at Supabase, which no limit in this app can reach. Off unless
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is set; set it and deploy before switching
 * the Supabase setting on, or every sign-in fails.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface Turnstile {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window { turnstile?: Turnstile }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error("captcha script failed")); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * `token` is single-use: call `reset()` after every attempt, pass or fail.
 * `ready` is true when no check is configured, or once it has passed.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | undefined>(undefined);
  // A callback ref, so a form that unmounts and comes back gets a fresh widget.
  const [holder, setHolder] = useState<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !holder) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widgetId.current = window.turnstile.render(holder, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          callback: (t: string) => setToken(t),
          "expired-callback": () => setToken(undefined),
          "error-callback": () => setToken(undefined),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [holder]);

  const reset = useCallback(() => {
    setToken(undefined);
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  return {
    token,
    ready: !SITE_KEY || Boolean(token),
    reset,
    widget: SITE_KEY ? <div ref={setHolder} className="flex justify-center empty:hidden" /> : null,
  };
}
