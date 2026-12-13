"use client";

import { LogoMark } from "@/components/layout/LogoMark";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, Plus, X } from "lucide-react";
import OrgSwitcher from "@/components/layout/OrgSwitcher";
import { useSessionStore } from "@/store/useSessionStore";
import { NAV_SECTIONS, matchNav } from "@/components/layout/nav";
import { mobileNav, useMobileNavOpen } from "@/components/layout/mobileNav";

export { LogoMark };

export default function Sidebar() {
  const pathname = usePathname();
  const org = useSessionStore((s) => s.org);
  const whiteLabelName = org?.white_label_enabled ? org.white_label_name : null;
  const activeHref = matchNav(pathname)?.item.href ?? null;
  const drawerOpen = useMobileNavOpen();

  // The drawer closes whenever the route changes, and Escape closes it too.
  useEffect(() => { mobileNav.close(); }, [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") mobileNav.close(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [drawerOpen]);

  const [closed, setClosed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV_SECTIONS.map((s) => [s.title, s.defaultOpen === false])),
  );

  return (
    <>
    {/* Scrim behind the drawer on small screens */}
    <div
      className={`lg:hidden fixed inset-0 z-40 transition-opacity duration-300 ${drawerOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`}
      style={{ background: "rgba(23,23,28,0.32)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)" }}
      onClick={mobileNav.close}
      aria-hidden
    />
    <aside
      id="app-sidebar"
      className={`fixed left-0 top-0 h-[100dvh] w-[272px] lg:w-60 flex flex-col z-50 lg:z-40 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:translate-x-0 ${drawerOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}
      style={{ background: "var(--bg-secondary)", borderRight: "1px solid var(--border)" }}
      aria-label="Sidebar"
    >
      {/* Brand */}
      <div className="h-14 flex items-center gap-2.5 px-4 shrink-0">
        <LogoMark />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-white leading-none tracking-tight truncate">{whiteLabelName || "GrowthPilot"}</p>
          <p className="text-[11px] mt-1 leading-none" style={{ color: "var(--text-muted)" }}>
            {whiteLabelName ? "Powered by GrowthPilot" : "AI Growth OS"}
          </p>
        </div>
        <button onClick={mobileNav.close} className="lg:hidden btn-ghost p-1.5 -mr-1" aria-label="Close menu"><X size={17} /></button>
      </div>

      {/* Create */}
      <div className="px-3 pb-2 shrink-0">
        <Link href="/content" className="btn-primary w-full py-2 text-[13px]">
          <Plus size={15} strokeWidth={2.4} /> Create content
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3 pt-1" style={{ scrollbarWidth: "none" }} aria-label="Main">
        {NAV_SECTIONS.map((section) => {
          const isClosed = closed[section.title] && !section.items.some((i) => i.href === activeHref);
          return (
            <div key={section.title} className="mt-3 first:mt-1">
              <button
                onClick={() => setClosed((c) => ({ ...c, [section.title]: !isClosed }))}
                className="group w-full flex items-center gap-1 px-2 py-1 rounded-md text-left"
                aria-expanded={!isClosed}
              >
                <span className="text-[11.5px] font-medium" style={{ color: "var(--text-muted)" }}>{section.title}</span>
                <ChevronRight
                  size={11}
                  className="opacity-0 group-hover:opacity-100 transition-all duration-200"
                  style={{ color: "var(--text-muted)", transform: isClosed ? "none" : "rotate(90deg)" }}
                />
              </button>

              <AnimatePresence initial={false}>
                {!isClosed && (
                  <motion.ul
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden space-y-px mt-0.5"
                  >
                    {section.items.map((item) => {
                      const active = item.href === activeHref;
                      const Icon = item.icon;
                      return (
                        <li key={item.href} className="relative">
                          {active && (
                            <motion.span
                              layoutId="sidebar-active"
                              className="absolute inset-0 rounded-lg"
                              style={{ background: "#fff", boxShadow: "0 1px 2px rgba(23,23,28,0.06), 0 0 0 1px rgba(23,23,28,0.06)" }}
                              transition={{ type: "spring", stiffness: 500, damping: 38 }}
                            >
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full" style={{ background: "var(--accent)" }} />
                            </motion.span>
                          )}
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className="relative flex items-center gap-2.5 h-9 lg:h-8 px-2.5 rounded-lg text-[13.5px] lg:text-[13px] transition-colors duration-150 hover:bg-white/[0.04]"
                            style={{ color: active ? "var(--text-primary)" : "var(--text-secondary)", fontWeight: active ? 550 : 450 }}
                          >
                            <Icon size={15} strokeWidth={active ? 2.1 : 1.8} className="shrink-0 transition-colors" style={{ color: active ? "var(--accent-text)" : "var(--text-muted)" }} />
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.tag && (
                              <span className="text-[10px] font-medium px-1.5 py-px rounded" style={{ color: "var(--text-muted)", background: "rgba(23,23,28,0.05)", border: "1px solid var(--border)" }}>
                                {item.tag}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      {/* Business switcher */}
      <div className="shrink-0 p-2.5" style={{ borderTop: "1px solid var(--border)" }}>
        <OrgSwitcher />
      </div>
    </aside>
    </>
  );
}
