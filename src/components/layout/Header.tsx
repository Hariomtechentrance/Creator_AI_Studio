"use client";

import { Search, Zap, Settings, LogOut, CreditCard, ChevronRight } from "lucide-react";
import { mobileNav, useMobileNavOpen } from "@/components/layout/mobileNav";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSessionStore } from "@/store/useSessionStore";
import { createClient } from "@/lib/supabase/client";
import NotificationsBell from "@/components/layout/NotificationsBell";
import { openCommandPalette } from "@/components/layout/CommandPalette";
import { matchNav } from "@/components/layout/nav";

function initials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "U") + (name && parts[1] ? parts[1][0] : "")).toUpperCase();
}

export default function Header({ title }: { title?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const profile = useSessionStore((s) => s.profile);
  const section = matchNav(pathname)?.section.title;
  const drawerOpen = useMobileNavOpen();

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // fall through to redirect regardless
    }
    router.push("/auth/login");
    router.refresh();
  };

  return (
    <header className="glass sticky top-0 z-30 flex items-center gap-2 sm:gap-3 px-3 sm:px-6 h-14" style={{ borderBottom: "1px solid var(--border)" }}>
      <button
        onClick={mobileNav.toggle}
        className="lg:hidden w-9 h-9 -ml-0.5 rounded-full flex flex-col items-center justify-center gap-[4.5px] transition-colors hover:bg-white/[0.05]"
        aria-label="Open menu"
        aria-controls="app-sidebar"
        aria-expanded={drawerOpen}
      >
        <span className="block w-[17px] h-[1.5px] rounded-full bg-[var(--ink)]" />
        <span className="block w-[17px] h-[1.5px] rounded-full bg-[var(--ink)]" />
        <span className="block w-[11px] h-[1.5px] rounded-full bg-[var(--ink)] self-start ml-[9.5px]" />
      </button>
      <div className="flex items-center gap-1.5 min-w-0 mr-auto">
        {section && section !== title && (
          <>
            <span className="text-[13px] hidden sm:inline" style={{ color: "var(--text-muted)" }}>{section}</span>
            <ChevronRight size={13} className="hidden sm:inline shrink-0" style={{ color: "var(--text-muted)", opacity: 0.6 }} />
          </>
        )}
        {title && <h1 className="text-[14px] font-semibold text-white truncate tracking-tight">{title}</h1>}
      </div>

      <button
        onClick={openCommandPalette}
        className="hidden md:flex items-center gap-2 h-8 pl-2.5 pr-1.5 rounded-lg text-[13px] transition-colors hover:border-[color:var(--border-strong)]"
        style={{ background: "#fff", border: "1px solid var(--border-light)", color: "var(--text-muted)", minWidth: 220, borderRadius: 999 }}
        aria-label="Search (Command K)"
      >
        <Search size={14} />
        <span>Search or jump to…</span>
        <span className="ml-auto flex gap-1"><span className="kbd">⌘</span><span className="kbd">K</span></span>
      </button>
      <button onClick={openCommandPalette} className="md:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/[0.05]" aria-label="Search">
        <Search size={17} style={{ color: "var(--text-secondary)" }} />
      </button>

      {profile && (
        <Link
          href="/pricing"
          className="hidden sm:flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium tabular-nums transition-colors hover:bg-white/[0.04]"
          style={{ background: "#fff", border: "1px solid var(--border-light)", color: "var(--text-primary)" }}
          title="Credits left"
        >
          <Zap size={13} style={{ color: "var(--gold)" }} fill="currentColor" fillOpacity={0.25} />
          {profile.credits.toLocaleString("en-IN")}
        </Link>
      )}

      <NotificationsBell userId={profile?.id ?? null} />

      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="rounded-full outline-none transition-transform active:scale-95" aria-label="Account menu">
            {profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" style={{ boxShadow: "0 0 0 1px var(--border-light)" }} />
            ) : (
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold text-[#fff]"
                style={{ background: "linear-gradient(145deg, #3d3e46, #17171c)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.15), 0 0 0 2px #fff, 0 0 0 3px var(--border-light)" }}
              >
                {initials(profile?.full_name, profile?.email)}
              </span>
            )}
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={8} className="menu w-60">
            <div className="px-2.5 py-2">
              <p className="text-[13px] font-medium text-white truncate">{profile?.full_name || "Your account"}</p>
              {profile?.email && <p className="text-[12px] truncate" style={{ color: "var(--text-muted)" }}>{profile.email}</p>}
            </div>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item onSelect={() => router.push("/settings")} className="menu-item">
              <Settings size={14} /> Settings
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => router.push("/pricing")} className="menu-item">
              <CreditCard size={14} /> Plans & credits
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item onSelect={handleSignOut} className="menu-item">
              <LogOut size={14} /> Sign out
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}
