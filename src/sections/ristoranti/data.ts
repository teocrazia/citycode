import { supabase } from "@/shared/supabase/client";

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export type CategoriaRist = "ristorante" | "pizzeria" | "bar" | "gelateria" | "pub";

export interface Ristorante {
  place_id: string;
  nome: string;
  categoria: CategoriaRist | string | null;
  indirizzo: string | null;
  lat: number;
  lng: number;
  valutazione: number | null;
  recensioni: number | null;
  prezzo: number | null; // 0..4
}

export interface DettaglioRist {
  telefono: string | null;
  sito: string | null;
  orari_testo: string[] | null;
  orari_periodi: PeriodoOrario[] | null;
  maps_url: string | null;
}

interface PuntoOrario { day: number; hour: number; minute: number }
export interface PeriodoOrario { open?: PuntoOrario; close?: PuntoOrario }

/** Legge la lista base (cache server, gratis). */
export async function getRistoranti(): Promise<Ristorante[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("ristoranti")
    .select("place_id,nome,categoria,indirizzo,lat,lng,valutazione,recensioni,prezzo")
    .order("valutazione", { ascending: false, nullsFirst: false });
  if (error || !data) return [];
  return data as Ristorante[];
}

/** Dettaglio on-tap via Edge Function (cache + tetto anti-costo lato server). */
export async function getDettaglio(placeId: string): Promise<{ dettaglio: DettaglioRist | null; capped: boolean }> {
  const r = await fetch(`${SUPA}/functions/v1/ristoranti-dettaglio?place_id=${encodeURIComponent(placeId)}`);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Dettaglio non disponibile.");
  return { dettaglio: d.dettaglio ?? null, capped: Boolean(d.capped) };
}

/** "Aperto ora?" calcolato lato client dai periodi Google (niente chiamate extra). */
export function apertoOra(periodi: PeriodoOrario[] | null | undefined): boolean | null {
  if (!periodi || periodi.length === 0) return null;
  // Locale h24 (open senza close): considerato sempre aperto.
  if (periodi.some((p) => p.open && !p.close)) return true;
  const now = new Date();
  const min = now.getHours() * 60 + now.getMinutes();
  const giorno = now.getDay(); // 0=domenica
  for (const p of periodi) {
    if (!p.open || !p.close) continue;
    const o = p.open, c = p.close;
    const oMin = o.hour * 60 + o.minute;
    const cMin = c.hour * 60 + c.minute;
    if (o.day === c.day) {
      if (giorno === o.day && min >= oMin && min < cMin) return true;
    } else {
      // attraversa la mezzanotte (es. apre sab 19:00, chiude dom 02:00)
      if (giorno === o.day && min >= oMin) return true;
      if (giorno === c.day && min < cMin) return true;
    }
  }
  return false;
}

export const CAT_RIST: Record<CategoriaRist, { label: string; icon: string; colore: string }> = {
  ristorante: { label: "Ristoranti", icon: "🍽️", colore: "#be185d" },
  pizzeria: { label: "Pizzerie", icon: "🍕", colore: "#c2410c" },
  bar: { label: "Bar e caffè", icon: "☕", colore: "#92400e" },
  gelateria: { label: "Gelaterie", icon: "🍦", colore: "#0e7c7b" },
  pub: { label: "Pub", icon: "🍺", colore: "#a16207" },
};

export function prezzoLabel(p: number | null): string {
  if (p == null) return "";
  return "€".repeat(Math.max(1, p)); // 0/1 → €, 2 → €€, ...
}
