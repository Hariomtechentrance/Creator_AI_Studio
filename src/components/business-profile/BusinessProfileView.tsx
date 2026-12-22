"use client";

import { useState } from "react";
import Header from "@/components/layout/Header";
import { MapPin, LayoutDashboard, Star, Megaphone, Images, FileText, QrCode, Link2, CheckCircle2 } from "lucide-react";
import { useSessionStore } from "@/store/useSessionStore";
import type { GbpAccountOption } from "@/app/(dashboard)/business-profile/page";
import { card, muted, ErrorNote, OkNote, GOOGLE_GREEN } from "./shared";
import OverviewTab from "./OverviewTab";
import ReviewsTab from "./ReviewsTab";
import PostsTab from "./PostsTab";
import MediaTab from "./MediaTab";
import InfoTab from "./InfoTab";
import GetReviewsTab from "./GetReviewsTab";

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "reviews", label: "Reviews", icon: Star },
  { id: "posts", label: "Posts", icon: Megaphone },
  { id: "media", label: "Photos & videos", icon: Images },
  { id: "info", label: "Business info", icon: FileText },
  { id: "get-reviews", label: "Get more reviews", icon: QrCode },
] as const;
type TabId = (typeof TABS)[number]["id"];

const CONNECT_ERRORS: Record<string, string> = {
  google_business_not_configured: "Google sign-in isn't set up on this platform yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).",
  gbp_no_locations: "That Google account doesn't manage any Business Profile. Sign in with the account that owns or manages the listing.",
  access_denied: "Google access was cancelled.",
  invalid_state: "The sign-in took too long, was opened in another browser, or was started by someone else. Try again.",
  signed_out: "You were signed out during the connection. Sign in and try again.",
  not_allowed: "Only an owner or admin of this business can connect its Business Profile.",
  missing_org: "Pick a business first.",
};

export interface TabProps {
  orgId: string;
  accountId: string;
  accountName: string;
  canEdit: boolean;
  canManage: boolean;
  goTo: (tab: TabId) => void;
}

function NotConnected({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const points = [
    ["Reviews answered for you", "AI drafts a reply to every review in your voice. You approve it, or let 4★ and 5★ replies go out on their own."],
    ["Posts from your photos", "Upload a product or service photo. The agent writes the post, adds your branding, and publishes it to your profile."],
    ["Photos & videos", "Add photos and short videos to your Maps gallery straight from here."],
    ["About & services", "AI rewrites your description and services list so you show up for the right searches."],
    ["More honest reviews", "A review link, QR code and one-click requests to your real customers."],
    ["See what's working", "Profile views, calls, direction requests and the searches people used to find you."],
  ];
  return (
    <div className="rounded-2xl p-6 space-y-5" style={card}>
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(52,168,83,0.15)" }}>
          <MapPin size={20} style={{ color: GOOGLE_GREEN }} />
        </div>
        <div>
          <h2 className="text-lg font-bold text-white">Grow your Google Maps listing</h2>
          <p className="text-sm" style={muted}>Connect your Google Business Profile to manage reviews, posts, photos and details from here.</p>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {points.map(([title, text]) => (
          <div key={title} className="flex gap-2">
            <CheckCircle2 size={15} className="shrink-0 mt-0.5" style={{ color: GOOGLE_GREEN }} />
            <div>
              <p className="text-sm font-semibold text-white">{title}</p>
              <p className="text-xs" style={muted}>{text}</p>
            </div>
          </div>
        ))}
      </div>
      {canManage ? (
        <a href={`/api/social/connect/gbp?orgId=${orgId}`} className="btn-primary px-5 py-2.5 text-sm inline-flex">
          <Link2 size={15} /> Connect Google Business Profile
        </a>
      ) : (
        <p className="text-sm" style={muted}>Ask an owner or admin of this workspace to connect the profile.</p>
      )}
      <p className="text-xs" style={muted}>
        Sign in with the Google account that owns or manages the listing. Your profile must already exist and be verified on Google.
      </p>
    </div>
  );
}

export default function BusinessProfileView(props: {
  orgId: string | null;
  accounts: GbpAccountOption[];
  initialTab: string;
  initialAccountId: string | null;
  connectedNotice: boolean;
  errorNotice: string | null;
}) {
  const { orgId, accounts } = props;
  const role = useSessionStore((s) => s.role);
  const canManage = role === "owner" || role === "admin";
  const canEdit = canManage || role === "manager" || role === "marketing";

  const [tab, setTab] = useState<TabId>(TABS.some((t) => t.id === props.initialTab) ? (props.initialTab as TabId) : "overview");
  const [accountId, setAccountId] = useState<string | null>(
    accounts.find((a) => a.id === props.initialAccountId)?.id ?? accounts[0]?.id ?? null,
  );
  const account = accounts.find((a) => a.id === accountId) ?? null;

  const goTo = (next: TabId) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    url.searchParams.delete("connected");
    url.searchParams.delete("error");
    window.history.replaceState(null, "", url.toString());
  };

  if (!orgId) {
    return (
      <div>
        <Header title="Google Business Profile" />
        <div className="p-4 sm:p-6 max-w-2xl mx-auto"><p style={muted}>Sign in and create a business first.</p></div>
      </div>
    );
  }

  const errorText = props.errorNotice ? CONNECT_ERRORS[props.errorNotice] ?? `Couldn't connect: ${props.errorNotice.replace(/_/g, " ")}` : null;

  return (
    <div>
      <Header title="Google Business Profile" />
      <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-5">
        {errorText && <ErrorNote text={errorText} />}
        {props.connectedNotice && accounts.length > 0 && (
          <OkNote text={`Connected ${accounts.length === 1 ? accounts[0].name : `${accounts.length} locations`}. Your reviews are loading below.`} />
        )}

        {!account ? (
          <NotConnected orgId={orgId} canManage={canManage} />
        ) : (
          <>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin size={16} style={{ color: GOOGLE_GREEN }} className="shrink-0" />
                {accounts.length > 1 ? (
                  <select className="input text-sm py-1.5" value={account.id} onChange={(e) => setAccountId(e.target.value)} aria-label="Location">
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}{a.address ? ` — ${a.address}` : ""}</option>
                    ))}
                  </select>
                ) : (
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{account.name}</p>
                    {account.address && <p className="text-xs truncate" style={muted}>{account.address}</p>}
                  </div>
                )}
              </div>
              {canManage && (
                <a href={`/api/social/connect/gbp?orgId=${orgId}`} className="btn-secondary px-3 py-1.5 text-xs ml-auto">
                  Reconnect / add location
                </a>
              )}
            </div>

            <div className="flex gap-1 overflow-x-auto rounded-xl p-1" style={card} role="tablist">
              {TABS.map((t) => {
                const active = t.id === tab;
                return (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={active}
                    onClick={() => goTo(t.id)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
                    style={{ background: active ? "rgba(104,92,232,0.2)" : "transparent", color: active ? "#3a2fa8" : "var(--text-secondary)" }}
                  >
                    <t.icon size={13} /> {t.label}
                  </button>
                );
              })}
            </div>

            {(() => {
              const tp: TabProps = { orgId, accountId: account.id, accountName: account.name, canEdit, canManage, goTo };
              // key: switching location resets each tab's local state.
              switch (tab) {
                case "overview": return <OverviewTab key={account.id} {...tp} />;
                case "reviews": return <ReviewsTab key={account.id} {...tp} />;
                case "posts": return <PostsTab key={account.id} {...tp} />;
                case "media": return <MediaTab key={account.id} {...tp} />;
                case "info": return <InfoTab key={account.id} {...tp} />;
                case "get-reviews": return <GetReviewsTab key={account.id} {...tp} />;
              }
            })()}
          </>
        )}
      </div>
    </div>
  );
}
