import { supabase } from "@/shared/supabase/client";
import type { Centro, Esposizione, TipoRifiuto, Via, ZoneGeo } from "./types";

/**
 * Store dati Rifiuti con cache locale (offline, M2.6).
 *
 * Scarica l'intero dataset (piccolo) una volta, lo tiene in memoria e in
 * localStorage. Le schermate leggono da qui e filtrano lato client → l'app
 * funziona offline dopo il primo avvio (la mappa resta online per le tile).
 */
export interface RaccoltaRow {
  data: string;
  zona: string;
  utenza: string;
  tipo_rifiuto: string;
}

export interface RifiutiData {
  vie: Via[];
  calendario: RaccoltaRow[];
  tipi: TipoRifiuto[];
  esposizioni: Esposizione[];
  zoneGeo: ZoneGeo[];
  centri: Centro[];
  impostazioni: Record<string, unknown>;
  cachedAt: string;
}

const CACHE_KEY = "esempiopoli.rifiuti.cache.v1";
let mem: RifiutiData | null = null;
let inflight: Promise<RifiutiData> | null = null;

async function fetchAllRows<T>(table: string, columns: string): Promise<T[]> {
  if (!supabase) return [];
  const page = 1000;
  let from = 0;
  const out: T[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < page) break;
    from += page;
  }
  return out;
}

async function fetchAll(): Promise<RifiutiData> {
  const [vie, calendario, tipi, esposizioni, zoneGeo, centriRaw, imp] =
    await Promise.all([
      fetchAllRows<Via>("vie", "id,nome,zona,chiave,lat,lon,note"),
      fetchAllRows<RaccoltaRow>("calendario", "data,zona,utenza,tipo_rifiuto"),
      fetchAllRows<TipoRifiuto>("tipi_rifiuto", "codice,nome,colore,icona,ordine"),
      fetchAllRows<Esposizione>("esposizione", "zona,testo_generale,testo_vetro"),
      fetchAllRows<ZoneGeo>("zone_geo", "zona,poligono"),
      fetchAllRows<Centro>(
        "centri_conferimento",
        "id,nome,indirizzo,lat,lon,materiali,orari,accesso,note",
      ),
      fetchAllRows<{ chiave: string; valore: unknown }>(
        "impostazioni",
        "chiave,valore",
      ),
    ]);

  // dedup isole per nome (per sicurezza)
  const visti = new Set<string>();
  const centri = centriRaw.filter((c) =>
    visti.has(c.nome) ? false : (visti.add(c.nome), true),
  );

  const impostazioni: Record<string, unknown> = {};
  for (const r of imp) impostazioni[r.chiave] = r.valore;

  return {
    vie,
    calendario,
    tipi,
    esposizioni,
    zoneGeo,
    centri,
    impostazioni,
    cachedAt: new Date().toISOString(),
  };
}

function readCache(): RifiutiData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as RifiutiData) : null;
  } catch {
    return null;
  }
}

function writeCache(d: RifiutiData) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch {
    /* quota piena: ignora */
  }
}

/**
 * Garantisce i dati: cache-first per avvio istantaneo/offline, poi refresh in
 * background quando online. Se non c'è cache, scarica (serve rete al 1° avvio).
 */
export async function ensureData(): Promise<RifiutiData> {
  if (mem) return mem;
  if (inflight) return inflight;

  const cached = readCache();
  if (cached) {
    mem = cached;
    // refresh silenzioso in background
    void fetchAll()
      .then((fresh) => {
        mem = fresh;
        writeCache(fresh);
      })
      .catch(() => {
        /* offline: si tiene la cache */
      });
    return mem;
  }

  inflight = fetchAll()
    .then((fresh) => {
      mem = fresh;
      writeCache(fresh);
      inflight = null;
      return fresh;
    })
    .catch((e) => {
      inflight = null;
      throw e;
    });
  return inflight;
}

/** true se i dati sono serviti da cache locale (utile per badge "offline"). */
export function isFromCache(): boolean {
  return mem != null && readCache() != null && !navigator.onLine;
}
