"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeIndianMobile, isObviouslyFakeMobile } from "@/lib/leads/phone";
import { readAttributionFromSearch } from "@/lib/leads/attribution";
import type { QualifyingField } from "@/lib/leads/qualification";

export type { QualifyingField };

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/**
 * Reads the GA4 client id from the _ga cookie (format GA1.1.XXXXXXXXXX.YYYYYYYYYY).
 * Its presence means GA4 loaded in this browser and will record the lead
 * itself, so /api/public/lead-capture skips its server-side copy (GA4 doesn't
 * de-duplicate the two). Null means GA4 was blocked: the server sends it instead.
 */
function readGa4ClientId(): string | null {
  const match = document.cookie.match(/_ga=GA\d\.\d\.(\d+\.\d+)/);
  return match ? match[1] : null;
}

export default function LandingPageForm({ slug, pageId, variant, ctaText, trackingEnabled, gtmEnabled, googleAdsSendTo, qualifyingFields = [] }: { slug: string; pageId: string; variant: "a" | "b"; ctaText: string; trackingEnabled?: boolean; gtmEnabled?: boolean; googleAdsSendTo?: string | null; qualifyingFields?: QualifyingField[] }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Honeypot: visually hidden, skipped by keyboard and autofill — only bots fill it.
  const [hp, setHp] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const openedAt = useRef<number | null>(null);

  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  const allQualifyingAnswered = qualifyingFields.every((f) => (answers[f.key] ?? "").trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizeIndianMobile(phone);
    if (!normalizedPhone) {
      setStatus("error");
      setMessage("Enter a valid 10-digit mobile number");
      return;
    }
    if (isObviouslyFakeMobile(normalizedPhone)) {
      setStatus("error");
      setMessage("Please enter your real mobile number so we can reach you");
      return;
    }
    setStatus("loading");
    try {
      const res = await fetch("/api/public/lead-capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          name,
          phone: normalizedPhone,
          city,
          pageId,
          variant,
          ga4ClientId: trackingEnabled ? readGa4ClientId() : null,
          customFields: answers,
          hp,
          elapsedMs: openedAt.current ? Date.now() - openedAt.current : 0,
          attribution: readAttributionFromSearch(window.location.search),
          pageUrl: window.location.href,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error ?? "Something went wrong");
        return;
      }
      // Browser-side copy of the server's Conversions API event. Same event
      // name + same eventID lets Meta keep one and drop the other — without
      // the shared id every lead was counted twice. Only qualified leads are
      // a "Lead"; a disqualified one is a custom FormSubmit Meta won't optimise for.
      if (data.eventName === "Lead") {
        window.fbq?.("track", "Lead", {}, { eventID: data.eventId });
        const leadParams = { lead_source: "landing_page", landing_page: slug, form_variant: variant };
        if (gtmEnabled) {
          // With GTM the page doesn't load gtag (see lp/[slug]/page.tsx) — GA4 /
          // Google Ads tags inside the container fire on this custom event.
          window.dataLayer = window.dataLayer || [];
          window.dataLayer.push({ event: "generate_lead", ...leadParams });
        } else {
          window.gtag?.("event", "generate_lead", leadParams);
        }
        // Google Ads counts only qualified leads too, so Search bidding learns from real buyers.
        if (googleAdsSendTo) window.gtag?.("event", "conversion", { send_to: googleAdsSendTo, transaction_id: data.eventId });
      } else if (data.eventName === "FormSubmit") {
        window.fbq?.("trackCustom", "FormSubmit", {}, { eventID: data.eventId });
      }
      setStatus("done");
    } catch {
      setStatus("error");
      setMessage("Something went wrong — try again");
    }
  };

  if (status === "done") {
    return (
      <div className="rounded-2xl p-6 text-center" style={{ background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.3)" }}>
        <p className="font-bold" style={{ color: "#0e9f6e" }}>Thanks! We&apos;ll be in touch shortly.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="relative rounded-2xl p-6 space-y-3" style={{ background: "rgba(23,23,28,0.04)", border: "1px solid rgba(23,23,28,0.1)" }}>
      <input
        type="text"
        name="hp_7f3"
        value={hp}
        onChange={(e) => setHp(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        style={{ position: "absolute", left: "-10000px", top: 0, width: 1, height: 1, opacity: 0 }}
      />
      <input
        className="w-full px-3 py-2.5 rounded-lg text-sm"
        style={{ background: "rgba(23,23,28,0.06)", border: "1px solid rgba(23,23,28,0.12)", color: "var(--text-primary)" }}
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        className="w-full px-3 py-2.5 rounded-lg text-sm"
        style={{ background: "rgba(23,23,28,0.06)", border: "1px solid rgba(23,23,28,0.12)", color: "var(--text-primary)" }}
        placeholder="Mobile number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={16}
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <input
        className="w-full px-3 py-2.5 rounded-lg text-sm"
        style={{ background: "rgba(23,23,28,0.06)", border: "1px solid rgba(23,23,28,0.12)", color: "var(--text-primary)" }}
        placeholder="City"
        autoComplete="address-level2"
        value={city}
        onChange={(e) => setCity(e.target.value)}
      />
      {qualifyingFields.map((f) =>
        f.type === "select" ? (
          <select
            key={f.key}
            className="w-full px-3 py-2.5 rounded-lg text-sm"
            style={{ background: "rgba(23,23,28,0.06)", border: "1px solid rgba(23,23,28,0.12)", color: answers[f.key] ? "white" : "#71717a" }}
            value={answers[f.key] ?? ""}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [f.key]: e.target.value }))}
          >
            <option value="" disabled>{f.label}</option>
            {(f.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        ) : (
          <input
            key={f.key}
            className="w-full px-3 py-2.5 rounded-lg text-sm"
            style={{ background: "rgba(23,23,28,0.06)", border: "1px solid rgba(23,23,28,0.12)", color: "var(--text-primary)" }}
            placeholder={f.label}
            value={answers[f.key] ?? ""}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [f.key]: e.target.value }))}
          />
        )
      )}
      {status === "error" && <p className="text-sm" style={{ color: "#d9363e" }}>{message}</p>}
      <button
        type="submit"
        disabled={status === "loading" || !name.trim() || !phone.trim() || !city.trim() || !allQualifyingAnswered}
        className="w-full py-3 rounded-xl font-bold text-[#fff] disabled:opacity-60"
        style={{ background: "linear-gradient(135deg,#685ce8,#6257e6)" }}
      >
        {status === "loading" ? "Submitting…" : ctaText}
      </button>
    </form>
  );
}
