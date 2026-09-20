export type Categoria =
  | "buche"
  | "perdite"
  | "incidenti"
  | "furti"
  | "rifiuti"
  | "oggetti_ritrovati"
  | "altro";

export const CATEGORIE: { id: Categoria; label: string; icon: string }[] = [
  { id: "incidenti", label: "Incidenti", icon: "⚠️" },
  { id: "furti", label: "Furti/scippi", icon: "🚨" },
  { id: "buche", label: "Buche", icon: "🕳️" },
  { id: "perdite", label: "Cose pericolanti/danneggiate", icon: "🚧" },
  { id: "rifiuti", label: "Rifiuti abbandonati", icon: "🗑️" },
  { id: "oggetti_ritrovati", label: "Oggetti ritrovati", icon: "🔑" },
  { id: "altro", label: "Altro", icon: "📌" },
];

// 'limbo' = fermato dal filtro parole (migration 0076): all'autore appare come un invio in verifica.
export type Stato = "in_attesa" | "in_carico" | "pubblicata" | "rifiutata" | "risolta" | "limbo";

/**
 * Il tono decide il colore dell'etichetta. Si passa dal CSS (`[data-tono]`) invece di scrivere
 * il colore nello style: gli stessi #9a6700 e #0e7c7b che su fondo chiaro sono leggibili, sul
 * fondo scuro della modalità notte stanno sotto il contrasto minimo (misurato 2,98 contro 4,5),
 * e un colore inline non lo si può schiarire con una media query.
 */
export type Tono = "ambra" | "blu" | "verde" | "petrolio" | "rosso";

/** Etichetta, icona e tono per lo stato di una segnalazione (vista "Le mie"). */
export const STATO_INFO: Record<Stato, { label: string; icon: string; tono: Tono; colore: string }> = {
  in_attesa: { label: "In verifica", icon: "⏳", tono: "ambra", colore: "#9a6700" },
  in_carico: { label: "Presa in carico", icon: "📥", tono: "blu", colore: "#4867a8" },
  pubblicata: { label: "Pubblicata", icon: "✅", tono: "verde", colore: "#1a7f37" },
  risolta: { label: "Risolta", icon: "🏁", tono: "petrolio", colore: "#0e7c7b" },
  rifiutata: { label: "Non approvata", icon: "✖️", tono: "rosso", colore: "#b3261e" },
  limbo: { label: "In verifica", icon: "⏳", tono: "ambra", colore: "#9a6700" },
};

/** Gli stati che compaiono nella bacheca pubblica, nell'ordine in cui si susseguono. */
export const STATI_BACHECA = ["pubblicata", "in_carico", "risolta"] as const;
export type StatoBacheca = (typeof STATI_BACHECA)[number];

/**
 * Come si racconta lo stato a chi legge la bacheca. Non sono le etichette di "Le mie": lì
 * "Pubblicata ✅" dice all'autore che la sua segnalazione ha passato la moderazione, qui la stessa
 * riga deve dire a un altro cittadino che il problema è ancora lì — quindi "Aperta", e il segno di
 * spunta verde resta a chi la vede chiusa davvero.
 */
export const STATO_BACHECA: Record<
  StatoBacheca,
  { label: string; plurale: string; icon: string; tono: Tono; colore: string }
> = {
  // `plurale` è per i filtri ("Aperte 8"), `label` per l'etichetta sulla singola segnalazione.
  // `colore` serve solo al popup della mappa, che è HTML dentro Leaflet e resta sempre chiaro.
  pubblicata: { label: "Aperta", plurale: "Aperte", icon: "📣", tono: "ambra", colore: "#9a6700" },
  in_carico: { label: "Presa in carico", plurale: "Prese in carico", icon: "📥", tono: "blu", colore: "#4867a8" },
  risolta: { label: "Risolta", plurale: "Risolte", icon: "✅", tono: "petrolio", colore: "#0e7c7b" },
};

export function statoBacheca(s: Stato): StatoBacheca {
  return (STATI_BACHECA as readonly string[]).includes(s) ? (s as StatoBacheca) : "pubblicata";
}

/**
 * L'etichetta giusta per una pagina che può essere vista sia da un passante sia dall'autore:
 * negli stati da bacheca si parla al passante ("Aperta"), negli altri — che solo l'autore può
 * vedere, per via della RLS — si parla a lui ("In verifica", "Non approvata").
 */
export function etichettaStato(s: Stato): { label: string; icon: string; tono: Tono; colore: string } {
  return (STATI_BACHECA as readonly string[]).includes(s) ? STATO_BACHECA[s as StatoBacheca] : STATO_INFO[s];
}

export interface Segnalazione {
  id: string;
  categoria: Categoria;
  descrizione: string | null;
  foto_path: string | null;
  /** Foto ancora privata, in attesa di approvazione (solo in «Le mie segnalazioni»). */
  foto_in_attesa?: boolean;
  /** Foto in più (fino a 2) e video (migration 0084). */
  foto_extra?: string[] | null;
  video_path?: string | null;
  lat: number;
  lon: number;
  via: string | null;
  nome: string | null;
  facebook: string | null;   // contatto social PUBBLICO (handle o URL)
  instagram: string | null;  // contatto social PUBBLICO (handle o URL)
  stato: Stato;
  risposta: string | null;      // messaggio dell'amministrazione all'utente (via bot)
  risposta_at: string | null;
  moderato_at: string | null;   // ultimo cambio di stato: è la data del "Risolta il …"
  created_at: string;
}
