/**
 * Fonte di verità UNICA delle "app" di questa App.
 * Alimenta sia la griglia della Home sia la barra di navigazione in basso (Shell),
 * così i due menu restano sempre allineati (stesse voci, stesso ordine).
 * - `label`  = etichetta lunga (griglia Home)
 * - `short`  = etichetta breve (barra in basso)
 * - `soon`   = sezione "in arrivo" (porta a una pagina placeholder)
 * - `ic`     = chiave dell'icona nel set unico (src/app/icone.tsx)
 * - `icon`   = emoji di scorta, usata solo dove serve un carattere (titoli, Telegram)
 * - `cross`  = usa la croce verde delle farmacie al posto dell'icona
 */
import { Icona } from "./icone";

export interface AppTile {
  label: string;
  short: string;
  icon: string;
  ic: string;
  to: string;
  color: string;
  /** Etichette inglesi (i18n): se assenti, resta l'italiano. */
  en?: { label: string; short: string };
  soon?: boolean;
  cross?: boolean;
}

// L'ordine QUI è quello della griglia in Home e della barra in basso.
// In coda le sezioni temporanee (rassegne e festival): tornano utili solo per qualche settimana.
export const APPS: AppTile[] = [
  { label: "Segnala", short: "Segnala", icon: "📍", to: "/segnalazioni", ic: "segnala", color: "#4867a8", en: { label: "Report an issue", short: "Report" } },
  { label: "Animali", short: "Animali", icon: "🐾", to: "/animali", ic: "animali", color: "#c46a00", en: { label: "Animals", short: "Animals" } },
  { label: "Eventi", short: "Eventi", icon: "🎉", to: "/eventi", ic: "eventi", color: "#c2185b", en: { label: "Events", short: "Events" } },
  { label: "Rifiuti", short: "Rifiuti", icon: "🗑️", to: "/rifiuti", ic: "rifiuti", color: "#2e7d32", en: { label: "Waste", short: "Waste" } },
  { label: "News", short: "News", icon: "📰", to: "/news", ic: "news", color: "#5b4bb5", en: { label: "News", short: "News" } },
  { label: "Traffico", short: "Traffico", icon: "🚦", to: "/traffico", ic: "traffico", color: "#b3261e", en: { label: "Traffic", short: "Traffic" } },
  { label: "Traffico in città", short: "In città", icon: "🚧", to: "/traffico-citta", ic: "traffico-citta", color: "#c2410c", en: { label: "City traffic", short: "City" } },
  { label: "Mappa", short: "Mappa", icon: "🗺️", to: "/mappa", ic: "mappa", color: "#0e7c7b", en: { label: "Map", short: "Map" } },
  { label: "Comunicati stampa", short: "Comunicati", icon: "🗞️", to: "/comunicati", ic: "comunicati", color: "#3d5a80", en: { label: "Press releases", short: "Press" } },
  { label: "Mobilità", short: "Mobilità", icon: "🚗", to: "/mobilita", ic: "mobilita", color: "#1f7a5a", en: { label: "Mobility", short: "Mobility" } },
  { label: "Farmacie", short: "Farmacie", icon: "💊", to: "/farmacie", ic: "farmacia", color: "#1aa251", cross: true, en: { label: "Pharmacies", short: "Pharmacies" } },
  { label: "Stato Pronto Soccorso", short: "Soccorso", icon: "🚑", to: "/pronto-soccorso", ic: "croce", color: "#b3261e", soon: true, en: { label: "ER waiting times", short: "ER" } },
  { label: "Numeri utili", short: "Numeri", icon: "📞", to: "/numeri", ic: "numeri", color: "#36508a", en: { label: "Useful numbers", short: "Numbers" } },
  { label: "Protezione Civile", short: "Allerte", icon: "⚠️", to: "/protezione-civile", ic: "protezione-civile", color: "#c9621a", en: { label: "Civil Protection", short: "Alerts" } },
  { label: "Guida turistica", short: "Guida", icon: "🧭", to: "/guida", ic: "guida", color: "#0e7c7b", en: { label: "City guide", short: "Guide" } },
  { label: "Storia", short: "Storia", icon: "🏰", to: "/storia", ic: "storia", color: "#8a6240", en: { label: "History", short: "History" } },
  { label: "Bar e ristoranti", short: "Ristoranti", icon: "🍽️", to: "/ristoranti", ic: "ristoranti", color: "#be185d", en: { label: "Bars & restaurants", short: "Eat out" } },
  { label: "Comunità", short: "Comunità", icon: "🤝", to: "/comunita", ic: "comunita", color: "#7a5cc0", en: { label: "Community", short: "Community" } },
  { label: "Autobus", short: "Autobus", icon: "🚌", to: "/autobus", ic: "autobus", color: "#1f7a5a", en: { label: "Buses", short: "Buses" } },
  { label: "Treni", short: "Treni", icon: "🚆", to: "/treni", ic: "treni", color: "#7a8194", en: { label: "Trains", short: "Trains" } },
  { label: "Milano", short: "Milano", icon: "🚇", to: "/milano", ic: "milano", color: "#c8102e", en: { label: "Milan", short: "Milan" } },
  { label: "Sport", short: "Sport", icon: "🏀", to: "/sport", ic: "sport", color: "#d35400", en: { label: "Sports", short: "Sports" } },
  { label: "Cinema e teatri", short: "Cinema", icon: "🎬", to: "/cultura", ic: "cultura", color: "#6d5bb5", en: { label: "Cinema & theatres", short: "Cinema" } },
  { label: "Rassegna letteraria", short: "Rassegna letteraria", icon: "📚", to: "/rassegna-letteraria", ic: "rassegna", color: "#8e44ad", en: { label: "Literary Festival", short: "Literary Festival" } },
];

/**
 * Glifo dell'icona: emoji normale, oppure la croce delle farmacie (Greek cross).
 * Per la croce il colore è passato dal contesto (bianca sul quadrato Home, verde nella nav).
 */
export function AppGlyph({ app, crossColor }: { app: AppTile; crossColor?: string }) {
  if (app.cross) {
    return (
      <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden focusable="false" fill={crossColor ?? "currentColor"}>
        <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />
      </svg>
    );
  }
  return <Icona nome={app.ic} size="1em" />;
}

/** Etichetta lunga/corta nella lingua attiva (fallback: italiano). */
export function appLabel(a: AppTile, lingua: string): string {
  return lingua === "en" && a.en ? a.en.label : a.label;
}
export function appShort(a: AppTile, lingua: string): string {
  return lingua === "en" && a.en ? a.en.short : a.short;
}
