export type Zona = "centro" | "citta" | "misto";
export type Utenza = "domestica" | "negozi" | "bar_ristoranti";

export interface Via {
  id: string;
  nome: string;
  zona: Zona;
  chiave: string;
  lat: number | null;
  lon: number | null;
  note: string | null;
}

export interface TipoRifiuto {
  codice: string;
  nome: string;
  colore: string;
  icona: string | null;
  ordine: number;
}

export interface Esposizione {
  zona: "centro" | "citta";
  testo_generale: string;
  testo_vetro: string;
}

export interface Centro {
  id: string;
  nome: string;
  indirizzo: string | null;
  lat: number | null;
  lon: number | null;
  materiali: string[];
  orari: Record<string, string> | null;
  accesso: string | null;
  note: string | null;
}

export interface ZoneGeo {
  zona: "centro" | "citta";
  // GeoJSON Feature
  poligono: { geometry: { type: string; coordinates: number[][][] } };
}

/** La "casa" salvata localmente dall'utente. */
export interface Casa {
  viaId: string;
  viaNome: string;
  zona: Zona;
  note: string | null;
  lat?: number | null;
  lon?: number | null;
}

export const UTENZE: { id: Utenza; label: string }[] = [
  { id: "domestica", label: "Domestica" },
  { id: "negozi", label: "Negozi" },
  { id: "bar_ristoranti", label: "Bar & rist." },
];

/** emoji per tipo (UI), in attesa di icone vettoriali dedicate */
export const ICONA_TIPO: Record<string, string> = {
  plastica: "🟡",
  carta: "📰",
  organico: "🍂",
  secco: "🗑️",
  vetro_lattine: "🍷",
  verde: "🌿",
};
