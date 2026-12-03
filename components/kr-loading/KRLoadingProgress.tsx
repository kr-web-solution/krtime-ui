"use client";

import { krThemeColors, type KRThemeMode } from "./brand";

export function KRLoadingProgress({
  progress = 0,
  indeterminate = false,
  mode = "dark",
  className = "",
  label,
}: {
  progress?: number;
  indeterminate?: boolean;
  mode?: KRThemeMode;
  className?: string;
  label?: string;
}) {
  const colors = krThemeColors(mode);
  const pct = Math.max(0, Math.min(100, progress));

  return (
    <div
      className={`w-[min(48vw,180px)] ${className}`}
      role="progressbar"
      aria-valuenow={indeterminate ? undefined : pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Loading"}
    >
      <div
        className="h-2 overflow-hidden rounded-full sm:h-2.5"
        style={{ background: colors.track }}
      >
        <div
          className={
            indeterminate
              ? "h-full w-1/3 animate-[kr-progress-indeterminate_1.4s_ease-in-out_infinite] rounded-full"
              : "h-full rounded-full transition-[width] duration-300 ease-out"
          }
          style={{
            width: indeterminate ? undefined : `${pct}%`,
            background: `linear-gradient(90deg, ${colors.accent}, #F8D858)`,
          }}
        />
      </div>
      {label ? (
        <p className="mt-2 text-center text-xs" style={{ color: colors.muted }}>
          {label}
        </p>
      ) : null}
    </div>
  );
}
