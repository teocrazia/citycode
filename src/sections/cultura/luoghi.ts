/**
 * Cinema e teatri di Esempiopoli e dintorni — dati curati (indirizzo, contatti, link ufficiali).
 * DATI D'ESEMPIO — sostituisci con i luoghi culturali della tua città.
 * La programmazione VERA arriva da fonti diverse a seconda del luogo (vedi campo `programmazione`
 * di ognuno): nell'app originale solo il multisala aveva una fonte ufficiale strutturata e
 * analizzabile (tabella `cinema_programmazione`, alimentata dalla EF `cinema-fetch`); gli altri
 * non hanno un feed live, quindi si linka la fonte ufficiale invece di inventare orari.
 */
export type TipoLuogo = "cinema" | "teatro";

export interface LuogoCulturale {
  id: string;
  nome: string;
  tipo: TipoLuogo;
  indirizzo: string;
  lat: number;
  lon: number;
  telefono?: string;
  sito: string;
  descrizione: string;
  /** true = ha programmazione live in `cinema_programmazione` (cinema.id === questo id) */
  programmazioneLive: boolean;
  /** Nota mostrata quando non c'è programmazione live (es. "chiuso per pausa estiva"). */
  nota?: string;
}

export const LUOGHI_CULTURALI: LuogoCulturale[] = [
  {
    id: "multisala-esempio",
    nome: "Multisala Esempio",
    tipo: "cinema",
    indirizzo: "Strada Esterna 106, Borgofinto",
    lat: 45.02,
    lon: 8.97,
    telefono: "0000 000000",
    sito: "https://example.com/multisala/",
    descrizione: "Multisala a pochi minuti da Esempiopoli: la programmazione qui sotto si aggiorna ogni giorno dal sito ufficiale.",
    programmazioneLive: true,
  },
  {
    id: "cinema-centrale",
    nome: "Cinema Teatro Centrale",
    tipo: "cinema",
    indirizzo: "Via degli Esempi 2, Esempiopoli",
    lat: 45.0011,
    lon: 8.9989,
    telefono: "0000 000001",
    sito: "https://example.com/cinema-centrale/",
    descrizione: "L'unico cinema-teatro in città, gestito da un'associazione culturale locale.",
    programmazioneLive: false,
    nota: "Nessuna programmazione live disponibile: la sala fa una pausa stagionale (tipicamente in estate). Controlla il sito ufficiale per gli aggiornamenti.",
  },
  {
    id: "teatro-civico",
    nome: "Teatro Civico",
    tipo: "teatro",
    indirizzo: "Piazza Grande 1, Esempiopoli",
    lat: 45.0005,
    lon: 9.0008,
    sito: "https://example.com/teatro-civico/",
    descrizione: "Il teatro storico della città. La stagione di prosa/opera va tipicamente da ottobre ad aprile.",
    programmazioneLive: false,
    nota: "Il cartellone della prossima stagione viene annunciato in autunno: controlla il sito del Comune o la biglietteria per la programmazione aggiornata.",
  },
];
