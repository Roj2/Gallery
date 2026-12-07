/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        "surface-2": "var(--surface-2)",
        elevated: "var(--elevated)",
        separator: "var(--separator)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        fill: "var(--fill)",
        "fill-strong": "var(--fill-strong)",
        danger: "var(--danger)",
        "danger-soft": "var(--danger-soft)",
        scrim: "var(--scrim)",
        chip: "var(--chip)",
      },
      fontFamily: {
        sans: "var(--font)",
      },
      boxShadow: {
        pop: "var(--shadow-pop)",
        sheet: "var(--shadow-sheet)",
      },
    },
  },
  plugins: [],
};
