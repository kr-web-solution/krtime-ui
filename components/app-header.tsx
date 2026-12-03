"use client";

import { GoSidebarCollapse, GoSidebarExpand } from "react-icons/go";

import { NotificationBell } from "@/components/notification-bell";
import { api } from "@/lib/api";
import type { Me } from "@/lib/auth";

export function AppHeader({
  me,
  onMenuClick,
  navOpen,
}: {
  me: Me | null;
  onMenuClick: () => void;
  navOpen: boolean;
}) {
  function logout() {
    void api("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    localStorage.removeItem("krtime_access");
    localStorage.removeItem("krtime_portal");
    window.location.href = "/";
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 sm:gap-4 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink hover:bg-surface-2 hover:text-primary"
          aria-label={navOpen ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={navOpen}
          title={navOpen ? "Collapse nav" : "Expand nav"}
        >
          {navOpen ? (
            <GoSidebarCollapse className="h-5 w-5" aria-hidden />
          ) : (
            <GoSidebarExpand className="h-5 w-5" aria-hidden />
          )}
        </button>
        <input
          type="search"
          placeholder="Search…"
          className="w-full min-w-0 max-w-md rounded-control border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink outline-none ring-primary placeholder:text-muted focus:ring-2"
          readOnly
          aria-label="Search"
        />
      </div>
      <div className="flex shrink-0 items-center gap-2 text-sm sm:gap-3">
        <NotificationBell />
        <div className="hidden text-right md:block">
          <p className="font-medium text-ink">{me?.full_name ?? "…"}</p>
          <p className="text-xs text-muted">{me?.email}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-control border border-border px-2.5 py-1.5 text-ink transition hover:border-primary hover:text-primary sm:px-3"
        >
          Log out
        </button>
      </div>
    </header>
  );
}
