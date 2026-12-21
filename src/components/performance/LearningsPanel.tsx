"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, RefreshCw, X, Plus } from "lucide-react";
import type { BrandLearning, LearningTopic } from "@/types/database";

const card = { background: "var(--bg-card)", border: "1px solid var(--border)" } as const;
const muted = { color: "var(--text-muted)" } as const;

const TOPICS: Array<{ value: LearningTopic; label: string }> = [
  { value: "audience", label: "Audience" },
  { value: "creative", label: "Ad creative" },
  { value: "offer", label: "Offer" },
  { value: "budget", label: "Budget" },
  { value: "channel", label: "Channel" },
  { value: "landing_page", label: "Landing page" },
  { value: "tracking", label: "Tracking" },
  { value: "timing", label: "Timing" },
  { value: "other", label: "Other" },
];
const topicLabel = (t: LearningTopic) => TOPICS.find((x) => x.value === t)?.label ?? t;

const SOURCE: Record<BrandLearning["source"], string> = {
  outcome: "From a change's result",
  campaign_result: "From campaign results",
  person: "Added by your team",
};

/** The business's marketing memory: what past campaigns and changes taught. Every AI step reads it. */
export default function LearningsPanel({ orgId, initial, canEdit, ready }: { orgId: string; initial: BrandLearning[]; canEdit: boolean; ready: boolean }) {
  const router = useRouter();
  const [learnings, setLearnings] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setLearnings(initial);
  }
  const [busy, setBusy] = useState<"refresh" | "add" | string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [topic, setTopic] = useState<LearningTopic>("audience");
  const [statement, setStatement] = useState("");

  const call = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/ads/learnings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId, ...payload }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Something went wrong");
    return data;
  };

  const refresh = async () => {
    setBusy("refresh");
    setMessage("");
    setError("");
    try {
      const data = await call({ action: "refresh" });
      setMessage(data.added || data.retired ? `${data.added} new lesson${data.added === 1 ? "" : "s"}${data.retired ? `, ${data.retired} retired` : ""}.` : "Nothing new to learn from the results yet.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update lessons");
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    setBusy("add");
    setError("");
    try {
      const data = await call({ action: "add", topic, statement: statement.trim() });
      setLearnings((prev) => [data.learning, ...prev]);
      setStatement("");
      setAdding(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the lesson");
    } finally {
      setBusy(null);
    }
  };

  const retire = async (id: string) => {
    setBusy(id);
    setError("");
    try {
      await call({ action: "retire", id });
      setLearnings((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove the lesson");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={card}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-bold text-white flex items-center gap-2"><BookOpen size={15} className="text-violet-400" /> What your campaigns have taught</p>
          <p className="text-xs mt-0.5" style={muted}>The daily review, the campaign builder and the planner read these before every decision. Remove one that&apos;s wrong; add what the numbers can&apos;t show.</p>
        </div>
        {canEdit && ready && (
          <div className="flex gap-2">
            <button onClick={() => setAdding((a) => !a)} className="btn-secondary px-3 py-1.5 text-xs"><Plus size={12} /> Add your own</button>
            <button onClick={refresh} disabled={busy === "refresh"} className="btn-secondary px-3 py-1.5 text-xs">
              {busy === "refresh" ? <><span className="spinner" /> Reading results…</> : <><RefreshCw size={12} /> Learn from results</>}
            </button>
          </div>
        )}
      </div>

      {!ready && (
        <p className="text-xs rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>
          Lessons need migration 023_learning_loop.sql. Run it in the Supabase SQL editor, then reload.
        </p>
      )}
      {message && <p className="text-xs" style={{ color: "#0e9f6e" }}>{message}</p>}
      {error && <p className="text-xs" style={{ color: "#d9363e" }}>{error}</p>}

      {adding && (
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
          <div className="flex gap-2 flex-wrap">
            <select className="input text-xs py-1.5 w-40" value={topic} onChange={(e) => setTopic(e.target.value as LearningTopic)}>
              {TOPICS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <p className="text-[11px] self-center" style={muted}>e.g. &ldquo;Leads from Tier-3 towns never answer the phone; target metros only.&rdquo;</p>
          </div>
          <textarea className="input w-full text-sm resize-none" rows={2} maxLength={400} value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="What did you learn?" />
          <div className="flex gap-2">
            <button onClick={add} disabled={busy === "add" || statement.trim().length < 10} className="btn-primary px-3 py-1.5 text-xs">{busy === "add" ? <span className="spinner" /> : "Save lesson"}</button>
            <button onClick={() => setAdding(false)} className="btn-secondary px-3 py-1.5 text-xs">Cancel</button>
          </div>
        </div>
      )}

      {ready && learnings.length === 0 ? (
        <p className="text-xs" style={muted}>No lessons yet. They appear as changes are judged a week after they&apos;re applied, or when you click &ldquo;Learn from results&rdquo;.</p>
      ) : (
        <ul className="space-y-2">
          {learnings.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 py-2" style={{ borderTop: "1px solid var(--border)" }}>
              <div className="min-w-0">
                <p className="text-sm" style={{ color: "var(--text-secondary)" }}>{l.statement}</p>
                <p className="text-[11px] mt-0.5" style={muted}>
                  {topicLabel(l.topic)} · {SOURCE[l.source]} · {l.confidence} confidence · {l.created_at.slice(0, 10)}
                </p>
              </div>
              {canEdit && (
                <button onClick={() => retire(l.id)} disabled={busy === l.id} className="shrink-0 p-1 rounded hover:bg-red-500/10" style={muted} aria-label="Remove this lesson" title="Remove this lesson">
                  {busy === l.id ? <span className="spinner" /> : <X size={14} />}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
