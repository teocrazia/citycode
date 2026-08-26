// DATI D'ESEMPIO — la sezione Treni è legata a Trenord/E015 (Lombardia): va riconfigurata sulla propria tratta. Vedi docs/ADATTARE.md
// Treni Trenord alle stazioni chiave della linea — legge la cache alimentata dalle EF
// `treni-static` (orari, una volta al giorno) e `treni-realtime` (ritardi/soppressioni, ogni minuto).
//
// Il browser non può chiamare l'API Trenord (serve la chiave privata, solo lato server).
// ⚠️ Policy Trenord: dati mostrati senza manipolazioni; va SEMPRE esposto l'ultimo aggiornamento.
// Il ritardo arriva in MINUTI (Trenord devia dallo standard GTFS): lo mostriamo tale e quale.

import { supabase } from "@/shared/supabase/client";
import { ottieniSubscription, postIscrizione, pushSupportato } from "@/shared/push/push";

/** Stazioni chiave, in ordine geografico verso il capoluogo. Deve rispecchiare STAZIONI_CHIAVE nell'EF. */
export const STAZIONI = [
  { id: "S00001", nome: "Borgofinto" },
  { id: "S00002", nome: "Esempiopoli" },
  { id: "S00003", nome: "Pontechiaro" },
  { id: "S00004", nome: "Metropoli Porta Sud" },
] as const;

export const STAZIONE_DEFAULT = "S00002"; // Esempiopoli

export interface Treno {
  trip_id: string;
  numero: string;
  destinazione: string;
  versoMilano: boolean;
  partenza: string;      // "HH:MM:SS" (può avere ora ≥ 24)
  ritardo_min: number | null;
  soppresso: boolean;
  /** L'orario di partenza da questa stazione è già passato (mostrato comunque, ma "opacizzato" in UI). */
  passato: boolean;
}

export interface Tabellone {
  treni: Treno[];
  feedTs: string | null;
}

function oggiRoma(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}
function minutiOra(): number {
  const t = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
function minutiDaOrario(hhmmss: string): number {
  const [h, m] = hhmmss.split(":").map(Number);
  return h * 60 + m; // "24:23" → 1463: resta dopo la sera, ordine corretto
}

/**
 * Le prossime partenze dalla stazione scelta, oggi. Un treno già passato da questa stazione resta
 * visibile (opacizzato, campo `passato`) finché non arriva al suo VERO capolinea — spesso fuori
 * dalle stazioni chiave (es. Alessandria) — non solo per una manciata di minuti fissi: con un
 * ritardo in corso resta utile sapere che è ancora in viaggio. Esclusi i treni per cui la stazione
 * scelta è essa stessa il capolinea (lì arrivano, non ripartono).
 */
export async function getTabellone(stopId: string, limite = 12): Promise<Tabellone | null> {
  if (!supabase) return null;

  const [rDate, rFerm, rCorse, rRt, rMeta] = await Promise.all([
    supabase.from("treni_date").select("service_id").eq("data", oggiRoma()),
    supabase.from("treni_fermate").select("trip_id,partenza,ultima_fermata").eq("stop_id", stopId),
    supabase.from("treni_corse").select("trip_id,numero,destinazione,verso_milano,service_id,arrivo_capolinea"),
    supabase.from("treni_realtime").select("trip_id,ritardo_min,soppresso").eq("stop_id", stopId),
    supabase.from("treni_meta").select("feed_ts").eq("id", 1).maybeSingle(),
  ]);
  if (rDate.error || rFerm.error || rCorse.error || rRt.error) {
    throw rDate.error ?? rFerm.error ?? rCorse.error ?? rRt.error;
  }
  if (!rFerm.data?.length) return { treni: [], feedTs: (rMeta.data as { feed_ts: string | null } | null)?.feed_ts ?? null };

  const oggi = new Set((rDate.data ?? []).map((d) => d.service_id as string));
  const corse = new Map(
    (rCorse.data ?? []).map((c) => [c.trip_id as string, c as Record<string, unknown>]),
  );
  const rt = new Map(
    (rRt.data ?? []).map((r) => [r.trip_id as string, r as { ritardo_min: number | null; soppresso: boolean }]),
  );

  const adesso = minutiOra();
  /** Ancora "in viaggio" per questa corsa: non è ancora arrivata al suo vero capolinea (con 2 min
   * di margine oltre l'orario, per non far sparire un treno esattamente al minuto dell'arrivo). */
  const inViaggio = (c: Record<string, unknown> | undefined) => {
    const arr = c?.arrivo_capolinea as string | null | undefined;
    return !arr || minutiDaOrario(arr) >= adesso - 2;
  };
  const treni = (rFerm.data as { trip_id: string; partenza: string | null; ultima_fermata: boolean }[])
    .filter((f) => !f.ultima_fermata && f.partenza)
    .map((f) => ({ f, c: corse.get(f.trip_id) }))
    .filter(({ c }) => c && oggi.has(c.service_id as string))
    .filter(({ f, c }) => minutiDaOrario(f.partenza as string) >= adesso - 10 || inViaggio(c))
    .sort((a, b) => minutiDaOrario(a.f.partenza as string) - minutiDaOrario(b.f.partenza as string))
    .slice(0, limite)
    .map(({ f, c }) => {
      const s = rt.get(f.trip_id);
      return {
        trip_id: f.trip_id,
        numero: c!.numero as string,
        destinazione: c!.destinazione as string,
        versoMilano: c!.verso_milano as boolean,
        partenza: f.partenza as string,
        ritardo_min: s?.ritardo_min ?? null,
        soppresso: s?.soppresso ?? false,
        passato: minutiDaOrario(f.partenza as string) < adesso,
      };
    });

  return { treni, feedTs: (rMeta.data as { feed_ts: string | null } | null)?.feed_ts ?? null };
}

// --- Notifiche push: ritardi/soppressioni per stazione + direzione + fascia oraria, solo feriali ---

export type DirezioneNotifica = "milano" | "mortara" | null;

export const FASCE_TRENI: { id: string; label: string; orario: string }[] = [
  { id: "6-9", label: "Mattina", orario: "6–9" },
  { id: "9-17", label: "Giorno", orario: "9–17" },
  { id: "17-22", label: "Sera", orario: "17–22" },
];
const TUTTE_FASCE_TRENI = FASCE_TRENI.map((f) => f.id);

const LS_ISCRITTO = "treni_iscritto"; // "1" se questo device è iscritto alle notifiche treni
const LS_FASCE = "treni_notifica_fasce";
const LS_DIR = "treni_notifica_direzione";

export { pushSupportato };

/** Fasce scelte su questo device per le notifiche treni (default: tutte). */
export function treniFasceScelte(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_FASCE) || "null");
    if (Array.isArray(v) && v.length) return v.filter((x) => TUTTE_FASCE_TRENI.includes(x));
  } catch { /* default sotto */ }
  return [...TUTTE_FASCE_TRENI];
}
/** Direzione scelta per le notifiche treni (default: entrambe, cioè null). */
export function treniDirezioneScelta(): DirezioneNotifica {
  try {
    const v = localStorage.getItem(LS_DIR);
    if (v === "milano" || v === "mortara") return v;
  } catch { /* default sotto */ }
  return null;
}
/** Questo device è iscritto alle notifiche treni? */
export function treniIscritto(): boolean {
  try { return localStorage.getItem(LS_ISCRITTO) === "1"; } catch { return false; }
}

/** Iscrive il device alle notifiche treni per la stazione scelta (solo feriali, lato server). */
export async function seguiTreni(stazione: string, direzione: DirezioneNotifica, fasce: string[]): Promise<void> {
  const sub = await ottieniSubscription();
  await postIscrizione({ tipo: "treni", op: "on", ...sub, stazione, direzione, fasce });
  localStorage.setItem(LS_ISCRITTO, "1");
  localStorage.setItem(LS_FASCE, JSON.stringify(fasce));
  if (direzione) localStorage.setItem(LS_DIR, direzione); else localStorage.removeItem(LS_DIR);
}

/** Disiscrive il device dalle notifiche treni. */
export async function smettiTreni(): Promise<void> {
  localStorage.removeItem(LS_ISCRITTO);
  if (!pushSupportato()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await postIscrizione({ tipo: "treni", op: "off", endpoint: sub.endpoint });
}
