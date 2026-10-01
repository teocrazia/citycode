import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { Shell } from "@/app/Shell";
import { Home } from "@/sections/home/Home";
import { ComingSoon } from "@/app/ComingSoon";
import { SECTIONS } from "@/app/sections";
import { FUTURE_TILES } from "@/app/futureTiles";

// Rotte lazy: ogni sezione diventa un chunk separato caricato alla prima visita
// (bundle iniziale più leggero → primo load e Lighthouse migliori). Le sezioni
// esportano funzioni nominate → mappiamo l'export sul default richiesto da lazy.
// Home e Shell restano eager: servono al primo paint.
// deno-lint-ignore no-explicit-any
function pigra<T extends Record<string, any>>(imp: () => Promise<T>, nome: keyof T) {
  return lazy(() => imp().then((m) => ({ default: m[nome] })));
}

const RifiutiSection = pigra(() => import("@/sections/rifiuti/RifiutiSection"), "RifiutiSection");
const SegnalazioniSection = pigra(() => import("@/sections/segnalazioni/SegnalazioniSection"), "SegnalazioniSection");
const SegnalazioneDettaglio = pigra(() => import("@/sections/segnalazioni/SegnalazioneDettaglio"), "SegnalazioneDettaglio");
const AnimaliSection = pigra(() => import("@/sections/animali/AnimaliSection"), "AnimaliSection");
const MappaSection = pigra(() => import("@/sections/mappa/MappaSection"), "MappaSection");
const NewsSection = pigra(() => import("@/sections/news/NewsSection"), "NewsSection");
const EventiSection = pigra(() => import("@/sections/eventi/EventiSection"), "EventiSection");
const TrafficoSection = pigra(() => import("@/sections/traffico/TrafficoSection"), "TrafficoSection");
const TrafficoCittaSection = pigra(() => import("@/sections/traffico-citta/TrafficoCittaSection"), "TrafficoCittaSection");
const AdminSection = pigra(() => import("@/sections/admin/AdminSection"), "AdminSection");
const PostaSection = pigra(() => import("@/sections/posta/PostaSection"), "PostaSection");
const TreniSection = pigra(() => import("@/sections/treni/TreniSection"), "TreniSection");
const GuidaSection = pigra(() => import("@/sections/guida/GuidaSection"), "GuidaSection");
const ComunitaSection = pigra(() => import("@/sections/comunita/ComunitaSection"), "ComunitaSection");
const AutobusSection = pigra(() => import("@/sections/autobus/AutobusSection"), "AutobusSection");
const StoriaSection = pigra(() => import("@/sections/storia/StoriaSection"), "StoriaSection");
const RassegnaSection = pigra(() => import("@/sections/rassegna/RassegnaSection"), "RassegnaSection");
const RistorantiSection = pigra(() => import("@/sections/ristoranti/RistorantiSection"), "RistorantiSection");
const MobilitaSection = pigra(() => import("@/sections/mobilita/MobilitaSection"), "MobilitaSection");
const ProtezioneCivileSection = pigra(() => import("@/sections/protezione-civile/ProtezioneCivileSection"), "ProtezioneCivileSection");
const SportSection = pigra(() => import("@/sections/sport/SportSection"), "SportSection");
const CulturaSection = pigra(() => import("@/sections/cultura/CulturaSection"), "CulturaSection");
const MilanoSection = pigra(() => import("@/sections/milano/MilanoSection"), "MilanoSection");
const FeedbackSection = pigra(() => import("@/sections/feedback/FeedbackSection"), "FeedbackSection");
const FarmacieSection = pigra(() => import("@/sections/farmacie/FarmacieSection"), "FarmacieSection");
const NumeriSection = pigra(() => import("@/sections/home/NumeriSection"), "NumeriSection");
const AccountSection = pigra(() => import("@/sections/account/AccountSection"), "AccountSection");
const PrivacyPolicy = pigra(() => import("@/sections/legal/PrivacyPolicy"), "PrivacyPolicy");
const Regolamento = pigra(() => import("@/sections/legal/Regolamento"), "Regolamento");
const ComunicatiSection = pigra(() => import("@/sections/comunicati/ComunicatiSection"), "ComunicatiSection");
const CookiePolicy = pigra(() => import("@/sections/legal/CookiePolicy"), "CookiePolicy");

const placeholderRoutes = [
  ...SECTIONS.filter((s) => !s.enabled),
  ...FUTURE_TILES,
].map((s) => ({
  path: s.path.slice(1),
  element: <ComingSoon section={s} />,
}));

export const router = createBrowserRouter(
  [
    {
      path: "/",
      // Il fallback Suspense per le rotte lazy è nella Shell (attorno all'Outlet).
      element: <Shell />,
      children: [
        { index: true, element: <Home /> },
        { path: "rifiuti", element: <RifiutiSection /> },
        { path: "segnalazioni", element: <SegnalazioniSection /> },
        { path: "segnalazioni/:id", element: <SegnalazioneDettaglio /> },
        { path: "animali", element: <AnimaliSection /> },
        { path: "mappa", element: <MappaSection /> },
        { path: "mobilita", element: <MobilitaSection /> },
        { path: "protezione-civile", element: <ProtezioneCivileSection /> },
        { path: "sport", element: <SportSection /> },
        { path: "cultura", element: <CulturaSection /> },
        { path: "news", element: <NewsSection /> },
        { path: "eventi", element: <EventiSection /> },
        { path: "traffico", element: <TrafficoSection /> },
        { path: "traffico-citta", element: <TrafficoCittaSection /> },
        { path: "admin", element: <AdminSection /> },
        { path: "posta", element: <PostaSection /> },
        { path: "farmacie", element: <FarmacieSection /> },
        { path: "numeri", element: <NumeriSection /> },
        { path: "account", element: <AccountSection /> },
        { path: "guida", element: <GuidaSection /> },
        { path: "comunita", element: <ComunitaSection /> },
        { path: "autobus", element: <AutobusSection /> },
        { path: "storia", element: <StoriaSection /> },
        { path: "rassegna-letteraria", element: <RassegnaSection /> },
        { path: "ristoranti", element: <RistorantiSection /> },
        { path: "feedback", element: <FeedbackSection /> },
        // Treni: go-live autorizzato dal TMB il 18/07/2026 (nota di scarico responsabilità
        // rimossa dalle policy, nessun disclaimer da inserire).
        { path: "treni", element: <TreniSection /> },
        { path: "milano", element: <MilanoSection /> },
        { path: "privacy", element: <PrivacyPolicy /> },
        { path: "regolamento", element: <Regolamento /> },
        { path: "comunicati", element: <ComunicatiSection /> },
        { path: "cookie", element: <CookiePolicy /> },
        ...placeholderRoutes,
        { path: "*", element: <Navigate to="/" replace /> },
      ],
    },
  ],
  // serve l'app sotto /app/ (vedi `base` in vite.config)
  { basename: import.meta.env.BASE_URL.replace(/\/$/, "") },
);
