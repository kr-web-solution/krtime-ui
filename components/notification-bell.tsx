"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HiOutlineBell } from "react-icons/hi2";

import { api } from "@/lib/api";

type Notif = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

/** WhatsApp-style inbox bell for the admin shell. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [count, setCount] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, unread] = await Promise.all([
        api<Notif[]>("/api/v1/notifications"),
        api<{ count: number }>("/api/v1/notifications/unread-count"),
      ]);
      setItems(list.slice(0, 20));
      setCount(unread.count);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 20000);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  async function markAll() {
    try {
      await api("/api/v1/notifications/read-all", { method: "POST" });
      setCount(0);
      setItems((rows) =>
        rows.map((r) => ({ ...r, read_at: r.read_at ?? new Date().toISOString() })),
      );
    } catch {
      /* ignore */
    }
  }

  async function openOne(n: Notif) {
    if (!n.read_at) {
      try {
        await api(`/api/v1/notifications/${n.id}/read`, { method: "POST" });
        setCount((c) => Math.max(0, c - 1));
        setItems((rows) =>
          rows.map((r) =>
            r.id === n.id ? { ...r, read_at: new Date().toISOString() } : r,
          ),
        );
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void refresh();
        }}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-control text-ink hover:bg-surface-2 hover:text-primary"
        aria-label="Notifications"
        title="Notifications"
      >
        <HiOutlineBell className="h-5 w-5" aria-hidden />
        {count > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[min(92vw,360px)] overflow-hidden rounded-card border border-border bg-surface shadow-lg animate-kr-fade-up">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            {count > 0 ? (
              <button
                type="button"
                onClick={() => void markAll()}
                className="text-xs text-primary"
              >
                Mark all read
              </button>
            ) : null}
          </div>
          <ul className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted">
                No notifications yet
              </li>
            ) : (
              items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openOne(n)}
                    className={`flex w-full flex-col gap-0.5 border-b border-border px-3 py-2.5 text-left transition hover:bg-surface-2 ${
                      n.read_at ? "opacity-70" : "bg-primary/5"
                    }`}
                  >
                    <span className="text-sm font-medium text-ink">{n.title}</span>
                    <span className="line-clamp-2 text-xs text-muted">{n.body}</span>
                    <span className="text-[10px] text-muted">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
