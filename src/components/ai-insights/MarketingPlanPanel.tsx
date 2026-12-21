"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Map as MapIcon, RefreshCw, Rocket, AlertTriangle } from "lucide-react";
import { useSessionStore } from "@/store/useSessionStore";
import type { MarketingPlan, PlanChannel, PlanPhase, PhaseStatus } from "@/lib/ai/marketingPlan";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

const CHANNEL: Record<PlanChannel, string> = {
  meta_leads: "Meta ads for leads",
  meta_retargeting: "Meta retargeting",
  google_search: "Google Search ads",
  google_business_profile: "Google Business Profile",
  organic_social: "Organic social posts",
  landing_page: "Landing page",
  tracking_setup: "Tracking setup",
};

const STATUS: Record<PhaseStatus, { label: string; className: string }> = {
  planned: { label: "Planned", className: "badge" },
  running: { label: "Running", className: "badge badge-purple" },
  done: { label: "Done", className: "badge badge-green" },
  skipped: { label: "Skipped", className: "badge" },
};

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function phaseAction(phase: PlanPhase): { href: string; label: string } | null {
  if (phase.blocked_reason) return null;
  if (phase.channel === "meta_leads" || phase.channel === "meta_retargeting") {
    return { href: `/campaigns?${new URLSearchParams({ prompt: phase.campaign_prompt, phase: phase.key }).toString()}`, label: "Build this campaign" };
  }
  if (phase.channel === "google_search") return { href: "/ad-campaign", label: "Open Google Search builder" };
  if (phase.channel === "google_business_profile") return { href: "/business-profile", label: "Open Business Profile" };
  if (phase.channel === "landing_page") return { href: "/landing-pages", label: "Open landing pages" };
  if (phase.channel === "tracking_setup") return { href: "/website", label: "Check tracking" };
  if (phase.channel === "organic_social") return { href: "/content", label: "Open content" };
  return null;
}

export interface PlanData {
  plan: MarketingPlan;
  createdAt: string;
  generatedBy: string | null;
}

/** The staged strategy: what to run, in what order, and what "good" looks like. Each paid step opens the builder pre-filled. */
export default function MarketingPlanPanel({ orgId, initial, ready }: { orgId: string; initial: PlanData | null; ready: boolean }) {
  const router = useRouter();
  const role = useSessionStore((s) => s.role);
  const canEdit = role === "owner" || role === "admin" || role === "manager" || role === "marketing";
  const [data, setData] = useState(initial);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");

  const write = async () => {
    setWriting(true);
    setError("");
    try {
      const res = await fetch("/api/ai/marketing-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't write the plan");
      setData({ plan: json.plan, createdAt: new Date().toISOString(), generatedBy: json.generatedBy ?? null });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't write the plan");
    } finally {
      setWriting(false);
    }
  };

  const setStatus = async (key: string, status: PhaseStatus) => {
    if (!data) return;
    const previous = data;
    setData({ ...data, plan: { ...data.plan, phases: data.plan.phases.map((p) => (p.key === key ? { ...p, status } : p)) } });
    const res = await fetch("/api/ai/marketing-plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, phaseKey: key, status }) });
    if (!res.ok) {
      setData(previous);
      setError((await res.json().catch(() => ({}))).error ?? "Couldn't update the step");
    }
  };

  const plan = data?.plan;
  return (
    <div className="rounded-2xl p-5 space-y-4" style={card}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-lg font-bold text-white flex items-center gap-2"><MapIcon size={17} className="text-violet-400" /> Marketing plan</p>
          <p className="text-sm" style={muted}>
            {plan
              ? `Written ${data?.createdAt.slice(0, 10)} from your profile, website, every campaign's real results and the lessons on Ad Performance.`
              : "A step-by-step plan: which channel first, the budget, and the number that decides what comes next. Campaigns are then built from it."}
          </p>
        </div>
        {canEdit && ready && (
          <button onClick={write} disabled={writing} className={plan ? "btn-secondary px-4 py-2 text-sm" : "btn-primary px-4 py-2 text-sm"}>
            {writing ? <><span className="spinner" /> Writing…</> : plan ? <><RefreshCw size={13} /> Rewrite with latest results</> : "Write my plan"}
          </button>
        )}
      </div>

      {!ready && <p className="text-xs rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>The plan needs migration 023_learning_loop.sql. Run it in the Supabase SQL editor, then reload.</p>}
      {error && <p className="text-sm" style={{ color: "#d9363e" }}>{error}</p>}

      {plan && (
        <>
          <div className="rounded-xl p-4 space-y-2" style={{ background: "rgba(104,92,232,0.06)", border: "1px solid rgba(104,92,232,0.18)" }}>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>{plan.summary}</p>
            {plan.ideal_customer && <p className="text-xs" style={{ color: "var(--text-secondary)" }}><span className="font-semibold text-white">Who we&apos;re after:</span> {plan.ideal_customer}</p>}
            <p className="text-xs" style={muted}>
              Budget {money(plan.monthly_budget_inr)}/month{plan.target_cpl_inr ? ` · aim for ${money(plan.target_cpl_inr)} per qualified lead` : ""}
              {plan.kpis.length > 0 && ` · ${plan.kpis.map((k) => `${k.name}: ${k.target}`).join(" · ")}`}
            </p>
            {plan.adjustments.length > 0 && <p className="text-[11px]" style={muted}>Checked against your budget: {plan.adjustments.join(" ")}</p>}
          </div>

          <ol className="space-y-3">
            {plan.phases.map((phase, i) => {
              const action = phaseAction(phase);
              return (
                <li key={phase.key} className="rounded-xl p-4 space-y-2" style={{ border: "1px solid var(--border)", opacity: phase.status === "skipped" ? 0.6 : 1 }}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <p className="text-sm font-bold text-white">{i + 1}. {phase.name}</p>
                      <p className="text-[11px]" style={muted}>
                        {CHANNEL[phase.channel]}
                        {phase.daily_budget_inr > 0 ? ` · ${money(phase.daily_budget_inr)}/day for ${phase.duration_days} day${phase.duration_days === 1 ? "" : "s"}` : ` · ${phase.duration_days} day${phase.duration_days === 1 ? "" : "s"}`}
                        {phase.campaign_ids.length > 0 && ` · ${phase.campaign_ids.length} campaign${phase.campaign_ids.length === 1 ? "" : "s"} built`}
                      </p>
                    </div>
                    {canEdit ? (
                      <select className="input text-xs py-1 w-28" value={phase.status} onChange={(e) => setStatus(phase.key, e.target.value as PhaseStatus)} aria-label="Step status">
                        {(Object.keys(STATUS) as PhaseStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
                      </select>
                    ) : (
                      <span className={`${STATUS[phase.status].className} text-[10px]`}>{STATUS[phase.status].label}</span>
                    )}
                  </div>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{phase.goal} {phase.why}</p>
                  {phase.audience && <p className="text-xs" style={muted}><span className="font-semibold">Audience:</span> {phase.audience}</p>}
                  <div className="grid sm:grid-cols-3 gap-2 text-[11px]" style={muted}>
                    <p><span className="font-semibold text-white">Success:</span> {phase.success_metric}</p>
                    <p><span className="font-semibold text-white">If it works:</span> {phase.if_it_works}</p>
                    <p><span className="font-semibold text-white">If not:</span> {phase.if_it_fails}</p>
                  </div>
                  {phase.blocked_reason && <p className="text-xs flex items-center gap-1.5" style={{ color: "#a8640c" }}><AlertTriangle size={12} /> {phase.blocked_reason}</p>}
                  {canEdit && action && phase.status !== "done" && phase.status !== "skipped" && (
                    <Link href={action.href} className="btn-primary inline-flex px-3 py-1.5 text-xs"><Rocket size={12} /> {action.label}</Link>
                  )}
                </li>
              );
            })}
          </ol>
          {data?.generatedBy && <p className="text-[11px]" style={muted}>{data.generatedBy.startsWith("groq:") ? "Written by the backup AI model (Claude was unavailable)." : `Written by ${data.generatedBy.replace(/^claude:/, "Claude · ")}`}</p>}
        </>
      )}
    </div>
  );
}
