// DATI D'ESEMPIO — sostituisci con i contenuti curati della tua città. Vedi docs/ADATTARE.md
import type { Evento } from "./types";

/**
 * "Estate in Castello a Esempiopoli" — calendario CURATO delle serate della rassegna.
 *
 * Perché statico e non nel DB: sono concerti/spettacoli noti e stabili, per i quali vogliamo
 * descrizione, foto del protagonista e link ai biglietti curati a mano (cose che l'auto-ingestion
 * degli eventi non produce). Vengono uniti agli eventi del DB in `data.ts` e mostrati nella
 * sezione Eventi come tutti gli altri (raggruppati per giorno, tab "In arrivo"/"Passati").
 *
 * Come adattarlo: sostituisci le serate qui sotto con quelle della rassegna estiva della tua
 * città (fonte: sito del Comune o dell'organizzatore), aggiorna `FONTE_CASTELLO`,
 * `ARTISTI_CASTELLO` e il regex in `isDuplicatoCastello`.
 */

export const FONTE_CASTELLO = "Estate in Castello a Esempiopoli";
const LUOGO = "Castello di Esempiopoli · Piazza Grande, Esempiopoli";
const BIGLIETTI = "https://example.com/biglietti/estate-in-castello";

/** Serata della rassegna: `inizio` con orario locale (Europe/Rome, +02:00 d'estate). */
function serata(
  giorno: string,
  ora: string,
  titolo: string,
  descrizione: string,
  image_url: string | null,
): Evento {
  return {
    id: `vic-${giorno}`,
    titolo,
    descrizione,
    luogo: LUOGO,
    inizio: `${giorno}T${ora}:00+02:00`,
    fine: null,
    fonte: FONTE_CASTELLO,
    url: BIGLIETTI,
    image_url,
  };
}

export const ESTATE_IN_CASTELLO: Evento[] = [
  serata(
    "2026-07-10",
    "21:00",
    "Orchestra del Po — Concerto d'estate",
    "L'Orchestra del Po apre la rassegna con un programma sinfonico sotto le stelle: musiche da film, valzer e le pagine più amate del repertorio popolare, nel cortile del Castello.",
    null,
  ),
  serata(
    "2026-07-11",
    "21:00",
    "Duo Bianchi & Verdi — Cabaret in corte",
    "Serata di cabaret con il Duo Bianchi & Verdi: sketch, improvvisazioni con il pubblico e uno sguardo ironico sulla vita di provincia.",
    null,
  ),
];

/** Chiave giorno YYYY-MM-DD (locale Europe/Rome) dell'inizio di una serata curata. */
const GIORNI_CASTELLO = new Set(
  ESTATE_IN_CASTELLO.map((e) => (e.inizio ?? "").slice(0, 10)),
);
/** Cognomi/nomi degli artisti per riconoscere eventuali doppioni auto-ingeriti. */
const ARTISTI_CASTELLO = ["orchestra del po", "bianchi & verdi", "bianchi e verdi"];

/**
 * True se un evento del DB è "coperto" dal calendario curato e va nascosto per non duplicare:
 * - l'evento-ombrello del Comune «Estate in Castello …» (sostituito dal dettaglio serata per serata);
 * - un eventuale doppione auto-ingerito di una serata (stesso giorno + nome artista nel titolo).
 */
export function isDuplicatoCastello(e: Evento): boolean {
  if (e.fonte === FONTE_CASTELLO) return false; // le nostre serate curate non si filtrano
  const titolo = (e.titolo ?? "").toLowerCase();
  const giorno = (e.inizio ?? "").slice(0, 10);
  if (/estate in castello/.test(titolo) && /luglio/.test(titolo)) return true;
  if (GIORNI_CASTELLO.has(giorno) && ARTISTI_CASTELLO.some((a) => titolo.includes(a))) return true;
  return false;
}
