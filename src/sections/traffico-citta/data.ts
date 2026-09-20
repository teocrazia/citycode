import { supabase } from "@/shared/supabase/client";

/**
 * Traffico in città (migration 0079): incidenti, chiusure, lavori e pericoli dentro il comune,
 * letti da TomTom dalla Edge Function `traffico` insieme a quelli delle tratte extraurbane.
 */

export type TipoEvento = "incidente" | "chiusura" | "lavori" | "pericolo";

export interface EventoCitta {
  id: string;
  tipo: TipoEvento;
  descrizione: string | null;
  da: string | null;
  a: string | null;
  strada: string | null;
  lat: number;
  lng: number;
  geometria: [number, number][] | null;
  ritardo_s: number | null;
  lunghezza_m: number | null;
  inizio: string | null;
  fine_prevista: string | null;
  luogo: string | null;
  preciso: boolean | null;
  visto_dal: string;
}

export const TIPI_EVENTO: Record<TipoEvento, { label: string; plurale: string; icon: string; colore: string }> = {
  incidente: { label: "Incidente", plurale: "Incidenti", icon: "💥", colore: "#c62828" },
  chiusura: { label: "Strada chiusa", plurale: "Chiusure", icon: "⛔", colore: "#6a1b9a" },
  lavori: { label: "Lavori", plurale: "Lavori", icon: "🚧", colore: "#e67700" },
  pericolo: { label: "Pericolo", plurale: "Pericoli", icon: "⚠️", colore: "#b7950b" },
};

/** Confine comunale (OpenStreetMap, relation 44586, semplificato) — lo stesso usato dal server. */
// ⚠️ PLACEHOLDER: il confine del TUO comune in [lat,lng] (da OpenStreetMap, semplificato).
// Deve coincidere con quello della Edge Function `traffico/citta.ts`. Vedi docs/ADATTARE.md.
export const CONFINE_COMUNE: [number, number][] = [[45.0400,8.9400],[45.0400,9.0600],[44.9600,9.0600],[44.9600,8.9400],[45.0400,8.9400]];

export async function getEventiCitta(): Promise<{ eventi: EventoCitta[]; aggiornato: string | null }> {
  if (!supabase) return { eventi: [], aggiornato: null };
  const [ev, agg] = await Promise.all([
    supabase.from("traffico_citta")
      .select("id,tipo,descrizione,da,a,strada,lat,lng,geometria,ritardo_s,lunghezza_m,inizio,fine_prevista,luogo,preciso,visto_dal")
      .eq("attivo", true)
      .order("visto_dal", { ascending: false }),
    supabase.from("impostazioni").select("valore").eq("chiave", "traffico_citta_agg").maybeSingle(),
  ]);
  if (ev.error) throw new Error(ev.error.message);
  return {
    eventi: (ev.data ?? []) as EventoCitta[],
    aggiornato: ((agg.data?.valore ?? null) as { okAt?: string } | null)?.okAt ?? null,
  };
}

/**
 * Il controllo TomTom avviene ogni 10-30 minuti. Oltre 75 minuti dall'ultima lettura riuscita il
 * dato non si può presentare come attuale: TomTom ha rifiutato le letture, oppure l'app sta
 * mostrando una copia salvata perché è offline.
 */
export const MINUTI_DATO_VECCHIO = 75;
export function datoVecchio(aggiornato: string | null): boolean {
  if (!aggiornato) return true;
  return Date.now() - Date.parse(aggiornato) > MINUTI_DATO_VECCHIO * 60_000;
}
export const oraRoma = (iso: string) =>
  new Date(iso).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
