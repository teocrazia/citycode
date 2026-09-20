/**
 * Fonte di verità UNICA delle "app" di questa App.
 * Alimenta sia la griglia della Home sia la barra di navigazione in basso (Shell),
 * così i due menu restano sempre allineati (stesse voci, stesso ordine).
 * - `label`  = etichetta lunga (griglia Home)
 * - `short`  = etichetta breve (barra in basso)
 * - `soon`   = sezione "in arrivo" (porta a una pagina placeholder)
 * - `cross`  = usa la croce verde delle farmacie come icona (al posto dell'emoji)
 */
export interface AppTile {
  label: string;
  short: string;
  icon: string;
  to: string;
  color: string;
  /** Etichette inglesi (i18n): se assenti, resta l'italiano. */
  en?: { label: string; short: string };
  soon?: boolean;
  cross?: boolean;
}

export const APPS: AppTile[] = [
  { label: "Rifiuti", short: "Rifiuti", icon: "🗑️", to: "/rifiuti", color: "#2e7d32", en: { label: "Waste", short: "Waste" } },
  { label: "Segnala", short: "Segnala", icon: "📍", to: "/segnalazioni", color: "#4867a8", en: { label: "Report an issue", short: "Report" } },
  { label: "Animali", short: "Animali", icon: "🐾", to: "/animali", color: "#c46a00", en: { label: "Animals", short: "Animals" } },
  { label: "News", short: "News", icon: "📰", to: "/news", color: "#5b4bb5", en: { label: "News", short: "News" } },
  { label: "Comunicati stampa", short: "Comunicati", icon: "🗞️", to: "/comunicati", color: "#3d5a80", en: { label: "Press releases", short: "Press" } },
  { label: "Eventi", short: "Eventi", icon: "🎉", to: "/eventi", color: "#c2185b", en: { label: "Events", short: "Events" } },
  { label: "Guida turistica", short: "Guida", icon: "🧭", to: "/guida", color: "#0e7c7b", en: { label: "City guide", short: "Guide" } },
  { label: "Storia", short: "Storia", icon: "🏰", to: "/storia", color: "#8a6240", en: { label: "History", short: "History" } },
  { label: "Rassegna letteraria", short: "Letteratura", icon: "📚", to: "/rassegna-letteraria", color: "#8e44ad", en: { label: "Literary Festival", short: "Books" } },
  { label: "Bar e ristoranti", short: "Ristoranti", icon: "🍽️", to: "/ristoranti", color: "#be185d", en: { label: "Bars & restaurants", short: "Eat out" } },
  { label: "Traffico", short: "Traffico", icon: "🚦", to: "/traffico", color: "#b3261e", en: { label: "Traffic", short: "Traffic" } },
  { label: "Traffico in città", short: "In città", icon: "🚧", to: "/traffico-citta", color: "#c2410c", en: { label: "City traffic", short: "City" } },
  { label: "Mappa", short: "Mappa", icon: "🗺️", to: "/mappa", color: "#0e7c7b", en: { label: "Map", short: "Map" } },
  { label: "Mobilità", short: "Mobilità", icon: "🚗", to: "/mobilita", color: "#1f7a5a", en: { label: "Mobility", short: "Mobility" } },
  { label: "Farmacie", short: "Farmacie", icon: "💊", to: "/farmacie", color: "#1aa251", cross: true, en: { label: "Pharmacies", short: "Pharmacies" } },
  { label: "Numeri utili", short: "Numeri", icon: "📞", to: "/numeri", color: "#36508a", en: { label: "Useful numbers", short: "Numbers" } },
  { label: "Protezione Civile", short: "Allerte", icon: "⚠️", to: "/protezione-civile", color: "#c9621a", en: { label: "Civil Protection", short: "Alerts" } },
  { label: "Comunità", short: "Comunità", icon: "🤝", to: "/comunita", color: "#7a5cc0", en: { label: "Community", short: "Community" } },
  { label: "Autobus", short: "Autobus", icon: "🚌", to: "/autobus", color: "#1f7a5a", en: { label: "Buses", short: "Buses" } },
  { label: "Sport", short: "Sport", icon: "🏀", to: "/sport", color: "#d35400", en: { label: "Sports", short: "Sports" } },
  { label: "Cinema e teatri", short: "Cinema", icon: "🎬", to: "/cultura", color: "#6d5bb5", en: { label: "Cinema & theatres", short: "Cinema" } },
  { label: "Milano", short: "Milano", icon: "🚇", to: "/milano", color: "#c8102e", en: { label: "Milan", short: "Milan" } },
  { label: "Stato Pronto Soccorso", short: "Soccorso", icon: "🚑", to: "/pronto-soccorso", color: "#b3261e", soon: true, en: { label: "ER waiting times", short: "ER" } },
  { label: "Treni", short: "Treni", icon: "🚆", to: "/treni", color: "#7a8194", en: { label: "Trains", short: "Trains" } },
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
  return <>{app.icon}</>;
}

/** Etichetta lunga/corta nella lingua attiva (fallback: italiano). */
export function appLabel(a: AppTile, lingua: string): string {
  return lingua === "en" && a.en ? a.en.label : a.label;
}
export function appShort(a: AppTile, lingua: string): string {
  return lingua === "en" && a.en ? a.en.short : a.short;
}
