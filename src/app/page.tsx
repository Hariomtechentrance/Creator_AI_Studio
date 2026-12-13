import Link from "next/link";
import { ArrowRight, ArrowUpRight, Globe, Mail, MapPin } from "lucide-react";
import SiteNav from "@/components/marketing/SiteNav";
import HeroSlider from "@/components/marketing/HeroSlider";
import CopilotDemo from "@/components/marketing/CopilotDemo";
import FeatureBento from "@/components/marketing/FeatureBento";
import Pricing from "@/components/marketing/Pricing";
import Faq from "@/components/marketing/Faq";
import { LogoMark } from "@/components/layout/LogoMark";
import { Capsule, Eyebrow, GlassCube, Heading, Marquee, Reveal, Ring, Sphere } from "@/components/marketing/primitives";

const WORKS_WITH = ["Meta Ads", "Instagram", "Facebook", "Google Ads", "Google Analytics 4", "Tag Manager", "Search Console", "Google Business Profile", "LinkedIn", "WhatsApp", "YouTube"];

const STATS = [
  { value: "100%", label: "Zero Direct Claude Fees" },
  { value: "1-Click", label: "Meta & Social Publish" },
  { value: "₹10,000", label: "Monthly All-in-One Pack" },
  { value: "Deployra", label: "Cloud Infrastructure" },
];

const STEPS = [
  { title: "Describe Your Goal", body: "Type what you need in plain English. For example: “Create 8 posts and reels for our new fitness bootcamp and run an ad campaign for leads.”" },
  { title: "Claude AI Architects It", body: "Our backend Claude engine writes custom copy, generates visual prompts, crafts viral reel hooks, and selects optimal Meta ad targeting." },
  { title: "1-Click Publish & Launch", body: "Schedule posts to your connected Instagram, Facebook & LinkedIn pages, or deploy your ad campaign directly to Meta Ads Manager in a single click." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip" style={{ color: "var(--ink)" }}>
      <SiteNav />
      <main>
        <HeroSlider />

        {/* Works with + stats */}
        <section className="px-4 sm:px-6 pt-16 sm:pt-20">
          <p className="text-center text-[12.5px] mb-6" style={{ color: "var(--text-muted)" }}>Connects with the tools you already run on</p>
          <Marquee items={WORKS_WITH} />
          <div className="mx-auto max-w-5xl mt-14 grid grid-cols-2 md:grid-cols-4 rounded-[24px] overflow-hidden" style={{ background: "#fff", border: "1px solid rgba(23,23,28,0.07)", boxShadow: "var(--shadow-card)" }}>
            {STATS.map((s, i) => (
              <Reveal key={s.label} delay={i * 0.06} className={`p-6 sm:p-7 border-[color:var(--border)] ${i % 2 ? "border-l" : ""} ${i > 1 ? "border-t md:border-t-0" : ""} ${i === 2 ? "md:border-l" : ""}`}>
                <div>
                  <p className="text-[28px] sm:text-[34px] font-medium tracking-[-0.04em] leading-none tabular-nums" style={{ color: "var(--ink)" }}>{s.value}</p>
                  <p className="mt-2 text-[12.5px]" style={{ color: "var(--text-muted)" }}>{s.label}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <CopilotDemo />

        {/* How it works */}
        <section id="how-it-works" className="relative px-4 sm:px-6 py-24 sm:py-32 scroll-mt-24" style={{ background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.7) 20%, rgba(255,255,255,0.7) 80%, transparent)" }}>
          <div className="mx-auto max-w-6xl grid lg:grid-cols-[0.85fr_1.15fr] gap-12 lg:gap-20">
            <div className="lg:sticky lg:top-32 self-start space-y-5">
              <Reveal><Eyebrow>Effortless Workflow</Eyebrow></Reveal>
              <Reveal delay={0.05}><Heading lead="How Deployra CreatorAI" finish="works." /></Reveal>
              <Reveal delay={0.1}>
                <p className="text-[16px] leading-[1.7] max-w-sm" style={{ color: "var(--text-secondary)" }}>From a single prompt to live social posts and paid ad campaigns in 3 simple steps.</p>
              </Reveal>
              <Reveal delay={0.15} className="relative h-40 hidden lg:block">
                <Sphere size={90} shade="iris" className="absolute left-4 top-6 float-y" />
                <Capsule w={120} h={44} shade="peach" rotate={-20} className="absolute left-32 top-16" />
              </Reveal>
            </div>
            <ol className="relative space-y-4 sm:space-y-5">
              <span aria-hidden className="absolute left-[27px] sm:left-[31px] top-8 bottom-8 w-px" style={{ background: "linear-gradient(180deg, var(--border-strong), transparent)" }} />
              {STEPS.map((s, i) => (
                <Reveal as="li" key={s.title} delay={i * 0.08} className="relative">
                  <div className="flex gap-5 sm:gap-7 rounded-[24px] p-5 sm:p-7 transition-shadow duration-500 hover:shadow-[var(--shadow-lg)]" style={{ background: "#fff", border: "1px solid rgba(23,23,28,0.07)" }}>
                    <span className="relative z-10 w-[54px] h-[54px] sm:w-[62px] sm:h-[62px] rounded-full flex items-center justify-center shrink-0 font-display text-[26px] sm:text-[30px]" style={{ background: i === 1 ? "var(--ink)" : "var(--bg-inset)", color: i === 1 ? "#fff" : "var(--ink)", border: "1px solid var(--border)" }}>
                      {i + 1}
                    </span>
                    <div className="pt-1">
                      <h3 className="text-[19px] sm:text-[21px] font-semibold tracking-[-0.025em]" style={{ color: "var(--ink)" }}>{s.title}</h3>
                      <p className="mt-2 text-[14.5px] leading-[1.7]" style={{ color: "var(--text-secondary)" }}>{s.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="px-4 sm:px-6 py-24 sm:py-32 scroll-mt-24">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div className="space-y-5 max-w-2xl">
                <Reveal><Eyebrow>Comprehensive Suite</Eyebrow></Reveal>
                <Reveal delay={0.05}><Heading lead="Everything your business needs" finish="to grow." /></Reveal>
              </div>
              <Reveal delay={0.1}>
                <p className="text-[15px] leading-[1.7] max-w-xs" style={{ color: "var(--text-secondary)" }}>All tools included under one unified subscription by Deployra.</p>
              </Reveal>
            </div>
            <FeatureBento />
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="relative px-4 sm:px-6 py-24 sm:py-32 scroll-mt-24">
          <Ring size={220} shade="iris" className="absolute -left-20 top-24 hidden xl:block opacity-90" />
          <Sphere size={70} shade="azure" className="absolute right-[8%] top-36 hidden xl:block float-y" />
          <div className="mx-auto max-w-6xl">
            <div className="text-center space-y-5 max-w-2xl mx-auto mb-10">
              <Reveal><Eyebrow>Transparent Pricing</Eyebrow></Reveal>
              <Reveal delay={0.05}><Heading lead="Choose the model that" finish="fits you best." /></Reveal>
              <Reveal delay={0.1}>
                <p className="text-[15.5px] leading-[1.7]" style={{ color: "var(--text-secondary)" }}>
                  Pay for software only (if you already have a Meta account), or pick an All-Inclusive Done-For-You Bundle where you pay once.
                </p>
              </Reveal>
            </div>
            <Pricing />
          </div>
        </section>

        {/* FAQ */}
        <section className="px-4 sm:px-6 pb-24 sm:pb-32">
          <div className="mx-auto max-w-6xl grid lg:grid-cols-[0.8fr_1.2fr] gap-10 lg:gap-20">
            <div className="space-y-5">
              <Reveal><Eyebrow>Questions</Eyebrow></Reveal>
              <Reveal delay={0.05}><Heading lead="Good to know" finish="before you start." /></Reveal>
            </div>
            <Reveal delay={0.1}><Faq /></Reveal>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="px-3 sm:px-5 pb-6 scroll-mt-24">
          <div className="relative mx-auto max-w-[1240px] rounded-[28px] sm:rounded-[40px] overflow-hidden px-6 sm:px-12 lg:px-16 py-14 sm:py-20" style={{ background: "radial-gradient(70% 90% at 100% 0%, rgba(106,94,240,0.42), transparent 60%), radial-gradient(50% 70% at 0% 100%, rgba(255,158,107,0.18), transparent 60%), #17171c" }}>
            <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "44px 44px", maskImage: "radial-gradient(ellipse at 70% 30%, #000, transparent 70%)", WebkitMaskImage: "radial-gradient(ellipse at 70% 30%, #000, transparent 70%)" }} />
            <GlassCube size={130} className="absolute right-[8%] top-12 hidden md:block" />
            <Sphere size={54} shade="peach" className="absolute right-[24%] top-[18%] hidden lg:block float-y" />

            <div className="relative grid lg:grid-cols-[1.15fr_0.85fr] gap-12 items-end">
              <div className="space-y-6">
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-medium" style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.8)", border: "1px solid rgba(255,255,255,0.12)" }}>
                  <Globe size={13} /> Developed by Deployra (deployra.in)
                </span>
                <h2 className="text-[36px] sm:text-[50px] lg:text-[58px] leading-[1.03] tracking-[-0.04em] font-medium text-balance" style={{ color: "#fff" }}>
                  Backed by Deployra <span className="font-display italic" style={{ color: "#c9c3ff" }}>Private Limited.</span>
                </h2>
                <p className="text-[15px] leading-[1.75] max-w-xl" style={{ color: "rgba(255,255,255,0.62)" }}>
                  Deployra is an Indian technology company specializing in modern developer cloud platforms, DevOps automation, and enterprise AI tools. Deployra CreatorAI is built with bank-grade reliability, secure credit accounting, and direct Meta API compliance.
                </p>
                <ul className="space-y-3 text-[14px]" style={{ color: "rgba(255,255,255,0.78)" }}>
                  <li className="flex items-center gap-3"><Globe size={15} className="shrink-0 opacity-60" /> Official Website: <a href="https://deployra.in" target="_blank" rel="noreferrer" className="underline underline-offset-4 decoration-white/30 hover:decoration-white" style={{ color: "#fff" }}>deployra.in</a></li>
                  <li className="flex items-start gap-3"><Mail size={15} className="shrink-0 opacity-60 mt-0.5" /> <span>Email: <a href="mailto:support@deployra.in" className="underline underline-offset-4 decoration-white/30 hover:decoration-white" style={{ color: "#fff" }}>support@deployra.in</a> / <a href="mailto:contact@deployra.in" className="underline underline-offset-4 decoration-white/30 hover:decoration-white" style={{ color: "#fff" }}>contact@deployra.in</a></span></li>
                  <li className="flex items-center gap-3"><MapPin size={15} className="shrink-0 opacity-60" /> Corporate Office: Nashik, Maharashtra, India</li>
                </ul>
              </div>

              <div className="rounded-[24px] p-6 sm:p-8 space-y-4" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
                <h3 className="text-[20px] font-semibold tracking-[-0.02em]" style={{ color: "#fff" }}>Have questions before starting?</h3>
                <p className="text-[14px] leading-relaxed" style={{ color: "rgba(255,255,255,0.62)" }}>
                  Our growth specialists can walk you through the ₹10,000 monthly bundle or connect your Meta accounts live.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <a href="mailto:contact@deployra.in?subject=CreatorAI%20Inquiry" className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-full text-[14px] font-medium transition-transform hover:-translate-y-0.5" style={{ background: "#fff", color: "#17171c" }}>
                    <Mail size={15} /> Email Us
                  </a>
                  <Link href="/auth/signup" className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-full text-[14px] font-medium transition-colors hover:bg-white/10" style={{ color: "#fff", border: "1px solid rgba(255,255,255,0.22)" }}>
                    Create Free Account <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="px-4 sm:px-6 pt-14 overflow-hidden">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="flex items-center gap-3">
              <LogoMark size={30} />
              <span className="text-[15px] font-semibold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>Deployra CreatorAI Studio</span>
            </div>
            <nav className="flex flex-wrap items-center gap-x-7 gap-y-3 text-[13.5px]" style={{ color: "var(--text-secondary)" }} aria-label="Footer">
              <Link href="/terms" className="hover:text-[var(--ink)] transition-colors">Terms &amp; Conditions</Link>
              <Link href="/privacy" className="hover:text-[var(--ink)] transition-colors">Privacy Policy</Link>
              <a href="https://deployra.in" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-[var(--ink)] transition-colors">deployra.in <ArrowUpRight size={13} /></a>
              <Link href="/auth/login" className="font-medium" style={{ color: "var(--ink)" }}>Studio Login</Link>
            </nav>
          </div>
          <div className="mt-10 pt-6 flex flex-col sm:flex-row justify-between gap-2 text-[12px]" style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}>
            <p>© {new Date().getFullYear()} Deployra Private Limited. All rights reserved.</p>
            <p>Developed with pride by Deployra · Cloud Infrastructure &amp; AI Marketing Systems</p>
          </div>
        </div>
        <p aria-hidden className="font-display italic text-center leading-[0.8] select-none mt-8 -mb-[0.18em] whitespace-nowrap" style={{ fontSize: "clamp(80px, 19vw, 280px)", color: "transparent", WebkitTextStroke: "1px rgba(23,23,28,0.12)", backgroundImage: "linear-gradient(180deg, rgba(23,23,28,0.07), transparent 85%)", WebkitBackgroundClip: "text", backgroundClip: "text" }}>
          CreatorAI
        </p>
      </footer>
    </div>
  );
}
