// Parcheggi pubblici principali di Esempiopoli (dato curato, frontend, zero manutenzione).
// DATI D'ESEMPIO — sostituisci con i parcheggi della tua città (coordinate via Nominatim/OSM,
// tariffe dalle regole ufficiali del Comune).
// NB: le tariffe sono indicative — verificare sempre la segnaletica sul posto.

export type TariffaTipo = "pagamento" | "gratuito" | "coperto";

export interface Parcheggio {
  nome: string;
  lat: number;
  lng: number;
  tipo: TariffaTipo;
  note: string;
}

export const PARCHEGGI: Parcheggio[] = [
  {
    nome: "Piazza Grande",
    lat: 45.0008, lng: 9.0012,
    tipo: "pagamento",
    note: "Dietro la piazza principale. A pagamento 9–19 (continuato). Prima mezz'ora gratis.",
  },
  {
    nome: "Viale dei Platani",
    lat: 44.9985, lng: 8.9968,
    tipo: "gratuito",
    note: "Gratuito. Non disponibile nei giorni di mercato e durante le fiere.",
  },
  {
    nome: "Parcheggio della Stazione",
    lat: 44.9970, lng: 9.0035,
    tipo: "pagamento",
    note: "Strisce blu, vicino alla stazione FS. Pendolari: chiedi al Comune se esiste un pass agevolato.",
  },
  {
    nome: "Autorimessa Centrale",
    lat: 45.0015, lng: 9.0021,
    tipo: "coperto",
    note: "Autorimessa coperta e custodita, a pagamento. Via degli Esempi 3 · tel 0000 000000.",
  },
];

export const TARIFFA_INFO: Record<TariffaTipo, { label: string; colore: string }> = {
  pagamento: { label: "A pagamento", colore: "#1f5fb0" },
  gratuito: { label: "Gratuito", colore: "#1a7f37" },
  coperto: { label: "Coperto/custodito", colore: "#6b4fa0" },
};
