// DATI D'ESEMPIO — sostituisci con i POI della tua città.
// Implementazione reale di riferimento: https://www.vigevano.city/app (sezione Guida).
// Vedi docs/ADATTARE.md
/**
 * POI turistici di Esempiopoli per la Guida turistica (mappa dedicata).
 * I testi qui sotto sono puramente dimostrativi: scrivi i tuoi (o generali da una
 * knowledge base affidabile) e aggiungi traduzioni EN e audio pre-generati
 * nei campi storia_en / audio_it / audio_en.
 */
export type GuidaCat = "monumento" | "chiesa" | "museo";

export interface PoiTuristico {
  id: string;
  nome: string;
  cat: GuidaCat;
  lat: number;
  lon: number;
  breve: string;
  storia: string;
  storia_en?: string;
  audio_it?: string;
  audio_en?: string;
  /** Foto: nome file Wikimedia Commons, "local:percorso" (public/), o URL http. Vedi fotoUrl(). */
  foto?: string;
  /** Credito per foto NON di Commons (es. "Pro Loco Esempiopoli"). Per Commons il credito è automatico. */
  credito?: string;
}

/** `foto` è un file di Wikimedia Commons? (default sì; altrimenti URL esterno o asset locale). */
export function fotoIsCommons(foto: string): boolean {
  return !/^(https?:\/\/|local:)/.test(foto);
}

/**
 * URL dell'immagine. Tre formati per il campo `foto`:
 *  - nome file Commons (default) → ridimensionato via Special:FilePath (niente chiavi);
 *  - "local:percorso" → asset in public/ (es. "local:guida/esempio.jpg");
 *  - URL http(s) → usato così com'è.
 */
export function fotoUrl(foto: string, larghezza = 1000): string {
  if (/^https?:\/\//.test(foto)) return foto;
  if (foto.startsWith("local:")) return `${import.meta.env.BASE_URL}${foto.slice(6)}`;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(foto)}?width=${larghezza}`;
}

/** Link alla pagina del file su Commons per il credito, o null se la foto non è di Commons. */
export function fotoCredito(foto: string): string | null {
  return fotoIsCommons(foto) ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(foto)}` : null;
}

export const CAT_GUIDA: Record<GuidaCat, { label: string; icon: string; colore: string }> = {
  monumento: { label: "Monumenti", icon: "🏛️", colore: "#8a6240" },
  chiesa: { label: "Chiese", icon: "⛪", colore: "#6d5bb5" },
  museo: { label: "Musei", icon: "🖼️", colore: "#0e7c7b" },
};

export const POI_TURISTICI: PoiTuristico[] = [
  {
    id: "castello-esempiopoli",
    nome: "Castello di Esempiopoli",
    cat: "monumento",
    lat: 45.0012,
    lon: 9.0008,
    breve: "La fortezza simbolo della città (testo di esempio)",
    foto: "local:guida/esempio.jpg",
    credito: "Foto d'esempio",
    storia:
      "Questo è un testo dimostrativo per il Castello di Esempiopoli. Racconta in poche frasi la storia del monumento: chi lo fece costruire, in quale epoca e perché è importante per la città. Sostituiscilo con la vera audioguida del tuo POI.",
    storia_en:
      "This is a sample text for the Castle of Esempiopoli. In a few sentences, tell the story of the monument: who built it, in which era, and why it matters to the city. Replace it with the real audio guide for your POI.",
  },
  {
    id: "piazza-grande",
    nome: "Piazza Grande",
    cat: "monumento",
    lat: 45.0005,
    lon: 8.9995,
    breve: "Il salotto della città (testo di esempio)",
    storia:
      "Testo dimostrativo per Piazza Grande, il cuore di Esempiopoli. Descrivi l'origine della piazza, i palazzi che la circondano e gli eventi che vi si svolgono. Due-quattro frasi bastano per la scheda breve.",
    storia_en:
      "Sample text for Piazza Grande, the heart of Esempiopoli. Describe the origin of the square, the buildings around it, and the events it hosts. Two to four sentences are enough for the short entry.",
  },
  {
    id: "duomo-esempiopoli",
    nome: "Duomo di Esempiopoli",
    cat: "chiesa",
    lat: 45.0009,
    lon: 9.0002,
    breve: "La chiesa principale (testo di esempio)",
    storia:
      "Testo dimostrativo per il Duomo di Esempiopoli. Indica lo stile architettonico, il periodo di costruzione e le opere d'arte conservate all'interno. Anche qui, sostituisci con il testo reale della tua città.",
    storia_en:
      "Sample text for the Cathedral of Esempiopoli. Mention the architectural style, the construction period, and the artworks kept inside. Again, replace this with the real text for your city.",
  },
  {
    id: "museo-civico",
    nome: "Museo Civico",
    cat: "museo",
    lat: 44.9993,
    lon: 9.0011,
    breve: "Le collezioni della città (testo di esempio)",
    storia:
      "Testo dimostrativo per il Museo Civico di Esempiopoli. Racconta cosa espone il museo, come è nata la collezione e qual è il pezzo da non perdere. I campi audio_it/audio_en accettano i nomi dei file mp3 dell'audioguida.",
    storia_en:
      "Sample text for the Civic Museum of Esempiopoli. Explain what the museum exhibits, how the collection was born, and which piece is not to be missed. The audio_it/audio_en fields take the mp3 filenames of the audio guide.",
  },
];
