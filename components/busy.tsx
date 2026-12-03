"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** Compact brand spinner for buttons and inline status. */
export function Spinner({
  className = "h-4 w-4",
  tone = "current",
}: {
  className?: string;
  tone?: "current" | "primary" | "white";
}) {
  const color =
    tone === "primary"
      ? "border-primary border-t-transparent"
      : tone === "white"
        ? "border-white/80 border-t-transparent"
        : "border-current border-t-transparent";
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 ${color} ${className}`}
      aria-hidden
    />
  );
}

/** Button / action label with spinner while busy. */
export function BusyLabel({
  busy,
  idle,
  busyText,
}: {
  busy: boolean;
  idle: string;
  busyText?: string;
}) {
  if (!busy) return <>{idle}</>;
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <Spinner className="h-3.5 w-3.5" tone="white" />
      <span>{busyText ?? idle}</span>
    </span>
  );
}

/**
 * Soft glass overlay while a form/card action runs.
 * Keeps layout stable and blocks double-clicks without freezing the shell.
 */
export function SoftBusyOverlay({
  busy,
  label = "Working…",
  children,
  className = "",
}: {
  busy: boolean;
  label?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      {children}
      {busy ? (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center rounded-[inherit] bg-surface/70 backdrop-blur-[2px] animate-kr-fade-in"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-sm">
            <Spinner className="h-5 w-5" tone="primary" />
            <span className="text-sm font-medium text-ink">{label}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Thin top progress bar for route / long waits. */
export function TopProgressBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[80] h-0.5 overflow-hidden bg-primary/15"
      role="progressbar"
      aria-label="Loading"
      aria-busy="true"
    >
      <div className="h-full w-1/3 animate-[kr-progress-indeterminate_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-primary via-accent to-primary" />
    </div>
  );
}

/** Shows a brief progress bar whenever the Next.js pathname changes. */
export function RouteProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);

  useEffect(() => {
    setActive(true);
    const done = window.setTimeout(() => setActive(false), 450);
    return () => window.clearTimeout(done);
  }, [pathname]);

  return <TopProgressBar active={active} />;
}

/** Gentle enter animation for page content after skeleton. */
export function PageEnter({ children }: { children: React.ReactNode }) {
  return <div className="animate-kr-fade-up">{children}</div>;
}
