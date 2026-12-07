/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#182329",
        "ink-soft": "#31434a",
        muted: "#65767a",
        line: "#dbe4e1",
        "line-strong": "#c4d2ce",
        paper: "#ffffff",
        wash: "#eef3f2",
        field: "#f6faf9",
        coral: "#e5664d",
        "coral-deep": "#bb4938",
        "coral-soft": "#ffe4dc",
        teal: "#0c8179",
        "teal-soft": "#d9f0eb",
        "teal-ink": "#0f5f58",
        saffron: "#d79d2c",
        "saffron-soft": "#fff0c9",
        "saffron-ink": "#86601c",
        "blue-soft": "#e2eff4",
        "blue-ink": "#236077",
        danger: "#c2412f",
        "danger-soft": "#fbe4df",
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"DM Sans"', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: "16px",
        control: "11px",
        field: "10px",
      },
      boxShadow: {
        nav: "0 10px 26px -18px rgba(24,35,41,.5)",
        soft: "0 14px 34px -22px rgba(24,35,41,.35)",
        card: "0 26px 60px -34px rgba(24,35,41,.42)",
        coral: "0 14px 28px -12px rgba(229,102,77,.5)",
        inset: "inset 0 1px 0 rgba(255,255,255,.6)",
      },
      letterSpacing: {
        tight: "-0.02em",
        tighter: "-0.035em",
        tightest: "-0.045em",
      },
      maxWidth: {
        measure: "68ch",
      },
    },
  },
  plugins: [],
};
