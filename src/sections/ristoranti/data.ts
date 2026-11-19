import { supabase } from "@/shared/supabase/client";

/**
 * Bar e ristoranti (migration 0090). Dati da OpenStreetMap (function locali-osm, cron settimanale),
 * più eventuali righe di un vostro elenco (fonte 'elenco').
 * Niente Google Places: i suoi dati non si possono salvare né mostrare su una mappa non Google.
 * Per orari, foto e recensioni si rimanda a Google Maps con un link (consentito, non salva nulla).
 */

// PERSONALIZZA: nome della città, aggiunto alla ricerca su Google Maps per evitare omonimi.
export const CITTA = "Esempiopoli"; // DATI D'ESEMPIO

export type CategoriaRist = "ristorante" | "pizzeria" | "bar" | "gelateria" | "pub";

export interface Locale {
  id: string;
  nome: string;
  categoria: CategoriaRist;
  via: string | null;
  civico: string | null;
  lat: number;
  lng: number;
  precisione: string;
  telefono: string | null;
  sito: string | null;
  orari_osm: string | null;
}

export async function getLocali(): Promise<Locale[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("locali")
    .select("id,nome,categoria,via,civico,lat,lng,precisione,telefono,sito,orari_osm")
    .order("nome");
  if (error || !data) return [];
  return data as Locale[];
}

export function indirizzo(l: Pick<Locale, "via" | "civico">): string {
  return [l.via, l.civico].filter(Boolean).join(" ");
}

/** Link ufficiale «Maps URLs» di Google: apre la scheda del locale (orari, foto, recensioni). */
export function linkGoogleMaps(l: Locale): string {
  const q = [l.nome, indirizzo(l), CITTA].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Navigatore verso le nostre coordinate. */
export function linkPortamiLi(l: Locale): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`;
}

/** Il pallino è solo a metà della via: lo diciamo, così nessuno ci si fida troppo. */
export const posizioneIndicativa = (l: Locale) => l.precisione === "centro via";

/** opening_hours di OSM in un italiano leggibile (formato semplice; il resto resta com'è). */
export function orariLeggibili(s: string | null): string | null {
  if (!s) return null;
  const giorni: Record<string, string> = { Mo: "lun", Tu: "mar", We: "mer", Th: "gio", Fr: "ven", Sa: "sab", Su: "dom", PH: "festivi" };
  return s
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (g) => giorni[g])
    .replace(/\boff\b/g, "chiuso")
    .replace(/24\/7/, "sempre aperto")
    .replace(/;\s*/g, " · ");
}

export async function spostaLocale(id: string, lat: number, lng: number): Promise<void> {
  if (!supabase) throw new Error("Non collegato.");
  const { error } = await supabase.rpc("admin_sposta_locale", { p_id: id, p_lat: lat, p_lng: lng });
  if (error) throw new Error(error.message);
}

export async function nascondiLocale(id: string): Promise<void> {
  if (!supabase) throw new Error("Non collegato.");
  const { error } = await supabase.rpc("admin_nascondi_locale", { p_id: id });
  if (error) throw new Error(error.message);
}

export const CAT_RIST: Record<CategoriaRist, { label: string; singolare: string; icon: string; colore: string }> = {
  ristorante: { label: "Ristoranti", singolare: "Ristorante", icon: "🍽️", colore: "#be185d" },
  pizzeria: { label: "Pizzerie", singolare: "Pizzeria", icon: "🍕", colore: "#c2410c" },
  bar: { label: "Bar e caffè", singolare: "Bar", icon: "☕", colore: "#92400e" },
  gelateria: { label: "Gelaterie", singolare: "Gelateria", icon: "🍦", colore: "#0e7c7b" },
  pub: { label: "Pub", singolare: "Pub", icon: "🍺", colore: "#a16207" },
};
