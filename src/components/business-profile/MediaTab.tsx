"use client";

import { useRef, useState } from "react";
import { Upload, Film, Image as ImageIcon, ExternalLink, CheckCircle2, XCircle } from "lucide-react";
import type { GbpMediaItem } from "@/types/database";
import type { TabProps } from "./BusinessProfileView";
import { card, muted, ErrorNote, OkNote, Loading, SectionTitle, api, useApi, uploadMedia, explainGoogleError, timeAgo, CATEGORY_LABELS, MAX_VIDEO_SECONDS } from "./shared";

const PHOTO_CATEGORIES = ["PRODUCT", "AT_WORK", "INTERIOR", "EXTERIOR", "TEAMS", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "ADDITIONAL", "COVER", "PROFILE"];
// Google only takes videos in the general gallery categories.
const VIDEO_CATEGORIES = ["ADDITIONAL", "AT_WORK", "INTERIOR", "EXTERIOR", "PRODUCT", "TEAMS"];

export default function MediaTab({ orgId, accountId, canEdit }: TabProps) {
  const { data, error: loadError, loading, mutate } = useApi<{ media: GbpMediaItem[] }>(`/api/gbp/media?accountId=${accountId}`);
  const [category, setCategory] = useState("PRODUCT");
  const [description, setDescription] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 10);
    if (list.length === 0) return;
    setError("");
    setDone("");
    let ok = 0;
    const problems: string[] = [];
    for (const [i, file] of list.entries()) {
      setProgress(`${i + 1} of ${list.length}: uploading ${file.name}…`);
      try {
        const { url, kind } = await uploadMedia(orgId, file);
        const format = kind === "video" ? "VIDEO" : "PHOTO";
        const cat = format === "VIDEO" && !VIDEO_CATEGORIES.includes(category) ? "ADDITIONAL" : category;
        setProgress(`${i + 1} of ${list.length}: sending to Google…`);
        const res = await api<{ media: GbpMediaItem }>("/api/gbp/media", { method: "POST", json: { accountId, sourceUrl: url, format, category: cat, description } });
        if (res.media) mutate((d) => ({ media: [res.media, ...d.media] }));
        ok += 1;
      } catch (err) {
        problems.push(`${file.name}: ${explainGoogleError(err instanceof Error ? err.message : "failed")}`);
      }
    }
    setProgress(null);
    if (ok) setDone(`${ok} file${ok === 1 ? "" : "s"} added to your Google profile. Google may take a little while to show ${ok === 1 ? "it" : "them"}.`);
    if (problems.length) setError(problems.join("\n"));
  };

  return (
    <div className="space-y-5">
      {canEdit && (
        <div className="rounded-2xl p-5 space-y-4" style={card}>
          <SectionTitle icon={<Upload size={15} />} title="Add photos & videos" sub="These appear under Photos & videos on your Maps listing. Real photos of your work, team and space build the most trust." />
          <div className="grid md:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-white">What do they show?</span>
              <select className="input w-full text-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
                {PHOTO_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-white">Caption (optional)</span>
              <input className="input w-full text-sm" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="e.g. Our new free-weights area" />
            </label>
          </div>
          {(category === "COVER" || category === "PROFILE") && (
            <p className="text-xs" style={{ color: "#a8640c" }}>
              {category === "COVER" ? "Sets your cover photo, the first image people see. Google may still pick a different one to show." : "Sets your logo / profile photo. Use a square image of your logo."}
            </p>
          )}
          <div
            className="rounded-xl p-6 flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
            style={{ border: "1px dashed var(--border)", background: "rgba(23,23,28,0.02)" }}
            onClick={() => !progress && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!progress) upload(e.dataTransfer.files);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !progress && fileRef.current?.click()}
          >
            {progress ? <span className="spinner" /> : <div className="flex gap-2" style={muted}><ImageIcon size={20} /><Film size={20} /></div>}
            <p className="text-sm text-white">{progress ?? "Drop photos or videos here, or click to choose"}</p>
            <p className="text-[11px]" style={muted}>
              Photos: JPG or PNG, at least 250px. Videos: MP4, up to {MAX_VIDEO_SECONDS} seconds and 75 MB. Up to 10 at a time.
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) upload(e.target.files);
              e.target.value = "";
            }}
          />
          {error && <p className="text-sm rounded-lg px-3 py-2 whitespace-pre-line" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e" }}>{error}</p>}
          {done && <OkNote text={done} />}
          <p className="text-[11px]" style={muted}>
            Only add photos and videos you own. Google removes stock images, heavy filters, and photos with promotional text. Use Posts for offers.
          </p>
        </div>
      )}

      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <SectionTitle icon={<ImageIcon size={15} />} title="Added from here" sub="Everything uploaded through this tool, including photos from your posts" />
        {loading && !data && <Loading />}
        {loadError && <ErrorNote text={loadError} />}
        {data && data.media.length === 0 && <p className="text-xs" style={muted}>Nothing yet.</p>}
        {data && data.media.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {data.media.map((m) => (
              <div key={m.id} className="rounded-xl overflow-hidden" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)" }}>
                <div className="aspect-square relative" style={{ background: "var(--bg-inset)" }}>
                  {m.media_format === "VIDEO" ? (
                    <video src={m.source_url} className="w-full h-full object-cover" muted playsInline preload="metadata" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.source_url} alt={m.description ?? ""} className="w-full h-full object-cover" loading="lazy" />
                  )}
                  {m.media_format === "VIDEO" && <Film size={14} className="absolute top-2 left-2 text-white drop-shadow" />}
                </div>
                <div className="p-2 space-y-0.5">
                  <p className="text-[11px] flex items-center gap-1" style={{ color: m.status === "uploaded" ? "#0e9f6e" : "#d9363e" }}>
                    {m.status === "uploaded" ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                    {m.status === "uploaded" ? "On Google" : "Failed"}
                    <span className="ml-auto" style={muted}>{timeAgo(m.created_at)}</span>
                  </p>
                  <p className="text-[11px]" style={muted}>{CATEGORY_LABELS[m.category] ?? m.category}</p>
                  {m.error && <p className="text-[11px] line-clamp-2" style={{ color: "#d9363e" }} title={m.error}>{explainGoogleError(m.error)}</p>}
                  {m.google_url && <a href={m.google_url} target="_blank" rel="noreferrer" className="text-[11px] text-violet-300 flex items-center gap-1"><ExternalLink size={10} /> Open</a>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
