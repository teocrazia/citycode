/**
 * InfoAria (ARIA / Regione Lombardia via E015): limitazioni antismog in vigore in città.
 * Il comune interrogato (codice ISTAT) è configurato nella Edge Function `infoaria`.
 *
 * ⚠️ Da non confondere con il PM10 mostrato in Home (`getAria()` in mappa/layers.ts): quello è la
 * CONCENTRAZIONE misurata dalla centralina, questo è la DECISIONE amministrativa conseguente —
 * cioè se in questo momento ci sono divieti di circolazione per certe classi di veicoli.
 *
 * Le limitazioni dell'Accordo di Bacino Padano operano nella stagione fredda (ottobre–marzo):
 * fuori da quel periodo la risposta normale è "nessuna limitazione attiva", ed è corretto che la
 * UI non mostri nulla in Home invece di rassicurare a vuoto.
 *
 * L'Edge Function `infoaria` fa già il lavoro di interpretazione e restituisce un livello
 * sintetico; qui non si riscrive il testo ufficiale, che va mostrato così com'è trasmesso.
 */

const SUPA = import.meta.env.VITE_SUPABASE_URL;

/** nessuna = niente divieti · info = partono domani / ultimo giorno · attive = divieti in vigore. */
export type LivelloAria = "nessuna" | "info" | "attive";

export interface LimitazioniAria {
  comune: string;
  /** Se il Comune aderisce alle misure (testo di Regione Lombardia). */
  adesione: string | null;
  /** Testo ufficiale delle limitazioni, da mostrare senza rimaneggiarlo. */
  testo: string;
  livello: LivelloAria;
  /** Data dell'ultimo aggiornamento del dato lato Regione (ISO), o null. */
  aggiornato: string | null;
}

export async function getLimitazioniAria(): Promise<LimitazioniAria | null> {
  try {
    const r = await fetch(`${SUPA}/functions/v1/infoaria`);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j?.ok) return null;
    return {
      comune: String(j.comune ?? "Esempiopoli"),
      adesione: j.adesione ? String(j.adesione) : null,
      testo: String(j.limitazioni ?? ""),
      livello: (j.livello as LivelloAria) ?? "nessuna",
      aggiornato: j.aggiornato ? String(j.aggiornato) : null,
    };
  } catch {
    return null;
  }
}

/** "2026-04-08T00:00:00.000Z" → "8 aprile 2026" (vuoto se la data non è valida). */
export function dataEstesa(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}
