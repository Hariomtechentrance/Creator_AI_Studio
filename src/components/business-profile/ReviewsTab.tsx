"use client";

import { useState } from "react";
import { RefreshCw, PenLine, Send, SkipForward, Settings2, MessageSquare, CheckCircle2, AlertTriangle } from "lucide-react";
import type { GbpReviewRow, GbpSettings, GbpReviewStatus } from "@/types/database";
import type { TabProps } from "./BusinessProfileView";
import { card, muted, ErrorNote, OkNote, Loading, SectionTitle, Stars, api, useApi, explainGoogleError, timeAgo } from "./shared";

type Filter = "waiting" | "low" | "all" | "answered";

const STATUS_LABEL: Record<GbpReviewStatus, { text: string; color: string }> = {
  needs_reply: { text: "Needs reply", color: "#a8640c" },
  drafted: { text: "Draft ready", color: "#4c40c8" },
  replied: { text: "Replied", color: "#0e9f6e" },
  auto_replied: { text: "Auto-replied", color: "#0e9f6e" },
  skipped: { text: "No reply needed", color: "var(--text-muted)" },
  failed: { text: "Reply failed", color: "#d9363e" },
};

const isWaiting = (r: GbpReviewRow) => r.status === "needs_reply" || r.status === "drafted" || r.status === "failed";

function ReplySettings({ accountId, settings, onSaved }: { accountId: string; settings: GbpSettings; onSaved: (s: GbpSettings) => void }) {
  const [form, setForm] = useState({
    autoReplyEnabled: settings.auto_reply_enabled,
    autoReplyMinStars: Math.max(4, settings.auto_reply_min_stars),
    replyTone: settings.reply_tone,
    replySignature: settings.reply_signature ?? "",
    replyInstructions: settings.reply_instructions ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const { settings: saved } = await api<{ settings: GbpSettings }>("/api/gbp/settings", { method: "PUT", json: { accountId, ...form } });
      onSaved(saved);
      setMsg({ ok: true, text: "Saved. New drafts will use these settings." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl p-5 space-y-4" style={card}>
      <SectionTitle icon={<Settings2 size={15} />} title="How replies are written" sub="Your voice, plus what the AI is allowed to post on its own" />
      <div className="grid md:grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-xs font-semibold text-white">Tone</span>
          <input className="input w-full text-sm" value={form.replyTone} onChange={(e) => setForm({ ...form, replyTone: e.target.value })} placeholder="warm and professional" maxLength={120} />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-white">Sign-off (optional)</span>
          <input className="input w-full text-sm" value={form.replySignature} onChange={(e) => setForm({ ...form, replySignature: e.target.value })} placeholder="— Rahul, Owner" maxLength={120} />
        </label>
      </div>
      <label className="space-y-1 block">
        <span className="text-xs font-semibold text-white">What the AI should know (optional)</span>
        <textarea
          className="input w-full text-sm min-h-[70px]"
          value={form.replyInstructions}
          onChange={(e) => setForm({ ...form, replyInstructions: e.target.value })}
          placeholder="e.g. Invite unhappy customers to call the front desk. Mention our free trial week when it fits. Never promise refunds."
          maxLength={1500}
        />
      </label>
      <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={form.autoReplyEnabled} onChange={(e) => setForm({ ...form, autoReplyEnabled: e.target.checked })} />
          <span className="text-sm font-semibold text-white flex items-center gap-1.5"><MessageSquare size={14} /> Post replies automatically</span>
        </label>
        <div className="flex items-center gap-2 text-xs pl-6" style={{ color: "var(--text-secondary)" }}>
          for reviews rated
          <select className="input text-xs py-1" value={form.autoReplyMinStars} onChange={(e) => setForm({ ...form, autoReplyMinStars: Number(e.target.value) })} disabled={!form.autoReplyEnabled}>
            <option value={4}>4★ and 5★</option>
            <option value={5}>5★ only</option>
          </select>
        </div>
        <p className="text-xs pl-6" style={muted}>
          Checked every hour. Reviews of 3★ or lower always wait for you, and you get a notification for each one.
        </p>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={save} disabled={saving} className="btn-primary px-4 py-2 text-sm">{saving ? <><span className="spinner" /> Saving…</> : "Save reply settings"}</button>
        {msg && (msg.ok ? <OkNote text={msg.text} /> : <ErrorNote text={msg.text} />)}
      </div>
    </div>
  );
}

function ReviewCard({ review, accountId, canEdit, onChange }: { review: GbpReviewRow; accountId: string; canEdit: boolean; onChange: (r: GbpReviewRow) => void }) {
  const [text, setText] = useState(review.ai_draft ?? "");
  const [busy, setBusy] = useState<"post" | "rewrite" | "skip" | null>(null);
  const [error, setError] = useState("");
  const [draftSeen, setDraftSeen] = useState(review.ai_draft);
  // A rewrite (or sync) brought a new draft: show it, replacing the old text.
  if (review.ai_draft !== draftSeen) {
    setDraftSeen(review.ai_draft);
    setText(review.ai_draft ?? "");
  }

  const status = STATUS_LABEL[review.status];
  const waiting = isWaiting(review);
  const photos = Array.isArray(review.media_urls) ? (review.media_urls as string[]).slice(0, 4) : [];

  const act = async (action: "post" | "rewrite" | "skip") => {
    setBusy(action);
    setError("");
    try {
      if (action === "rewrite") {
        const { reviews } = await api<{ reviews: GbpReviewRow[] }>("/api/gbp/reviews/draft", { method: "POST", json: { accountId, reviewIds: [review.id] } });
        const updated = reviews.find((r) => r.id === review.id);
        if (updated) onChange(updated);
      } else {
        const { review: updated } = await api<{ review: GbpReviewRow }>("/api/gbp/reviews/reply", {
          method: "POST",
          json: { accountId, reviewId: review.id, comment: text, action: action === "skip" ? "skip" : "reply" },
        });
        onChange(updated);
      }
    } catch (err) {
      setError(explainGoogleError(err instanceof Error ? err.message : "Something went wrong"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ ...card, borderColor: review.star_rating > 0 && review.star_rating <= 3 && waiting ? "rgba(245,158,11,0.35)" : "var(--border)" }}>
      <div className="flex items-start gap-3">
        {review.reviewer_photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={review.reviewer_photo_url} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
        ) : (
          <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0" style={{ background: "rgba(104,92,232,0.2)", color: "#3a2fa8" }}>
            {(review.reviewer_name ?? "?").charAt(0).toUpperCase()}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-white">{review.reviewer_name ?? "A Google user"}</span>
            <Stars value={review.star_rating} />
            <span className="text-[11px]" style={muted}>{timeAgo(review.create_time)}</span>
            <span className="text-[11px] font-semibold ml-auto" style={{ color: status.color }}>{status.text}</span>
          </div>
          {review.comment ? (
            <p className="text-sm mt-1 whitespace-pre-line" style={{ color: "var(--text-secondary)" }}>{review.comment}</p>
          ) : (
            <p className="text-xs mt-1 italic" style={muted}>Rating only, no written review.</p>
          )}
          {photos.length > 0 && (
            <div className="flex gap-2 mt-2">
              {photos.map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={u} alt="Photo from the review" className="w-16 h-16 rounded-lg object-cover" referrerPolicy="no-referrer" />
              ))}
            </div>
          )}
        </div>
      </div>

      {review.reply_comment && !waiting && (
        <div className="rounded-xl px-3 py-2 ml-12" style={{ background: "rgba(52,168,83,0.08)" }}>
          <p className="text-[11px] font-semibold mb-0.5" style={{ color: "#0e9f6e" }}>
            Your reply{review.status === "auto_replied" ? " (sent automatically)" : ""} · {timeAgo(review.reply_update_time ?? review.replied_at)}
          </p>
          <p className="text-sm whitespace-pre-line" style={{ color: "var(--text-secondary)" }}>{review.reply_comment}</p>
        </div>
      )}

      {waiting && canEdit && (
        <div className="ml-12 space-y-2">
          {review.status === "failed" && review.reply_error && <ErrorNote text={`Last attempt failed: ${explainGoogleError(review.reply_error)}`} />}
          {review.star_rating > 0 && review.star_rating <= 3 && (
            <p className="text-xs flex items-center gap-1.5" style={{ color: "#a8640c" }}>
              <AlertTriangle size={12} /> Unhappy customer: read the draft carefully. Apologise, don&apos;t argue, and offer a way to sort it out offline.
            </p>
          )}
          <textarea
            className="input w-full text-sm min-h-[90px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={review.ai_draft ? "" : "Write your reply, or let AI draft one"}
            aria-label={`Reply to ${review.reviewer_name ?? "review"}`}
          />
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => act("post")} disabled={!!busy || !text.trim()} className="btn-primary px-3 py-1.5 text-xs">
              {busy === "post" ? <><span className="spinner" /> Posting…</> : <><Send size={12} /> Post reply</>}
            </button>
            <button onClick={() => act("rewrite")} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-xs">
              {busy === "rewrite" ? <><span className="spinner" /> Writing…</> : <><PenLine size={12} /> {review.ai_draft ? "Rewrite" : "Draft with AI"}</>}
            </button>
            <button onClick={() => act("skip")} disabled={!!busy} className="btn-secondary px-3 py-1.5 text-xs">
              <SkipForward size={12} /> No reply needed
            </button>
            {review.ai_draft && text === review.ai_draft && <span className="text-[11px] ml-auto" style={muted}>AI draft · edit before posting if you like</span>}
          </div>
          {error && <ErrorNote text={error} />}
        </div>
      )}
    </div>
  );
}

export default function ReviewsTab({ accountId, canEdit, canManage }: TabProps) {
  const { data, error, loading, mutate } = useApi<{ reviews: GbpReviewRow[]; settings: GbpSettings }>(`/api/gbp/reviews?accountId=${accountId}`);
  const [filter, setFilter] = useState<Filter>("waiting");
  const [syncing, setSyncing] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const sync = async () => {
    setSyncing(true);
    setNote(null);
    try {
      const res = await api<{ reviews: GbpReviewRow[]; synced: number; totalReviewCount: number; drafted: number; draftError?: string }>("/api/gbp/reviews/sync", { method: "POST", json: { accountId } });
      mutate((d) => ({ ...d, reviews: res.reviews, settings: { ...d.settings, last_reviews_sync_at: new Date().toISOString() } }));
      setNote(
        res.draftError
          ? { ok: false, text: `Reviews updated, but AI drafting failed: ${res.draftError}` }
          : { ok: true, text: `${res.synced} reviews loaded from Google${res.drafted ? `, ${res.drafted} new reply draft${res.drafted === 1 ? "" : "s"} written` : ""}.` },
      );
    } catch (err) {
      setNote({ ok: false, text: explainGoogleError(err instanceof Error ? err.message : "Sync failed") });
    } finally {
      setSyncing(false);
    }
  };

  const draftAll = async () => {
    setDrafting(true);
    setNote(null);
    try {
      const res = await api<{ drafted: number; reviews: GbpReviewRow[] }>("/api/gbp/reviews/draft", { method: "POST", json: { accountId } });
      mutate((d) => ({ ...d, reviews: res.reviews }));
      setNote({ ok: true, text: res.drafted ? `${res.drafted} draft${res.drafted === 1 ? "" : "s"} written.` : "Every waiting review already has a draft." });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "AI drafting failed" });
    } finally {
      setDrafting(false);
    }
  };

  const update = (r: GbpReviewRow) => mutate((d) => ({ ...d, reviews: d.reviews.map((x) => (x.id === r.id ? r : x)) }));

  if (loading && !data) return <Loading text="Loading reviews…" />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;

  const reviews = data.reviews;
  const counts = {
    waiting: reviews.filter(isWaiting).length,
    low: reviews.filter((r) => r.star_rating > 0 && r.star_rating <= 3).length,
    all: reviews.length,
    answered: reviews.filter((r) => r.status === "replied" || r.status === "auto_replied").length,
  };
  const shown = reviews.filter((r) =>
    filter === "waiting" ? isWaiting(r)
      : filter === "low" ? r.star_rating > 0 && r.star_rating <= 3
      : filter === "answered" ? r.status === "replied" || r.status === "auto_replied"
      : true,
  );
  const missingDrafts = reviews.filter((r) => r.status === "needs_reply" && !r.ai_draft).length;
  const rated = reviews.filter((r) => r.star_rating > 0);
  const avg = rated.length ? rated.reduce((s, r) => s + r.star_rating, 0) / rated.length : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl p-4 flex items-center gap-4 flex-wrap" style={card}>
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tabular-nums">{avg != null ? avg.toFixed(1) : "—"}</span>
            {avg != null && <Stars value={Math.round(avg)} size={14} />}
          </div>
          <p className="text-xs" style={muted}>
            {reviews.length} reviews · {data.settings.last_reviews_sync_at ? `synced ${timeAgo(data.settings.last_reviews_sync_at)}` : "not synced yet"}
            {data.settings.auto_reply_enabled && <> · <span style={{ color: "#0e9f6e" }}>auto-reply on for {data.settings.auto_reply_min_stars >= 5 ? "5★" : "4★+"}</span></>}
          </p>
        </div>
        <div className="flex gap-2 ml-auto flex-wrap">
          {canEdit && missingDrafts > 0 && (
            <button onClick={draftAll} disabled={drafting || syncing} className="btn-secondary px-3 py-1.5 text-xs">
              {drafting ? <><span className="spinner" /> Writing…</> : <><PenLine size={12} /> Draft {missingDrafts} repl{missingDrafts === 1 ? "y" : "ies"}</>}
            </button>
          )}
          {canEdit && (
            <button onClick={sync} disabled={syncing || drafting} className="btn-primary px-3 py-1.5 text-xs">
              {syncing ? <><span className="spinner" /> Syncing…</> : <><RefreshCw size={12} /> Sync from Google</>}
            </button>
          )}
          {canManage && (
            <button onClick={() => setShowSettings((v) => !v)} className="btn-secondary px-3 py-1.5 text-xs" aria-expanded={showSettings}>
              <Settings2 size={12} /> Reply settings
            </button>
          )}
        </div>
      </div>

      {note && (note.ok ? <OkNote text={note.text} /> : <ErrorNote text={note.text} />)}
      {showSettings && canManage && (
        <ReplySettings accountId={accountId} settings={data.settings} onSaved={(s) => mutate((d) => ({ ...d, settings: s }))} />
      )}

      <div className="flex gap-2 flex-wrap">
        {([
          ["waiting", "Waiting for reply"],
          ["low", "3★ and below"],
          ["answered", "Answered"],
          ["all", "All"],
        ] as Array<[Filter, string]>).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={{ background: filter === id ? "rgba(104,92,232,0.2)" : "rgba(23,23,28,0.04)", color: filter === id ? "#3a2fa8" : "var(--text-secondary)", border: `1px solid ${filter === id ? "rgba(104,92,232,0.4)" : "var(--border)"}` }}
          >
            {label} <span className="tabular-nums opacity-70">{counts[id]}</span>
          </button>
        ))}
      </div>

      {reviews.length === 0 ? (
        <div className="rounded-2xl p-8 text-center space-y-2" style={card}>
          <p className="text-sm text-white">No reviews loaded yet.</p>
          <p className="text-xs" style={muted}>{canEdit ? "Click “Sync from Google” to pull them in. Reply drafts are written straight away." : "Ask a teammate to sync reviews from Google."}</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl p-6 text-center" style={card}>
          <p className="text-sm flex items-center justify-center gap-1.5" style={{ color: "#0e9f6e" }}><CheckCircle2 size={15} /> Nothing here. You&apos;re all caught up.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <ReviewCard key={r.id} review={r} accountId={accountId} canEdit={canEdit} onChange={update} />
          ))}
        </div>
      )}
    </div>
  );
}
