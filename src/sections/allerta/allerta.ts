// Allerte di Protezione Civile per la città — dati ufficiali dall'API E015 di Regione Lombardia
// (Protezione Civile — Centro Funzionale Monitoraggio Rischi Naturali).
//
// I dati arrivano dalla tabella `allerte`, alimentata dalla Edge Function `allerte-fetch` (cron):
// il browser non può chiamare l'API E015 (serve il consumer secret, che sta solo lato server).
//
// La policy E015 impone di mostrare i Dati così come forniti: nomi dei rischi e colori dei livelli
// vengono quindi dall'API (tabelle `allerte` / `allerte_livelli`), non da costanti nostre.

import { supabase } from "@/shared/supabase/client";

/** Un livello della legenda ufficiale (da `allLivelliAllertamento`). */
export interface Livello {
  codice: number;      // -1 nessuna previsione · 0 verde · 1 giallo · 2 arancione · 3 rosso
  denominazione: string;
  colore: string;      // esadecimale SENZA "#", es. "F3E600"
}

/** Sintesi oggi/domani per un singolo rischio, nella zona omogenea che copre la città. */
export interface RigaAllerta {
  codice_rischio: number;
  ordinamento: number;
  label: string;        // "Idro-Meteo - Idrogeologico"
  zona_sigla: string;   // "IM-12"
  zona_nome: string;    // "Bassa Pianura Occidentale"
  giorno_oggi: string;  // "yyyy-mm-dd"
  livello_oggi: number;
  giorno_domani: string;
  livello_domani: number;
  data_emissione: string | null;         // "dd/mm/yyyy hh:mm", come dall'API
  data_emissione_allerta: string | null;
  link_avviso: string | null;
  link_allertalom: string | null;
}

export interface DatiAllerte {
  righe: RigaAllerta[];
  legenda: Livello[];
}

const COLS =
  "codice_rischio,ordinamento,label,zona_sigla,zona_nome,giorno_oggi,livello_oggi," +
  "giorno_domani,livello_domani,data_emissione,data_emissione_allerta,link_avviso,link_allertalom";

/** Tutti i rischi + la legenda. null se i dati non sono disponibili. */
export async function getAllerte(): Promise<DatiAllerte | null> {
  if (!supabase) return null;
  const [r1, r2] = await Promise.all([
    supabase.from("allerte").select(COLS).order("ordinamento", { ascending: true }),
    supabase.from("allerte_livelli").select("codice,denominazione,colore").order("ordinamento", { ascending: true }),
  ]);
  if (r1.error || r2.error) throw r1.error ?? r2.error;
  const righe = (r1.data ?? []) as unknown as RigaAllerta[];
  if (!righe.length) return null;
  return { righe, legenda: (r2.data ?? []) as unknown as Livello[] };
}

/** Colore di testo leggibile sopra un colore di sfondo (i colori arrivano dall'API: niente hardcoding). */
export function testoSuColore(hexSenzaCancelletto: string): string {
  const h = hexSenzaCancelletto.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  // luminanza relativa approssimata (sRGB): sotto 0.6 → testo bianco
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.6 ? "#ffffff" : "#1c2540";
}

/** Livello della legenda (fallback "nessuna previsione" se il codice non c'è). */
export function livelloInfo(legenda: Livello[], codice: number): Livello {
  return legenda.find((l) => l.codice === codice)
    ?? { codice: -1, denominazione: "Nessuna Previsione", colore: "EDEDED" };
}

/** Banner in home: compare SOLO con allerta gialla o superiore (codice ≥ 1). */
export interface Allerta {
  livello: 1 | 2 | 3;
  label: string;
  colore: string;   // con "#"
  quando: "oggi" | "domani";
}

export async function getAllerta(): Promise<Allerta | null> {
  try {
    const d = await getAllerte();
    if (!d) return null;
    let maxOggi = 0;
    let maxDomani = 0;
    for (const r of d.righe) {
      if (r.livello_oggi >= 1) maxOggi = Math.max(maxOggi, r.livello_oggi);
      if (r.livello_domani >= 1) maxDomani = Math.max(maxDomani, r.livello_domani);
    }
    const liv = Math.max(maxOggi, maxDomani);
    if (liv < 1) return null;
    const info = livelloInfo(d.legenda, liv);
    return {
      livello: Math.min(liv, 3) as 1 | 2 | 3,
      label: info.denominazione,
      colore: `#${info.colore}`,
      quando: maxOggi >= maxDomani ? "oggi" : "domani",
    };
  } catch {
    return null;
  }
}
