"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, PenLine, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { GoogleSearchPlan } from "@/lib/ai/googleSearchPlan";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

interface BuildResult {
  plan: GoogleSearchPlan;
  keywordVolumes: Record<string, number> | null;
  conversionTracking: boolean;
  warnings: string[];
  campaign: { id: string; performance: { account?: string; note?: string; bidding?: string } };
}

export interface LandingPageOption {
  id: string;
  title: string;
  slug: string;
}

export default function GoogleSearchBuilder({
  orgId,
  googleAdsConnected,
  landingPages,
  website,
}: {
  orgId: string;
  googleAdsConnected: boolean;
  landingPages: LandingPageOption[];
  website: string | null;
}) {
  const [prompt, setPrompt] = useState("");
  const [destination, setDestination] = useState<string>(landingPages[0] ? `lp:${landingPages[0].id}` : "url");
  const [url, setUrl] = useState(website ?? "");
  const [budget, setBudget] = useState(500);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BuildResult | null>(null);

  if (!googleAdsConnected) {
    return (
      <div className="rounded-2xl p-6 text-center space-y-3" style={card}>
        <Search size={28} className="mx-auto text-violet-400" />
        <p className="text-sm font-bold text-white">Connect Google Ads first</p>
        <p className="text-xs" style={muted}>Search campaigns are created in your own Google Ads account. Connect it in Social Accounts, then come back here.</p>
        <Link href="/social-accounts" className="inline-block btn-primary px-5 py-2.5">Go to Social Accounts</Link>
      </div>
    );
  }

  const build = async () => {
    setBuilding(true);
    setError("");
    setResult(null);
    try {
      const body: Record<string, unknown> = { orgId, prompt, dailyBudget: budget };
      if (destination.startsWith("lp:")) body.landingPageId = destination.slice(3);
      else body.destinationUrl = url;
      const res = await fetch("/api/ads/google/create-from-prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't build the campaign");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't build the campaign");
    } finally {
      setBuilding(false);
    }
  };

  if (result) {
    const { plan } = result;
    return (
      <div className="space-y-4">
        <div className="rounded-2xl p-5 space-y-2" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.25)" }}>
          <p className="text-sm font-bold flex items-center gap-2" style={{ color: "#0e9f6e" }}><CheckCircle2 size={16} /> &ldquo;{plan.campaignName}&rdquo; is ready in Google Ads</p>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            It was created <strong>paused</strong>{result.campaign.performance.account ? ` in ${result.campaign.performance.account}` : ""}. Check it in Google Ads and switch it on when you&apos;re happy.
            {result.conversionTracking ? " Qualified leads from your landing page are reported to Google, so it bids for real enquiries." : " It starts on manual bidding until conversion tracking is in place."}
          </p>
          <div className="flex gap-2 pt-1">
            <a href="https://ads.google.com/aw/campaigns" target="_blank" rel="noopener noreferrer" className="btn-primary px-4 py-2 text-xs">Open Google Ads</a>
            <Link href="/performance" className="btn-secondary px-4 py-2 text-xs">Track performance</Link>
            <button onClick={() => setResult(null)} className="btn-secondary px-4 py-2 text-xs">Build another</button>
          </div>
        </div>
        {result.warnings.length > 0 && (
          <div className="rounded-xl p-3 space-y-1" style={{ background: "rgba(245,158,11,0.08)" }}>
            {result.warnings.map((w) => <p key={w} className="text-xs flex gap-2" style={{ color: "#a8640c" }}><AlertTriangle size={12} className="shrink-0 mt-0.5" /> {w}</p>)}
          </div>
        )}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl p-4" style={card}>
            <p className="text-xs font-bold text-white mb-2">Keywords (phrase match)</p>
            <div className="space-y-1">
              {plan.keywords.map((k) => (
                <div key={k} className="flex justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
                  <span>{k}</span>
                  {result.keywordVolumes && <span style={muted}>{(result.keywordVolumes[k.toLowerCase()] ?? 0).toLocaleString("en-IN")} searches/mo</span>}
                </div>
              ))}
            </div>
            {plan.negativeKeywords.length > 0 && (
              <>
                <p className="text-xs font-bold text-white mt-3 mb-1">Blocked searches</p>
                <p className="text-xs" style={muted}>{plan.negativeKeywords.join(", ")}</p>
              </>
            )}
          </div>
          <div className="rounded-2xl p-4 space-y-3" style={card}>
            <div>
              <p className="text-xs font-bold text-white mb-1">Ad preview</p>
              <div className="rounded-lg p-3" style={{ background: "#fff" }}>
                <p className="text-[11px]" style={{ color: "#202124" }}>Sponsored</p>
                <p className="text-sm" style={{ color: "#1a0dab" }}>{plan.headlines.slice(0, 3).join(" | ")}</p>
                <p className="text-xs" style={{ color: "#4d5156" }}>{plan.descriptions[0]}</p>
              </div>
            </div>
            <div className="text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
              <p><span style={muted}>Budget:</span> ₹{plan.dailyBudget.toLocaleString("en-IN")}/day</p>
              <p><span style={muted}>Bidding:</span> {result.campaign.performance.bidding === "maximize_conversions" ? "Maximise conversions" : `Manual, up to ₹${plan.maxCpc} per click`}</p>
              <p><span style={muted}>Locations:</span> {plan.cityNames.length ? plan.cityNames.join(", ") : "India"}</p>
              <p><span style={muted}>Headlines:</span> {plan.headlines.length} · <span style={muted}>Descriptions:</span> {plan.descriptions.length}</p>
            </div>
            <p className="text-xs" style={muted}>{plan.rationale}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl p-5 space-y-4" style={card}>
      <div>
        <p className="text-sm font-bold text-white flex items-center gap-2"><Search size={15} className="text-violet-400" /> Google Search campaign</p>
        <p className="text-xs mt-1" style={muted}>Show up when people search Google for what you sell. Describe it in a sentence — AI picks keywords (checked against real search volumes), writes the ads and sets up lead tracking.</p>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-white">What do you want to advertise, and where?</span>
        <textarea className="input w-full text-sm min-h-[80px]" placeholder="e.g. Get enquiries for our modular kitchen design service in Pune and Mumbai" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>
      <div className="grid md:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-white">Send people to</span>
          <select className="input w-full text-sm" value={destination} onChange={(e) => setDestination(e.target.value)}>
            {landingPages.map((p) => <option key={p.id} value={`lp:${p.id}`}>Landing page: {p.title}</option>)}
            <option value="url">A page on my website</option>
          </select>
          {destination.startsWith("lp:") ? (
            <span className="text-[11px]" style={{ color: "#0e9f6e" }}>Best choice — leads are tracked and only qualified ones count as conversions.</span>
          ) : landingPages.length === 0 ? (
            <span className="text-[11px]" style={muted}>Tip: <Link href="/landing-pages" className="underline">publish a landing page</Link> for automatic lead tracking.</span>
          ) : null}
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-white">Daily budget (₹)</span>
          <input type="number" min={300} step={100} className="input w-full text-sm" value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
          <span className="text-[11px]" style={muted}>Minimum ₹300/day. You can change it any time.</span>
        </label>
      </div>
      {destination === "url" && (
        <input className="input w-full text-sm" placeholder="https://yourbusiness.com/contact" value={url} onChange={(e) => setUrl(e.target.value)} />
      )}
      {error && <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e" }}>{error}</p>}
      <button onClick={build} disabled={building || prompt.trim().length < 10 || budget < 300 || (destination === "url" && !url.trim())} className="btn-primary px-5 py-2.5 text-sm">
        {building ? <><span className="spinner" /> Building campaign (up to a minute)…</> : <><PenLine size={14} /> Build Google campaign</>}
      </button>
      <p className="text-[11px]" style={muted}>The campaign is created paused, so nothing is spent until you switch it on in Google Ads.</p>
    </div>
  );
}
