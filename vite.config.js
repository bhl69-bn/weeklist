import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  server: {
    watch: {
      // The Android project and the archived apps are not part of the web
      // build; watching them causes pointless reloads after `cap sync`.
      ignored: ["**/android/**", "**/archive/**", "**/buy-it-app/**", "**/dist/**"],
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null,
      // public/manifest.webmanifest is hand-written and shared with the
      // Android build, so the plugin only generates the service worker.
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest,woff,woff2}"],
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
});
