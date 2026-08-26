// DATI D'ESEMPIO — sostituisci con gli orari del tuo bacino. Vedi docs/ADATTARE.md (se il tuo bacino pubblica un GTFS, valuta l'integrazione automatica).
//
// Orari URBANI della città fittizia di Esempiopoli (~45.0000 N, 9.0000 E).
// Struttura: due stagioni (invernale/estivo), ogni linea ha `fermate` e `corse`;
// in ogni corsa `t` è allineato a `fermate` (stesso indice); null = la corsa non ferma lì.
// `v` è la validità della corsa (LUN-VEN, LUN-SAB, SAB, DOM, LUN-DOM, …) e viene
// filtrata da UrbanoOrari.tsx; `dir` ("Andata"/"Ritorno") è opzionale (null se la
// linea non distingue le direzioni).
// I codici linea (es. "V001") sono etichettati in UrbanoOrari.tsx (mappa LABEL).

export type Stagione = "invernale" | "estivo";
export interface CorsaUrbana { v: string; dir: string | null; t: (string | null)[]; }
export interface LineaUrbana { codice: string; nome: string; validoDal: string; fermate: string[]; corse: CorsaUrbana[]; }
export interface OrarioStagione { validoDal: string; linee: LineaUrbana[]; }

export const URBANO: Record<Stagione, OrarioStagione> = {
  invernale: {
    validoDal: "15 SETTEMBRE 2025",
    linee: [
      {
        codice: "V001",
        nome: "LINEA 1 — STAZIONE-MUNICIPIO-OSPEDALE",
        validoDal: "15 SETTEMBRE 2025",
        fermate: ["Stazione FS", "Piazza Municipio", "Via dei Giardini", "Ospedale Civile"],
        corse: [
          { v: "LUN-SAB", dir: null, t: ["07:00", "07:06", "07:11", "07:18"] },
          { v: "LUN-SAB", dir: null, t: ["08:00", "08:06", "08:11", "08:18"] },
          { v: "LUN-VEN", dir: null, t: ["12:30", "12:36", null, "12:46"] },
          { v: "LUN-SAB", dir: null, t: ["17:00", "17:06", "17:11", "17:18"] },
          { v: "DOM", dir: null, t: ["09:30", "09:36", "09:41", "09:48"] },
        ],
      },
      {
        codice: "V002",
        nome: "LINEA 2 — STAZIONE-QUARTIERE NORD (ANDATA/RITORNO)",
        validoDal: "15 SETTEMBRE 2025",
        fermate: ["Stazione FS", "Corso Esempio", "Quartiere Nord"],
        corse: [
          { v: "LUN-SAB", dir: "Andata", t: ["07:30", "07:37", "07:45"] },
          { v: "LUN-SAB", dir: "Ritorno", t: ["08:05", "07:58", "07:50"] },
          { v: "LUN-VEN", dir: "Andata", t: ["13:30", "13:37", "13:45"] },
          { v: "LUN-VEN", dir: "Ritorno", t: ["14:05", "13:58", "13:50"] },
        ],
      },
    ],
  },
  estivo: {
    validoDal: "8 GIUGNO 2026",
    linee: [
      {
        codice: "V001",
        nome: "LINEA 1 — STAZIONE-MUNICIPIO-OSPEDALE",
        validoDal: "8 GIUGNO 2026",
        fermate: ["Stazione FS", "Piazza Municipio", "Via dei Giardini", "Ospedale Civile"],
        corse: [
          { v: "LUN-SAB", dir: null, t: ["07:30", "07:36", "07:41", "07:48"] },
          { v: "LUN-SAB", dir: null, t: ["12:30", "12:36", "12:41", "12:48"] },
          { v: "LUN-SAB", dir: null, t: ["17:30", "17:36", "17:41", "17:48"] },
        ],
      },
    ],
  },
};
