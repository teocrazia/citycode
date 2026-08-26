import { RIFIUTOLOGO, type VoceRifiuto } from "./rifiutologo-data";

export type { VoceRifiuto };

export interface BinMeta {
  label: string;
  icona: string;
  colore: string;
}

/** Metadati (etichetta/icona/colore) per ogni codice bidone del Rifiutologo. */
export const BIN_META: Record<string, BinMeta> = {
  indifferenziato: { label: "Indifferenziato (secco)", icona: "🗑️", colore: "#6b7088" },
  carta: { label: "Carta e cartone", icona: "📰", colore: "#2b6cb0" },
  plastica: { label: "Plastica", icona: "🟡", colore: "#c79100" },
  vetro_lattine: { label: "Vetro e lattine", icona: "🍷", colore: "#2e7d32" },
  organico: { label: "Organico", icona: "🍂", colore: "#8a5a2b" },
  ecocentro: { label: "Piattaforma Ecologica", icona: "♻️", colore: "#0e7c7b" },
  verde: { label: "Verde e ramaglie", icona: "🌿", colore: "#2e7d32" },
  farmacia: { label: "In farmacia", icona: "💊", colore: "#cf222e" },
  pile: { label: "Raccolta pile", icona: "🔋", colore: "#9a6700" },
  altro: { label: "Vedi indicazioni", icona: "❓", colore: "#6b7088" },
};

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** Cerca un oggetto nel Rifiutologo: prima chi inizia col termine, poi chi lo contiene. */
export function cercaRifiuto(q: string, limit = 40): VoceRifiuto[] {
  const n = norm(q.trim());
  if (n.length < 2) return [];
  const inizia: VoceRifiuto[] = [];
  const contiene: VoceRifiuto[] = [];
  for (const v of RIFIUTOLOGO) {
    const o = norm(v.o);
    if (o.startsWith(n)) inizia.push(v);
    else if (o.includes(n)) contiene.push(v);
  }
  return [...inizia, ...contiene].slice(0, limit);
}

export const RIFIUTOLOGO_COUNT = RIFIUTOLOGO.length;
