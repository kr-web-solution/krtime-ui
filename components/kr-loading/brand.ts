/** Exact KRWS mark colors sampled from the original logo PNG. */
export const KR_BRAND = {
  red: "#F83028",
  yellow: "#F8D858",
  white: "#F8F8F8",
  black: "#000000",
  darkBg: "#050505",
  lightBg: "#F5F6FA",
  ink: "#111111",
  mutedDark: "#9CA3AF",
  mutedLight: "#6B7280",
} as const;

export type KRThemeMode = "dark" | "light";

export function krThemeColors(mode: KRThemeMode) {
  const dark = mode === "dark";
  return {
    background: dark ? KR_BRAND.darkBg : KR_BRAND.lightBg,
    foreground: dark ? KR_BRAND.white : KR_BRAND.ink,
    muted: dark ? KR_BRAND.mutedDark : KR_BRAND.mutedLight,
    track: dark ? "#1F1F1F" : "#E5E7EB",
    accent: KR_BRAND.red,
  };
}
