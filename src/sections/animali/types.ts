export type Categoria = "scomparsi" | "ritrovati" | "adozione";

export const CATEGORIE: { id: Categoria; label: string; icon: string }[] = [
  { id: "scomparsi", label: "Scomparso / scappato", icon: "🆘" },
  { id: "ritrovati", label: "Ritrovato", icon: "🏡" },
  { id: "adozione", label: "In adozione", icon: "❤️" },
];

export type Specie = "cane" | "gatto" | "altro";

export const SPECIE: { id: Specie; label: string; icon: string }[] = [
  { id: "cane", label: "Cane", icon: "🐕" },
  { id: "gatto", label: "Gatto", icon: "🐈" },
  { id: "altro", label: "Altro", icon: "🐾" },
];

/** Icona da usare in mappa/lista: per specie se nota, altrimenti zampa. */
export function iconaSpecie(specie: Specie | null | undefined): string {
  return SPECIE.find((s) => s.id === specie)?.icon ?? "🐾";
}

// 'limbo' = fermato dal filtro parole (migration 0076): all'autore appare come un invio in verifica.
export type Stato = "in_attesa" | "in_carico" | "pubblicata" | "rifiutata" | "risolta" | "limbo";

/** Etichetta, icona e colore per lo stato di un annuncio (vista "I miei annunci"). */
export const STATO_INFO: Record<Stato, { label: string; icon: string; colore: string }> = {
  in_attesa: { label: "In verifica", icon: "⏳", colore: "#9a6700" },
  pubblicata: { label: "Pubblicato", icon: "✅", colore: "#1a7f37" },
  risolta: { label: "Risolto", icon: "🏁", colore: "#0e7c7b" },
  rifiutata: { label: "Non approvato", icon: "✖️", colore: "#b3261e" },
  in_carico: { label: "Preso in carico", icon: "📥", colore: "#4867a8" },
  limbo: { label: "In verifica", icon: "⏳", colore: "#9a6700" },
};

export interface Animale {
  id: string;
  categoria: Categoria;
  specie: Specie | null;
  descrizione: string | null;
  foto_path: string | null;
  /** Foto ancora privata, in attesa di approvazione (solo in «I miei annunci»). */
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
  created_at: string;
}
