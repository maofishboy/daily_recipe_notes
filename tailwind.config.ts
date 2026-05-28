import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        sand: "#f4efe7",
        clay: "#d6c3ac",
        bark: "#6f5a45",
        ink: "#2c2824",
        moss: "#6d735c",
        linen: "#fffdf8"
      },
      boxShadow: {
        paper: "0 18px 50px rgba(56, 44, 33, 0.12)"
      },
      borderRadius: {
        panel: "18px"
      },
      fontFamily: {
        sans: ["Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "sans-serif"],
        serif: ["Iowan Old Style", "Georgia", "serif"]
      }
    }
  },
  plugins: []
};

export default config;
