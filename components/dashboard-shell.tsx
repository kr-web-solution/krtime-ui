"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import { PageEnter, RouteProgress } from "@/components/busy";
import { PageSkeleton } from "@/components/skeleton";
import { api, ApiError, redirectToLogin } from "@/lib/api";
import {
  type Me,
  type Portal,
  detectPortal,
  normalizeMe,
} from "@/lib/auth";

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return desktop;
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isDesktop = useIsDesktop();
  const [me, setMe] = useState<Me | null>(null);
  const [portal, setPortal] = useState<Portal>("super");
  const [ready, setReady] = useState(false);
  const [navOpen, setNavOpen] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("krtime_portal") as Portal | null;
    (async () => {
      try {
        // api() refreshes via HttpOnly cookie when access JWT (10m) expired
        const meData = normalizeMe(await api<Me>("/api/v1/auth/me"));
        setMe(meData);
        const detected = detectPortal(meData);
        if (stored === "super" || stored === "office") {
          setPortal(stored);
        } else {
          setPortal(detected);
          localStorage.setItem("krtime_portal", detected);
        }
        setReady(true);
      } catch (e) {
        // api() already redirects on real auth failure (401 after refresh).
        // Network blips / API reloads must NOT wipe the session.
        if (e instanceof ApiError && e.status === 401) {
          return;
        }
        if (!localStorage.getItem("krtime_access")) {
          redirectToLogin();
          return;
        }
        setReady(true);
      }
    })();
  }, []);

  // Sync default: open on desktop, closed on mobile
  useEffect(() => {
    setNavOpen(isDesktop);
  }, [isDesktop]);

  // Close drawer only on mobile route changes
  useEffect(() => {
    if (!isDesktop) setNavOpen(false);
  }, [pathname, isDesktop]);

  // Lock body scroll while mobile drawer is open
  useEffect(() => {
    if (isDesktop || !navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [navOpen, isDesktop]);

  if (!ready || !me) {
    return (
      <main className="flex h-dvh items-center justify-center bg-bg p-4 sm:p-6">
        <div className="w-full max-w-5xl">
          <PageSkeleton variant="dashboard" />
        </div>
      </main>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      <RouteProgress />
      <AppSidebar
        me={me}
        portal={portal}
        open={navOpen}
        onClose={() => setNavOpen(false)}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AppHeader
          me={me}
          onMenuClick={() => setNavOpen((v) => !v)}
          navOpen={navOpen}
        />
        <main className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="h-full w-full min-w-0 px-3 py-3 sm:px-4 sm:py-4 lg:px-5 lg:py-5">
            <PageEnter key={pathname}>{children}</PageEnter>
          </div>
        </main>
      </div>
    </div>
  );
}
