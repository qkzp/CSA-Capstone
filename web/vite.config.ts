import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    // Installable app ("Add to Home Screen") that opens instantly and keeps
    // working with no signal: the app shell is cached by a service worker, and
    // Firestore's own offline cache holds the data.
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "MOT Carline",
        short_name: "Carline",
        description: "Car rider dismissal for MOT staff",
        theme_color: "#12233A",
        background_color: "#12233A",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // Latin only: the other Inter subsets download on demand if ever needed.
        globIgnores: ["**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*"],
        navigateFallback: "/index.html",
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // Firebase changes rarely: its own chunk stays cached across app updates.
        manualChunks: (id) => (id.includes("node_modules/@firebase") || id.includes("node_modules/firebase") ? "firebase" : undefined),
      },
    },
  },
});
