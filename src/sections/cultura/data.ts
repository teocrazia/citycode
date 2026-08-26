import { supabase } from "@/shared/supabase/client";

export interface Proiezione {
  film: string;
  giorno: string;   // "YYYY-MM-DD"
  orari: string[];
}

/** Programmazione live di un cinema (solo quelli con `programmazioneLive: true` in luoghi.ts). */
export async function getProgrammazione(cinema: string): Promise<Proiezione[]> {
  if (!supabase) return [];
  const oggi = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("cinema_programmazione")
    .select("film,giorno,orari")
    .eq("cinema", cinema)
    .gte("giorno", oggi)
    .order("giorno", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Proiezione[];
}

/** Raggruppa le proiezioni per film, con l'elenco di giorni/orari in ordine. */
export function perFilm(proiezioni: Proiezione[]): { film: string; giorni: { giorno: string; orari: string[] }[] }[] {
  const mappa = new Map<string, { giorno: string; orari: string[] }[]>();
  for (const p of proiezioni) {
    const arr = mappa.get(p.film) ?? [];
    arr.push({ giorno: p.giorno, orari: p.orari });
    mappa.set(p.film, arr);
  }
  return [...mappa.entries()].map(([film, giorni]) => ({ film, giorni }));
}
