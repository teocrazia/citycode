// DATI D'ESEMPIO — sostituisci con i punti della tua città. Vedi docs/ADATTARE.md
/** POI servizi al cittadino su mappa principale (dati OpenStreetMap, curabili a mano). */
export interface ServizioPoi { nome: string; lat: number; lng: number; orari?: string; nota?: string; }

export const CIMITERI: ServizioPoi[] = [
  { nome: "Cimitero Urbano", lat: 45.0081, lng: 9.0064 },
  { nome: "Cimitero della Frazione Nord", lat: 45.0125, lng: 8.9942 },
];

export const SUPERMERCATI: ServizioPoi[] = [
  { nome: "Supermercato Centrale", lat: 45.0012, lng: 9.0018, orari: "Mo-Sa 08:00-20:30, Su 09:00-13:00" },
  { nome: "Market di Quartiere", lat: 44.9968, lng: 9.0055 },
  { nome: "Discount degli Esempi", lat: 45.0047, lng: 8.9961, orari: "Mo-Sa 08:30-21:00" },
];

export const PARCHI: ServizioPoi[] = [
  { nome: "Parco Grande", lat: 45.0034, lng: 9.0042 },
  { nome: "Giardini di Piazza Grande", lat: 44.9991, lng: 8.9987 },
  { nome: "Parco del Fiume", lat: 44.9945, lng: 9.0079 },
];

// Aree cani — sostituisci con le aree della tua città.
export const AREE_CANI: ServizioPoi[] = [
  { nome: "Area cani · Via degli Esempi", lat: 45.0058, lng: 9.0031 },
  { nome: "Area cani · Parco Grande", lat: 45.0038, lng: 9.0049 },
];

// Defibrillatori (DAE) — usa il registro DAE ufficiale della tua regione come fonte.
// nota = indirizzo del punto.
export const DAE: ServizioPoi[] = [
  { nome: "Palazzo Municipale", nota: "Piazza Grande 1", lat: 45.0002, lng: 9.0005 },
  { nome: "Palestra Comunale", nota: "Via degli Esempi 10", lat: 45.0071, lng: 9.0027 },
  { nome: "Farmacia Comunale", nota: "Corso Esempio 25", lat: 44.9979, lng: 9.0012 },
  { nome: "Scuola Primaria di Esempiopoli", nota: "Via della Scuola 3", lat: 45.0043, lng: 8.9973 },
];

// Fontanelle pubbliche — sostituisci con le fontanelle della tua città.
export const FONTANELLE: ServizioPoi[] = [
  { nome: "Fontanella · Piazza Grande", lat: 45.0004, lng: 9.0009 },
  { nome: "Fontanella · Parco Grande", lat: 45.0031, lng: 9.0046 },
  { nome: "Fontanella · Via degli Esempi", lat: 45.0062, lng: 9.0024 },
];
