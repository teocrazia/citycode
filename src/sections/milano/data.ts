// Stato delle metropolitane di Milano — legge la cache alimentata dalla Edge Function
// `milano-metro`, che ogni 30 minuti rilegge la home di atm.it (migration 0075).
//
// Il browser non chiama mai ATM: interroga il nostro database, che è la stessa cortesia che si usa
// con le API E015 (una sola fonte interrogata da noi, non da ogni telefono). In app si mostra
// sempre quando il dato è stato letto.

import { supabase } from "@/shared/supabase/client";

export interface LineaMetro {
  linea: string;              // M1…M5
  stato: string;              // "Regolare", "Rallentata", "Tratta sospesa", …
  messaggio: string | null;   // il dettaglio pubblicato da ATM, quando c'è
  aggiornato_at: string;
}

/** I colori ufficiali delle linee: sono il modo in cui i milanesi le riconoscono. */
export const COLORE_METRO: Record<string, string> = {
  M1: "#d52b1e", M2: "#008a52", M3: "#f8b133", M4: "#1a63a8", M5: "#874a9c",
};

/** true quando la linea NON è in servizio regolare (serve a decidere cosa evidenziare). */
export function metroInDifficolta(stato: string): boolean {
  return !/^regolare/i.test(stato.trim());
}

export async function getMetroMilano(): Promise<LineaMetro[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("milano_metro")
    .select("linea,stato,messaggio,aggiornato_at")
    .order("linea");
  if (error) throw error;
  return (data ?? []) as LineaMetro[];
}
