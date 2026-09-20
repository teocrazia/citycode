/// <reference lib="webworker" />
// Service worker custom (injectManifest): precache app-shell come prima (Workbox) +
// gestione delle notifiche push (promemoria rifiuti).
import { precacheAndRoute, createHandlerBoundToURL } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { NetworkFirst } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { clientsClaim } from "workbox-core";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<unknown> };

// Precache dell'app-shell (lista iniettata da vite-plugin-pwa).
precacheAndRoute(self.__WB_MANIFEST);

// SPA: naviga sempre verso index.html (come navigateFallback).
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// --- Offline onesto: cache dei DATI pubblici (news, eventi, farmacie, bacheche…) ---
// Stale-while-revalidate sulle GET REST di Supabase: risposta subito dalla cache (anche
// offline) e aggiornamento in background. SOLO richieste anonime: se il Bearer è un token
// utente (≠ anon key) NON si cache-a, per non far rivedere dati personali a un altro
// utente sullo stesso dispositivo dopo il logout.
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
if (SUPA_URL) {
  const supaOrigin = new URL(SUPA_URL).origin;
  registerRoute(
    ({ url, request }) => {
      if (url.origin !== supaOrigin || !url.pathname.startsWith("/rest/")) return false;
      if (request.method !== "GET") return false;
      const authz = request.headers.get("Authorization");
      const token = authz?.startsWith("Bearer ") ? authz.slice(7) : null;
      return !token || token === ANON_KEY; // solo letture anonime
    },
    // Rete prima, cache solo se la rete non risponde (offline o oltre 5 secondi). Prima era
    // stale-while-revalidate: la risposta arrivava SUBITO dalla cache, anche vecchia di tre giorni,
    // e l'app la mostrava come attuale — per esempio «Nessun evento» sul traffico in città
    // (VERIFICA-SICUREZZA S7). Le sezioni con dati che cambiano mostrano l'ora dell'ultimo controllo.
    new NetworkFirst({
      cacheName: "supabase-dati",
      networkTimeoutSeconds: 5,
      plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 3 * 24 * 3600 })],
    }),
  );
}

self.skipWaiting();
clientsClaim();

// --- Notifiche push (promemoria rifiuti) ---
self.addEventListener("push", (event: PushEvent) => {
  let d: { title?: string; body?: string; url?: string; tag?: string } = {};
  try { d = event.data?.json() ?? {}; } catch { d = { body: event.data?.text() }; }
  const title = d.title || "Esempiopoli.city";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || "",
      icon: "/app/pwa-192x192.png",
      badge: "/app/pwa-192x192.png",
      tag: d.tag || "esempiopoli",
      data: { url: d.url || "/app/rifiuti" },
    }),
  );
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const url = (event.notification.data?.url as string) || "/app/";
  // URL assoluta (es. link mappa di un incidente) → apri in nuova finestra, senza sostituire l'app.
  const esterna = /^https?:\/\//i.test(url);
  event.waitUntil(
    esterna
      ? self.clients.openWindow(url).then(() => undefined)
      : self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cl) => {
          for (const c of cl) {
            if ("focus" in c) { (c as WindowClient).navigate(url); return (c as WindowClient).focus(); }
          }
          return self.clients.openWindow(url);
        }).then(() => undefined),
  );
});
