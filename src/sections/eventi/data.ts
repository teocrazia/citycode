// DATI D'ESEMPIO — sostituisci con i contenuti curati della tua città. Vedi docs/ADATTARE.md
import { supabase } from "@/shared/supabase/client";
import { comprimiImmagine, UPLOAD_OPTS_CACHE } from "@/shared/img/comprimi";
import type { Evento } from "./types";
import { ESTATE_IN_CASTELLO, isDuplicatoCastello } from "./estateInCastello";

const COLS = "id,titolo,descrizione,luogo,inizio,fine,fonte,url,image_url";

// Un evento resta tra quelli "in arrivo" finché non è finito: conta la fine, se c'è, altrimenti
// l'inizio. Si tiene un margine di 3 ore, il tempo di una serata, così un incontro cominciato alle
// 21 non sparisce mentre è ancora in corso. Dopo va in archivio.
// Prima il margine era di 48 ore: la sera del 20 settembre risultavano "in arrivo" 15 eventi già
// passati, tra cui una presentazione del 18 (segnalato da Matteo).
const SOGLIA_MS = 3 * 3600 * 1000;

/** Momento di riferimento dell'evento (fine se presente, altrimenti inizio) in ms epoch. */
function momento(e: Evento): number {
  const iso = e.fine ?? e.inizio;
  return iso ? new Date(iso).getTime() : 0;
}

/** Unisce le serate curate di "Estate in Castello a Esempiopoli" (statiche) agli eventi del DB, togliendo
 * dal DB i doppioni coperti dal calendario curato. `passati=false` → in arrivo (asc), true → archivio (desc). */
function conCastello(dbEventi: Evento[], passati: boolean): Evento[] {
  const soglia = Date.now() - SOGLIA_MS;
  const curati = ESTATE_IN_CASTELLO.filter((e) =>
    passati ? momento(e) < soglia : momento(e) >= soglia,
  );
  const db = dbEventi.filter((e) => !isDuplicatoCastello(e));
  const tutti = [...db, ...curati];
  tutti.sort((a, b) =>
    passati ? momento(b) - momento(a) : momento(a) - momento(b),
  );
  return tutti;
}

/** Eventi in arrivo o passati da meno di 48h, ordinati per inizio crescente. */
export async function getEventi(): Promise<Evento[]> {
  if (!supabase) return conCastello([], false);
  const cutoff = new Date(Date.now() - SOGLIA_MS).toISOString();
  const { data, error } = await supabase
    .from("eventi")
    .select(COLS)
    .eq("stato", "pubblicato")
    .or(`fine.gte.${cutoff},and(fine.is.null,inizio.gte.${cutoff})`)
    .order("inizio", { ascending: true })
    .limit(80);
  if (error) throw error;
  return conCastello((data ?? []) as Evento[], false);
}

/** Archivio: eventi passati da oltre 48h, dal più recente al più vecchio. */
export async function getEventiPassati(): Promise<Evento[]> {
  if (!supabase) return conCastello([], true);
  const cutoff = new Date(Date.now() - SOGLIA_MS).toISOString();
  const { data, error } = await supabase
    .from("eventi")
    .select(COLS)
    .eq("stato", "pubblicato")
    .or(`fine.lt.${cutoff},and(fine.is.null,inizio.lt.${cutoff})`)
    .order("inizio", { ascending: false })
    .limit(60);
  if (error) throw error;
  return conCastello((data ?? []) as Evento[], true);
}

export interface PropostaEvento {
  titolo: string;
  luogo: string;         // obbligatorio
  inizio: string;        // obbligatorio — valore di <input type="datetime-local">
  ingresso: "gratuito" | "pagamento"; // obbligatorio
  descrizione?: string;
  proposto_da?: string;
  foto?: File | null;    // locandina (facoltativa)
}

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

/** Invia un evento proposto da un cittadino (entra in moderazione, poi rassegna). */
export async function proponiEvento(userId: string, p: PropostaEvento): Promise<void> {
  if (!SUPA || !supabase) throw new Error("Servizio non disponibile.");

  // Locandina: caricata come utente autenticato nel bucket "eventi" (il browser anon non scrive).
  let image_url: string | undefined;
  if (p.foto) {
    const foto = await comprimiImmagine(p.foto);
    const ext = foto.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("eventi").upload(path, foto, {
      upsert: false, contentType: foto.type, ...UPLOAD_OPTS_CACHE,
    });
    if (error) throw error;
    image_url = supabase.storage.from("eventi").getPublicUrl(path).data.publicUrl;
  }

  // Passo il token della sessione: l'EF ne ricava l'utente (non spoofabile) e lega l'evento
  // all'account, così l'utente lo ritrova con lo stato in "I miei eventi proposti".
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  const r = await fetch(`${SUPA}/functions/v1/eventi-proponi`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      titolo: p.titolo, luogo: p.luogo, inizio: p.inizio, ingresso: p.ingresso,
      descrizione: p.descrizione, proposto_da: p.proposto_da, image_url,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Invio non riuscito.");
}

// 'limbo' = fermato dalla moderazione preventiva: all'autore appare come un invio in verifica.
export type StatoProposta = "in_attesa" | "pubblicato" | "rifiutato" | "limbo";

export interface MioEvento {
  id: string;
  titolo: string;
  luogo: string | null;
  inizio: string | null;
  stato: StatoProposta;
  image_url: string | null;
  /** Locandina ancora privata finché l'evento non è approvato. */
  image_attesa: string | null;
  created_at: string;
}

/** Gli eventi proposti dall'utente loggato, in qualsiasi stato (RLS: vede solo i propri). */
export async function getMieiEventi(userId: string): Promise<MioEvento[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("eventi")
    .select("id,titolo,luogo,inizio,stato,image_url,image_attesa,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as MioEvento[];
}

/** Dati finti per anteprima in sviluppo (mai usati in produzione). */
export const MOCK_EVENTI: Evento[] = [
  {
    id: "m1",
    titolo: "Mostra al Castello",
    descrizione: "Mostra interattiva nelle sale del Castello di Esempiopoli.",
    luogo: "Castello di Esempiopoli",
    inizio: new Date(Date.now() + 26 * 3600 * 1000).toISOString(),
    fine: null,
    fonte: "ViviEsempiopoli",
    url: "https://example.com/vivi-esempiopoli",
    image_url: null,
  },
  {
    id: "m2",
    titolo: "Concerto in Piazza Grande",
    descrizione: "Serata di musica dal vivo nella piazza.",
    luogo: "Piazza Grande · Esempiopoli",
    inizio: new Date(Date.now() + 50 * 3600 * 1000).toISOString(),
    fine: null,
    fonte: "Esempiopoli Network",
    url: "https://example.com/esempiopoli-network",
    image_url: null,
  },
];
