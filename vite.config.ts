import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

const WEEK_SECONDS = 7 * 24 * 60 * 60;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      manifest: {
        name: "Rapid Arrivals",
        short_name: "Rapid Arrivals",
        description:
          "When your next Klang Valley bus or train is actually arriving.",
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#f6f6f2",
        theme_color: "#f6f6f2",
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,webmanifest}"],
        runtimeCaching: [
          {
            urlPattern: /\/api\/stops\/[^/]+\/arrivals$/,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "arrivals-v2",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 100, maxAgeSeconds: WEEK_SECONDS },
            },
          },
          {
            urlPattern: /\/api\/stops\?q=/,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "stop-search",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 50, maxAgeSeconds: WEEK_SECONDS },
            },
          },
          {
            urlPattern: /\/api\/routes(\?.*)?$/,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "routes",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 50, maxAgeSeconds: WEEK_SECONDS },
            },
          },
          {
            urlPattern: /\/api\/routes\/[^/]+$/,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "route-detail",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 100, maxAgeSeconds: WEEK_SECONDS },
            },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
  test: {
    globals: true,
    environment: "node",
  },
});
