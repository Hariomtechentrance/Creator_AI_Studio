"use client";

import { useRef, useState } from "react";
import { ImagePlus, PenLine, Send, CalendarClock, Save, Trash2, ExternalLink, X, Zap, RotateCcw } from "lucide-react";
import type { GbpPost, GbpPostTopic, GbpCtaType } from "@/types/database";
import type { GbpPostDraft } from "@/lib/ai/gbpAgent";
import type { TabProps } from "./BusinessProfileView";
import { card, muted, ErrorNote, OkNote, Loading, SectionTitle, api, useApi, uploadMedia, explainGoogleError, timeAgo, CATEGORY_LABELS } from "./shared";

const MAX_PHOTOS = 4;
const SUMMARY_MAX = 1500;
const CTA_LABEL: Record<GbpCtaType, string> = { BOOK: "Book", ORDER: "Order online", SHOP: "Buy", LEARN_MORE: "Learn more", SIGN_UP: "Sign up", CALL: "Call now" };
const GALLERY_CATEGORIES = ["PRODUCT", "AT_WORK", "INTERIOR", "EXTERIOR", "TEAMS", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "ADDITIONAL"];
const POST_STATUS: Record<GbpPost["status"], { text: string; color: string }> = {
  draft: { text: "Draft", color: "var(--text-muted)" },
  scheduled: { text: "Scheduled", color: "#2c60d8" },
  publishing: { text: "Publishing…", color: "#4c40c8" },
  published: { text: "Live on Google", color: "#0e9f6e" },
  failed: { text: "Failed", color: "#d9363e" },
};

interface Form {
  topicType: GbpPostTopic;
  notes: string;
  summary: string;
  headline: string;
  ctaType: GbpCtaType | "";
  ctaUrl: string;
  eventTitle: string;
  startDate: string;
  endDate: string;
  couponCode: string;
  terms: string;
  redeemUrl: string;
  addToGallery: boolean;
  galleryCategory: string;
  scheduleAt: string;
}

const EMPTY: Form = {
  topicType: "STANDARD", notes: "", summary: "", headline: "", ctaType: "", ctaUrl: "",
  eventTitle: "", startDate: "", endDate: "", couponCode: "", terms: "", redeemUrl: "",
  addToGallery: true, galleryCategory: "PRODUCT", scheduleAt: "",
};

function PostPreview({ photo, form, accountName }: { photo: string | null; form: Form; accountName: string }) {
  return (
    <div className="rounded-xl overflow-hidden" style={{ background: "#fff", color: "#202124", maxWidth: 360 }}>
      <div className="px-3 py-2 flex items-center gap-2">
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: "#e8f0fe", color: "#1a73e8" }}>{accountName.charAt(0)}</div>
        <div>
          <p className="text-xs font-semibold leading-tight">{accountName}</p>
          <p className="text-[10px]" style={{ color: "#5f6368" }}>Just now · From the owner</p>
        </div>
      </div>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="Post photo" className="w-full aspect-[4/3] object-cover" />
      )}
      <div className="px-3 py-2 space-y-1.5">
        {form.topicType !== "STANDARD" && form.eventTitle && <p className="text-sm font-semibold">{form.eventTitle}</p>}
        {form.topicType !== "STANDARD" && form.startDate && (
          <p className="text-[11px]" style={{ color: "#5f6368" }}>{form.startDate}{form.endDate ? ` – ${form.endDate}` : ""}</p>
        )}
        <p className="text-xs whitespace-pre-line line-clamp-6">{form.summary || <span style={{ color: "#9aa0a6" }}>Your post text appears here.</span>}</p>
        {form.topicType === "OFFER" && form.couponCode && <p className="text-[11px] font-mono rounded px-2 py-1 inline-block" style={{ background: "#f1f3f4" }}>Code: {form.couponCode}</p>}
        {form.ctaType && form.topicType !== "OFFER" && <p className="text-xs font-semibold pt-1" style={{ color: "#1a73e8" }}>{CTA_LABEL[form.ctaType]}</p>}
      </div>
    </div>
  );
}

function History({ accountId, posts, canEdit, onChange, onRemove }: { accountId: string; posts: GbpPost[]; canEdit: boolean; onChange: (p: GbpPost) => void; onRemove: (id: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const publish = async (post: GbpPost) => {
    setBusy(post.id);
    setError("");
    try {
      const res = await api<{ post: GbpPost }>("/api/gbp/posts/publish", { method: "POST", json: { accountId, postId: post.id } });
      onChange(res.post);
    } catch (err) {
      setError(explainGoogleError(err instanceof Error ? err.message : "Publishing failed"));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (post: GbpPost) => {
    if (!confirm("Delete this post?")) return;
    setBusy(post.id);
    setError("");
    try {
      await api(`/api/gbp/posts?accountId=${accountId}&id=${post.id}`, { method: "DELETE" });
      onRemove(post.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete");
    } finally {
      setBusy(null);
    }
  };

  if (posts.length === 0) return <p className="text-xs" style={muted}>No posts yet. Your first one is a photo away.</p>;
  return (
    <div className="space-y-2">
      {error && <ErrorNote text={error} />}
      {posts.map((p) => {
        const s = POST_STATUS[p.status];
        return (
          <div key={p.id} className="flex gap-3 rounded-xl p-3" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
            {p.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photo_url} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
            ) : (
              <div className="w-16 h-16 rounded-lg shrink-0" style={{ background: "rgba(23,23,28,0.04)" }} />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                <span className="font-semibold" style={{ color: s.color }}>{s.text}</span>
                {p.topic_type !== "STANDARD" && <span className="badge badge-purple">{p.topic_type === "OFFER" ? "Offer" : "Event"}</span>}
                {p.ai_written && <span style={muted}>AI-written</span>}
                <span style={muted}>
                  {p.status === "published" ? timeAgo(p.published_at) : p.status === "scheduled" && p.scheduled_for ? `for ${new Date(p.scheduled_for).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : timeAgo(p.created_at)}
                </span>
              </div>
              <p className="text-xs mt-1 line-clamp-2" style={{ color: "var(--text-secondary)" }}>{p.summary}</p>
              {p.error && <p className="text-[11px] mt-1" style={{ color: p.status === "failed" ? "#d9363e" : "#a8640c" }}>{explainGoogleError(p.error)}</p>}
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              {p.search_url && <a href={p.search_url} target="_blank" rel="noreferrer" className="btn-secondary px-2 py-1 text-[11px]"><ExternalLink size={11} /> View</a>}
              {canEdit && (p.status === "draft" || p.status === "failed" || p.status === "scheduled") && (
                <>
                  <button onClick={() => publish(p)} disabled={busy === p.id} className="btn-primary px-2 py-1 text-[11px]">
                    {busy === p.id ? <span className="spinner" /> : p.status === "failed" ? <><RotateCcw size={11} /> Retry</> : <><Send size={11} /> Publish</>}
                  </button>
                  <button onClick={() => remove(p)} disabled={busy === p.id} className="btn-secondary px-2 py-1 text-[11px]" aria-label="Delete post"><Trash2 size={11} /></button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function PostsTab({ orgId, accountId, accountName, canEdit }: TabProps) {
  const { data, error: loadError, loading, mutate } = useApi<{ posts: GbpPost[] }>(`/api/gbp/posts?accountId=${accountId}`);
  const [form, setForm] = useState<Form>(EMPTY);
  const [photos, setPhotos] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const [branded, setBranded] = useState<{ url: string; source: string; headline: string } | null>(null);
  const [useBranded, setUseBranded] = useState(true);
  const [aiDraft, setAiDraft] = useState<GbpPostDraft | null>(null);
  const [aiEdited, setAiEdited] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "compose" | "brand" | "draft" | "schedule" | "publish" | "auto">(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const source = photos[selected] ?? null;
  const brandedFresh = branded && branded.source === source && branded.headline === form.headline.trim();
  const postPhoto = useBranded && brandedFresh ? branded!.url : source;
  const isDated = form.topicType !== "STANDARD";

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (list.length === 0) {
      setError("Posts use photos. Add videos in the Photos & videos tab.");
      return;
    }
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setError(`Up to ${MAX_PHOTOS} photos per post.`);
      return;
    }
    setError("");
    const added: string[] = [];
    try {
      for (const [i, file] of list.slice(0, room).entries()) {
        setUploading(`Uploading ${i + 1} of ${Math.min(room, list.length)}…`);
        added.push((await uploadMedia(orgId, file)).url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(null);
      if (added.length) setPhotos((p) => [...p, ...added]);
    }
  };

  const removePhoto = (i: number) => {
    setPhotos((p) => p.filter((_, j) => j !== i));
    setSelected((s) => (s === i ? 0 : s > i ? s - 1 : s));
  };

  const compose = async (): Promise<GbpPostDraft | null> => {
    const res = await api<{ draft: GbpPostDraft; sawPhotos: boolean }>("/api/gbp/posts/compose", {
      method: "POST",
      json: {
        accountId,
        notes: form.notes,
        imageUrls: photos,
        topicType: form.topicType,
        offer: form.topicType === "OFFER" ? { title: form.eventTitle, couponCode: form.couponCode, terms: form.terms } : null,
      },
    });
    const d = res.draft;
    setAiDraft(d);
    setAiEdited(false);
    setForm((f) => ({
      ...f,
      summary: d.summary,
      headline: d.headline,
      ctaType: f.topicType === "OFFER" ? "" : d.ctaType ?? f.ctaType,
      galleryCategory: GALLERY_CATEGORIES.includes(d.photoCategory) ? d.photoCategory : f.galleryCategory,
    }));
    if (!res.sawPhotos && photos.length > 0) setDone("Written from your notes. The AI fallback couldn't look at the photos, so check the text matches them.");
    return d;
  };

  const makeBranded = async (headline: string, from: string) => {
    const res = await api<{ url: string }>("/api/gbp/posts/branded-image", { method: "POST", json: { accountId, sourceUrl: from, headline } });
    setBranded({ url: res.url, source: from, headline: headline.trim() });
    return res.url;
  };

  const run = async (kind: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    setDone("");
    try {
      await fn();
    } catch (err) {
      setError(explainGoogleError(err instanceof Error ? err.message : "Something went wrong"));
    } finally {
      setBusy(null);
    }
  };

  const validate = (f: Form, mode: "draft" | "schedule" | "publish"): string | null => {
    if (!f.summary.trim()) return "Write the post text first (or let AI write it).";
    if (f.summary.length > SUMMARY_MAX) return `Post text is too long (${SUMMARY_MAX} characters max).`;
    if (isDated && (!f.eventTitle.trim() || !f.startDate || !f.endDate)) return `${f.topicType === "OFFER" ? "Offers" : "Events"} need a title and start/end dates.`;
    if (isDated && f.endDate < f.startDate) return "The end date is before the start date.";
    if (f.ctaType && f.ctaType !== "CALL" && f.topicType !== "OFFER" && !/^https?:\/\/\S+\.\S+/.test(f.ctaUrl.trim())) return "The button needs a link starting with https://";
    if (mode === "schedule" && !(Date.parse(f.scheduleAt) > Date.now())) return "Pick a date and time in the future.";
    return null;
  };

  const save = async (mode: "draft" | "schedule" | "publish", f: Form, photo: string | null, aiWritten: boolean) => {
    const problem = validate(f, mode);
    if (problem) throw new Error(problem);
    const res = await fetch("/api/gbp/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId,
        mode,
        topicType: f.topicType,
        summary: f.summary.trim(),
        ctaType: f.topicType === "OFFER" ? null : f.ctaType || null,
        ctaUrl: f.ctaUrl.trim() || null,
        photoUrl: photo,
        // The original of the post photo first: that's the one that goes into the gallery.
        sourceMediaUrls: source ? [source, ...photos.filter((u) => u !== source)] : photos,
        offer: f.topicType === "OFFER" ? { couponCode: f.couponCode, redeemOnlineUrl: f.redeemUrl, termsConditions: f.terms } : null,
        event: isDated ? { title: f.eventTitle, startDate: f.startDate, endDate: f.endDate } : null,
        addToGallery: f.addToGallery,
        galleryCategory: f.galleryCategory,
        scheduledFor: mode === "schedule" ? new Date(f.scheduleAt).toISOString() : null,
        aiWritten,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { post?: GbpPost; error?: string };
    if (body.post) mutate((d) => ({ posts: [body.post!, ...d.posts.filter((p) => p.id !== body.post!.id)] }));
    if (!res.ok) throw new Error(body.error ?? "Couldn't save the post");

    // The post shows one photo; the rest go straight into the gallery.
    let extraNote = "";
    if (mode === "publish" && f.addToGallery) {
      const extras = photos.filter((u) => u !== source);
      let added = 0;
      for (const url of extras) {
        try {
          await api("/api/gbp/media", { method: "POST", json: { accountId, sourceUrl: url, format: "PHOTO", category: f.galleryCategory, description: aiDraft?.photoDescription } });
          added += 1;
        } catch {
          // Shown in the Photos & videos tab as failed.
        }
      }
      if (extras.length) extraNote = ` ${added} of ${extras.length} other photo${extras.length === 1 ? "" : "s"} added to your gallery.`;
    }
    setDone(
      mode === "publish" ? `Published to your Google profile.${body.post?.error ? ` Note: ${body.post.error}` : ""}${extraNote}`
        : mode === "schedule" ? `Scheduled for ${new Date(f.scheduleAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.`
        : "Saved as a draft.",
    );
    setForm({ ...EMPTY, topicType: f.topicType, galleryCategory: f.galleryCategory, addToGallery: f.addToGallery });
    setPhotos([]);
    setSelected(0);
    setBranded(null);
    setAiDraft(null);
  };

  // One click: the agent looks at the photos, writes the post, brands the photo and publishes it.
  const autoPublish = () =>
    run("auto", async () => {
      const d = await compose();
      if (!d) return;
      const f: Form = { ...form, summary: d.summary, headline: d.headline, ctaType: form.topicType === "OFFER" ? "" : d.ctaType ?? form.ctaType, galleryCategory: GALLERY_CATEGORIES.includes(d.photoCategory) ? d.photoCategory : form.galleryCategory };
      // A button with no link can't be published unattended; fall back to no button.
      if (f.ctaType && f.ctaType !== "CALL" && !/^https?:\/\//.test(f.ctaUrl.trim())) f.ctaType = "";
      let photo = source;
      if (source && useBranded) {
        try {
          photo = await makeBranded(d.headline, source);
        } catch {
          photo = source;
        }
      }
      await save("publish", f, photo, true);
    });

  const aiWritten = !!aiDraft && (!aiEdited || form.summary === aiDraft.summary);

  return (
    <div className="space-y-5">
      {canEdit && (
        <div className="rounded-2xl p-5 space-y-4" style={card}>
          <SectionTitle icon={<ImagePlus size={15} />} title="New post" sub="Upload photos of your product or service. The agent writes the post and adds your branding, then you publish it or let it go live in one click." />

          <div className="flex gap-2">
            {([["STANDARD", "Update"], ["OFFER", "Offer"], ["EVENT", "Event"]] as Array<[GbpPostTopic, string]>).map(([id, label]) => (
              <button
                key={id}
                onClick={() => set("topicType", id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: form.topicType === id ? "rgba(104,92,232,0.2)" : "rgba(23,23,28,0.04)", color: form.topicType === id ? "#3a2fa8" : "var(--text-secondary)", border: `1px solid ${form.topicType === id ? "rgba(104,92,232,0.4)" : "var(--border)"}` }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Photos */}
          <div
            className="rounded-xl p-3"
            style={{ border: "1px dashed var(--border)", background: "rgba(23,23,28,0.02)" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!uploading) addFiles(e.dataTransfer.files);
            }}
          >
            <div className="flex gap-2 flex-wrap items-center">
              {photos.map((u, i) => (
                <div key={u} className="relative">
                  <button onClick={() => setSelected(i)} className="block rounded-lg overflow-hidden" style={{ outline: i === selected ? "2px solid #4c40c8" : "none", outlineOffset: 2 }} aria-label={`Use photo ${i + 1} on the post`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="" className="w-20 h-20 object-cover" />
                  </button>
                  <button onClick={() => removePhoto(i)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: "#17171c", color: "#fff" }} aria-label="Remove photo"><X size={11} /></button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button onClick={() => fileRef.current?.click()} disabled={!!uploading} className="w-20 h-20 rounded-lg flex flex-col items-center justify-center gap-1 text-[11px]" style={{ background: "rgba(23,23,28,0.04)", color: "var(--text-secondary)" }}>
                  {uploading ? <span className="spinner" /> : <ImagePlus size={18} />}
                  {uploading ? "" : "Add photo"}
                </button>
              )}
              <div className="text-xs" style={muted}>
                {uploading ?? (photos.length ? `The highlighted photo goes on the post${photos.length > 1 ? "; the others go to your gallery" : ""}.` : `Drop up to ${MAX_PHOTOS} photos here, or click Add photo.`)}
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-white">What&apos;s it about? <span className="font-normal" style={muted}>(optional: price, what&apos;s new, who it&apos;s for)</span></span>
            <textarea className="input w-full text-sm min-h-[60px]" value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="e.g. New 6-week strength programme for beginners, starts Monday, ₹2,999" maxLength={1500} />
          </label>

          {isDated && (
            <div className="grid md:grid-cols-3 gap-3">
              <label className="space-y-1 md:col-span-3">
                <span className="text-xs font-semibold text-white">{form.topicType === "OFFER" ? "Offer title" : "Event title"}</span>
                <input className="input w-full text-sm" value={form.eventTitle} onChange={(e) => set("eventTitle", e.target.value)} maxLength={58} placeholder={form.topicType === "OFFER" ? "20% off all memberships" : "Free open day"} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-white">Starts</span>
                <input type="date" className="input w-full text-sm" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-white">Ends</span>
                <input type="date" className="input w-full text-sm" value={form.endDate} min={form.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} />
              </label>
              {form.topicType === "OFFER" && (
                <>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold text-white">Coupon code (optional)</span>
                    <input className="input w-full text-sm" value={form.couponCode} onChange={(e) => set("couponCode", e.target.value)} maxLength={58} />
                  </label>
                  <label className="space-y-1 md:col-span-2">
                    <span className="text-xs font-semibold text-white">Terms (optional)</span>
                    <input className="input w-full text-sm" value={form.terms} onChange={(e) => set("terms", e.target.value)} placeholder="Valid for new members only" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold text-white">Redeem online link (optional)</span>
                    <input className="input w-full text-sm" value={form.redeemUrl} onChange={(e) => set("redeemUrl", e.target.value)} placeholder="https://" />
                  </label>
                </>
              )}
            </div>
          )}

          <div className="flex gap-2 flex-wrap">
            <button onClick={() => run("compose", async () => { await compose(); })} disabled={!!busy || !!uploading || (photos.length === 0 && form.notes.trim().length < 5)} className="btn-primary px-4 py-2 text-sm">
              {busy === "compose" ? <><span className="spinner" /> Looking at your photos…</> : <><PenLine size={14} /> Write with AI</>}
            </button>
            <button onClick={autoPublish} disabled={!!busy || !!uploading || photos.length === 0 || (isDated && (!form.eventTitle.trim() || !form.startDate || !form.endDate))} className="btn-secondary px-4 py-2 text-sm" title="Write, brand and publish without reviewing">
              {busy === "auto" ? <><span className="spinner" /> Creating & publishing…</> : <><Zap size={14} /> Create & publish now</>}
            </button>
          </div>

          {/* Editor + preview */}
          {(form.summary || aiDraft) && (
            <div className="grid md:grid-cols-[1fr_auto] gap-5 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-white flex justify-between">
                    Post text <span className="font-normal tabular-nums" style={{ color: form.summary.length > SUMMARY_MAX ? "#d9363e" : "var(--text-muted)" }}>{form.summary.length}/{SUMMARY_MAX}</span>
                  </span>
                  <textarea className="input w-full text-sm min-h-[140px]" value={form.summary} onChange={(e) => { set("summary", e.target.value); setAiEdited(true); }} />
                  <span className="text-[11px]" style={muted}>Google removes posts with phone numbers or links in the text. Use the button below instead.</span>
                </label>

                {source && (
                  <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
                        <input type="radio" checked={!useBranded} onChange={() => setUseBranded(false)} /> Original photo
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
                        <input type="radio" checked={useBranded} onChange={() => setUseBranded(true)} /> Branded (headline + your colour)
                      </label>
                    </div>
                    {useBranded && (
                      <div className="flex gap-2 items-center">
                        <input className="input flex-1 text-sm" value={form.headline} onChange={(e) => set("headline", e.target.value.slice(0, 40))} placeholder="Short headline on the image" aria-label="Image headline" />
                        <button onClick={() => run("brand", async () => { await makeBranded(form.headline, source); })} disabled={!!busy} className="btn-secondary px-3 py-2 text-xs">
                          {busy === "brand" ? <span className="spinner" /> : <><PenLine size={12} /> {branded ? "Update image" : "Make image"}</>}
                        </button>
                      </div>
                    )}
                    {useBranded && !brandedFresh && <p className="text-[11px]" style={muted}>{branded ? "Headline or photo changed. Update the image to see it." : "Click Make image to see the branded version. Your product photo itself isn't changed."}</p>}
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-3">
                  {form.topicType !== "OFFER" && (
                    <>
                      <label className="space-y-1">
                        <span className="text-xs font-semibold text-white">Button</span>
                        <select className="input w-full text-sm" value={form.ctaType} onChange={(e) => set("ctaType", e.target.value as GbpCtaType | "")}>
                          <option value="">No button</option>
                          {(Object.keys(CTA_LABEL) as GbpCtaType[]).map((c) => <option key={c} value={c}>{CTA_LABEL[c]}</option>)}
                        </select>
                      </label>
                      {form.ctaType && form.ctaType !== "CALL" ? (
                        <label className="space-y-1">
                          <span className="text-xs font-semibold text-white">Button link</span>
                          <input className="input w-full text-sm" value={form.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} placeholder="https://yourwebsite.com/page" />
                        </label>
                      ) : form.ctaType === "CALL" ? (
                        <p className="text-[11px] self-end pb-2" style={muted}>Calls the phone number on your profile.</p>
                      ) : null}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap text-xs text-white">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={form.addToGallery} onChange={(e) => set("addToGallery", e.target.checked)} /> Also add photos to my gallery as
                  </label>
                  <select className="input text-xs py-1" value={form.galleryCategory} onChange={(e) => set("galleryCategory", e.target.value)} disabled={!form.addToGallery} aria-label="Gallery category">
                    {GALLERY_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                  </select>
                </div>

                <div className="flex gap-2 flex-wrap items-center pt-1">
                  <button onClick={() => run("publish", () => save("publish", form, postPhoto, aiWritten))} disabled={!!busy || !!uploading} className="btn-primary px-4 py-2 text-sm">
                    {busy === "publish" ? <><span className="spinner" /> Publishing…</> : <><Send size={14} /> Publish now</>}
                  </button>
                  <input type="datetime-local" className="input text-sm py-1.5" value={form.scheduleAt} onChange={(e) => set("scheduleAt", e.target.value)} aria-label="Schedule time" />
                  <button onClick={() => run("schedule", () => save("schedule", form, postPhoto, aiWritten))} disabled={!!busy || !form.scheduleAt} className="btn-secondary px-3 py-2 text-sm">
                    {busy === "schedule" ? <span className="spinner" /> : <><CalendarClock size={14} /> Schedule</>}
                  </button>
                  <button onClick={() => run("draft", () => save("draft", form, postPhoto, aiWritten))} disabled={!!busy} className="btn-secondary px-3 py-2 text-sm">
                    {busy === "draft" ? <span className="spinner" /> : <><Save size={14} /> Save draft</>}
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] tracking-[0.01em]" style={muted}>Preview</p>
                <PostPreview photo={postPhoto} form={form} accountName={accountName} />
              </div>
            </div>
          )}

          {error && <ErrorNote text={error} />}
          {done && <OkNote text={done} />}
        </div>
      )}

      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <SectionTitle icon={<CalendarClock size={15} />} title="Your posts" sub="Posting every week keeps your profile active. Google shows recent updates under “From the owner”." />
        {loading && !data && <Loading />}
        {loadError && <ErrorNote text={loadError} />}
        {data && (
          <History
            accountId={accountId}
            posts={data.posts}
            canEdit={canEdit}
            onChange={(p) => mutate((d) => ({ posts: d.posts.map((x) => (x.id === p.id ? p : x)) }))}
            onRemove={(id) => mutate((d) => ({ posts: d.posts.filter((x) => x.id !== id) }))}
          />
        )}
      </div>
    </div>
  );
}
