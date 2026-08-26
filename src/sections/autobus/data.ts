// DATI D'ESEMPIO — sostituisci con gli orari del tuo bacino. Vedi docs/ADATTARE.md (se il tuo bacino pubblica un GTFS, valuta l'integrazione automatica).
/**
 * Dati Autobus della città fittizia di Esempiopoli (~45.0000 N, 9.0000 E).
 * Due reti distinte con operatori diversi:
 *  - EXTRAURBANO = collegamenti verso i comuni vicini: mostriamo le PARTENZE dalla
 *    fermata principale per direzione (feriale lun-ven). Corse limitate a fermate
 *    intermedie → nota + link al PDF dell'operatore.
 *  - URBANO di Esempiopoli = linee cittadine: percorso + link al sito dell'operatore.
 * Aggiornare a ogni cambio stagione (estivo/invernale). Verificare sempre sul sito ufficiale.
 */

export const ORARI_VALIDITA = "Orari feriali (lun-ven) · esempio · sostituisci con la validità reale";

export interface Direzione {
  verso: string; // destinazione
  da: string; // fermata di partenza a Esempiopoli (o capolinea opposto)
  orari: string[];
  nota?: string;
}
export interface LineaExtra {
  numero: string;
  nome: string; // percorso sintetico
  pdf: string; // PDF orario ufficiale (andata)
  direzioni: Direzione[];
}

export const EXTRAURBANE: LineaExtra[] = [
  {
    numero: "10",
    nome: "Esempiopoli ⇄ Capoluogo (Borgoverde · Rivafiume)",
    pdf: "https://www.example.com/orari/linea-10.pdf",
    direzioni: [
      {
        verso: "verso Capoluogo",
        da: "Esempiopoli · Piazza Municipio",
        orari: ["06:30", "07:30", "09:30", "12:30", "14:30", "17:30", "19:00"],
        nota: "Alcune corse sono limitate a Borgoverde: verifica la destinazione sul PDF.",
      },
      {
        verso: "verso Esempiopoli",
        da: "Capoluogo · Autostazione",
        orari: ["07:00", "08:00", "11:00", "13:00", "16:00", "18:00", "20:00"],
      },
    ],
  },
  {
    numero: "20",
    nome: "Esempiopoli FS ⇄ Colleaperto (Pianosole)",
    pdf: "https://www.example.com/orari/linea-20.pdf",
    direzioni: [
      {
        verso: "verso Colleaperto",
        da: "Esempiopoli FS",
        orari: ["06:45", "08:15", "13:15", "17:15"],
      },
      {
        verso: "verso Esempiopoli",
        da: "Colleaperto · Piazza Mercato",
        orari: ["07:20", "09:00", "14:00", "18:00"],
      },
    ],
  },
];

export interface LineaUrbana {
  numero: string;
  percorso: string;
}
export const URBANE: LineaUrbana[] = [
  { numero: "1", percorso: "Stazione · Municipio · Giardini · Ospedale" },
  { numero: "2", percorso: "Stazione · Corso Esempio · Quartiere Nord" },
  { numero: "a / b", percorso: "Circolari Stazione e quartieri" },
];

// Link ufficiali (esempio: metti quelli del tuo operatore)
export const URBANO_STARMOBILITY = "https://www.example.com/urbano-esempiopoli/";
export const AUTOGUIDOVIE_TUTTE = "https://www.example.com/extraurbano/";
