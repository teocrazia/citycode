import { ensureData } from "./store";
import type { Centro, Esposizione, TipoRifiuto, Utenza, Via, Zona, ZoneGeo } from "./types";

/** zona effettiva per il lookup calendario (misto → trattato come centro). */
function zonaCalendario(zona: Zona): "centro" | "citta" {
  return zona === "citta" ? "citta" : "centro";
}

/**
 * Calendario "Verde e ramaglie" del gestore rifiuti locale — servizio a domicilio su
 * abbonamento (opt-in). Tutte le raccolte di LUNEDÌ. DATE D'ESEMPIO: sostituisci con il
 * calendario del verde della tua città. ⚠️ Aggiornare ogni anno col nuovo calendario.
 */
export const VERDE_DATE: readonly string[] = [
  "2026-02-02",
  "2026-03-02", "2026-03-23",
  "2026-04-13", "2026-04-27",
  "2026-05-04", "2026-05-18", "2026-05-25",
  "2026-06-08", "2026-06-22",
  "2026-07-06", "2026-07-20", "2026-07-27",
  "2026-08-10", "2026-08-24",
  "2026-09-07", "2026-09-21",
  "2026-10-05", "2026-10-19",
  "2026-11-09", "2026-11-30",
  "2026-12-21",
];

/** Tipo "verde" (non è nel DB: servizio su richiesta) per nome/colore nei badge. */
const TIPO_VERDE: TipoRifiuto = {
  codice: "verde",
  nome: "Verde e ramaglie",
  colore: "#2e7d32",
  icona: null,
  ordine: 99,
};

export function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export async function cercaVie(q: string): Promise<Via[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  const { vie } = await ensureData();
  const n = norm(query);
  return vie
    .filter((v) => norm(v.nome).includes(n))
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .slice(0, 30);
}

export async function getTipiRifiuto(): Promise<Record<string, TipoRifiuto>> {
  const { tipi } = await ensureData();
  const out: Record<string, TipoRifiuto> = {};
  for (const t of tipi) out[t.codice] = t;
  if (!out.verde) out.verde = TIPO_VERDE;
  return out;
}

export async function getEsposizioni(): Promise<Esposizione[]> {
  return (await ensureData()).esposizioni;
}

export async function getEsposizione(zona: Zona): Promise<Esposizione | null> {
  const z = zonaCalendario(zona);
  const { esposizioni } = await ensureData();
  return esposizioni.find((e) => e.zona === z) ?? null;
}

export async function getCentri(): Promise<Centro[]> {
  return (await ensureData()).centri;
}

export async function getImpostazione<T = unknown>(chiave: string): Promise<T | null> {
  const { impostazioni } = await ensureData();
  return (impostazioni[chiave] as T) ?? null;
}

export async function getZoneGeo(): Promise<ZoneGeo[]> {
  return (await ensureData()).zoneGeo;
}

export async function getVieConCoord(): Promise<Via[]> {
  return (await ensureData()).vie.filter((v) => v.lat != null && v.lon != null);
}

/** Mappa data(ISO) → codici rifiuto, con fallback alla domestica della stessa zona. */
export async function getRaccolte(
  zona: Zona,
  utenza: Utenza,
  fromISO: string,
  toISO: string,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const z = zonaCalendario(zona);
  const { calendario } = await ensureData();

  const scelta = new Map<string, Set<string>>();
  const domestica = new Map<string, Set<string>>();
  for (const r of calendario) {
    if (r.zona !== z) continue;
    if (r.data < fromISO || r.data > toISO) continue;
    if (r.utenza === utenza) {
      (scelta.get(r.data) ?? scelta.set(r.data, new Set()).get(r.data)!).add(r.tipo_rifiuto);
    } else if (r.utenza === "domestica") {
      (domestica.get(r.data) ?? domestica.set(r.data, new Set()).get(r.data)!).add(r.tipo_rifiuto);
    }
  }

  const cur = new Date(fromISO);
  const end = new Date(toISO);
  while (cur <= end) {
    const iso = cur.toISOString().slice(0, 10);
    const set = scelta.get(iso) ?? domestica.get(iso);
    out.set(iso, set ? [...set] : []);
    cur.setDate(cur.getDate() + 1);
  }

  // Verde e ramaglie (servizio su richiesta): calendario proprio, indipendente da
  // zona/utenza. Aggiunto solo se l'utente ha attivato l'opt-in.
  // Verde e ramaglie: calendario proprio (servizio su richiesta) — mostrato a tutti.
  for (const d of VERDE_DATE) {
    if (d < fromISO || d > toISO) continue;
    const arr = out.get(d);
    if (arr && !arr.includes("verde")) arr.push("verde");
  }
  return out;
}
