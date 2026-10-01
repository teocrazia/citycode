import { supabase } from "@/shared/supabase/client";

/**
 * «La mia posta»: tutto quello che il cittadino ha inviato, in un elenco solo, con le risposte
 * della moderazione (funzione SQL `mia_posta`, migration 0086).
 *
 * Il pallino con il numero conta gli invii con una novità più recente dell'ultima apertura. La
 * data di lettura sta sul dispositivo: è una comodità, non un dato da conservare sul server, e
 * così funziona anche per chi entra da un telefono solo.
 */

export type TipoPosta = "messaggi" | "segnalazioni" | "animali" | "eventi" | "luoghi" | "comunicati" | "feedback";

export interface VocePosta {
  tipo: TipoPosta;
  id: string;
  titolo: string;
  dettaglio: string | null;
  stato: string;
  risposta: string | null;
  risposta_at: string | null;
  created_at: string;
  novita_at: string;
}

export const TIPI: Record<TipoPosta, { label: string; ic: string; to: (id: string) => string }> = {
  messaggi: { label: "Messaggi dalla redazione", ic: "posta", to: () => "/posta" },
  segnalazioni: { label: "Segnalazioni", ic: "segnala", to: (id) => `/segnalazioni/${id}` },
  animali: { label: "Annunci animali", ic: "animali", to: () => "/animali" },
  eventi: { label: "Eventi proposti", ic: "eventi", to: () => "/eventi" },
  luoghi: { label: "Luoghi proposti", ic: "mappa", to: () => "/comunita" },
  comunicati: { label: "Comunicati stampa", ic: "comunicati", to: () => "/comunicati" },
  feedback: { label: "Suggerimenti e segnalazioni di errori", ic: "comunita", to: () => "/feedback" },
};

/** Come si dice lo stato al cittadino: parole sue, non quelle del database. */
export const STATI: Record<string, { testo: string; tono: "attesa" | "ok" | "no" }> = {
  in_attesa: { testo: "In verifica", tono: "attesa" },
  limbo: { testo: "In verifica", tono: "attesa" },
  in_carico: { testo: "Presa in carico", tono: "ok" },
  pubblicata: { testo: "Pubblicata", tono: "ok" },
  pubblicato: { testo: "Pubblicato", tono: "ok" },
  risolta: { testo: "Risolta", tono: "ok" },
  risolto: { testo: "Risolto", tono: "ok" },
  rifiutata: { testo: "Non pubblicata", tono: "no" },
  rifiutato: { testo: "Non pubblicato", tono: "no" },
  nuovo: { testo: "Ricevuto", tono: "attesa" },
  letto: { testo: "Letto", tono: "ok" },
  chiuso: { testo: "Chiuso", tono: "ok" },
};

// La Home chiede la posta a ogni apertura (per il pallino) e la pagina subito dopo: due minuti di
// cache evitano di ripetere la stessa domanda al database nel giro di pochi secondi.
let cache: { quando: number; voci: Promise<VocePosta[]> } | null = null;

export async function getPosta(forza = false): Promise<VocePosta[]> {
  if (!supabase) return [];
  if (!forza && cache && Date.now() - cache.quando < 2 * 60_000) return cache.voci;
  const voci = Promise.resolve(supabase.rpc("mia_posta")).then(({ data, error }) => {
    if (error) { cache = null; throw error; }
    return (data ?? []) as VocePosta[];
  });
  cache = { quando: Date.now(), voci };
  return voci;
}

/** Segna letti i messaggi della redazione: il conteggio «nuovo» sparisce dopo l'apertura. */
export async function segnaMessaggiLetti(): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("messaggi_letti");
  cache = null;
}

const CHIAVE_LETTURA = "vc.posta.letta";

export function ultimaLettura(): number {
  const v = Number(localStorage.getItem(CHIAVE_LETTURA) ?? 0);
  return Number.isFinite(v) ? v : 0;
}

export function segnaLetta(): void {
  try { localStorage.setItem(CHIAVE_LETTURA, String(Date.now())); } catch { /* niente storage: pazienza */ }
}

/** Quante voci hanno una novità dall'ultima apertura. Il primo accesso non conta tutto come nuovo. */
export function conteggioNovita(voci: VocePosta[], letta = ultimaLettura()): number {
  if (!letta) return voci.filter((v) => v.risposta_at).length;
  return voci.filter((v) => Date.parse(v.novita_at) > letta).length;
}
