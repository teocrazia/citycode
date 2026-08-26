// DATI D'ESEMPIO — sostituisci con i contenuti curati della tua città. Vedi docs/ADATTARE.md
/**
 * Rassegna letteraria di Esempiopoli — contenuto d'esempio.
 *
 * Questo file è pensato per essere CURATO a mano dal comunicato stampa / sito ufficiale del
 * festival letterario della tua città: date, tema, ospiti confermati e info pratiche.
 * Autori e contatti qui sotto sono inventati; i campi `foto` sono vuoti apposta
 * (aggiungi URL di foto che hai il diritto di usare, es. Wikimedia Commons).
 */

export interface Ospite {
  nome: string;
  /** Etichetta breve del ruolo nell'edizione (es. "Ospite d'onore", "Apre il festival"). */
  ruolo: string;
  descrizione: string;
  foto?: string;
}

export const RASSEGNA = {
  edizione: "X edizione",
  titolo: "Rassegna Letteraria",
  citta: "Città di Esempiopoli",
  tema: "Orizzonti",
  dateLabel: "14 – 18 ottobre 2026",
  temaTesto:
    "«Orizzonti» è il tema della X edizione: cinque giorni di incontri con gli autori per guardare oltre il quotidiano, tra romanzi, saggi e storie della nostra terra.",

  /** Ospite d'onore, in evidenza. */
  onore: {
    nome: "Maria Esempi",
    ruolo: "Ospite d'onore",
    descrizione:
      "All'autrice del romanzo «Il fiume racconta» sarà assegnato il Premio alla Carriera Città di Esempiopoli 2026. Chiuderà la rassegna domenica 18 ottobre al Teatro Comunale.",
  } as Ospite,

  /** Primi nomi confermati (il programma completo arriverà nelle prossime settimane). */
  ospiti: [
    {
      nome: "Giulio Inventato",
      ruolo: "Apre il festival",
      descrizione: "Autore della trilogia «Le stagioni del borgo», aprirà la rassegna.",
    },
    {
      nome: "Anna Fantasia",
      ruolo: "Incontra le scuole",
      descrizione: "Scrittrice per ragazzi, incontrerà gli studenti delle scuole.",
    },
  ] as Ospite[],

  /** Come funziona: accesso, prenotazioni, accessibilità. */
  info: [
    { icona: "🎟️", testo: "Tutti gli appuntamenti sono gratuiti e ospitati al Teatro Comunale." },
    { icona: "🙌", testo: "Prenotazione consigliata online (max 2 ingressi a prenotazione, posti non assegnati)." },
    { icona: "🧏", testo: "Gli incontri hanno la traduzione simultanea in LIS (Lingua Italiana dei Segni)." },
  ],

  /** Sezioni ricorrenti della rassegna. */
  sezioni: [
    "Gruppi di Lettura",
    "Fuori Rassegna",
    "Premio alla Carriera",
    "Premio Giovani Lettori",
  ],

  partner: [
    "Comune di Esempiopoli",
    "Fondazione di Esempiopoli",
    "Biblioteca Civica di Esempiopoli",
  ],

  link: {
    sito: "https://example.com/rassegna-letteraria",
    eventbrite: "https://example.com/rassegna-letteraria/prenota",
    facebook: "https://example.com/rassegna-letteraria/facebook",
    instagram: "https://example.com/rassegna-letteraria/instagram",
    email: "rassegna@example.com",
  },
};
