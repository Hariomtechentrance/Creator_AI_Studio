import Header from "@/components/layout/Header";
import Link from "next/link";
import {
  Users, FileText, TrendingUp, Lightbulb, MessageSquare, ArrowUpRight, Clock, Target, PenLine, Rocket, MapPin, Globe, Image as ImageIcon, Check, ArrowRight, Plus, UserPlus, IndianRupee, Share2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import { getBrandProfile } from "@/lib/supabase/brand";
import { getLeads } from "@/lib/supabase/leads";
import { getAvgResponseTimeMinutes } from "@/lib/supabase/conversations";
import { DISPLAY_STATUSES, STATUS_META } from "@/lib/leads/status";
import type { Lead } from "@/types/database";

interface DashboardData {
  firstName: string | null;
  leads: Lead[];
  hasBrandProfile: boolean;
  newThisWeek: number;
  avgResponseMinutes: number | null;
  hasWebsite: boolean;
  connectedPlatforms: string[];
}

const EMPTY: DashboardData = { firstName: null, leads: [], hasBrandProfile: false, newThisWeek: 0, avgResponseMinutes: null, hasWebsite: false, connectedPlatforms: [] };

async function getDashboardData(): Promise<DashboardData> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) return EMPTY;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return EMPTY;

  const [leads, brandProfile, avgResponseMinutes, profile, websites, accounts] = await Promise.all([
    getLeads(supabase, org.id),
    getBrandProfile(supabase, org.id),
    getAvgResponseTimeMinutes(supabase, org.id),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("org_websites").select("id").eq("org_id", org.id).limit(1),
    supabase.from("social_accounts").select("platform").eq("org_id", org.id).eq("is_active", true),
  ]);

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return {
    firstName: profile.data?.full_name?.split(" ")[0] ?? null,
    leads,
    hasBrandProfile: !!brandProfile,
    newThisWeek: leads.filter((l) => new Date(l.created_at).getTime() >= weekAgo).length,
    avgResponseMinutes,
    hasWebsite: (websites.data?.length ?? 0) > 0,
    connectedPlatforms: [...new Set((accounts.data ?? []).map((a) => a.platform as string))],
  };
}

const LAUNCHERS = [
  { href: "/content", icon: FileText, label: "Content Studio", desc: "Captions, posts and variations for every platform" },
  { href: "/ad-campaign", icon: Rocket, label: "Launch an ad campaign", desc: "Describe it in one sentence; AI builds the campaign" },
  { href: "/business-profile", icon: MapPin, label: "Google Business Profile", desc: "Reviews, AI replies and posts on your Maps listing" },
  { href: "/website", icon: Globe, label: "Website & Tracking", desc: "GA4, Tag Manager and Search Console in one place" },
  { href: "/image-generation", icon: ImageIcon, label: "Image Studio", desc: "On-brand visuals for posts and ads" },
  { href: "/ai-insights", icon: TrendingUp, label: "AI Insights", desc: "What's working, what to fix, what to try next" },
];

function Stat({ icon: Icon, label, value, foot, tone }: { icon: typeof Users; label: string; value: string; foot: string; tone?: "up" | "neutral" }) {
  return (
    <div className="surface p-5 relative overflow-hidden group">
      <div className="absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(23,23,28,0.12), transparent)" }} />
      <div className="flex items-center justify-between">
        <span className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>{label}</span>
        <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(23,23,28,0.04)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
          <Icon size={14} />
        </span>
      </div>
      <p className="mt-3 text-[28px] leading-none font-semibold tracking-tight text-white tabular-nums">{value}</p>
      <p className="mt-2 text-[12px]" style={{ color: tone === "up" ? "#0e9f6e" : "var(--text-muted)" }}>{foot}</p>
    </div>
  );
}

export default async function DashboardPage() {
  const { firstName, leads, hasBrandProfile, newThisWeek, avgResponseMinutes, hasWebsite, connectedPlatforms } = await getDashboardData();

  const totalLeads = leads.length;
  const converted = leads.filter((l) => l.status === "converted").length;
  const conversionRate = totalLeads > 0 ? Math.round((converted / totalLeads) * 100) : 0;
  const revenue = leads.reduce((sum, l) => sum + (l.converted_value ?? 0), 0);
  const social = connectedPlatforms.filter((p) => ["instagram", "facebook", "linkedin", "youtube", "whatsapp"].includes(p));

  const setup = [
    { done: hasBrandProfile, label: "Tell AI about your brand", desc: "Voice, audience and goals power every agent", href: "/brand", icon: Lightbulb },
    { done: hasWebsite, label: "Connect your website", desc: "Check tracking tags and learn your offer", href: "/website", icon: Globe },
    { done: social.length > 0, label: "Connect social accounts", desc: "Publish and capture leads from DMs", href: "/social-accounts", icon: Share2 },
    { done: connectedPlatforms.includes("google_business"), label: "Connect Google Business Profile", desc: "Reply to reviews and post on Maps", href: "/business-profile", icon: MapPin },
    { done: totalLeads > 0, label: "Add your first lead", desc: "Import a CSV or add one by hand", href: "/leads", icon: UserPlus },
  ];
  const doneCount = setup.filter((s) => s.done).length;

  const insights = [
    !hasBrandProfile && { icon: MessageSquare, text: "Finish Brand Intelligence so AI writes in your voice.", href: "/brand", cta: "Set up brand" },
    totalLeads === 0 && { icon: Target, text: "Add or import leads to start tracking where customers come from.", href: "/leads", cta: "Add leads" },
    !hasWebsite && { icon: Globe, text: "Connect your website to check GA4, Tag Manager and Meta Pixel are firing.", href: "/website", cta: "Connect site" },
    { icon: PenLine, text: "Ask Claude Copilot for a 30-day content and ads plan.", href: "/claude-studio", cta: "Open Copilot" },
  ].filter((x): x is { icon: typeof MessageSquare; text: string; href: string; cta: string } => !!x).slice(0, 3);

  return (
    <div>
      <Header title="Dashboard" />

      <div className="px-8 py-8 max-w-[1240px] mx-auto space-y-8">
        {/* Greeting */}
        <div className="flex flex-wrap items-end justify-between gap-4 animate-in">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-white">
              Welcome back{firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="mt-1 text-[14px]" style={{ color: "var(--text-secondary)" }}>Here&apos;s how your marketing is doing.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/leads" className="btn-secondary"><UserPlus size={15} /> Add lead</Link>
            <Link href="/content" className="btn-primary"><Plus size={15} strokeWidth={2.4} /> Create content</Link>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 stagger">
          <Stat icon={Users} label="Total leads" value={totalLeads.toLocaleString("en-IN")} foot={newThisWeek ? `+${newThisWeek} this week` : "No new leads this week"} tone={newThisWeek ? "up" : "neutral"} />
          <Stat icon={Target} label="Conversion rate" value={`${conversionRate}%`} foot={`${converted} converted`} />
          <Stat icon={IndianRupee} label="Revenue attributed" value={`₹${revenue.toLocaleString("en-IN")}`} foot="From converted leads" />
          {avgResponseMinutes !== null ? (
            <Stat icon={Clock} label="Avg. response time" value={avgResponseMinutes < 60 ? `${avgResponseMinutes}m` : `${(avgResponseMinutes / 60).toFixed(1)}h`} foot="Lead message → first reply" />
          ) : (
            <Stat icon={PenLine} label="New this week" value={String(newThisWeek)} foot="Leads added in 7 days" />
          )}
        </div>

        {/* Setup */}
        {doneCount < setup.length && (
          <section className="surface overflow-hidden animate-in" style={{ animationDelay: "0.12s" }}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-white">Get set up</h2>
                <p className="text-[13px] mt-0.5" style={{ color: "var(--text-muted)" }}>A few minutes here makes every AI feature work better.</p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(23,23,28,0.06)" }}>
                  <div className="h-full rounded-full" style={{ width: `${(doneCount / setup.length) * 100}%`, background: "linear-gradient(90deg, #685ce8, #6257e6)", boxShadow: "0 0 12px rgba(143,134,251,0.6)" }} />
                </div>
                <span className="text-[12.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>{doneCount} of {setup.length}</span>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 hairline-t">
              {setup.map((s, i) => (
                <Link
                  key={s.href}
                  href={s.href}
                  className="group flex lg:flex-col gap-3 p-5 transition-colors hover:bg-white/[0.025]"
                  style={{ borderLeft: i % 5 === 0 ? "none" : "1px solid var(--border)" }}
                >
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                    style={s.done
                      ? { background: "rgba(34,196,147,0.14)", color: "#0e9f6e", boxShadow: "inset 0 0 0 1px rgba(34,196,147,0.35)" }
                      : { background: "rgba(23,23,28,0.04)", color: "var(--text-muted)", boxShadow: "inset 0 0 0 1px var(--border-light)" }}
                  >
                    {s.done ? <Check size={14} strokeWidth={2.6} /> : <s.icon size={14} />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium flex items-center gap-1" style={{ color: s.done ? "var(--text-muted)" : "var(--text-primary)", textDecoration: s.done ? "line-through" : "none" }}>
                      {s.label}
                      {!s.done && <ArrowRight size={13} className="opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />}
                    </p>
                    <p className="text-[12.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>{s.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Launchers */}
          <section className="lg:col-span-2 space-y-3">
            <h2 className="section-label">Jump back in</h2>
            <div className="grid sm:grid-cols-2 gap-3 stagger">
              {LAUNCHERS.map((m) => (
                <Link key={m.href} href={m.href} className="surface card-hover group flex items-start gap-3.5 p-4">
                  <span
                    className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 transition-colors"
                    style={{ background: "linear-gradient(180deg, rgba(23,23,28,0.07), rgba(23,23,28,0.02))", border: "1px solid var(--border-light)", color: "var(--accent-text)" }}
                  >
                    <m.icon size={16} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-medium text-white">{m.label}</p>
                    <p className="text-[12.5px] mt-0.5 leading-relaxed" style={{ color: "var(--text-muted)" }}>{m.desc}</p>
                  </div>
                  <ArrowUpRight size={15} className="shrink-0 opacity-0 -translate-y-0.5 translate-x-[-2px] group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 transition-all duration-200" style={{ color: "var(--text-secondary)" }} />
                </Link>
              ))}
            </div>
          </section>

          <div className="space-y-6">
            {/* Recommendations */}
            <section className="space-y-3">
              <h2 className="section-label flex items-center gap-1.5"><PenLine size={12} style={{ color: "var(--accent-text)" }} /> Recommended next</h2>
              <div className="surface divide-y" style={{ borderColor: "var(--border)" }}>
                {insights.map((it) => (
                  <Link key={it.href} href={it.href} className="group flex gap-3 p-4 transition-colors hover:bg-white/[0.02]" style={{ borderColor: "var(--border)" }}>
                    <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: "rgba(104,92,232,0.12)", color: "var(--accent-text)", border: "1px solid rgba(104,92,232,0.25)" }}>
                      <it.icon size={14} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>{it.text}</p>
                      <p className="text-[12.5px] font-medium mt-1 flex items-center gap-1" style={{ color: "var(--accent-text)" }}>
                        {it.cta} <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* Lead mix */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="section-label">Lead pipeline</h2>
                <Link href="/leads" className="text-[12.5px] transition-colors hover:text-white" style={{ color: "var(--text-muted)" }}>View all</Link>
              </div>
              <div className="surface p-4 space-y-4">
                <div className="flex h-2 rounded-full overflow-hidden gap-0.5" style={{ background: "rgba(23,23,28,0.05)" }}>
                  {totalLeads > 0 && DISPLAY_STATUSES.map((s) => {
                    const count = leads.filter((l) => l.status === s).length;
                    return count ? <div key={s} style={{ width: `${(count / totalLeads) * 100}%`, background: STATUS_META[s].color }} /> : null;
                  })}
                </div>
                <div className="space-y-2">
                  {DISPLAY_STATUSES.map((s) => {
                    const meta = STATUS_META[s];
                    const count = leads.filter((l) => l.status === s).length;
                    return (
                      <div key={s} className="flex items-center gap-2.5 text-[13px]">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: meta.color }} />
                        <span className="flex-1" style={{ color: "var(--text-secondary)" }}>{meta.label}</span>
                        <span className="tabular-nums font-medium text-white">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
