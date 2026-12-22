"use client";

import { ExternalLink, Eye, Phone, Globe, Navigation, Star, MessageSquare, Search, Gauge, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { GbpLocationDetails, GbpPerformance, GbpDailyMetric } from "@/lib/social/googleBusinessProfile";
import type { GbpScore } from "@/lib/seo/gbpScore";
import type { GbpSettings } from "@/types/database";
import type { TabProps } from "./BusinessProfileView";
import { card, muted, ErrorNote, Loading, SectionTitle, Stars, useApi, explainGoogleError } from "./shared";

interface Part<T> { data: T | null; error?: string }
interface OverviewData {
  reconnect?: boolean;
  error?: string;
  location: Part<GbpLocationDetails>;
  performance: { current: Part<GbpPerformance>; previous: Part<GbpPerformance> };
  keywords: Part<{ month: string; keywords: Array<{ keyword: string; value: number; belowThreshold: boolean }> }>;
  media: Part<{ photos: number; videos: number; total: number }>;
  settings: GbpSettings;
  reviewStats: { synced: number; awaitingReply: number; averageRating: number | null };
}

const VIEWS: GbpDailyMetric[] = ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"];

function sum(p: GbpPerformance | null, metrics: GbpDailyMetric[]): number | null {
  if (!p) return null;
  return metrics.reduce((s, m) => s + (p.totals[m] ?? 0), 0);
}

function Kpi({ icon, label, value, current, previous, sub }: { icon: React.ReactNode; label: string; value: string; current?: number | null; previous?: number | null; sub?: string }) {
  let delta: { text: string; up: boolean } | null = null;
  if (current != null && previous) {
    const pct = ((current - previous) / previous) * 100;
    delta = { text: `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`, up: pct >= 0 };
  }
  return (
    <div className="rounded-xl p-3" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
      <p className="text-[11px] tracking-[0.01em] flex items-center gap-1" style={muted}>{icon} {label}</p>
      <p className="text-xl font-bold text-white mt-1 tabular-nums">{value}</p>
      {delta ? (
        <p className="text-[11px] font-semibold" style={{ color: delta.up ? "#0e9f6e" : "#d9363e" }}>{delta.text} vs previous 28 days</p>
      ) : sub ? (
        <p className="text-[11px]" style={muted}>{sub}</p>
      ) : null}
    </div>
  );
}

function ScoreCard({ accountId, goTo }: { accountId: string; goTo: TabProps["goTo"] }) {
  const { data, error, loading } = useApi<GbpScore>(`/api/gbp/score?accountId=${accountId}`);
  const color = !data ? "#4c40c8" : data.score >= 80 ? "#0e9f6e" : data.score >= 55 ? "#a8640c" : "#d9363e";
  const failed = data?.factors.filter((f) => !f.passed).sort((a, b) => b.weight - a.weight) ?? [];
  const passed = data?.factors.filter((f) => f.passed) ?? [];
  const tabFor = (id: string): Parameters<TabProps["goTo"]>[0] | null =>
    id === "review_volume" || id === "review_recency" ? "get-reviews"
      : id === "reply_rate" || id === "review_rating" ? "reviews"
      : id === "photos" || id === "video" ? "media"
      : id === "description" || id === "services" ? "info"
      : null;

  return (
    <div className="rounded-2xl p-5 space-y-4" style={card}>
      <SectionTitle icon={<Gauge size={15} />} title="Profile strength" sub="How complete and active your listing looks to Google and to customers" />
      {loading && <Loading text="Checking your profile…" />}
      {error && <ErrorNote text={explainGoogleError(error)} />}
      {data && (
        <>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full flex items-center justify-center shrink-0" style={{ background: `conic-gradient(${color} ${data.score * 3.6}deg, rgba(23,23,28,0.06) 0deg)` }}>
              <div className="w-16 h-16 rounded-full flex flex-col items-center justify-center" style={{ background: "var(--bg-card)" }}>
                <span className="text-xl font-bold text-white tabular-nums">{data.score}</span>
                <span className="text-[10px]" style={muted}>of 100</span>
              </div>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {failed.length === 0 ? "Everything Google looks for is in place. Keep posting and replying." : `${failed.length} thing${failed.length === 1 ? "" : "s"} to fix, most important first.`}
            </p>
          </div>
          {failed.length > 0 && (
            <div className="space-y-2">
              {failed.map((f) => {
                const target = tabFor(f.id);
                return (
                  <div key={f.id} className="flex items-start gap-2 rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.07)" }}>
                    <XCircle size={14} className="shrink-0 mt-0.5" style={{ color: "#a8640c" }} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white">{f.label}</p>
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{f.recommendation}</p>
                    </div>
                    {target && <button onClick={() => goTo(target)} className="text-xs font-semibold text-violet-300 shrink-0">Fix →</button>}
                  </div>
                );
              })}
            </div>
          )}
          {passed.length > 0 && (
            <details>
              <summary className="text-xs cursor-pointer" style={muted}>{passed.length} done</summary>
              <div className="mt-2 grid sm:grid-cols-2 gap-1">
                {passed.map((f) => (
                  <p key={f.id} className="text-xs flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
                    <CheckCircle2 size={12} style={{ color: "#0e9f6e" }} /> {f.label}
                  </p>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

export default function OverviewTab({ accountId, canManage, orgId, goTo }: TabProps) {
  const { data, error, loading } = useApi<OverviewData>(`/api/gbp/overview?accountId=${accountId}`);

  if (loading && !data) return <Loading text="Loading your profile from Google…" />;
  if (error) return <ErrorNote text={explainGoogleError(error)} />;
  if (!data) return null;

  if (data.reconnect) {
    return (
      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <ErrorNote text={explainGoogleError(data.error ?? "The Google connection has expired.")} />
        {canManage && <a href={`/api/social/connect/gbp?orgId=${orgId}`} className="btn-primary px-4 py-2 text-sm inline-flex">Reconnect Google</a>}
      </div>
    );
  }

  const loc = data.location.data;
  const cur = data.performance.current.data;
  const prev = data.performance.previous.data;
  const views = sum(cur, VIEWS);
  const searchViews = sum(cur, ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"]);
  const mapsViews = sum(cur, ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"]);
  const n = (v: number | null) => (v == null ? "—" : v.toLocaleString("en-IN"));
  const rating = data.reviewStats.averageRating;
  const range = cur ? `${new Date(cur.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${new Date(cur.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : null;

  return (
    <div className="space-y-5">
      {/* Profile */}
      <div className="rounded-2xl p-5 space-y-3" style={card}>
        {data.location.error && <ErrorNote text={explainGoogleError(data.location.error)} />}
        {loc && (
          <>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-white">{loc.title}</h2>
                <p className="text-xs" style={muted}>
                  {[loc.primaryCategory?.displayName, ...loc.additionalCategories.map((c) => c.displayName)].filter(Boolean).join(" · ")}
                </p>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>{loc.address || (loc.serviceAreas.length ? `Serves ${loc.serviceAreas.join(", ")}` : "")}</p>
                <div className="flex gap-3 flex-wrap mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                  {loc.phone && <span className="flex items-center gap-1"><Phone size={11} /> {loc.phone}</span>}
                  {loc.websiteUri && <a href={loc.websiteUri} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-white"><Globe size={11} /> {loc.websiteUri.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>}
                </div>
              </div>
              <div className="flex gap-2">
                {loc.mapsUri && <a href={loc.mapsUri} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs"><ExternalLink size={12} /> View on Maps</a>}
              </div>
            </div>
            {loc.hasPendingEdits && (
              <p className="text-xs flex items-center gap-1.5" style={{ color: "#a8640c" }}><AlertTriangle size={12} /> Google is reviewing recent edits to this profile. They show publicly once approved.</p>
            )}
            {loc.openStatus && loc.openStatus !== "OPEN" && (
              <p className="text-xs flex items-center gap-1.5" style={{ color: "#d9363e" }}><AlertTriangle size={12} /> Google shows this business as {loc.openStatus.replace(/_/g, " ").toLowerCase()}.</p>
            )}
            {loc.description ? (
              <p className="text-sm line-clamp-3" style={{ color: "var(--text-secondary)" }}>{loc.description}</p>
            ) : (
              <button onClick={() => goTo("info")} className="text-xs font-semibold text-violet-300">No description yet — write one with AI →</button>
            )}
          </>
        )}
      </div>

      {/* Numbers */}
      <div>
        <div className="flex items-baseline justify-between mb-2">
          <p className="text-sm font-bold text-white">Last 28 days</p>
          {range && <p className="text-[11px]" style={muted}>{range} · Google reports a few days late</p>}
        </div>
        {data.performance.current.error && <div className="mb-3"><ErrorNote text={explainGoogleError(data.performance.current.error)} /></div>}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Kpi icon={<Eye size={11} />} label="Profile views" value={n(views)} current={views} previous={sum(prev, VIEWS)} sub={searchViews != null ? `${n(searchViews)} Search · ${n(mapsViews)} Maps` : undefined} />
          <Kpi icon={<Phone size={11} />} label="Calls" value={n(sum(cur, ["CALL_CLICKS"]))} current={sum(cur, ["CALL_CLICKS"])} previous={sum(prev, ["CALL_CLICKS"])} />
          <Kpi icon={<Navigation size={11} />} label="Direction requests" value={n(sum(cur, ["BUSINESS_DIRECTION_REQUESTS"]))} current={sum(cur, ["BUSINESS_DIRECTION_REQUESTS"])} previous={sum(prev, ["BUSINESS_DIRECTION_REQUESTS"])} />
          <Kpi icon={<Globe size={11} />} label="Website clicks" value={n(sum(cur, ["WEBSITE_CLICKS"]))} current={sum(cur, ["WEBSITE_CLICKS"])} previous={sum(prev, ["WEBSITE_CLICKS"])} />
          <Kpi icon={<Star size={11} />} label="Rating" value={rating != null ? rating.toFixed(1) : "—"} sub={`${data.reviewStats.synced} reviews synced`} />
          <Kpi icon={<MessageSquare size={11} />} label="Waiting for a reply" value={String(data.reviewStats.awaitingReply)} sub={data.reviewStats.awaitingReply ? "Drafts are ready in Reviews" : "All caught up"} />
        </div>
        {rating != null && <div className="mt-2"><Stars value={Math.round(rating)} size={14} /></div>}
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {/* Searches */}
        <div className="rounded-2xl p-5 space-y-3" style={card}>
          <SectionTitle icon={<Search size={15} />} title="What people searched to find you" sub={data.keywords.data ? `Google Search & Maps, ${data.keywords.data.month}` : undefined} />
          {data.keywords.error && <ErrorNote text={explainGoogleError(data.keywords.error)} />}
          {data.keywords.data && data.keywords.data.keywords.length === 0 && <p className="text-xs" style={muted}>Google hasn&apos;t reported any searches for last month yet.</p>}
          {data.keywords.data && data.keywords.data.keywords.length > 0 && (
            <div className="space-y-1.5">
              {data.keywords.data.keywords.slice(0, 12).map((k) => {
                const max = data.keywords.data!.keywords[0].value || 1;
                return (
                  <div key={k.keyword} className="flex items-center gap-2 text-xs">
                    <span className="flex-1 truncate" style={{ color: "var(--text-secondary)" }} title={k.keyword}>{k.keyword}</span>
                    <div className="w-24 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(23,23,28,0.06)" }}>
                      <div className="h-full rounded-full" style={{ width: `${Math.max(6, (k.value / max) * 100)}%`, background: "#4c40c8" }} />
                    </div>
                    <span className="w-10 text-right tabular-nums" style={muted}>{k.belowThreshold ? "<15" : k.value.toLocaleString("en-IN")}</span>
                  </div>
                );
              })}
            </div>
          )}
          {data.media.data && (
            <p className="text-xs pt-2" style={{ ...muted, borderTop: "1px solid var(--border)" }}>
              Gallery: {data.media.data.photos} photos · {data.media.data.videos} videos.{" "}
              <button onClick={() => goTo("media")} className="text-violet-300 font-semibold">Add more →</button>
            </p>
          )}
        </div>

        <ScoreCard accountId={accountId} goTo={goTo} />
      </div>
    </div>
  );
}
