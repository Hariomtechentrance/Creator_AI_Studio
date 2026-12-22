"use client";

import { useState } from "react";
import { Gauge, Check } from "lucide-react";
import type { AutopilotSettings } from "@/lib/ads/autopilot";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

function Toggle({ checked, onChange, disabled, label, hint }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint: string }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" className="mt-1 accent-violet-600" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm text-white">{label}</span>
        <span className="block text-xs" style={muted}>{hint}</span>
      </span>
    </label>
  );
}

/** Lets the daily review apply a few safe, rule-based changes by itself. Owners and admins only. */
export default function AutopilotPanel({ orgId, initial, canEdit, ready }: { orgId: string; initial: AutopilotSettings; canEdit: boolean; ready: boolean }) {
  const [settings, setSettings] = useState(initial);
  const [cap, setCap] = useState(initial.maxDailyBudgetInr ? String(initial.maxDailyBudgetInr) : "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const disabled = !canEdit || !ready;

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError("");
    const next = { ...settings, maxDailyBudgetInr: cap.trim() ? Number(cap) : null };
    try {
      const res = await fetch("/api/ads/autopilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, settings: next }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      setSettings(data.settings);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={card}>
      <div>
        <p className="text-sm font-bold text-white flex items-center gap-2"><Gauge size={15} className="text-violet-400" /> Autopilot {settings.enabled ? <span className="badge badge-green text-[10px]">On</span> : <span className="badge text-[10px]">Off</span>}</p>
        <p className="text-xs mt-0.5" style={muted}>
          Lets the morning review make a few safe changes without waiting for you. It only acts on the automatic checks, never on AI suggestions; at most 3 changes a day; never pauses, starts or creates a whole campaign. You&apos;re notified of every change, and each one is judged a week later like any other.
        </p>
      </div>
      {!ready && <p className="text-xs rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>Autopilot needs migration 023_learning_loop.sql.</p>}
      {!canEdit && ready && <p className="text-xs" style={muted}>Only owners and admins can change autopilot.</p>}

      <div className="space-y-3">
        <Toggle checked={settings.enabled} disabled={disabled} onChange={(v) => setSettings({ ...settings, enabled: v })} label="Allow autopilot" hint="Nothing below happens while this is off." />
        <div className="pl-6 space-y-3">
          <Toggle
            checked={settings.pauseLosingAds}
            disabled={disabled || !settings.enabled}
            onChange={(v) => setSettings({ ...settings, pauseLosingAds: v })}
            label="Pause Meta ads that spend with no leads"
            hint="Only when the ad spent at least ₹1,000 (or twice your usual cost per lead) in 7 days with 0 leads, and another ad in the campaign keeps running."
          />
          <Toggle
            checked={settings.budgetSteps}
            disabled={disabled || !settings.enabled}
            onChange={(v) => setSettings({ ...settings, budgetSteps: v })}
            label="Raise budgets on campaigns beating their target"
            hint="One 20% step at a time, at most every 3 days, only when leads cost 30% less than the target and the full budget is being used."
          />
          <label className="block">
            <span className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>Never raise any campaign above (₹ per day)</span>
            <input type="number" min={100} className="input text-sm w-40" value={cap} disabled={disabled || !settings.enabled || !settings.budgetSteps} onChange={(e) => setCap(e.target.value)} placeholder="e.g. 1000" />
          </label>
        </div>
      </div>

      {error && <p className="text-xs" style={{ color: "#d9363e" }}>{error}</p>}
      {canEdit && ready && (
        <button onClick={save} disabled={saving} className="btn-primary px-4 py-2 text-xs">
          {saving ? <span className="spinner" /> : saved ? <><Check size={12} /> Saved</> : "Save autopilot settings"}
        </button>
      )}
    </div>
  );
}
