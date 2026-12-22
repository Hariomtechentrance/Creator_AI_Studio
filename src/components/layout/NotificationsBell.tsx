"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bell, CheckCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getNotifications, getUnreadCount, markAsRead, markAllAsRead } from "@/lib/supabase/notifications";
import { useSessionStore } from "@/store/useSessionStore";
import type { Notification } from "@/types/database";

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function NotificationsBell({ userId }: { userId: string | null }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const orgId = useSessionStore((s) => s.org?.id ?? null);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const refresh = () =>
      Promise.all([getNotifications(supabase, userId, 5), getUnreadCount(supabase, userId)]).then(
        ([list, count]) => {
          setNotifications(list);
          setUnreadCount(count);
        },
      );

    refresh();

    // No scheduler is deployed for this app, so overdue-task notifications
    // are generated opportunistically on page load rather than on a real
    // cron — see api/automations/check-overdue.
    if (orgId) {
      fetch("/api/automations/check-overdue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId }),
      })
        .then((res) => res.json())
        .then((data) => { if (data.notified > 0) refresh(); })
        .catch(() => {});
    }
  }, [userId, orgId]);

  const handleItemClick = async (n: Notification) => {
    if (n.is_read) return;
    setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    setUnreadCount((c) => Math.max(0, c - 1));
    const supabase = createClient();
    await markAsRead(supabase, n.id);
  };

  const handleMarkAllRead = async () => {
    if (!userId) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    const supabase = createClient();
    await markAllAsRead(supabase, userId);
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors hover:bg-white/[0.06]"
          style={{ background: "rgba(23,23,28,0.035)", border: "1px solid var(--border-light)" }}
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          <Bell size={15} style={{ color: "var(--text-secondary)" }} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full pulse-dot" style={{ background: "var(--accent-light)", boxShadow: "0 0 0 2px var(--bg-primary)" }} />
          )}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="menu w-[340px] p-1.5">
          <div className="flex items-center justify-between px-2.5 pt-1.5 pb-2">
            <span className="text-[13px] font-semibold text-white">Notifications</span>
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="flex items-center gap-1 text-[12px] font-medium transition-colors hover:text-white" style={{ color: "var(--accent-text)" }}>
                <CheckCheck size={12} /> Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8">
              <span className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "rgba(23,23,28,0.04)", border: "1px solid var(--border)" }}>
                <Bell size={15} style={{ color: "var(--text-muted)" }} />
              </span>
              <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>You&apos;re all caught up</p>
            </div>
          ) : (
            notifications.map((n) => (
              <DropdownMenu.Item key={n.id} onSelect={(e) => { e.preventDefault(); handleItemClick(n); }} className="menu-item items-start">
                <span className="w-1.5 h-1.5 rounded-full shrink-0 mt-[7px]" style={{ background: n.is_read ? "transparent" : "var(--accent-light)" }} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-snug" style={{ color: n.is_read ? "var(--text-muted)" : "var(--text-primary)" }}>{n.title}</p>
                  <p className="text-[11.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>{timeAgo(n.created_at)}</p>
                </div>
              </DropdownMenu.Item>
            ))
          )}

          <DropdownMenu.Separator className="menu-separator" />
          <DropdownMenu.Item asChild>
            <Link href="/notifications" className="menu-item justify-center text-[12.5px] font-medium">
              View all notifications
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
