import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
// Em GitHub Pages o app mora em /ClaraEscalas/; o workflow define CLARA_BASE.
const base = process.env.CLARA_BASE ?? "/";

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: "auto",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "CLARA — Escala da equipe",
        short_name: "CLARA",
        description: "Escala de trabalho e folgas da equipe, inclusive aos domingos.",
        theme_color: "#1f5f4f",
        background_color: "#f6f3ec",
        display: "standalone",
        lang: "pt-BR",
        start_url: base,
        scope: base,
        icons: [
          {
            src: "icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff2,png}"],
        maximumFileSizeToCacheInBytes: 4000000,
      },
    }),
  ],
  test: { include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (
              id.includes("/react") ||
              id.includes("\\react") ||
              id.includes("scheduler")
            )
              return "react-vendor";
            if (id.includes("zod") || id.includes("dexie"))
              return "data-vendor";
            if (id.includes("html-to-image")) return "report-vendor";
          }
        },
      },
    },
  },
});
