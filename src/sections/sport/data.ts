// DATI D'ESEMPIO — sostituisci con le società e gli impianti della tua città. Vedi docs/ADATTARE.md
/** Dati sezione Sport: impianti sportivi e società/squadre della città (qui: Esempiopoli, città fittizia).
 * Suggerimento: impianti da OpenStreetMap; società (ASD/SSD) da siti ufficiali/registri. */
import { supabase } from "@/shared/supabase/client";

export interface Impianto { nome: string; lat: number; lng: number; sport?: string; descrizione?: string; }

/** Sport riconosciuti dalle società: la chiave determina l'icona/emoji del pin. */
export type SportKey =
  | "calcio" | "basket" | "pallavolo" | "rugby" | "atletica" | "tennis"
  | "ginnastica" | "arti_marziali" | "scherma" | "nuoto" | "altro";

/** Emoji per sport, usata come icona del pin della società sulla mappa. */
export const SPORT_EMOJI: Record<SportKey, string> = {
  calcio: "⚽", basket: "🏀", pallavolo: "🏐", rugby: "🏉", atletica: "🏃",
  tennis: "🎾", ginnastica: "🤸", arti_marziali: "🥋", scherma: "🤺", nuoto: "🏊",
  altro: "🏆",
};

/** Società/associazione sportiva (ASD/SSD): squadra/club, non l'impianto. */
export interface Societa {
  nome: string; lat: number; lng: number;
  sport: SportKey;
  /** Etichetta leggibile dello sport (es. "Pallacanestro"). */
  sportLabel?: string;
  /** Categoria/campionato (es. "Serie A2"). */
  categoria?: string;
  /** Impianto/sede dove gioca o si allena. */
  impianto?: string;
  tel?: string; email?: string; sito?: string; fb?: string; ig?: string;
  /** Descrizione libera mostrata nel popup (attività, storia, orari…). */
  descrizione?: string;
  /** true = posizione approssimativa (sede non geolocalizzata con precisione). */
  approssimativa?: boolean;
  /** Nota extra mostrata nel popup (es. "sede in frazione Esempio Alta"). */
  nota?: string;
}

// Impianti d'esempio di Esempiopoli: sostituisci con quelli reali della tua città.
export const IMPIANTI: Impianto[] = [
  { nome: "Stadio Comunale di Esempiopoli", lat: 45.0021, lng: 9.0015, sport: "soccer;athletics" },
  { nome: "Palazzetto dello Sport di Esempiopoli", lat: 44.9985, lng: 8.9962, sport: "multi" },
  { nome: "Palestra comunale Via Roma", lat: 45.0008, lng: 9.0043, sport: "volleyball" },
];

// Società sportive d'esempio (ASD/SSD) di Esempiopoli. Dove la sede combacia con un impianto
// già mappato si riusano le sue coordinate; le sedi non pubblicate sono segnate
// approssimativa=true (indirizzo/impianto reali nel popup quando noti).
export const SOCIETA: Societa[] = [
  {
    nome: "Esempiopoli Calcio 1920", sport: "calcio", sportLabel: "Calcio", categoria: "Promozione",
    impianto: "Stadio Comunale di Esempiopoli", lat: 45.0021, lng: 9.0015,
    tel: "0000 000000", email: "info@example.com",
    sito: "https://calcio.example.com", fb: "https://facebook.com/esempio", ig: "https://instagram.com/esempio",
  },
  {
    nome: "Basket Esempiopoli", sport: "basket", sportLabel: "Pallacanestro", categoria: "Serie C",
    impianto: "Palazzetto dello Sport di Esempiopoli", lat: 44.9985, lng: 8.9962,
    tel: "0000 000000", email: "basket@example.com",
    sito: "https://basket.example.com",
  },
  {
    nome: "Pallavolo Esempiopoli", sport: "pallavolo", sportLabel: "Pallavolo",
    impianto: "Palestra comunale Via Roma", lat: 45.0008, lng: 9.0043,
    email: "volley@example.com", ig: "https://instagram.com/esempio",
  },
  {
    nome: "Atletica Esempiopoli", sport: "atletica", sportLabel: "Atletica leggera",
    lat: 45.0035, lng: 8.9990, approssimativa: true, nota: "Sede da confermare",
    tel: "0000 000000", email: "atletica@example.com",
  },
];

/** Deduce lo sport (per l'emoji) dal testo libero della categoria segnalata dai cittadini. */
export function sportKeyDaTesto(t?: string | null): SportKey {
  const s = (t || "").toLowerCase();
  if (/calc|football/.test(s)) return "calcio";
  if (/basket|pallacan/.test(s)) return "basket";
  if (/pallavol|volley/.test(s)) return "pallavolo";
  if (/rugby/.test(s)) return "rugby";
  if (/atletic|corsa|running|podis/.test(s)) return "atletica";
  if (/tennis/.test(s)) return "tennis";
  if (/ginnas|artistic|ritmic/.test(s)) return "ginnastica";
  if (/karate|judo|arti marz|taekwon|kung|marzial|difesa personale/.test(s)) return "arti_marziali";
  if (/scherma/.test(s)) return "scherma";
  if (/nuoto|piscin|natazione/.test(s)) return "nuoto";
  return "altro";
}

/** Impianti sportivi proposti dai cittadini e APPROVATI (si uniscono ai dati statici IMPIANTI). */
export async function getImpiantiProposti(): Promise<Impianto[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("luoghi_proposti")
    .select("nome,categoria,indirizzo,descrizione,lat,lng")
    .eq("tipo", "impianto").eq("stato", "pubblicato").limit(100);
  return (data ?? []).map((r: any) => ({
    nome: r.nome,
    lat: typeof r.lat === "number" ? r.lat : 45.0,
    lng: typeof r.lng === "number" ? r.lng : 9.0,
    sport: [r.categoria, r.indirizzo].filter(Boolean).join(" · ") || undefined,
    descrizione: r.descrizione || undefined,
  }));
}

/** Società proposte dai cittadini e APPROVATE (si uniscono ai dati statici SOCIETA). */
export async function getSocietaProposte(): Promise<Societa[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("luoghi_proposti")
    .select("nome,categoria,indirizzo,tel,email,sito,facebook,instagram,descrizione,lat,lng")
    .eq("tipo", "societa").eq("stato", "pubblicato").limit(100);
  return (data ?? []).map((r: any) => ({
    nome: r.nome,
    sport: sportKeyDaTesto(r.categoria),
    sportLabel: r.categoria || undefined,
    impianto: r.indirizzo || undefined,
    lat: typeof r.lat === "number" ? r.lat : 45.0,
    lng: typeof r.lng === "number" ? r.lng : 9.0,
    tel: r.tel || undefined, email: r.email || undefined, sito: r.sito || undefined,
    fb: r.facebook || undefined, ig: r.instagram || undefined,
    descrizione: r.descrizione || undefined,
    approssimativa: true,
    nota: "Segnalata dai cittadini",
  }));
}
