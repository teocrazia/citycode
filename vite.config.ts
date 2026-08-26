import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

// https://vite.dev/config/
export default defineConfig({
  // ⬇️ PERSONALIZZA: percorso da cui è servita l'app (es. https://www.tuacittà.it/app/).
  // Se la servi dalla root del dominio, metti base: "/" e aggiorna id/start_url/scope del manifest.
  base: "/app/",
  // rispetta la porta assegnata via env (dev/preview); default 5173 in locale
  server: { port: process.env.PORT ? Number(process.env.PORT) : 5173 },
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      includeAssets: ["favicon.png", "apple-touch-icon.png"],
      manifest: {
        id: "/app/",
        // ⬇️ PERSONALIZZA: nome e descrizione della TUA app (vedi docs/ADATTARE.md)
        name: "Esempiopoli.city",
        short_name: "Esempiopoli.city",
        description:
          "App gratuita per i cittadini di Esempiopoli: rifiuti, segnalazioni, eventi, farmacie di turno, traffico, guida della città.",
        theme_color: "#4867a8",
        background_color: "#e7e7db",
        display: "standalone",
        start_url: "/app/",
        scope: "/app/",
        lang: "it",
        categories: ["utilities", "news", "travel"],
        // Pressione lunga sull'icona (Android/desktop) → scorciatoie ai top task.
        shortcuts: [
          {
            name: "Cosa butto oggi?",
            short_name: "Rifiuti",
            url: "/app/rifiuti",
            icons: [{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Invia una segnalazione",
            short_name: "Segnala",
            url: "/app/segnalazioni",
            icons: [{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Farmacia di turno",
            short_name: "Farmacie",
            url: "/app/farmacie",
            icons: [{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            // Icona maskable DEDICATA: logo nel safe-zone (cerchio Ø80%) su fondo blu pieno,
            // così le forme adattive Android (cerchio/squircle) non tagliano la V.
            src: "pwa-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      injectManifest: {
        // app shell offline; le tile mappa restano online (vedi spec offline).
        // I font sono self-hosted (@fontsource) → entrano nel precache via globPatterns.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
