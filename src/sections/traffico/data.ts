import { supabase } from "@/shared/supabase/client";
import { ottieniSubscription, postIscrizione, pushSupportato } from "@/shared/push/push";

export interface StatoSegmento {
  nome: string;
  livello: number; // -1 n/d, 0 verde, 1 giallo, 2 rosso
  descrizione: string;
  /** Incidente o strada chiusa (≠ semplice rallentamento): ha una posizione precisa. */
  evento?: boolean;
  /** Posizione esatta dell'evento da TomTom e nome del luogo: mostrati a tutti, anche a chi
   *  non ha attivato le notifiche. */
  lat?: number;
  lng?: number;
  luogo?: string | null;
  /** true se `luogo` è un indirizzo col civico; false se è un riferimento di massima. */
  preciso?: boolean;
  /** Il tratto interessato come lo descrive TomTom: «tra la X e la Y». */
  tra?: string | null;
}

export interface Tratta {
  id: string;
  nome: string;
  livello: number; // -1 n/d, 0 verde, 1 giallo, 2 rosso
  descrizione: string | null;
  incidente: boolean;
  stato_segmenti: StatoSegmento[] | null;
  updated_at: string | null;
}

const COLS = "id,nome,ordine,livello,descrizione,incidente,stato_segmenti,updated_at";
const LS_KEY = "traffico_iscrizioni"; // tratte seguite su questo device
const LS_FASCE = "traffico_fasce"; // fasce orarie scelte su questo device

/** Fasce orarie selezionabili per le notifiche traffico (ora di Roma). */
export const FASCE: { id: string; label: string; orario: string }[] = [
  { id: "7-10", label: "Mattina", orario: "7–10" },
  { id: "10-14", label: "Mezzogiorno", orario: "10–14" },
  { id: "14-17", label: "Pomeriggio", orario: "14–17" },
  { id: "17-20", label: "Sera", orario: "17–20" },
  { id: "notte", label: "Notte", orario: "20–7" },
];
const TUTTE_FASCE = FASCE.map((f) => f.id);

/** Fasce scelte su questo device (default: tutte). */
export function fasceScelte(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_FASCE) || "null");
    if (Array.isArray(v) && v.length) return v.filter((x) => TUTTE_FASCE.includes(x));
  } catch { /* default sotto */ }
  return [...TUTTE_FASCE];
}
function salvaFasce(f: string[]) {
  localStorage.setItem(LS_FASCE, JSON.stringify(f));
}

const COLS_BASE = "id,nome,ordine,livello,descrizione,incidente,updated_at";

/** Stato traffico di tutte le tratte monitorate (ordinate). */
export async function getTraffico(): Promise<Tratta[]> {
  if (!supabase) return [];
  // prova con i segmenti; se la colonna non esiste ancora (migration 0016 non eseguita) ripiega.
  const conSeg = await supabase.from("traffico").select(COLS).order("ordine");
  let rows: unknown[] = conSeg.data ?? [];
  if (conSeg.error) {
    const base = await supabase.from("traffico").select(COLS_BASE).order("ordine");
    rows = base.data ?? [];
  }
  return rows as Tratta[];
}

/** Tratte a cui questo device è iscritto (memorizzate in locale: la tabella non è leggibile lato client). */
export function tratteSeguite(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(LS_KEY) || "[]")); } catch { return new Set(); }
}
function salvaSeguite(s: Set<string>) {
  localStorage.setItem(LS_KEY, JSON.stringify([...s]));
}

export { pushSupportato };

/** Iscrive il device alle notifiche di una strada (via Edge Function, service role). */
export async function seguiTratta(trattaId: string): Promise<void> {
  const sub = await ottieniSubscription();
  await postIscrizione({ tipo: "traffico", op: "on", ...sub, tratta: trattaId, fasce: fasceScelte() });
  const s = tratteSeguite(); s.add(trattaId); salvaSeguite(s);
}

/**
 * Aggiorna le fasce orarie su questo device: salva in locale e le propaga a TUTTE le tratte seguite
 * (la Edge Function aggiorna le righe per endpoint). Se non c'è ancora un'iscrizione push, salva solo
 * in locale (verranno applicate alla prima campanella attivata).
 */
export async function aggiornaFasce(fasce: string[]): Promise<void> {
  salvaFasce(fasce);
  if (!pushSupportato()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return; // nessuna iscrizione attiva: niente da propagare
  await postIscrizione({ tipo: "traffico", op: "fasce", endpoint: sub.endpoint, fasce });
}

/** Disiscrive il device dalle notifiche di una strada. */
export async function smettiTratta(trattaId: string): Promise<void> {
  const s = tratteSeguite(); s.delete(trattaId); salvaSeguite(s);
  if (!pushSupportato()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await postIscrizione({ tipo: "traffico", op: "off", endpoint: sub.endpoint, tratta: trattaId });
}
