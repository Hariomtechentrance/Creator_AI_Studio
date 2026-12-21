"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Header from "@/components/layout/Header";
import {
  Globe, RefreshCw, Trash2, CheckCircle2, XCircle, AlertTriangle, Info, PenLine, BarChart3, Search, Tags, ExternalLink, Link2, Target,
} from "lucide-react";
import { useSessionStore } from "@/store/useSessionStore";
import type { OrgWebsite } from "@/types/database";
import type { SiteScan, ScanIssue } from "@/lib/web/siteScan";
import type { WebsiteUnderstanding } from "@/lib/ai/websiteAnalysis";
import type { Ga4Report, Ga4Property, SearchConsoleReport, SearchConsoleSite } from "@/lib/google/analytics";
import type { GtmAudit, GtmContainer } from "@/lib/google/tagManager";
import type { WebsitePageData } from "@/app/(dashboard)/website/page";
import { connectErrorMessage } from "@/lib/social/connectErrors";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

const SEVERITY: Record<ScanIssue["severity"], { color: string; bg: string; icon: React.ReactNode }> = {
  critical: { color: "#d9363e", bg: "rgba(239,68,68,0.08)", icon: <XCircle size={14} /> },
  warning: { color: "#a8640c", bg: "rgba(245,158,11,0.08)", icon: <AlertTriangle size={14} /> },
  info: { color: "#2c60d8", bg: "rgba(59,130,246,0.08)", icon: <Info size={14} /> },
};

function fmt(n: number, digits = 0): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: digits });
}

function change(current: number, previous: number): { text: string; up: boolean } | null {
  if (!previous) return null;
  const pct = ((current - previous) / previous) * 100;
  return { text: `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`, up: pct >= 0 };
}

function ErrorNote({ text }: { text: string }) {
  return (
    <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e", border: "1px solid rgba(239,68,68,0.2)" }}>
      {text}
    </p>
  );
}

function SectionTitle({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div className="flex items-start gap-2 mb-3">
      <span className="text-violet-400 mt-0.5">{icon}</span>
      <div>
        <p className="text-sm font-bold text-white">{title}</p>
        {sub && <p className="text-xs" style={muted}>{sub}</p>}
      </div>
    </div>
  );
}

function IssueList({ issues }: { issues: ScanIssue[] }) {
  if (issues.length === 0) return <p className="text-xs" style={{ color: "#0e9f6e" }}>No problems found.</p>;
  return (
    <div className="space-y-2">
      {issues.map((issue, i) => {
        const s = SEVERITY[issue.severity];
        return (
          <div key={i} className="flex gap-2 rounded-lg px-3 py-2" style={{ background: s.bg }}>
            <span className="shrink-0 mt-0.5" style={{ color: s.color }}>{s.icon}</span>
            <div>
              <p className="text-xs font-semibold" style={{ color: s.color }}>{issue.title}</p>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>{issue.detail}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Kpi({ label, value, delta }: { label: string; value: string; delta?: { text: string; up: boolean } | null }) {
  return (
    <div className="rounded-xl p-3" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
      <p className="text-[11px] tracking-[0.01em]" style={muted}>{label}</p>
      <p className="text-lg font-bold text-white mt-0.5">{value}</p>
      {delta && <p className="text-[11px] font-semibold" style={{ color: delta.up ? "#0e9f6e" : "#d9363e" }}>{delta.text} vs previous period</p>}
    </div>
  );
}

function MiniTable({ head, rows }: { head: string[]; rows: Array<Array<string | number>> }) {
  if (rows.length === 0) return <p className="text-xs" style={muted}>No data for this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`py-1.5 font-semibold ${i === 0 ? "text-left" : "text-right"}`} style={muted}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} style={{ borderTop: "1px solid var(--border)" }}>
              {row.map((cell, i) => (
                <td key={i} className={`py-1.5 ${i === 0 ? "text-left max-w-[260px] truncate" : "text-right tabular-nums"}`} style={{ color: "var(--text-secondary)" }} title={String(cell)}>
                  {typeof cell === "number" ? fmt(cell, 1) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Tracking health ─────────────────────────────────────────────────────────

function TagRow({ label, ids, expected }: { label: string; ids: string[]; expected?: string | null }) {
  const found = ids.length > 0;
  const mismatch = found && expected && !ids.some((id) => id.toUpperCase() === expected.toUpperCase());
  return (
    <div className="flex items-center justify-between gap-3 py-1.5" style={{ borderTop: "1px solid var(--border)" }}>
      <div className="flex items-center gap-2">
        {found ? <CheckCircle2 size={14} style={{ color: mismatch ? "#a8640c" : "#0e9f6e" }} /> : <XCircle size={14} style={{ color: "var(--text-muted)" }} />}
        <span className="text-xs text-white">{label}</span>
      </div>
      <span className="text-[11px] font-mono text-right" style={{ color: found ? "var(--text-secondary)" : "var(--text-muted)" }}>
        {found ? ids.join(", ") : "Not found"}
        {mismatch && <span className="block" style={{ color: "#a8640c" }}>Settings say {expected}</span>}
      </span>
    </div>
  );
}

function TrackingHealth({ scan, configured }: { scan: SiteScan; configured: WebsitePageData["configured"] }) {
  const adsTag = configured.googleAdsSendTo?.split("/")[0] ?? null;
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="rounded-2xl p-4" style={card}>
        <SectionTitle icon={<Tags size={15} />} title="Tracking tags on your site" sub="Read from the live page and inside your GTM container" />
        <TagRow label="Google Tag Manager" ids={scan.tracking.gtm} expected={configured.gtm} />
        <TagRow label="Google Analytics 4" ids={scan.effective.ga4} expected={configured.ga4} />
        <TagRow label="Google Ads tag" ids={scan.effective.googleAds} expected={adsTag} />
        <TagRow label="Meta Pixel" ids={scan.effective.metaPixel} expected={configured.pixel} />
        <TagRow label="LinkedIn Insight" ids={scan.tracking.linkedin} />
        <TagRow label="TikTok Pixel" ids={scan.tracking.tiktok} />
        <TagRow label="Microsoft Clarity" ids={scan.tracking.clarity} />
        <TagRow label="Hotjar" ids={scan.tracking.hotjar} />
        {scan.effective.universalAnalytics.length > 0 && <TagRow label="Old Universal Analytics" ids={scan.effective.universalAnalytics} />}
      </div>
      <div className="rounded-2xl p-4 space-y-3" style={card}>
        <SectionTitle icon={<AlertTriangle size={15} />} title="What needs fixing" sub={`Checked ${new Date(scan.fetchedAt).toLocaleString("en-IN")}`} />
        <IssueList issues={scan.issues} />
        <div className="grid grid-cols-2 gap-2 pt-2 text-[11px]" style={muted}>
          <span>HTTPS: {scan.https ? "yes" : "no"}</span>
          <span>Mobile viewport: {scan.hasViewport ? "yes" : "no"}</span>
          <span>Search indexing: {scan.noindex ? "blocked" : "allowed"}</span>
          <span>Structured data: {scan.structuredData.types.length ? scan.structuredData.types.slice(0, 3).join(", ") : "none"}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Business understanding ──────────────────────────────────────────────────

function Understanding({ data }: { data: WebsiteUnderstanding }) {
  const chips = (items: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x) => <span key={x} className="badge badge-purple text-[11px]">{x}</span>)}
    </div>
  );
  return (
    <div className="space-y-3">
      <div>
        <p className="text-base font-bold text-white">{data.businessName}</p>
        <p className="text-xs" style={muted}>{data.industry} · {data.businessModel === "b2b" ? "Sells to businesses" : data.businessModel === "b2c" ? "Sells to consumers" : data.businessModel === "both" ? "Sells to businesses and consumers" : "Customer type unclear"}</p>
      </div>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>{data.description}</p>
      <div className="grid md:grid-cols-2 gap-4">
        {data.offerings.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-white mb-1.5">What they sell</p>
            <ul className="space-y-1">
              {data.offerings.slice(0, 6).map((o) => (
                <li key={o.name} className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  <span className="text-white">{o.name}</span>{o.price ? ` · ${o.price}` : ""}{o.description ? ` — ${o.description}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.uniqueSellingPoints.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-white mb-1.5">Why customers pick them</p>
            <ul className="space-y-1 list-disc pl-4">
              {data.uniqueSellingPoints.slice(0, 5).map((u) => <li key={u} className="text-xs" style={{ color: "var(--text-secondary)" }}>{u}</li>)}
            </ul>
          </div>
        )}
      </div>
      {data.adKeywords.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-white mb-1.5">Search keywords buyers would use</p>
          {chips(data.adKeywords.slice(0, 15))}
        </div>
      )}
      {data.serviceAreas.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-white mb-1.5">Where they serve</p>
          {chips(data.serviceAreas)}
        </div>
      )}
      {data.missingInfo.length > 0 && (
        <div className="rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)" }}>
          <p className="text-xs font-semibold" style={{ color: "#a8640c" }}>The website doesn&apos;t say</p>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>{data.missingInfo.join(" · ")}</p>
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
        <p className="text-[11px]" style={muted}>Written by {data.provider === "claude" ? "Claude" : "the backup AI model"} ({data.model})</p>
        <Link href="/brand?fill=website" className="btn-secondary px-3 py-1.5 text-xs">Apply to Brand Intelligence</Link>
      </div>
    </div>
  );
}

// ─── Google (GA4 / Search Console / GTM) ─────────────────────────────────────

interface GoogleOptions {
  connected: boolean;
  email?: string | null;
  error?: string;
  ga4?: { properties: Ga4Property[]; error?: string; suggested: string | null };
  searchConsole?: { sites: SearchConsoleSite[]; error?: string; suggested: string | null };
  tagManager?: { containers: GtmContainer[]; error?: string; suggested: string | null };
}

interface WebsiteReport {
  connected: boolean;
  error?: string;
  days?: number;
  ga4?: { data: Ga4Report | null; error?: string };
  searchConsole?: { data: SearchConsoleReport | null; error?: string };
  tagManager?: { data: GtmAudit | null; error?: string };
}

function GoogleLinkForm({ orgId, website, onSaved }: { orgId: string; website: OrgWebsite; onSaved: (w: OrgWebsite) => void }) {
  const [options, setOptions] = useState<GoogleOptions | null>(null);
  const [ga4, setGa4] = useState(website.ga4_property_id ?? "");
  const [gsc, setGsc] = useState(website.gsc_site_url ?? "");
  const [gtm, setGtm] = useState(website.gtm_container_path ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/website/google/options?orgId=${orgId}&websiteId=${website.id}`)
      .then((r) => r.json())
      .then((data: GoogleOptions) => {
        if (cancelled) return;
        setOptions(data);
        // Pre-select the property that matches this domain when nothing is linked yet.
        setGa4((v) => v || data.ga4?.suggested || "");
        setGsc((v) => v || data.searchConsole?.suggested || "");
        setGtm((v) => v || data.tagManager?.suggested || "");
      })
      .catch(() => !cancelled && setError("Couldn't load your Google properties"));
    return () => {
      cancelled = true;
    };
  }, [orgId, website.id]);

  const save = async () => {
    setSaving(true);
    setError("");
    const property = options?.ga4?.properties.find((p) => p.propertyId === ga4);
    const container = options?.tagManager?.containers.find((c) => c.path === gtm);
    try {
      const res = await fetch("/api/website/google/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId, websiteId: website.id, ga4PropertyId: ga4 || null, ga4PropertyName: property?.name ?? null, gscSiteUrl: gsc || null, gtmContainerPath: gtm || null, gtmPublicId: container?.publicId ?? null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      onSaved(data.website);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  if (!options) return <p className="text-xs flex items-center gap-2" style={muted}><span className="spinner" /> Loading your Google properties…</p>;
  if (options.error) return <ErrorNote text={`${options.error}. Reconnect Google below.`} />;

  return (
    <div className="space-y-3">
      <div className="grid md:grid-cols-3 gap-3">
        <label className="space-y-1">
          <span className="text-xs font-semibold text-white">Google Analytics 4 property</span>
          <select className="input w-full text-xs" value={ga4} onChange={(e) => setGa4(e.target.value)}>
            <option value="">Not linked</option>
            {options.ga4?.properties.map((p) => (
              <option key={p.propertyId} value={p.propertyId}>{p.name} ({p.measurementIds[0] ?? p.propertyId})</option>
            ))}
          </select>
          {options.ga4?.error && <span className="text-[11px]" style={{ color: "#d9363e" }}>{options.ga4.error}</span>}
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-white">Search Console site</span>
          <select className="input w-full text-xs" value={gsc} onChange={(e) => setGsc(e.target.value)}>
            <option value="">Not linked</option>
            {options.searchConsole?.sites.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl.replace("sc-domain:", "Domain: ")}</option>)}
          </select>
          {options.searchConsole?.error && <span className="text-[11px]" style={{ color: "#d9363e" }}>{options.searchConsole.error}</span>}
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-white">Tag Manager container</span>
          <select className="input w-full text-xs" value={gtm} onChange={(e) => setGtm(e.target.value)}>
            <option value="">Not linked</option>
            {options.tagManager?.containers.map((c) => <option key={c.path} value={c.path}>{c.publicId} · {c.name}</option>)}
          </select>
          {options.tagManager?.error && <span className="text-[11px]" style={{ color: "#d9363e" }}>{options.tagManager.error}</span>}
        </label>
      </div>
      {error && <ErrorNote text={error} />}
      <button onClick={save} disabled={saving} className="btn-primary px-4 py-2 text-xs">
        {saving ? <span className="spinner" /> : "Save and load reports"}
      </button>
    </div>
  );
}

function GoogleReports({ orgId, website }: { orgId: string; website: OrgWebsite }) {
  const [days, setDays] = useState(28);
  // The report is keyed by what was asked for, so "loading" is simply "the shown report isn't for the current request".
  const requestKey = `${website.id}|${days}|${website.ga4_property_id}|${website.gsc_site_url}|${website.gtm_container_path}`;
  const [loaded, setLoaded] = useState<{ key: string; report: WebsiteReport } | null>(null);
  const report = loaded?.report ?? null;
  const loading = loaded?.key !== requestKey;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/website/report?orgId=${orgId}&websiteId=${website.id}&days=${days}`)
      .then((r) => r.json())
      .then((data: WebsiteReport) => !cancelled && setLoaded({ key: requestKey, report: data }))
      .catch(() => !cancelled && setLoaded({ key: requestKey, report: { connected: true, error: "Couldn't load the report" } }));
    return () => {
      cancelled = true;
    };
  }, [orgId, website.id, days, requestKey]);

  if (!website.ga4_property_id && !website.gsc_site_url && !website.gtm_container_path) return null;

  const ga = report?.ga4?.data;
  const sc = report?.searchConsole?.data;
  const tm = report?.tagManager?.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-white">Website reach</p>
        <select className="input text-xs py-1.5" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={28}>Last 28 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>
      {loading && <p className="text-xs flex items-center gap-2" style={muted}><span className="spinner" /> Loading reports…</p>}
      {report?.error && <ErrorNote text={report.error} />}

      {website.ga4_property_id && (
        <div className="rounded-2xl p-4 space-y-4" style={card}>
          <SectionTitle icon={<BarChart3 size={15} />} title={`Google Analytics 4${website.ga4_property_name ? ` · ${website.ga4_property_name}` : ""}`} />
          {report?.ga4?.error && <ErrorNote text={report.ga4.error} />}
          {ga && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Kpi label="Users" value={fmt(ga.current.activeUsers)} delta={change(ga.current.activeUsers, ga.previous.activeUsers)} />
                <Kpi label="Sessions" value={fmt(ga.current.sessions)} delta={change(ga.current.sessions, ga.previous.sessions)} />
                <Kpi label="Engagement rate" value={`${(ga.current.engagementRate * 100).toFixed(0)}%`} delta={change(ga.current.engagementRate, ga.previous.engagementRate)} />
                <Kpi label="Key events (conversions)" value={fmt(ga.current.keyEvents)} delta={change(ga.current.keyEvents, ga.previous.keyEvents)} />
              </div>
              <div className="grid md:grid-cols-2 gap-5">
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Where visitors come from</p>
                  <MiniTable head={["Channel", "Sessions", "Key events"]} rows={ga.channels.slice(0, 8).map((c) => [c.name, c.sessions, c.keyEvents])} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Ad campaigns (from UTM tags)</p>
                  <MiniTable head={["Campaign", "Sessions", "Key events"]} rows={ga.campaigns.filter((c) => c.name !== "(not set)" && c.name !== "(direct)").slice(0, 8).map((c) => [c.name, c.sessions, c.keyEvents])} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Top landing pages</p>
                  <MiniTable head={["Page", "Sessions", "Key events"]} rows={ga.landingPages.slice(0, 8).map((p) => [p.name, p.sessions, p.keyEvents])} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Top cities</p>
                  <MiniTable head={["City", "Users"]} rows={ga.cities.slice(0, 8).map((c) => [c.name, c.activeUsers])} />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {website.gsc_site_url && (
        <div className="rounded-2xl p-4 space-y-4" style={card}>
          <SectionTitle icon={<Search size={15} />} title="Google Search (organic)" sub={sc ? `${sc.startDate} to ${sc.endDate} — Search Console runs about 3 days behind` : undefined} />
          {report?.searchConsole?.error && <ErrorNote text={report.searchConsole.error} />}
          {sc && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Kpi label="Clicks" value={fmt(sc.totals.clicks)} />
                <Kpi label="Impressions" value={fmt(sc.totals.impressions)} />
                <Kpi label="Click rate" value={`${(sc.totals.ctr * 100).toFixed(1)}%`} />
                <Kpi label="Average position" value={sc.totals.position.toFixed(1)} />
              </div>
              <div className="grid md:grid-cols-2 gap-5">
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Searches that find you</p>
                  <MiniTable head={["Query", "Clicks", "Impr.", "Pos."]} rows={sc.queries.map((q) => [q.query, q.clicks, q.impressions, q.position])} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white mb-1">Pages that rank</p>
                  <MiniTable head={["Page", "Clicks", "Pos."]} rows={sc.pages.map((p) => [p.page.replace(/^https?:\/\/[^/]+/, "") || "/", p.clicks, p.position])} />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {website.gtm_container_path && (
        <div className="rounded-2xl p-4 space-y-4" style={card}>
          <SectionTitle icon={<Tags size={15} />} title={`Tag Manager audit${tm ? ` · ${tm.publicId}` : ""}`} sub={tm ? `Published version: ${tm.versionName || tm.versionId} · ${tm.tags.length} tags · ${tm.unpublishedChanges} unpublished change${tm.unpublishedChanges === 1 ? "" : "s"}` : undefined} />
          {report?.tagManager?.error && <ErrorNote text={report.tagManager.error} />}
          {tm && (
            <div className="grid md:grid-cols-2 gap-5">
              <IssueList issues={tm.issues} />
              <MiniTable head={["Tag", "Type", "Fires on"]} rows={tm.tags.slice(0, 15).map((t) => [`${t.paused ? "⏸ " : ""}${t.name}`, t.category.replace(/_/g, " "), t.firesOn.join(", ") || "never"])} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Google Ads account ──────────────────────────────────────────────────────

interface AdsAccounts {
  configured: boolean;
  connected: boolean;
  accounts: Array<{ id: string; name: string; manager: boolean; currency: string; testAccount: boolean }>;
  selected?: string | null;
  conversionTracking?: boolean;
  error?: string;
}

function GoogleAdsAccount({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const [data, setData] = useState<AdsAccounts | null>(null);
  const [choice, setChoice] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch(`/api/ads/google/accounts?orgId=${orgId}`)
      .then((r) => r.json())
      .then((d: AdsAccounts) => {
        setData(d);
        setChoice(d.selected ?? "");
      })
      .catch(() => setData({ configured: true, connected: false, accounts: [], error: "Couldn't load Google Ads accounts" }));
  }, [orgId]);

  const save = async () => {
    setSaving(true);
    setMessage("");
    const res = await fetch("/api/ads/google/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, customerId: choice }) });
    const body = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Saved. New Google campaigns will go to this account." : body.error ?? "Couldn't save");
    setSaving(false);
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={card}>
      <SectionTitle icon={<Target size={15} />} title="Google Ads account" sub="Where Google Search campaigns are created and measured" />
      {!data && <p className="text-xs flex items-center gap-2" style={muted}><span className="spinner" /> Checking…</p>}
      {data && !data.configured && <p className="text-xs" style={muted}>Google Ads isn&apos;t switched on for this workspace yet (the server needs a Google Ads developer token).</p>}
      {data?.configured && !data.connected && (
        <p className="text-xs" style={muted}>Not connected. <Link href="/social-accounts" className="text-violet-400 underline">Connect Google Ads in Social Accounts</Link>.</p>
      )}
      {data?.error && <ErrorNote text={data.error} />}
      {data?.connected && data.accounts.length > 0 && (
        <>
          <div className="flex gap-2 flex-wrap">
            <select className="input text-xs flex-1 min-w-[220px]" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={!canManage}>
              <option value="">Pick an account</option>
              {data.accounts.filter((a) => !a.manager).map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.id}) · {a.currency}{a.testAccount ? " · test" : ""}</option>
              ))}
            </select>
            {canManage && <button onClick={save} disabled={saving || !choice || choice === data.selected} className="btn-primary px-4 py-2 text-xs">{saving ? <span className="spinner" /> : "Use this account"}</button>}
          </div>
          <p className="text-xs" style={{ color: data.conversionTracking ? "#0e9f6e" : "var(--text-muted)" }}>
            {data.conversionTracking ? "Lead conversion tracking is set up — your landing pages report qualified leads to Google Ads." : "Lead conversion tracking is set up automatically when you create your first Google campaign."}
          </p>
        </>
      )}
      {message && <p className="text-xs" style={muted}>{message}</p>}
    </div>
  );
}

// ─── Competitor ad research ──────────────────────────────────────────────────

function metaLibraryUrl(q: string) {
  return `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=${encodeURIComponent(q)}&search_type=keyword_unordered`;
}

function transparencyUrl(domain: string) {
  return `https://adstransparency.google.com/?region=IN&domain=${encodeURIComponent(domain)}`;
}

function domainFrom(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function AdResearch({ businessName, ownDomain, competitors }: { businessName: string; ownDomain: string | null; competitors: WebsitePageData["competitors"] }) {
  const [query, setQuery] = useState("");
  const rows = [
    { name: `${businessName} (you)`, search: businessName, domain: ownDomain },
    ...competitors.map((c) => ({ name: c.name, search: c.name, domain: domainFrom(c.website) })),
  ];
  return (
    <div className="rounded-2xl p-4 space-y-3" style={card}>
      <SectionTitle icon={<Search size={15} />} title="Competitor ad research" sub="See the ads a business is running right now on Meta and Google" />
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.name} className="flex items-center justify-between gap-2 py-1.5" style={{ borderTop: "1px solid var(--border)" }}>
            <span className="text-xs text-white truncate">{r.name}</span>
            <div className="flex gap-2 shrink-0">
              <a href={metaLibraryUrl(r.search)} target="_blank" rel="noopener noreferrer" className="btn-secondary px-2.5 py-1 text-[11px]">Meta Ad Library <ExternalLink size={11} /></a>
              {r.domain ? (
                <a href={transparencyUrl(r.domain)} target="_blank" rel="noopener noreferrer" className="btn-secondary px-2.5 py-1 text-[11px]">Google Ads <ExternalLink size={11} /></a>
              ) : (
                <span className="text-[11px] px-2.5 py-1" style={muted} title="Add the competitor's website in Brand Intelligence">No website</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="input text-xs flex-1" placeholder="Any brand name or domain…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <a href={query.trim() ? metaLibraryUrl(query.trim()) : undefined} target="_blank" rel="noopener noreferrer" className="btn-secondary px-3 py-1.5 text-xs" aria-disabled={!query.trim()}>Meta</a>
        <a href={domainFrom(query.trim()) && query.includes(".") ? transparencyUrl(domainFrom(query.trim()) as string) : undefined} target="_blank" rel="noopener noreferrer" className="btn-secondary px-3 py-1.5 text-xs" aria-disabled={!query.includes(".")}>Google</a>
      </div>
      {competitors.length === 0 && <p className="text-[11px]" style={muted}>Add competitors in <Link href="/brand" className="text-violet-400 underline">Brand Intelligence</Link> to list them here.</p>}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function WebsiteView(props: WebsitePageData & { connectedNotice?: boolean; errorNotice?: string | null }) {
  const { orgId, businessName, setupError, googleConnected, googleEmail, configured, competitors } = props;
  const role = useSessionStore((s) => s.role);
  const canManage = role === "owner" || role === "admin";
  const canEdit = canManage || role === "manager" || role === "marketing";

  const [websites, setWebsites] = useState<OrgWebsite[]>(props.websites);
  const [selectedId, setSelectedId] = useState<string | null>(props.websites[0]?.id ?? null);
  const [url, setUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [understanding, setUnderstanding] = useState<WebsiteUnderstanding | null>(null);
  const [understandingLoading, setUnderstandingLoading] = useState(false);

  const website = websites.find((w) => w.id === selectedId) ?? null;
  const scan = (website?.scan ?? null) as SiteScan | null;
  const savedUnderstanding = (website?.ai_summary ?? null) as WebsiteUnderstanding | null;
  const shownUnderstanding = understanding ?? (savedUnderstanding?.businessName ? savedUnderstanding : null);

  const urlError = props.errorNotice;
  const justConnected = props.connectedNotice;

  const upsertLocal = useCallback((w: OrgWebsite) => {
    setWebsites((prev) => (prev.some((p) => p.id === w.id) ? prev.map((p) => (p.id === w.id ? w : p)) : [...prev, w]));
    setSelectedId(w.id);
  }, []);

  const connect = async (target: string) => {
    if (!orgId || !target.trim()) return;
    setScanning(true);
    setError("");
    try {
      const res = await fetch("/api/website", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, url: target }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't read the website");
      upsertLocal(data.website);
      setUnderstanding(null);
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the website");
    } finally {
      setScanning(false);
    }
  };

  const remove = async () => {
    if (!orgId || !website || !confirm(`Remove ${website.domain}? Linked Google properties for it are forgotten too.`)) return;
    const res = await fetch(`/api/website?orgId=${orgId}&id=${website.id}`, { method: "DELETE" });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Couldn't remove");
      return;
    }
    const rest = websites.filter((w) => w.id !== website.id);
    setWebsites(rest);
    setSelectedId(rest[0]?.id ?? null);
  };

  const understand = async () => {
    if (!orgId || !website) return;
    setUnderstandingLoading(true);
    setError("");
    try {
      const res = await fetch("/api/website/understand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, websiteId: website.id }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't analyse the website");
      setUnderstanding(data.understanding);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't analyse the website");
    } finally {
      setUnderstandingLoading(false);
    }
  };

  if (!orgId) {
    return (
      <div>
        <Header title="Website & Tracking" />
        <div className="p-4 sm:p-6 max-w-2xl mx-auto"><p style={muted}>Sign in and create a business first.</p></div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Website & Tracking" />
      <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-5">
        {setupError && <ErrorNote text={`Website tracking isn't set up in the database yet (${setupError}). Apply migration 019_website_and_performance.sql.`} />}
        {urlError && <ErrorNote text={`Google connection failed: ${connectErrorMessage(urlError)}`} />}
        {justConnected && <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(16,185,129,0.1)", color: "#0e9f6e" }}>Google connected. Pick the properties for your website below.</p>}

        {/* Connect */}
        <div className="rounded-2xl p-5 space-y-3" style={card}>
          <SectionTitle icon={<Globe size={15} />} title="Your website" sub="We read your site to check its tracking tags and learn about your business" />
          {websites.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              {websites.map((w) => (
                <button
                  key={w.id}
                  onClick={() => { setSelectedId(w.id); setUnderstanding(null); }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: w.id === selectedId ? "rgba(104,92,232,0.2)" : "rgba(23,23,28,0.04)", color: w.id === selectedId ? "#3a2fa8" : "var(--text-secondary)", border: `1px solid ${w.id === selectedId ? "rgba(104,92,232,0.4)" : "var(--border)"}` }}
                >
                  {w.domain}
                </button>
              ))}
              {website && canEdit && (
                <>
                  <button onClick={() => connect(website.url)} disabled={scanning} className="btn-secondary px-3 py-1.5 text-xs ml-auto"><RefreshCw size={12} /> Rescan</button>
                  <button onClick={remove} className="btn-secondary px-3 py-1.5 text-xs" aria-label="Remove website"><Trash2 size={12} /></button>
                </>
              )}
            </div>
          )}
          {canEdit && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); connect(url); }}>
              <input className="input flex-1 text-sm" placeholder="yourbusiness.com" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button type="submit" disabled={scanning || !url.trim()} className="btn-primary px-4 py-2 text-sm">
                {scanning ? <><span className="spinner" /> Reading site…</> : <><Link2 size={14} /> {websites.length ? "Add website" : "Connect website"}</>}
              </button>
            </form>
          )}
          {error && <ErrorNote text={error} />}
        </div>

        {website && scan && <TrackingHealth scan={scan} configured={configured} />}

        {/* Business understanding */}
        {website && (
          <div className="rounded-2xl p-5" style={{ background: "rgba(104,92,232,0.06)", border: "1px solid rgba(104,92,232,0.2)" }}>
            <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
              <SectionTitle icon={<PenLine size={15} />} title="What AI understands about your business" sub="Read from your website's own pages — check it before using it for ads" />
              {canEdit && (
                <button onClick={understand} disabled={understandingLoading} className="btn-primary px-4 py-2 text-xs">
                  {understandingLoading ? <><span className="spinner" /> Reading pages…</> : shownUnderstanding ? "Analyse again" : "Understand my business"}
                </button>
              )}
            </div>
            {shownUnderstanding ? <Understanding data={shownUnderstanding} /> : <p className="text-xs" style={muted}>Not analysed yet.</p>}
          </div>
        )}

        {/* Google */}
        {website && (
          <div className="rounded-2xl p-5 space-y-4" style={card}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <SectionTitle icon={<BarChart3 size={15} />} title="Google Analytics, Search Console & Tag Manager" sub={googleConnected ? `Connected as ${googleEmail ?? "your Google account"} (read-only)` : "Connect once to see visitors, conversions, organic search and a GTM audit here"} />
              {canManage && (
                <a href={`/api/website/google/connect?orgId=${orgId}`} className={googleConnected ? "btn-secondary px-3 py-1.5 text-xs" : "btn-primary px-4 py-2 text-xs"}>
                  {googleConnected ? "Reconnect Google" : "Connect Google"}
                </a>
              )}
            </div>
            {!googleConnected && !canManage && <p className="text-xs" style={muted}>Ask the business owner or an admin to connect Google.</p>}
            {googleConnected && <GoogleLinkForm key={website.id} orgId={orgId} website={website} onSaved={upsertLocal} />}
          </div>
        )}

        {website && googleConnected && <GoogleReports orgId={orgId} website={website} />}

        <div className="grid md:grid-cols-2 gap-4">
          <GoogleAdsAccount orgId={orgId} canManage={canManage} />
          <AdResearch businessName={businessName} ownDomain={website?.domain ?? null} competitors={competitors} />
        </div>
      </div>
    </div>
  );
}
