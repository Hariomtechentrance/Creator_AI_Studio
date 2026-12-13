"use client";

import { useState } from "react";
import { Link2, Copy, Download, Mail, MessageCircle, ShieldCheck, Users, Check } from "lucide-react";
import type { TabProps } from "./BusinessProfileView";
import { reviewRequestMessage, ASK_AGAIN_AFTER_DAYS } from "@/lib/gbp/reviewRequests";
import { card, muted, ErrorNote, OkNote, Loading, SectionTitle, api, useApi, timeAgo } from "./shared";

interface Customer { id: string; name: string | null; email: string | null; phone: string | null; askedAt: string | null }
interface Data { reviewLink: string | null; emailConfigured: boolean; customers: Customer[] }

/** wa.me needs the full international number; 10-digit numbers are taken as Indian mobiles. */
function waNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export default function GetReviewsTab({ accountId, accountName, canEdit, goTo }: TabProps) {
  const { data, error, loading, mutate } = useApi<Data>(`/api/gbp/review-requests?accountId=${accountId}`);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote text={error} />;
  if (!data) return null;

  const link = data.reviewLink;
  const recentlyAsked = (c: Customer) => !!c.askedAt;
  const markAsked = (ids: string[]) =>
    mutate((d) => ({ ...d, customers: d.customers.map((c) => (ids.includes(c.id) ? { ...c, askedAt: new Date().toISOString() } : c)) }));

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const emailSelected = async () => {
    setSending(true);
    setNote(null);
    try {
      const res = await api<{ sent: number; results: Array<{ leadId: string; ok: boolean; error?: string }> }>("/api/gbp/review-requests", {
        method: "POST",
        json: { accountId, leadIds: [...picked], channel: "email" },
      });
      markAsked(res.results.filter((r) => r.ok).map((r) => r.leadId));
      const failed = res.results.filter((r) => !r.ok);
      setNote({
        ok: failed.length === 0,
        text: `${res.sent} email${res.sent === 1 ? "" : "s"} sent.${failed.length ? ` ${failed.length} not sent: ${[...new Set(failed.map((f) => f.error))].join("; ")}.` : ""}`,
      });
      setPicked(new Set());
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "Couldn't send" });
    } finally {
      setSending(false);
    }
  };

  const whatsapp = (c: Customer) => {
    if (!link || !c.phone) return;
    const number = waNumber(c.phone);
    if (!number) {
      setNote({ ok: false, text: `${c.name ?? "This customer"}'s phone number doesn't look complete. Add the country code.` });
      return;
    }
    const text = reviewRequestMessage((c.name ?? "").split(" ")[0], accountName, link);
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    // Record it so the same customer isn't asked again too soon.
    api("/api/gbp/review-requests", { method: "POST", json: { accountId, leadIds: [c.id], channel: "whatsapp_link" } }).then(() => markAsked([c.id]), () => undefined);
  };

  const askable = data.customers.filter((c) => !recentlyAsked(c));
  const allPicked = askable.length > 0 && askable.every((c) => picked.has(c.id));

  return (
    <div className="space-y-5">
      <div className="grid md:grid-cols-[1fr_auto] gap-5">
        <div className="rounded-2xl p-5 space-y-3" style={card}>
          <SectionTitle icon={<Link2 size={15} />} title="Your review link" sub="Opens Google's “write a review” box for your business straight away" />
          {link ? (
            <>
              <div className="flex gap-2">
                <input className="input flex-1 text-xs font-mono" value={link} readOnly onFocus={(e) => e.target.select()} aria-label="Review link" />
                <button onClick={copy} className="btn-secondary px-3 py-2 text-xs">{copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}</button>
              </div>
              <p className="text-xs" style={muted}>Put it in your WhatsApp Business greeting, invoices, email signature and thank-you messages.</p>
              <div className="rounded-xl p-3 text-xs" style={{ background: "rgba(23,23,28,0.03)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}>
                <p className="text-[11px] font-semibold text-white mb-1">Message we send</p>
                {reviewRequestMessage("Priya", accountName, link)}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-sm" style={muted}>The review link hasn&apos;t been loaded from Google yet.</p>
              <button onClick={() => goTo("overview")} className="btn-secondary px-3 py-1.5 text-xs">Open Overview to load it</button>
            </div>
          )}
        </div>
        {link && (
          <div className="rounded-2xl p-5 space-y-2 text-center" style={card}>
            <p className="text-xs font-semibold text-white">QR code for your counter</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/gbp/qr?accountId=${accountId}`} alt="QR code that opens your Google review form" className="w-40 h-40 rounded-lg mx-auto bg-[#fff]" />
            <a href={`/api/gbp/qr?accountId=${accountId}`} download="google-review-qr.png" className="btn-secondary px-3 py-1.5 text-xs inline-flex"><Download size={12} /> Download</a>
            <p className="text-[11px] max-w-[180px] mx-auto" style={muted}>Print it for the reception desk, receipts or packaging.</p>
          </div>
        )}
      </div>

      <div className="rounded-xl p-4 flex gap-3" style={{ background: "rgba(52,168,83,0.07)", border: "1px solid rgba(52,168,83,0.2)" }}>
        <ShieldCheck size={18} className="shrink-0" style={{ color: "#0e9f6e" }} />
        <div className="text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
          <p className="font-semibold text-white">Ask everyone, and keep it honest</p>
          <p>Google removes reviews, and can suspend profiles, when businesses only ask happy customers, offer discounts or gifts for reviews, or post reviews for customers. This tool asks every customer for an honest review, and asks each person at most once every {ASK_AGAIN_AFTER_DAYS} days.</p>
        </div>
      </div>

      <div className="rounded-2xl p-5 space-y-3" style={card}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <SectionTitle icon={<Users size={15} />} title="Ask your customers" sub="Leads you've marked as converted (won) in Leads" />
          {canEdit && link && (
            <button onClick={emailSelected} disabled={sending || picked.size === 0 || !data.emailConfigured} className="btn-primary px-4 py-2 text-xs">
              {sending ? <><span className="spinner" /> Sending…</> : <><Mail size={12} /> Email {picked.size || ""} selected</>}
            </button>
          )}
        </div>
        {!data.emailConfigured && <p className="text-xs" style={{ color: "#a8640c" }}>Email sending isn&apos;t set up on this platform (RESEND_API_KEY). WhatsApp still works.</p>}
        {note && (note.ok ? <OkNote text={note.text} /> : <ErrorNote text={note.text} />)}

        {data.customers.length === 0 ? (
          <p className="text-xs" style={muted}>No converted customers yet. Mark leads as converted in Leads, or share the link and QR code above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={muted}>
                  <th className="py-1.5 text-left w-8">
                    {canEdit && (
                      <input
                        type="checkbox"
                        checked={allPicked}
                        onChange={() => setPicked(allPicked ? new Set() : new Set(askable.map((c) => c.id)))}
                        aria-label="Select all customers not asked recently"
                      />
                    )}
                  </th>
                  <th className="py-1.5 text-left font-semibold">Customer</th>
                  <th className="py-1.5 text-left font-semibold">Contact</th>
                  <th className="py-1.5 text-left font-semibold">Asked</th>
                  <th className="py-1.5" />
                </tr>
              </thead>
              <tbody>
                {data.customers.map((c) => {
                  const asked = recentlyAsked(c);
                  return (
                    <tr key={c.id} style={{ borderTop: "1px solid var(--border)" }}>
                      <td className="py-2">
                        {canEdit && (
                          <input
                            type="checkbox"
                            disabled={asked || !c.email}
                            checked={picked.has(c.id)}
                            onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                            aria-label={`Select ${c.name ?? "customer"}`}
                          />
                        )}
                      </td>
                      <td className="py-2 text-white">{c.name ?? "—"}</td>
                      <td className="py-2" style={{ color: "var(--text-secondary)" }}>
                        {c.email && <div>{c.email}</div>}
                        {c.phone && <div>{c.phone}</div>}
                      </td>
                      <td className="py-2" style={asked ? { color: "#0e9f6e" } : muted}>{asked ? timeAgo(c.askedAt) : "Not yet"}</td>
                      <td className="py-2 text-right">
                        {canEdit && link && c.phone && (
                          <button onClick={() => whatsapp(c)} disabled={asked} className="btn-secondary px-2 py-1 text-[11px]" title={asked ? `Asked in the last ${ASK_AGAIN_AFTER_DAYS} days` : "Opens WhatsApp with the message ready to send"}>
                            <MessageCircle size={11} /> WhatsApp
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
