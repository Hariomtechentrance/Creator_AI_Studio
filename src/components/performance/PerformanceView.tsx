"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/layout/Header";
import { Activity, Check, X, AlertTriangle, XCircle, Info, PenLine, Pencil, RefreshCw, Rocket, ListChecks } from "lucide-react";
import LearningsPanel from "@/components/performance/LearningsPanel";
import AutopilotPanel from "@/components/performance/AutopilotPanel";
import { useSessionStore } from "@/store/useSessionStore";
import type { AdRecommendation } from "@/types/database";
import type { CampaignSummary, Window } from "@/lib/ads/performance";
import type { PerformancePageData } from "@/app/(dashboard)/performance/page";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

const SEVERITY: Record<AdRecommendation["severity"], { color: string; bg: string; icon: React.ReactNode; label: string }> = {
  critical: { color: "#d9363e", bg: "rgba(239,68,68,0.08)", icon: <XCircle size={14} />, label: "Urgent" },
  warning: { color: "#a8640c", bg: "rgba(245,158,11,0.08)", icon: <AlertTriangle size={14} />, label: "Needs attention" },
  info: { color: "#2c60d8", bg: "rgba(59,130,246,0.08)", icon: <Info size={14} />, label: "Opportunity" },
};

/** What clicking Approve will actually do — said plainly before anyone clicks. */
function approveLabel(rec: AdRecommendation): string {
  const params = (rec.params ?? {}) as { new_daily_budget?: number };
  switch (rec.action) {
    case "resume_campaign":
      return "Approve: switch it on";
    case "pause_ad":
      return rec.platform === "meta" ? "Approve: pause this ad" : "Approve";
    case "pause_campaign":
      return "Approve: pause campaign";
    case "change_budget":
      return params.new_daily_budget ? `Approve: set budget to ${money(params.new_daily_budget)}/day` : "Approve budget change";
    default:
      return "Mark as done";
  }
}

function money(n: number | null | undefined): string {
  if (n == null) return "—";
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
}

function cplOf(w: Window): number | null {
  return w.leads > 0 ? w.spend / w.leads : null;
}

function ctrOf(w: Window): string {
  return w.impressions > 0 ? `${((w.clicks / w.impressions) * 100).toFixed(2)}%` : "—";
}

function Delta({ now, before, lowerIsBetter = false }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now == null || before == null || before === 0) return null;
  const pct = ((now - before) / before) * 100;
  if (Math.abs(pct) < 1) return null;
  const good = lowerIsBetter ? pct < 0 : pct > 0;
  return <span className="block text-[10px] font-semibold" style={{ color: good ? "#0e9f6e" : "#d9363e" }}>{pct > 0 ? "+" : ""}{pct.toFixed(0)}%</span>;
}

function TargetCplEditor({ orgId, summary, onSaved }: { orgId: string; summary: CampaignSummary; onSaved: (value: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(summary.targetCpl ? String(summary.targetCpl) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    const target = value.trim() ? Number(value) : null;
    const res = await fetch("/api/ads/target-cpl", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, campaignId: summary.campaignId, targetCpl: target }) });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? "Couldn't save");
      return;
    }
    onSaved(data.targetCpl ?? null);
    setEditing(false);
  };

  if (!editing) {
    return (
      <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-xs hover:text-violet-300" style={{ color: summary.targetCpl ? "var(--text-secondary)" : "var(--text-muted)" }} title="The cost per lead this campaign is judged against">
        {summary.targetCpl ? money(summary.targetCpl) : "Set target"} <Pencil size={10} />
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <input autoFocus type="number" min={1} className="input text-xs py-1 w-20" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="₹" />
      <button onClick={save} disabled={saving} className="text-emerald-400" aria-label="Save target"><Check size={14} /></button>
      <button onClick={() => setEditing(false)} className="text-gray-400" aria-label="Cancel"><X size={14} /></button>
      {error && <span className="text-[10px] text-red-400">{error}</span>}
    </span>
  );
}

const VERDICT: Record<NonNullable<AdRecommendation["outcome_verdict"]>, { label: string; color: string }> = {
  improved: { label: "Helped", color: "#0e9f6e" },
  worse: { label: "Made it worse", color: "#d9363e" },
  no_change: { label: "No clear change", color: "#6b7280" },
  too_little_data: { label: "Too little data", color: "#6b7280" },
};

/**
 * Where a proposed campaign gets built. Meta proposals open the prompt builder with the brief in the URL,
 * and the builder marks the suggestion done. Google Search has its own builder, so it goes there instead.
 */
function buildLink(rec: AdRecommendation): { href: string; label: string } {
  const p = (rec.params ?? {}) as { prompt?: string; phase_key?: string | null; channel?: string };
  if (p.channel === "google_search" || rec.platform === "google") return { href: "/ad-campaign", label: "Open Google Search builder" };
  const q = new URLSearchParams({ prompt: p.prompt ?? rec.title, rec: rec.id });
  if (p.phase_key) q.set("phase", p.phase_key);
  return { href: `/campaigns?${q.toString()}`, label: "Build this campaign" };
}

function RecommendationCard({ rec, canDecide, onDecided }: { rec: AdRecommendation; canDecide: boolean; onDecided: (r: AdRecommendation) => void }) {
  const [busy, setBusy] = useState<"apply" | "dismiss" | null>(null);
  const [error, setError] = useState("");
  const s = SEVERITY[rec.severity];

  const decide = async (decision: "apply" | "dismiss") => {
    setBusy(decision);
    setError("");
    try {
      const res = await fetch(`/api/ads/recommendations/${rec.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setError(data.error ?? "Already decided");
        return;
      }
      if (decision === "dismiss") onDecided({ ...rec, status: "dismissed" });
      else if (data.status === "applied") onDecided({ ...rec, status: "applied", result: data.result ?? null });
      else onDecided({ ...rec, status: "failed", result: data.error ?? "Couldn't apply the change" });
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl p-4 space-y-2" style={{ background: s.bg, border: `1px solid ${s.color}33` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-2">
          <span className="shrink-0 mt-0.5" style={{ color: s.color }}>{s.icon}</span>
          <div>
            <p className="text-sm font-semibold text-white">{rec.title}</p>
            <p className="text-[11px]" style={muted}>
              {s.label} · {rec.platform === "meta" ? "Meta" : "Google Ads"}{rec.target_name ? ` · ${rec.target_name}` : ""} · {rec.source === "ai" ? "AI review" : "Automatic check"} · {rec.analysis_date}
            </p>
          </div>
        </div>
      </div>
      <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>{rec.detail}</p>
      {rec.action === "launch_campaign" && (() => {
        const p = (rec.params ?? {}) as { daily_budget?: number; duration_days?: number; target_cpl?: number | null; prompt?: string };
        return (
          <div className="text-[11px] space-y-1" style={muted}>
            <p>{money(p.daily_budget)}/day for {p.duration_days ?? "?"} days{p.target_cpl ? ` · judge it at ${money(p.target_cpl)} per qualified lead` : ""}</p>
            {p.prompt && <p className="italic">&ldquo;{p.prompt.slice(0, 220)}{p.prompt.length > 220 ? "…" : ""}&rdquo;</p>}
          </div>
        );
      })()}
      {error && <p className="text-xs text-red-400">{error}</p>}
      {canDecide && (
        <div className="flex gap-2 pt-1">
          {rec.action === "launch_campaign" ? (
            <Link href={buildLink(rec).href} className="btn-primary px-3 py-1.5 text-xs"><Rocket size={12} /> {buildLink(rec).label}</Link>
          ) : (
          <button onClick={() => decide("apply")} disabled={!!busy} className="btn-primary px-3 py-1.5 text-xs">
            {busy === "apply" ? <span className="spinner" /> : <><Check size={12} /> {approveLabel(rec)}</>}
          </button>
          )}
          <button onClick={() => decide("dismiss")} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-xs">
            {busy === "dismiss" ? <span className="spinner" /> : "Dismiss"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function PerformanceView(props: PerformancePageData) {
  const { orgId, latestReview, lastSyncedDate, setupError, learnings, autopilot, hasPlan, learningLoopReady } = props;
  const router = useRouter();
  const role = useSessionStore((s) => s.role);
  const canDecide = role === "owner" || role === "admin" || role === "manager" || role === "marketing";
  const canAdmin = role === "owner" || role === "admin";

  const [summaries, setSummaries] = useState(props.summaries);
  const [recs, setRecs] = useState(props.recommendations);
  // "Review now" refreshes the server data; take the new props when they arrive.
  const [seenProps, setSeenProps] = useState({ summaries: props.summaries, recommendations: props.recommendations });
  if (seenProps.summaries !== props.summaries || seenProps.recommendations !== props.recommendations) {
    setSeenProps({ summaries: props.summaries, recommendations: props.recommendations });
    setSummaries(props.summaries);
    setRecs(props.recommendations);
  }
  const [running, setRunning] = useState(false);
  const [runMessage, setRunMessage] = useState("");
  const [runError, setRunError] = useState("");
  const [planning, setPlanning] = useState(false);

  const planNext = async () => {
    if (!orgId) return;
    setPlanning(true);
    setRunMessage("");
    setRunError("");
    try {
      const res = await fetch("/api/ads/next-steps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't plan the next step");
      if (data.reason) setRunError(data.reason);
      else setRunMessage(data.created ? `${data.created} campaign${data.created === 1 ? "" : "s"} proposed below. ${data.summary ?? ""}` : data.summary || "Nothing new to launch yet.");
      router.refresh();
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Couldn't plan the next step");
    } finally {
      setPlanning(false);
    }
  };

  const pending = recs.filter((r) => r.status === "pending");
  const decided = recs.filter((r) => r.status !== "pending").slice(0, 15);
  const reviewSummary = Array.isArray(latestReview?.insights) ? (latestReview.insights[0] as { detail?: string } | undefined)?.detail : null;

  const totals = summaries.reduce(
    (t, s) => ({ spend: t.spend + s.last7.spend, leads: t.leads + s.last7.leads, qualified: t.qualified + s.appLeads.qualifiedLast7, prevSpend: t.prevSpend + s.prev7.spend, prevLeads: t.prevLeads + s.prev7.leads }),
    { spend: 0, leads: 0, qualified: 0, prevSpend: 0, prevLeads: 0 },
  );

  const runReview = async () => {
    if (!orgId) return;
    setRunning(true);
    setRunMessage("");
    setRunError("");
    try {
      const res = await fetch("/api/ads/performance/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Review failed");
      const parts = [
        data.campaigns ? `Reviewed ${data.campaigns} campaign${data.campaigns === 1 ? "" : "s"}` : "No launched campaigns to review",
        data.newRecommendations ? `${data.newRecommendations} new suggestion${data.newRecommendations === 1 ? "" : "s"}` : "no new suggestions",
        ...(data.outcomesChecked ? [`${data.outcomesChecked} earlier change${data.outcomesChecked === 1 ? "" : "s"} judged, ${data.learned} lesson${data.learned === 1 ? "" : "s"} recorded`] : []),
        ...(data.autopilotApplied ? [`autopilot made ${data.autopilotApplied} change${data.autopilotApplied === 1 ? "" : "s"}`] : []),
      ];
      setRunMessage(parts.join(" · "));
      if (data.syncErrors?.length) setRunError(`Some results couldn't be fetched: ${data.syncErrors.join("; ")}`);
      else if (data.aiError) setRunError(`AI review skipped: ${data.aiError}. The automatic checks still ran.`);
      router.refresh();
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Review failed");
    } finally {
      setRunning(false);
    }
  };

  if (!orgId) {
    return (
      <div>
        <Header title="Ad Performance" />
        <div className="p-4 sm:p-6 max-w-2xl mx-auto"><p style={muted}>Sign in and create a business first.</p></div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Ad Performance" />
      <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
        {setupError && (
          <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e" }}>
            Ad performance tracking isn&apos;t set up in the database yet ({setupError}). Apply migration 019_website_and_performance.sql.
          </p>
        )}

        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-bold text-white">Daily ad review</h2>
            <p className="text-sm" style={muted}>
              Every morning we pull results from Meta and Google Ads, compare the last 7 days with the 7 before, and suggest fixes. Nothing changes on your ads until you approve it.
              {lastSyncedDate && ` Results up to ${lastSyncedDate}.`}
            </p>
          </div>
          {canDecide && (
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={planNext}
                disabled={planning || !hasPlan}
                className="btn-secondary px-4 py-2.5 text-sm"
                title={hasPlan ? "Reads the plan, every campaign's results and the lessons, and proposes what to launch next" : "Create a marketing plan on the AI Insights page first"}
              >
                {planning ? <><span className="spinner" /> Planning…</> : <><ListChecks size={14} /> Plan next step</>}
              </button>
              <button onClick={runReview} disabled={running} className="btn-primary px-4 py-2.5 text-sm">
                {running ? <><span className="spinner" /> Reviewing…</> : <><RefreshCw size={14} /> Review now</>}
              </button>
            </div>
          )}
        </div>
        {runMessage && <p className="text-sm" style={{ color: "#0e9f6e" }}>{runMessage}</p>}
        {!hasPlan && learningLoopReady && (
          <p className="text-xs" style={muted}>
            No marketing plan yet. <Link href="/ai-insights" className="underline underline-offset-2">Create one on AI Insights</Link> so campaigns are built from a strategy and the planner can propose what to launch next.
          </p>
        )}
        {runError && <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>{runError}</p>}

        {summaries.length === 0 ? (
          <div className="rounded-2xl p-8 text-center space-y-3" style={{ ...card, borderStyle: "dashed" }}>
            <Rocket size={32} className="mx-auto opacity-40" style={muted} />
            <p className="text-sm font-bold text-white">No live ad campaigns yet</p>
            <p className="text-xs" style={muted}>Launch a Meta or Google campaign and its results show up here the next morning.</p>
            <Link href="/ad-campaign" className="btn-primary inline-flex px-4 py-2 text-xs">Run an ad campaign</Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: "Spend (7 days)", value: money(totals.spend), delta: <Delta now={totals.spend} before={totals.prevSpend} /> },
                { label: "Leads reported by ads", value: totals.leads.toLocaleString("en-IN"), delta: <Delta now={totals.leads} before={totals.prevLeads} /> },
                { label: "Cost per lead", value: money(totals.leads ? totals.spend / totals.leads : null), delta: <Delta now={totals.leads ? totals.spend / totals.leads : null} before={totals.prevLeads ? totals.prevSpend / totals.prevLeads : null} lowerIsBetter /> },
                { label: "Qualified leads received", value: totals.qualified.toLocaleString("en-IN"), delta: null },
              ].map((k) => (
                <div key={k.label} className="rounded-xl p-3" style={card}>
                  <p className="text-[11px] tracking-[0.01em]" style={muted}>{k.label}</p>
                  <p className="text-xl font-bold text-white mt-0.5">{k.value}</p>
                  {k.delta}
                </div>
              ))}
            </div>

            {reviewSummary && (
              <div className="rounded-2xl p-5" style={{ background: "rgba(104,92,232,0.08)", border: "1px solid rgba(104,92,232,0.2)" }}>
                <p className="text-xs font-bold tracking-[0.01em] mb-2 flex items-center gap-1.5" style={{ color: "#4c40c8" }}>
                  <PenLine size={12} /> Latest review · {latestReview?.period_start} to {latestReview?.period_end}
                </p>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>{reviewSummary}</p>
                {latestReview?.generated_by && <p className="text-[11px] mt-2" style={muted}>{latestReview.generated_by === "rules" ? "Automatic checks only (AI unavailable)" : `By ${latestReview.generated_by.replace(/^claude:/, "Claude · ").replace(/^groq:/, "backup AI model · ")}`}</p>}
              </div>
            )}
          </>
        )}

        <div className="space-y-3">
          <p className="text-sm font-bold text-white flex items-center gap-2">
            <Activity size={15} className="text-violet-400" /> Waiting for your decision {pending.length > 0 && <span className="badge badge-purple text-xs">{pending.length}</span>}
          </p>
          {pending.length === 0 ? (
            <p className="text-xs" style={muted}>Nothing to decide right now.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {pending.map((rec) => (
                <RecommendationCard key={rec.id} rec={rec} canDecide={canDecide} onDecided={(r) => setRecs((prev) => prev.map((p) => (p.id === r.id ? r : p)))} />
              ))}
            </div>
          )}
        </div>

        {summaries.length > 0 && (
          <div className="rounded-2xl p-4" style={card}>
            <p className="text-sm font-bold text-white mb-1">Campaigns: last 7 days vs the 7 before</p>
            <p className="text-xs mb-3" style={muted}>&ldquo;Qualified&rdquo; counts leads that passed your landing-page questions. Set a target cost per lead so the review knows what good looks like.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={muted}>
                    {["Campaign", "Spend", "Clicks", "CTR", "Leads", "Qualified", "Cost / lead", "Target", "Budget/day"].map((h, i) => (
                      <th key={h} className={`py-2 font-semibold ${i === 0 ? "text-left" : "text-right"}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((s) => {
                    const nowCpl = cplOf(s.last7);
                    const overTarget = s.targetCpl && nowCpl && nowCpl > s.targetCpl;
                    return (
                      <tr key={s.campaignId} style={{ borderTop: "1px solid var(--border)", color: "var(--text-secondary)" }}>
                        <td className="py-2 text-left">
                          <span className="text-white">{s.name}</span>
                          <span className="block text-[10px]" style={muted}>{s.platform === "meta" ? "Meta" : "Google Ads"} · {s.status}</span>
                        </td>
                        <td className="py-2 text-right tabular-nums">{money(s.last7.spend)}<Delta now={s.last7.spend} before={s.prev7.spend} /></td>
                        <td className="py-2 text-right tabular-nums">{s.last7.clicks.toLocaleString("en-IN")}<Delta now={s.last7.clicks} before={s.prev7.clicks} /></td>
                        <td className="py-2 text-right tabular-nums">{ctrOf(s.last7)}</td>
                        <td className="py-2 text-right tabular-nums">{s.last7.leads}<Delta now={s.last7.leads} before={s.prev7.leads} /></td>
                        <td className="py-2 text-right tabular-nums">{s.appLeads.qualifiedLast7}<span className="block text-[10px]" style={muted}>of {s.appLeads.last7} received</span></td>
                        <td className="py-2 text-right tabular-nums" style={{ color: overTarget ? "#d9363e" : undefined }}>{money(nowCpl)}<Delta now={nowCpl} before={cplOf(s.prev7)} lowerIsBetter /></td>
                        <td className="py-2 text-right">
                          {canDecide ? (
                            <TargetCplEditor orgId={orgId} summary={s} onSaved={(v) => setSummaries((prev) => prev.map((p) => (p.campaignId === s.campaignId ? { ...p, targetCpl: v } : p)))} />
                          ) : money(s.targetCpl)}
                        </td>
                        <td className="py-2 text-right tabular-nums">{money(s.dailyBudget)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {orgId && <LearningsPanel orgId={orgId} initial={learnings} canEdit={canDecide} ready={learningLoopReady} />}

        {decided.length > 0 && (
          <div className="rounded-2xl p-4" style={card}>
            <p className="text-sm font-bold text-white mb-3">Recent decisions</p>
            <div className="space-y-2">
              {decided.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-3 py-1.5" style={{ borderTop: "1px solid var(--border)" }}>
                  <div>
                    <p className="text-xs text-white">{r.title}</p>
                    {r.result && <p className="text-[11px]" style={{ color: r.status === "failed" ? "#d9363e" : "var(--text-muted)" }}>{r.result}</p>}
                    {r.outcome_verdict ? (
                      <p className="text-[11px] mt-0.5">
                        <span className="font-semibold" style={{ color: VERDICT[r.outcome_verdict].color }}>A week later: {VERDICT[r.outcome_verdict].label}.</span>{" "}
                        <span style={muted}>{(r.outcome as { summary?: string } | null)?.summary ?? ""}</span>
                      </p>
                    ) : r.status === "applied" && r.action !== "launch_campaign" ? (
                      <p className="text-[11px] mt-0.5" style={muted}>Its result is checked 7 days after it was applied.</p>
                    ) : null}
                  </div>
                  <span className={`badge text-[10px] shrink-0 ${r.status === "applied" ? "badge-green" : r.status === "failed" ? "" : "badge-purple"}`} style={r.status === "failed" ? { color: "#d9363e", border: "1px solid rgba(239,68,68,0.3)" } : undefined}>
                    {r.status === "applied" ? (r.decided_via === "autopilot" ? "Autopilot" : "Applied") : r.status === "failed" ? "Failed" : "Dismissed"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {orgId && <AutopilotPanel orgId={orgId} initial={autopilot} canEdit={canAdmin} ready={learningLoopReady} />}
      </div>
    </div>
  );
}
