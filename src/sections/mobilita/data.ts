// Dati per la mappa "Mobilità": colonnine di ricarica (Open Charge Map, via la EF `colonnine`)
// e distributori di carburante (MIMIT, via tabella Supabase). Riusa i fetch già esistenti in
// mappa/layers.ts e aggiunge la normalizzazione per BRAND (colonnine) e BANDIERA (benzinai),
// così l'utente può filtrare per singolo operatore o vederli tutti.

import {
  getColonnine,
  getColonnineRicaricaEV,
  getColonnineEvway,
  getCarburanti,
  prezzoFmt,
  type Colonnina,
  type Carburante,
} from "@/sections/mappa/layers";

export { getColonnine, getColonnineRicaricaEV, getColonnineEvway, getCarburanti, prezzoFmt };
export type { Colonnina, Carburante };

export interface Brand {
  id: string;
  label: string;
  color: string;
}

// Brand riconosciuti negli operatori Open Charge Map (match per sottostringa, case-insensitive).
// L'ordine conta: il primo che matcha vince. Tutto ciò che non matcha finisce in "Altri".
const BRANDS: (Brand & { match: RegExp })[] = [
  { id: "ricaricaev", label: "RicaricaEV", color: "#2ea44f", match: /ricarica\s*ev/i },
  { id: "evway", label: "evway", color: "#1f9cd8", match: /evway|route\s*220|\br220\b/i },
  { id: "enel", label: "Enel X Way", color: "#5a9216", match: /enel\s*x/i },
  { id: "bechrg", label: "Be Charge", color: "#6f63d6", match: /be\s*charge|be\s*power/i },
  { id: "a2a", label: "A2A E-mobility", color: "#1c9e73", match: /a2a/i },
  { id: "ewiva", label: "Ewiva", color: "#d8602f", match: /ewiva|atlante/i },
  { id: "freetox", label: "Free To X", color: "#0e7c7b", match: /free\s*to\s*x/i },
  { id: "tesla", label: "Tesla", color: "#c0392b", match: /tesla/i },
  { id: "ionity", label: "Ionity", color: "#2f6fd0", match: /ionity/i },
  { id: "duferco", label: "Duferco", color: "#9a6700", match: /duferco/i },
  { id: "repower", label: "Repower", color: "#c2185b", match: /repower|plug.?n.?go/i },
  { id: "greenup", label: "Green Energy", color: "#b07a16", match: /green\s*(energy|up)/i },
];

export const BRAND_ALTRO: Brand = { id: "altro", label: "Altri operatori", color: "#7a8194" };

/**
 * Riconosce il brand di una colonnina. Open Charge Map spesso lascia `operatore` vuoto e mette
 * il brand nel NOME della stazione (es. "Enel X Conad", "Be Charge Carrefour") → guardiamo entrambi.
 */
export function brandColonnina(c: Pick<Colonnina, "operatore" | "nome">): Brand {
  const s = `${c.operatore ?? ""} ${c.nome ?? ""}`;
  for (const b of BRANDS) if (b.match.test(s)) return { id: b.id, label: b.label, color: b.color };
  return BRAND_ALTRO;
}

/** Colore/etichetta per lo stato real-time di una stazione RicaricaEV. */
export function statoColonnina(stato: string | null | undefined, disponibile?: boolean): { testo: string; colore: string } {
  const s = (stato ?? "").trim();
  if (/carica|preparing|charging|occupat|occupied|reserved|finishing/i.test(s)) return { testo: s || "In uso", colore: "#9a6700" };
  if (/guast|fault|unavailable|out.?of.?order|not\s*available|non\s*disponibil/i.test(s)) return { testo: s || "Non disponibile", colore: "#cf222e" };
  if (/disponibil/i.test(s) || disponibile === true) return { testo: s || "Disponibile", colore: "#1a7f37" };
  return { testo: s || "—", colore: "#6b7088" };
}

/** Etichetta bandiera benzinaio normalizzata (le pompe bianche → "Senza logo"). */
export function bandieraBenzinaio(c: Carburante): string {
  const b = (c.bandiera ?? "").trim();
  if (!b || /pompe\s*bianche|no\s*logo|sconosciut/i.test(b)) return "Senza logo";
  return b;
}
