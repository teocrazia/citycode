// DATI D'ESEMPIO — sostituisci con i punti della tua città. Vedi docs/ADATTARE.md
// Telecamere di sicurezza (videosorveglianza cittadina).
// Dato statico (la rete cambia raramente). Solo posizione + incrocio, nessun feed.

export interface Telecamera { nome: string; lat: number; lng: number; }

export const TELECAMERE: Telecamera[] = [
  { nome: "Piazza Grande / Municipio", lat: 45.0003, lng: 9.0007 },
  { nome: "Corso Esempio / Via degli Esempi", lat: 44.9985, lng: 9.0021 },
  { nome: "Rotonda della Stazione", lat: 44.9957, lng: 8.9994 },
  { nome: "Parco Grande / Ingresso", lat: 45.0036, lng: 9.0044 },
];
