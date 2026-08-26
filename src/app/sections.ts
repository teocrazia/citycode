/**
 * Definizione delle 6 sezioni dell'app (vedi piano di implementazione).
 * `enabled: false` → la sezione mostra un placeholder "in arrivo".
 * L'ordine qui è l'ordine di build/navigazione.
 */
export type SectionId =
  | "rifiuti"
  | "segnalazioni"
  | "animali"
  | "news"
  | "eventi"
  | "traffico"
  | "treni";

export interface SectionDef {
  id: SectionId;
  path: string;
  label: string;
  /** etichetta breve per la nav in basso */
  short: string;
  icon: string;
  enabled: boolean;
  description: string;
}

export const SECTIONS: SectionDef[] = [
  {
    id: "rifiuti",
    path: "/rifiuti",
    label: "Rifiuti e raccolta",
    short: "Rifiuti",
    icon: "🗑️",
    enabled: true,
    description: "Cosa esporre oggi, calendario, isole ecologiche, ingombranti",
  },
  {
    id: "segnalazioni",
    path: "/segnalazioni",
    label: "Segnalazioni",
    short: "Segnala",
    icon: "📍",
    enabled: true,
    description: "Segnala un disservizio sulla mappa",
  },
  {
    id: "animali",
    path: "/animali",
    label: "Animali",
    short: "Animali",
    icon: "🐾",
    enabled: true,
    description: "Animali smarriti e ritrovati",
  },
  {
    id: "news",
    path: "/news",
    label: "News e avvisi",
    short: "News",
    icon: "📰",
    enabled: true,
    description: "Notizie e avvisi su Esempiopoli",
  },
  {
    id: "eventi",
    path: "/eventi",
    label: "Eventi",
    short: "Eventi",
    icon: "🎉",
    enabled: true,
    description: "Eventi a Esempiopoli",
  },
  {
    id: "traffico",
    path: "/traffico",
    label: "Traffico",
    short: "Traffico",
    icon: "🚦",
    enabled: true,
    description: "Stato delle strade provinciali e avvisi incidenti",
  },
  {
    id: "treni",
    path: "/treni",
    label: "Treni",
    short: "Treni",
    icon: "🚆",
    enabled: true,
    description: "Linea Milano–Mortara in tempo reale",
  },
];
