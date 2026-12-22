"use client";

import { useState } from "react";
import { PenLine, RefreshCw, CheckCircle2, AlertTriangle, BookOpen } from "lucide-react";
import type { CampaignBrief } from "@/app/(dashboard)/campaigns/page";

interface BuildResult {
  imageUrl: string;
  plan: {
    objective: string;
    headline: string;
    primaryText: string;
    hashtags: string[];
    ctaLabel: string;
    cityNames: string[];
    ageMin: number;
    ageMax: number;
    genders: string;
    dailyBudgetInr: number;
  };
  isB2B?: boolean;
  resolvedInterests?: Array<{ id: string; name: string }>;
  businessBehaviors?: Array<{ id: string; name: string }>;
  warnings?: string[];
  appliedLearnings?: string[];
  learningsAvailable?: number;
  runDays?: number | null;
  note: string;
}

// "planned" = the plan step's or suggestion's own length; "" = until switched off.
const RUN_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "3", label: "3 days" },
  { value: "5", label: "5 days" },
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "", label: "Until I switch it off" },
];

export default function PromptCampaignBuilder({ orgId, brief = null, onBuilt }: { orgId: string | null; brief?: CampaignBrief | null; onBuilt?: () => void }) {
  const [prompt, setPrompt] = useState(brief?.prompt ?? "");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [runFor, setRunFor] = useState(brief ? "planned" : "7");
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BuildResult | null>(null);

  const handleBuild = async () => {
    if (!orgId || !prompt.trim() || !destinationUrl.trim()) return;
    setBuilding(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/ads/create-from-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId,
          prompt: prompt.trim(),
          destinationUrl: destinationUrl.trim(),
          recommendationId: brief?.recommendationId ?? undefined,
          planPhaseKey: brief?.planPhaseKey ?? undefined,
          runDays: runFor === "planned" ? undefined : runFor ? Number(runFor) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn't build the campaign");
        return;
      }
      setResult(data);
      onBuilt?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ background: "var(--bg-card)", border: "1px solid rgba(104,92,232,0.3)" }}>
      <p className="text-xs font-bold tracking-[0.01em] flex items-center gap-1.5" style={{ color: "#3a2fa8" }}>
        <PenLine size={14} /> Describe Your Campaign — AI Builds It
      </p>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        One sentence is enough. AI picks the objective, writes the copy and hashtags, builds the creative, and launches it on Meta — always PAUSED for your review, never active automatically.
      </p>
      {brief && (
        <p className="text-xs rounded-lg px-3 py-2" style={{ background: "rgba(104,92,232,0.06)", color: "var(--text-secondary)" }}>
          Brief filled in from {brief.recommendationId ? "the suggested next campaign" : "your marketing plan"}. Edit it if you like; your recorded lessons are applied when it&apos;s built.
        </p>
      )}
      <textarea
        className="input w-full resize-none text-sm"
        rows={brief ? 6 : 3}
        placeholder={'e.g. "Run a leads campaign for our bakery in Pune and Mumbai, budget ₹400/day, we specialize in eggless cakes"'}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />
      <input
        className="input w-full text-sm"
        placeholder="Destination link (your real website or landing page URL)"
        value={destinationUrl}
        onChange={(e) => setDestinationUrl(e.target.value)}
      />
      <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
        Run for
        <select className="input text-sm py-1.5 w-auto" value={runFor} onChange={(e) => setRunFor(e.target.value)}>
          {brief && <option value="planned">As planned</option>}
          {RUN_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <span style={{ color: "var(--text-muted)" }}>counted from when you switch it on; it then stops by itself</span>
      </label>
      {error && <p className="text-xs" style={{ color: "#d9363e" }}>{error}</p>}
      <button onClick={handleBuild} disabled={building || !orgId || !prompt.trim() || !destinationUrl.trim()} className="btn-primary w-full justify-center py-2.5">
        {building ? (<><RefreshCw size={14} className="animate-spin" /> Building on Meta…</>) : (<><PenLine size={14} /> Build Campaign</>)}
      </button>

      {result && (
        <div className="rounded-xl p-4 space-y-3 mt-2" style={{ background: "rgba(16,185,129,0.06)", border: "1px solid rgba(16,185,129,0.25)" }}>
          <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: "#0e9f6e" }}><CheckCircle2 size={14} /> {result.note}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={result.imageUrl} alt="Ad creative" className="w-full max-w-xs mx-auto rounded-lg" />
          <div className="text-sm space-y-1">
            <p className="font-bold text-white">{result.plan.headline}</p>
            <p style={{ color: "var(--text-secondary)" }}>{result.plan.primaryText}</p>
            <p className="text-xs" style={{ color: "#3a2fa8" }}>{result.plan.hashtags.map((h) => `#${h}`).join(" ")}</p>
          </div>
          <div className="text-xs space-y-0.5" style={{ color: "var(--text-muted)" }}>
            <p>Objective: <span className="capitalize">{result.plan.objective}</span> · CTA: {result.plan.ctaLabel}</p>
            <p>Audience: {result.plan.cityNames.length ? result.plan.cityNames.join(", ") : "All of India"}, ages {result.plan.ageMin}-{result.plan.ageMax}, {result.plan.genders}</p>
            {!!result.resolvedInterests?.length && <p>Interests: {result.resolvedInterests.map((i) => i.name).join(", ")}</p>}
            {!!result.businessBehaviors?.length && <p>AND only: {result.businessBehaviors.map((b) => b.name).join(" / ")}</p>}
            <p>Placements: Facebook + Instagram (no Audience Network)</p>
            <p>Daily budget: ₹{result.plan.dailyBudgetInr}</p>
            <p>
              {result.runDays
                ? `Runs ${result.runDays} days once switched on, then stops by itself (about ₹${(result.plan.dailyBudgetInr * result.runDays).toLocaleString("en-IN")} in all).`
                : "Runs until you switch it off."}
            </p>
          </div>
          {result.appliedLearnings && result.appliedLearnings.length > 0 ? (
            <div className="rounded-lg p-3 space-y-1" style={{ background: "rgba(104,92,232,0.06)", border: "1px solid rgba(104,92,232,0.2)" }}>
              <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: "#3a2fa8" }}><BookOpen size={13} /> Applied from past results</p>
              {result.appliedLearnings.map((l, i) => (
                <p key={i} className="text-xs" style={{ color: "var(--text-secondary)" }}>• {l}</p>
              ))}
            </div>
          ) : result.learningsAvailable === 0 ? (
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>No recorded lessons yet, so this plan is built from your brand profile only. Lessons are added on the Ad Performance page as campaigns run.</p>
          ) : null}
          {!!result.warnings?.length && (
            <div className="rounded-lg p-3 space-y-1.5" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.25)" }}>
              <p className="text-xs font-bold flex items-center gap-1.5" style={{ color: "#a8640c" }}><AlertTriangle size={13} /> Fix before activating</p>
              {result.warnings.map((w, i) => (
                <p key={i} className="text-xs" style={{ color: "#a8640c" }}>• {w}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
