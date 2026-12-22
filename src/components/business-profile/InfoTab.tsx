"use client";

import { useState } from "react";
import { FileText, PenLine, Plus, Trash2, Save, AlertTriangle, ExternalLink, Check } from "lucide-react";
import type { GbpLocationDetails } from "@/lib/social/googleBusinessProfile";
import type { BusinessInfoSuggestion } from "@/lib/ai/gbpAgent";
import type { TabProps } from "./BusinessProfileView";
import { card, muted, ErrorNote, OkNote, Loading, SectionTitle, api, useApi, explainGoogleError } from "./shared";

const DESCRIPTION_MAX = 750;
const SERVICE_DESCRIPTION_MAX = 300;

interface ServiceRow { key: string; name: string; description: string }

const toRows = (loc: GbpLocationDetails): ServiceRow[] =>
  loc.services
    .filter((s) => s.freeFormServiceItem)
    .map((s, i) => ({ key: `g${i}`, name: s.freeFormServiceItem!.label.displayName, description: s.freeFormServiceItem!.label.description ?? "" }));

function Editor({ accountId, location, canEdit, onSaved }: { accountId: string; location: GbpLocationDetails; canEdit: boolean; onSaved: (l: GbpLocationDetails) => void }) {
  const [description, setDescription] = useState(location.description);
  const [services, setServices] = useState<ServiceRow[]>(() => toRows(location));
  const [suggestion, setSuggestion] = useState<BusinessInfoSuggestion | null>(null);
  const [busy, setBusy] = useState<null | "suggest" | "description" | "services">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const structured = location.services.filter((s) => s.structuredServiceItem);
  const descriptionChanged = description.trim() !== location.description.trim();
  const original = JSON.stringify(toRows(location).map(({ name, description: d }) => [name, d]));
  const servicesChanged = JSON.stringify(services.filter((s) => s.name.trim()).map(({ name, description: d }) => [name.trim(), d.trim()])) !== original;
  const descriptionHasLink = /(https?:\/\/|www\.)/i.test(description);

  const run = async (kind: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(kind);
    setMsg(null);
    try {
      await fn();
    } catch (err) {
      setMsg({ ok: false, text: explainGoogleError(err instanceof Error ? err.message : "Something went wrong") });
    } finally {
      setBusy(null);
    }
  };

  const suggest = () =>
    run("suggest", async () => {
      const res = await api<{ suggestion: BusinessInfoSuggestion }>("/api/gbp/info/suggest", { method: "POST", json: { accountId } });
      setSuggestion(res.suggestion);
    });

  const saveDescription = () =>
    run("description", async () => {
      const res = await api<{ location: GbpLocationDetails }>("/api/gbp/info", { method: "POST", json: { accountId, description } });
      onSaved(res.location);
      setMsg({ ok: true, text: "Description sent to Google. Google usually reviews edits before showing them; that can take a few minutes to a few days." });
    });

  const saveServices = () =>
    run("services", async () => {
      const res = await api<{ location: GbpLocationDetails }>("/api/gbp/info", {
        method: "POST",
        json: { accountId, services: services.filter((s) => s.name.trim()).map((s) => ({ name: s.name, description: s.description })) },
      });
      onSaved(res.location);
      setServices(toRows(res.location));
      setMsg({ ok: true, text: "Services sent to Google. They show on your profile once Google approves them." });
    });

  const addSuggestedServices = () => {
    if (!suggestion) return;
    setServices((rows) => {
      const have = new Set(rows.map((r) => r.name.trim().toLowerCase()));
      const fresh = suggestion.services.filter((s) => !have.has(s.name.trim().toLowerCase()));
      return [...rows, ...fresh.map((s, i) => ({ key: `s${Date.now()}${i}`, name: s.name, description: s.description }))];
    });
  };

  return (
    <div className="space-y-5">
      {location.hasPendingEdits && (
        <p className="text-xs flex items-center gap-1.5 rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>
          <AlertTriangle size={12} /> Google is still reviewing earlier edits. What you see here may not be public yet.
        </p>
      )}

      {canEdit && (
        <div className="rounded-2xl p-5 space-y-3" style={{ background: "rgba(104,92,232,0.06)", border: "1px solid rgba(104,92,232,0.2)" }}>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <SectionTitle icon={<PenLine size={15} />} title="Improve with AI" sub="Writes a description and services list from your profile, brand settings and website, using words customers actually search for" />
            <button onClick={suggest} disabled={!!busy} className="btn-primary px-4 py-2 text-xs">
              {busy === "suggest" ? <><span className="spinner" /> Writing…</> : suggestion ? "Write again" : "Suggest improvements"}
            </button>
          </div>
          {suggestion && (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white">Suggested description</p>
                <p className="text-sm whitespace-pre-line rounded-lg p-3" style={{ background: "var(--bg-inset)", color: "var(--text-secondary)" }}>{suggestion.description}</p>
                <button onClick={() => setDescription(suggestion.description)} className="btn-secondary px-3 py-1.5 text-xs"><Check size={12} /> Use this description</button>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white">Suggested services</p>
                <ul className="space-y-1.5 rounded-lg p-3" style={{ background: "var(--bg-inset)" }}>
                  {suggestion.services.map((s) => (
                    <li key={s.name} className="text-xs">
                      <span className="text-white font-semibold">{s.name}</span>
                      {s.description && <span style={{ color: "var(--text-secondary)" }}> — {s.description}</span>}
                    </li>
                  ))}
                </ul>
                {location.canModifyServiceList && <button onClick={addSuggestedServices} className="btn-secondary px-3 py-1.5 text-xs"><Plus size={12} /> Add these to my services</button>}
              </div>
              <p className="text-[11px] md:col-span-2" style={muted}>Nothing is saved until you click Save below. Check that every claim is true for your business.</p>
            </div>
          )}
        </div>
      )}

      {msg && (msg.ok ? <OkNote text={msg.text} /> : <ErrorNote text={msg.text} />)}

      {/* Description */}
      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <SectionTitle icon={<FileText size={15} />} title="From the business (description)" sub="Shown in the About section of your profile" />
        <textarea
          className="input w-full text-sm min-h-[150px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          readOnly={!canEdit}
          placeholder="What you do, who it's for, what makes you different, and the area you serve."
          aria-label="Business description"
        />
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-[11px] tabular-nums" style={{ color: description.length > DESCRIPTION_MAX ? "#d9363e" : "var(--text-muted)" }}>{description.length}/{DESCRIPTION_MAX}</span>
          {descriptionHasLink && <span className="text-[11px]" style={{ color: "#d9363e" }}>Google doesn&apos;t allow links in the description.</span>}
          {canEdit && (
            <button onClick={saveDescription} disabled={!!busy || !descriptionChanged || description.length > DESCRIPTION_MAX || descriptionHasLink} className="btn-primary px-4 py-2 text-xs ml-auto">
              {busy === "description" ? <><span className="spinner" /> Saving…</> : <><Save size={12} /> Save description</>}
            </button>
          )}
        </div>
      </div>

      {/* Services */}
      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <SectionTitle icon={<FileText size={15} />} title="Services" sub={location.primaryCategory ? `Listed under ${location.primaryCategory.displayName}` : undefined} />
        {!location.canModifyServiceList && <ErrorNote text="Google doesn't allow a services list for this business category." />}
        {structured.length > 0 && (
          <div>
            <p className="text-[11px] mb-1" style={muted}>Google&apos;s standard services on your profile (kept as they are):</p>
            <div className="flex gap-1.5 flex-wrap">
              {structured.map((s) => (
                <span key={s.structuredServiceItem!.serviceTypeId} className="badge badge-purple">{s.structuredServiceItem!.serviceTypeId.replace(/^job_type_id:/, "").replace(/_/g, " ")}</span>
              ))}
            </div>
          </div>
        )}
        {location.canModifyServiceList && (
          <>
            <div className="space-y-2">
              {services.length === 0 && <p className="text-xs" style={muted}>No custom services yet.</p>}
              {services.map((s, i) => (
                <div key={s.key} className="grid md:grid-cols-[220px_1fr_auto] gap-2 items-start">
                  <input
                    className="input text-sm"
                    value={s.name}
                    readOnly={!canEdit}
                    maxLength={60}
                    placeholder="Service name"
                    aria-label={`Service ${i + 1} name`}
                    onChange={(e) => setServices((rows) => rows.map((r) => (r.key === s.key ? { ...r, name: e.target.value } : r)))}
                  />
                  <input
                    className="input text-sm"
                    value={s.description}
                    readOnly={!canEdit}
                    maxLength={SERVICE_DESCRIPTION_MAX}
                    placeholder="Short description (optional)"
                    aria-label={`Service ${i + 1} description`}
                    onChange={(e) => setServices((rows) => rows.map((r) => (r.key === s.key ? { ...r, description: e.target.value } : r)))}
                  />
                  {canEdit && (
                    <button onClick={() => setServices((rows) => rows.filter((r) => r.key !== s.key))} className="btn-secondary px-2 py-2 text-xs" aria-label={`Remove ${s.name || "service"}`}>
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {canEdit && (
              <div className="flex gap-2 flex-wrap">
                <button onClick={() => setServices((rows) => [...rows, { key: `n${Date.now()}`, name: "", description: "" }])} disabled={services.length >= 30} className="btn-secondary px-3 py-1.5 text-xs"><Plus size={12} /> Add service</button>
                <button onClick={saveServices} disabled={!!busy || !servicesChanged} className="btn-primary px-4 py-1.5 text-xs ml-auto">
                  {busy === "services" ? <><span className="spinner" /> Saving…</> : <><Save size={12} /> Save services</>}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Read-only basics */}
      <div className="rounded-2xl p-5 space-y-2" style={card}>
        <SectionTitle icon={<FileText size={15} />} title="Other details" sub="Change these in Google Business Profile itself" />
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
          {[
            ["Categories", [location.primaryCategory?.displayName, ...location.additionalCategories.map((c) => c.displayName)].filter(Boolean).join(", ") || "Not set"],
            ["Phone", location.phone ?? "Not set"],
            ["Website", location.websiteUri ?? "Not set"],
            ["Opening hours", location.hoursSet ? "Set" : "Not set"],
            ["Address", location.address || "Hidden / service-area business"],
            ["Service areas", location.serviceAreas.join(", ") || "—"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1" style={{ borderTop: "1px solid var(--border)" }}>
              <span style={muted}>{k}</span>
              <span className="text-right truncate" style={{ color: v === "Not set" ? "#a8640c" : "var(--text-secondary)" }} title={v}>{v}</span>
            </div>
          ))}
        </div>
        <a href="https://business.google.com/locations" target="_blank" rel="noreferrer" className="text-xs text-violet-300 inline-flex items-center gap-1 pt-1"><ExternalLink size={11} /> Open Google Business Profile</a>
      </div>
    </div>
  );
}

export default function InfoTab({ accountId, canEdit }: TabProps) {
  const { data, error, loading, mutate } = useApi<{ location: GbpLocationDetails }>(`/api/gbp/info?accountId=${accountId}`);
  if (loading && !data) return <Loading text="Loading your details from Google…" />;
  if (error) return <ErrorNote text={explainGoogleError(error)} />;
  if (!data) return null;
  return <Editor accountId={accountId} location={data.location} canEdit={canEdit} onSaved={(l) => mutate(() => ({ location: l }))} />;
}
