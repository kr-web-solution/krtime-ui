"use client";

import { krThemeColors, type KRThemeMode } from "./brand";
import { KRLoadingProgress } from "./KRLoadingProgress";

/** Simple centered loading screen — spinner + optional progress. */
export function KRLoadingScreen({
  title = "Loading",
  subtitle,
  progress,
  indeterminate = true,
  mode = "dark",
  fullScreen = true,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  progress?: number;
  indeterminate?: boolean;
  mode?: KRThemeMode;
  fullScreen?: boolean;
  active?: boolean;
  className?: string;
}) {
  const colors = krThemeColors(mode);

  return (
    <div
      className={`flex flex-col items-center justify-center gap-5 ${
        fullScreen ? "min-h-[100dvh] w-full" : "min-h-[40vh] w-full"
      } ${className}`}
      style={{
        background: colors.background,
        borderRadius: fullScreen ? undefined : "1rem",
        padding: fullScreen ? "2rem 1.25rem" : "2rem 1.5rem",
      }}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span
        className="inline-block h-9 w-9 animate-spin rounded-full border-[3px] border-transparent"
        style={{
          borderTopColor: colors.accent,
          borderRightColor: "#F8D858",
          borderBottomColor: "transparent",
          borderLeftColor: colors.accent,
        }}
        aria-hidden
      />

      <div className="space-y-1.5 text-center px-4">
        <p
          className="text-base font-semibold tracking-tight sm:text-lg"
          style={{ color: colors.foreground }}
        >
          {title}
        </p>
        {subtitle ? (
          <p className="text-sm" style={{ color: colors.muted }}>
            {subtitle}
          </p>
        ) : null}
      </div>

      <KRLoadingProgress
        mode={mode}
        progress={progress}
        indeterminate={indeterminate || progress == null}
        label={progress != null ? `${Math.round(progress)}%` : undefined}
      />
    </div>
  );
}
