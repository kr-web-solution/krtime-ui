import type { Config } from "tailwindcss";
import tokens from "./tokens.json";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--color-bg)",
        surface: "var(--color-surface)",
        "surface-2": "var(--color-surface-2)",
        border: "var(--color-border)",
        ink: "var(--color-text)",
        muted: "var(--color-text-muted)",
        primary: "var(--color-primary)",
        "primary-contrast": "var(--color-primary-contrast)",
        accent: "var(--color-accent)",
        success: "var(--color-success)",
        warning: "var(--color-warning)",
        danger: "var(--color-danger)",
      },
      borderRadius: {
        card: `${tokens.shape.radiusCard}px`,
        control: `${tokens.shape.radiusControl}px`,
        chip: `${tokens.shape.radiusChip}px`,
      },
      transitionDuration: {
        micro: `${tokens.motion.micro}ms`,
        standard: `${tokens.motion.standard}ms`,
        emphasis: `${tokens.motion.emphasis}ms`,
        page: `${tokens.motion.page}ms`,
      },
      fontFamily: {
        sans: ["var(--font-manrope)", "system-ui", "sans-serif"],
        display: ["var(--font-outfit)", "var(--font-manrope)", "system-ui", "sans-serif"],
        tamil: ["var(--font-noto-tamil)", "var(--font-manrope)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
