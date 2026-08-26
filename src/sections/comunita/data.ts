// DATI D'ESEMPIO — sostituisci con scuole, volontariato e luoghi di culto della tua città. Vedi docs/ADATTARE.md
/** Dati sezione Comunità (mappa dedicata): scuole, volontariato, parrocchie.
 * NB: impianti sportivi e società/squadre sono nella sezione Sport (src/sections/sport/data.ts). */
import { supabase } from "@/shared/supabase/client";
export type ScuolaTipo = "nido" | "infanzia" | "primaria" | "media" | "superiore";
export interface Scuola {
  nome: string; lat: number; lng: number; tipo: ScuolaTipo;
  indirizzo?: string; tel?: string; email?: string; sito?: string;
  /** Istituto comprensivo/superiore di appartenenza. */
  istituto?: string;
  /** Orari di apertura (testo libero, es. "Lun-Ven 7:30-18:00"). */
  orari?: string;
}
export interface Associazione {
  nome: string; lat: number; lng: number;
  ambito?: string; contatto?: string;
  indirizzo?: string; email?: string; sito?: string;
  descrizione?: string;
  approssimativa?: boolean;
}
/** Orari Sante Messe (testo libero, es. "8:00 · 10:30 · 18:00"). */
export interface OrariMesse { feriali?: string; prefestiva?: string; festiva?: string; }
/** Luogo di culto: parrocchia/chiesa cattolica oppure altro culto (islamico, ortodosso, ecc.). */
export interface Parrocchia {
  nome: string;
  lat: number;
  lng: number;
  indirizzo?: string;
  tel?: string;
  email?: string;
  sito?: string;
  zona?: string;          // "Città" o nome frazione
  messe?: OrariMesse;
  /** "chiesa" = luogo di culto cattolico con messe pubbliche ma non parrocchia territoriale. */
  tipo?: "chiesa";
  /** Confessione/culto NON cattolico (es. "Islamico", "Testimoni di Geova"). Se assente = cattolico. */
  culto?: string;
  /** Emoji del pin (default ⛪). Per gli altri culti: 🕌 / ☦️ / ✝️ / 🛐. */
  icona?: string;
  /** Sottotitolo descrittivo (es. "Frati Cappuccini"). */
  retta?: string;
  /** true = posizione approssimativa (luogo non geolocalizzato con precisione). */
  approssimativa?: boolean;
}

// Contatti degli Istituti Comprensivi (sede/segreteria). I singoli plessi ne fanno
// parte: qui si riusa il recapito dell'IC. Aggiungi un blocco per ogni IC della tua città.
const IC = {
  centro: { istituto: "IC Esempiopoli Centro", tel: "0000 000000", email: "segreteria@example.com", sito: "https://example.com" },
} as const;

export const SCUOLE: Scuola[] = [
  { nome: "Asilo nido La Trottola", lat: 45.0021, lng: 9.0012, tipo: "nido", indirizzo: "Via degli Esempi 1", tel: "0000 000000", email: "nido@example.com", orari: "Lun-Ven 7:30-18:00", istituto: "Comune di Esempiopoli" },
  { nome: "Scuola dell'infanzia Arcobaleno", lat: 44.9985, lng: 9.0030, tipo: "infanzia", indirizzo: "Piazza della Prova 2", tel: "0000 000000", email: "infanzia@example.com", istituto: "Comune di Esempiopoli" },
  { nome: "Scuola primaria Gianni Rodari", lat: 45.0008, lng: 8.9975, tipo: "primaria", indirizzo: "Via dei Modelli 3", ...IC.centro },
  { nome: "Scuola secondaria di primo grado Dante Alighieri", lat: 45.0032, lng: 8.9990, tipo: "media", indirizzo: "Corso Immaginario 4", ...IC.centro },
  { nome: "Liceo Esempiopoli", lat: 44.9970, lng: 9.0018, tipo: "superiore", indirizzo: "Viale delle Ipotesi 5", tel: "0000 000000", email: "liceo@example.com", sito: "https://example.com" },
];

// Volontariato — associazioni della tua città. Aggiorna i dati a mano
// (indirizzi e contatti verificati dai siti ufficiali).
export const VOLONTARIATO: Associazione[] = [
  { nome: "AVIS Esempiopoli", lat: 45.0015, lng: 9.0025, ambito: "Donatori di sangue", contatto: "0000 000000", indirizzo: "Via degli Esempi 10", email: "avis@example.com", sito: "https://example.com" },
  { nome: "Croce Amica Esempiopoli", lat: 44.9990, lng: 8.9985, ambito: "Emergenza e soccorso", contatto: "0000 000000", indirizzo: "Piazza della Prova 11", email: "croceamica@example.com", sito: "https://example.com" },
  { nome: "Amici degli Anziani ODV", lat: 45.0028, lng: 9.0005, ambito: "Anziani e solidarietà", contatto: "0000 000000", indirizzo: "Corso Immaginario 12", email: "anziani@example.com", approssimativa: true },
];

/** Associazioni proposte dai cittadini e APPROVATE (si uniscono ai dati statici VOLONTARIATO). */
export async function getAssociazioniProposte(): Promise<Associazione[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("luoghi_proposti")
    .select("nome,categoria,indirizzo,contatto:tel,email,sito,descrizione,lat,lng")
    .eq("tipo", "associazione").eq("stato", "pubblicato").limit(100);
  return (data ?? []).map((r: any) => ({
    nome: r.nome,
    ambito: r.categoria || undefined,
    indirizzo: r.indirizzo || undefined,
    contatto: r.contatto || undefined,
    email: r.email || undefined,
    sito: r.sito || undefined,
    descrizione: r.descrizione || undefined,
    lat: typeof r.lat === "number" ? r.lat : 45.0,
    lng: typeof r.lng === "number" ? r.lng : 9.0,
    approssimativa: true,
  }));
}

// Parrocchie e luoghi di culto della tua città, incluse le frazioni.
// Gli orari delle messe possono variare per stagione/festività: verificare sempre con la parrocchia.
export const PARROCCHIE: Parrocchia[] = [
  {
    nome: "Parrocchia di San Esempio", zona: "Città",
    lat: 45.0005, lng: 9.0008, indirizzo: "Piazza del Duomo 1", tel: "0000 000000",
    email: "sanesempio@example.com", sito: "https://example.com",
    messe: { feriali: "8:00 · 18:00", prefestiva: "18:00", festiva: "8:00 · 10:30 · 18:00" },
  },
  {
    nome: "Beata Vergine del Modello", zona: "Frazione Campione",
    lat: 44.9950, lng: 9.0060, indirizzo: "Via delle Ipotesi 20 — Campione", tel: "0000 000000",
    messe: { prefestiva: "17:30", festiva: "9:00 · 11:00" },
    approssimativa: true,
  },
  // --- Altri culti (non cattolici) ---
  {
    nome: "Centro culturale islamico di Esempiopoli", zona: "Città",
    culto: "Islamico", icona: "🕌", lat: 45.0040, lng: 8.9968,
    indirizzo: "Via dei Modelli 30", approssimativa: true,
  },
];
