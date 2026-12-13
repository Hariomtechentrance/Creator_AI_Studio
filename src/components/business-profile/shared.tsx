"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
export const muted = { color: "var(--text-muted)" } as const;
export const GOOGLE_GREEN = "#34a853";

export function ErrorNote({ text }: { text: string }) {
  return (
    <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e", border: "1px solid rgba(239,68,68,0.2)" }}>
      {text}
    </p>
  );
}

export function OkNote({ text }: { text: string }) {
  return <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(16,185,129,0.1)", color: "#0e9f6e" }}>{text}</p>;
}

export function Stars({ value, size = 12 }: { value: number; size?: number }) {
  return (
    <span style={{ color: "#f59e0b", fontSize: size, letterSpacing: 1 }} aria-label={`${value} out of 5 stars`}>
      {"★".repeat(Math.max(0, Math.min(5, value)))}
      <span style={{ color: "rgba(23,23,28,0.18)" }}>{"★".repeat(5 - Math.max(0, Math.min(5, value)))}</span>
    </span>
  );
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

const MAX_PHOTO_EDGE = 2400;
const MIN_PHOTO_SHORT_EDGE = 250;
export const MAX_VIDEO_BYTES = 75 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 30;

/** Re-encodes a photo as JPEG (handles iPhone HEIC in browsers that can open it) and checks Google's minimum size. */
async function normalizePhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`${file.name} isn't an image this browser can open. Use JPG or PNG.`));
      el.src = url;
    });
    if (Math.min(img.naturalWidth, img.naturalHeight) < MIN_PHOTO_SHORT_EDGE) {
      throw new Error(`${file.name} is too small — Google needs at least ${MIN_PHOTO_SHORT_EDGE}px on the short side.`);
    }
    const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process the photo"))), "image/jpeg", 0.9));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Google allows business videos up to 30 seconds and 75 MB. */
export async function checkVideo(file: File): Promise<void> {
  if (file.type !== "video/mp4") throw new Error("Videos must be MP4.");
  if (file.size > MAX_VIDEO_BYTES) throw new Error("Videos must be 75 MB or smaller.");
  const url = URL.createObjectURL(file);
  try {
    const seconds = await new Promise<number>((resolve, reject) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve(v.duration);
      v.onerror = () => reject(new Error("Couldn't read the video"));
      v.src = url;
    });
    if (seconds > MAX_VIDEO_SECONDS + 0.5) throw new Error(`Google allows videos up to ${MAX_VIDEO_SECONDS} seconds — this one is ${Math.round(seconds)}s.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uploads to this business's folder in the public media bucket; Google fetches files from that URL. */
export async function uploadMedia(orgId: string, file: File): Promise<{ url: string; kind: "photo" | "video" }> {
  const supabase = createClient();
  let body: Blob = file;
  let ext = "jpg";
  let contentType = "image/jpeg";
  let kind: "photo" | "video" = "photo";
  if (file.type.startsWith("video/")) {
    await checkVideo(file);
    ext = "mp4";
    contentType = "video/mp4";
    kind = "video";
  } else {
    body = await normalizePhoto(file);
  }
  const path = `${orgId}/gbp/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("content-media").upload(path, body, { contentType, upsert: false });
  if (error) throw new Error(error.message);
  return { url: supabase.storage.from("content-media").getPublicUrl(path).data.publicUrl, kind };
}

export const CATEGORY_LABELS: Record<string, string> = {
  PRODUCT: "Product",
  INTERIOR: "Inside",
  EXTERIOR: "Outside / storefront",
  AT_WORK: "At work",
  TEAMS: "Team",
  FOOD_AND_DRINK: "Food & drink",
  MENU: "Menu",
  COMMON_AREA: "Common area",
  ROOMS: "Rooms",
  ADDITIONAL: "Other",
  COVER: "Cover photo",
  PROFILE: "Logo / profile photo",
};

/** Turns Google's raw API errors into the step the owner (or the platform admin) actually has to take. */
export function explainGoogleError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("quota") || m.includes("resource_exhausted") || m.includes("rate limit")) {
    return "Google hasn't approved Business Profile API access for this app yet (its quota is 0 until approval). The platform admin needs to request access in Google Cloud.";
  }
  if (m.includes("has not been used") || m.includes("service_disabled") || m.includes("is disabled")) {
    return "A Google Business Profile API is switched off in the app's Google Cloud project. The platform admin needs to enable it.";
  }
  if (m.includes("invalid_grant") || m.includes("expired") || m.includes("reconnect") || m.includes("invalid authentication") || m.includes("unauthenticated")) {
    return "The Google connection has expired. Reconnect the Business Profile.";
  }
  if (m.includes("permission") || m.includes("forbidden") || m.includes("403")) {
    return "Google refused: the connected Google account may no longer manage this profile, or API access isn't approved yet.";
  }
  return message;
}

/** GET a JSON endpoint and keep the result; `reload` refetches, `mutate` edits the cached copy after a write. */
export function useApi<T>(url: string | null) {
  const [nonce, setNonce] = useState(0);
  const key = url ? `${url}#${nonce}` : null;
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!key || !url) return;
    let alive = true;
    api<T>(url).then(
      (data) => alive && setState({ key, data, error: null }),
      (err) => alive && setState({ key, data: null, error: err instanceof Error ? err.message : "Request failed" }),
    );
    return () => {
      alive = false;
    };
  }, [key, url]);

  const sameUrl = !!url && !!state.key?.startsWith(`${url}#`);
  return {
    data: sameUrl ? state.data : null,
    error: state.key === key ? state.error : null,
    loading: !!key && state.key !== key,
    reload: useCallback(() => setNonce((n) => n + 1), []),
    mutate: useCallback((fn: (d: T) => T) => setState((s) => (s.data ? { ...s, data: fn(s.data) } : s)), []),
  };
}

export function Loading({ text = "Loading…" }: { text?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm py-6 justify-center" style={muted}>
      <span className="spinner" /> {text}
    </div>
  );
}

export function SectionTitle({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-violet-400 mt-0.5">{icon}</span>
      <div>
        <p className="text-sm font-bold text-white">{title}</p>
        {sub && <p className="text-xs" style={muted}>{sub}</p>}
      </div>
    </div>
  );
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
