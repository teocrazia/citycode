// Dati per i layer extra della mappa: colonnine (via Edge Function), qualità aria (ARPA SODA)
// e carburanti (tabella public.carburanti popolata dalla Edge Function carburanti-prezzi).

import { supabase } from "@/shared/supabase/client";

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export interface Colonnina {
  nome: string;
  comune: string | null;
  lat: number;
  lng: number;
  operatore: string | null;
  punti: number;
  maxKw: number;
  url: string;
  // campi opzionali presenti solo per la fonte RicaricaEV (E015), con stato in tempo reale:
  stato?: string | null;     // testo stato stazione ("Disponibile"…)
  disponibile?: boolean;     // availability
  rinnovabile?: boolean;     // energia da fonti rinnovabili
  prese?: string[];          // tipi di presa (TYPE_2, COMBO…)
  fonte?: string;            // es. "RicaricaEV via E015"
}

/** Colonnine di ricarica (proxy Open Charge Map lato server). */
export async function getColonnine(): Promise<Colonnina[]> {
  if (!SUPA) return [];
  try {
    const r = await fetch(`${SUPA}/functions/v1/colonnine`);
    if (!r.ok) return [];
    const d = await r.json();
    return (d.colonnine ?? []) as Colonnina[];
  } catch {
    return [];
  }
}

/** Colonnine RicaricaEV (fonte ufficiale E015, mutua TLS lato server) con stato in tempo reale. */
export async function getColonnineRicaricaEV(): Promise<Colonnina[]> {
  if (!SUPA) return [];
  try {
    const r = await fetch(`${SUPA}/functions/v1/colonnine-ricaricaev`);
    if (!r.ok) return [];
    const d = await r.json();
    return ((d.colonnine ?? []) as Colonnina[]).map((c) => ({ ...c, fonte: d.fonte ?? "RicaricaEV via E015" }));
  } catch {
    return [];
  }
}

/** Colonnine evway/Route220 (fonte ufficiale E015, API key lato server) con stato in tempo reale. */
export async function getColonnineEvway(): Promise<Colonnina[]> {
  if (!SUPA) return [];
  try {
    const r = await fetch(`${SUPA}/functions/v1/colonnine-evway`);
    if (!r.ok) return [];
    const d = await r.json();
    return ((d.colonnine ?? []) as Colonnina[]).map((c) => ({ ...c, fonte: d.fonte ?? "evway (Route220) via E015" }));
  } catch {
    return [];
  }
}

// Centralina ARPA della tua città, sensore PM10.
// ⬅️ Trova l'idsensore della centralina più vicina su dati.lombardia.it (dataset nicp-bhqi)
//    e metti qui le sue coordinate; se la tua regione non è la Lombardia cambia anche l'URL.
const ARIA_LAT = 45.0;
const ARIA_LNG = 9.0;
const ARIA_SENSORE = "00000"; // ⬅️ placeholder: id sensore ARPA reale della tua città

export interface Aria {
  pm10: number;
  data: string;
  lat: number;
  lng: number;
}

/** Ultimo PM10 valido della centralina da ARPA Lombardia (scarta i sentinella -9999/NA). */
export async function getAria(): Promise<Aria | null> {
  try {
    const url =
      `https://www.dati.lombardia.it/resource/nicp-bhqi.json?idsensore=${ARIA_SENSORE}` +
      `&$order=data%20DESC&$limit=8`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const rows = (await r.json()) as { valore: string; data: string; stato: string }[];
    for (const row of rows) {
      const v = Number(row.valore);
      if (row.stato === "VA" && v >= 0) {
        return { pm10: Math.round(v), data: row.data, lat: ARIA_LAT, lng: ARIA_LNG };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface Carburante {
  id_impianto: number;
  bandiera: string | null;
  nome: string | null;
  indirizzo: string | null;
  lat: number | null;
  lng: number | null;
  benzina: number | null;
  benzina_servito: number | null;
  gasolio: number | null;
  gasolio_servito: number | null;
  gpl: number | null;
  metano: number | null;
  aggiornato: string | null;
}

const CARB_COLS =
  "id_impianto,bandiera,nome,indirizzo,lat,lng,benzina,benzina_servito,gasolio,gasolio_servito,gpl,metano,aggiornato";

/** Distributori di carburante della città con prezzi (fonte MIMIT, via tabella Supabase). */
export async function getCarburanti(): Promise<Carburante[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("carburanti")
    .select(CARB_COLS)
    .not("lat", "is", null);
  if (error) return [];
  return (data ?? []) as Carburante[];
}

/** Prezzo €/litro formattato per la mappa (es. 1.879). */
export function prezzoFmt(p: number | null): string {
  return p == null ? "—" : p.toFixed(3);
}

/** Scala qualità PM10 (µg/m³, media giornaliera). */
export function ariaQualita(pm10: number): { testo: string; colore: string } {
  if (pm10 <= 25) return { testo: "buona", colore: "#1a7f37" };
  if (pm10 <= 50) return { testo: "discreta", colore: "#9a6700" };
  if (pm10 <= 75) return { testo: "scadente", colore: "#bf6000" };
  return { testo: "cattiva", colore: "#cf222e" };
}
