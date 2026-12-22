/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}", "../shared/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "#03173a",
          "navy-deep": "#072a5c",
          blue: "#0066ff",
          azure: "#00a3ff",
          ink: "#0A1F3C",
          gold: "#ffb400",
          "gold-light": "#ffd34d",
          green: "#00875a",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          muted: "#F3F6FB",
          paper: "#f4f8ff",
          ice: "#eaf3ff",
        },
      },
      fontFamily: {
        archivo: ["Archivo", "system-ui", "sans-serif"],
        public: ["Public Sans", "system-ui", "sans-serif"],
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-18px)" },
        },
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
      },
      animation: {
        float: "float 3.5s ease-in-out infinite",
        "float-slow": "float 4.2s ease-in-out infinite",
        "float-fast": "float 2.8s ease-in-out infinite",
        marquee: "marquee 30s linear infinite",
      },
    },
  },
  plugins: [],
};
