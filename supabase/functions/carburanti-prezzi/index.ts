// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Carburanti (Edge Function, Deno), eseguita da un cron giornaliero.
//
// 1) scarica i due CSV open data MIMIT Osservaprezzi (separatore '|'):
//    - anagrafica_impianti_attivi.csv  (impianto: marchio, indirizzo, lat/lng, comune)
//    - prezzo_alle_8.csv               (prezzi per carburante, self/servito, data comunicazione)
// 2) tiene solo gli impianti entro un raggio dal centro città configurato qui sotto.
// 3) unisce prezzi+anagrafica per idImpianto e fa upsert in public.carburanti.
//
// L'app legge public.carburanti per il layer mappa ⛽, così resta consultabile anche se la
// fonte è momentaneamente irraggiungibile.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET.
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;

const ANAG_URL = "https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv";
const PREZZI_URL = "https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv";

// Filtro per RAGGIO attorno al centro città (km): cattura i distributori della zona — città e
// comuni vicini, anche di province diverse, senza problemi di nomi/accenti. Utile per trovare
// più impianti (es. GPL).
const CENTRO_LAT = 45.0000; // ⬅️ coordinate della TUA città
const CENTRO_LON = 9.0000;  // ⬅️ coordinate della TUA città
const RAGGIO_KM = Number(Deno.env.get("CARBURANTI_RAGGIO_KM") || "15");

function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

interface Impianto {
  id_impianto: number;
  bandiera: string | null;
  nome: string | null;
  indirizzo: string | null;
  comune: string;
  lat: number | null;
  lng: number | null;
}

interface Riga {
  id_impianto: number;
  bandiera: string | null;
  nome: string | null;
  indirizzo: string | null;
  comune: string;
  lat: number | null;
  lng: number | null;
  benzina: number | null;
  benzina_servito: number | null;
  gasolio: number | null;
  gasolio_servito: number | null;
  gpl: number | null;
  metano: number | null;
  aggiornato: string | null;
  updated_at: string;
}

/** CSV MIMIT: separatore '|', riga 0 = "Estrazione del ...", riga 1 = intestazione. */
function righeCsv(testo: string): string[][] {
  const out: string[][] = [];
  const linee = testo.split(/\r?\n/);
  for (let i = 2; i < linee.length; i++) {
    const l = linee[i];
    if (!l) continue;
    out.push(l.split("|").map((c) => c.trim().replace(/^"|"$/g, "")));
  }
  return out;
}

function num(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "18/06/2026 20:00:08" -> "2026-06-18" (ISO date), o null. */
function dtToIso(s: string | undefined): string | null {
  if (!s) return null;
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Mappa la descrizione carburante MIMIT a una delle 4 frazioni standard comparabili. */
function frazione(desc: string): "benzina" | "gasolio" | "gpl" | "metano" | null {
  const d = desc.trim().toLowerCase();
  if (d === "benzina") return "benzina";
  if (d === "gasolio") return "gasolio";
  if (d === "gpl") return "gpl";
  if (d === "metano") return "metano";
  return null;
}

async function scarica(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": "esempiopoli.city" } });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return await r.text();
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }

  let anagTxt: string, prezziTxt: string;
  try {
    [anagTxt, prezziTxt] = await Promise.all([scarica(ANAG_URL), scarica(PREZZI_URL)]);
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }

  // anagrafica → mappa idImpianto -> impianto (solo comuni/province richiesti)
  // colonne: idImpianto|Gestore|Bandiera|Tipo Impianto|Nome Impianto|Indirizzo|Comune|Provincia|Latitudine|Longitudine
  const impianti = new Map<number, Impianto>();
  for (const c of righeCsv(anagTxt)) {
    const id = num(c[0]);
    if (id == null) continue;
    const lat = num(c[8]);
    const lng = num(c[9]);
    if (lat == null || lng == null) continue;
    if (km(CENTRO_LAT, CENTRO_LON, lat, lng) > RAGGIO_KM) continue;
    impianti.set(id, {
      id_impianto: id,
      bandiera: c[2] || null,
      nome: c[4] || null,
      indirizzo: c[5] || null,
      comune: c[6] || "Esempiopoli",
      lat,
      lng,
    });
  }

  // prezzi → aggrega per impianto (solo quelli filtrati)
  // colonne: idImpianto|descCarburante|prezzo|isSelf|dtComu
  const righe = new Map<number, Riga>();
  for (const c of righeCsv(prezziTxt)) {
    const id = num(c[0]);
    if (id == null || !impianti.has(id)) continue;
    const fr = frazione(c[1] || "");
    if (!fr) continue;
    const prezzo = num((c[2] || "").replace(",", "."));
    if (prezzo == null || prezzo <= 0) continue;
    const self = c[3] === "1";
    const iso = dtToIso(c[4]);

    let r = righe.get(id);
    if (!r) {
      const imp = impianti.get(id)!;
      r = {
        ...imp,
        benzina: null, benzina_servito: null,
        gasolio: null, gasolio_servito: null,
        gpl: null, metano: null,
        aggiornato: null,
        updated_at: new Date().toISOString(),
      };
      righe.set(id, r);
    }
    if (fr === "benzina") { if (self) r.benzina = prezzo; else r.benzina_servito = prezzo; }
    else if (fr === "gasolio") { if (self) r.gasolio = prezzo; else r.gasolio_servito = prezzo; }
    else if (fr === "gpl") { r.gpl = self ? prezzo : (r.gpl ?? prezzo); }
    else if (fr === "metano") { r.metano = self ? prezzo : (r.metano ?? prezzo); }
    if (iso && (!r.aggiornato || iso > r.aggiornato)) r.aggiornato = iso;
  }

  // fallback self←servito: se manca il self mostriamo comunque un prezzo
  for (const r of righe.values()) {
    if (r.benzina == null) r.benzina = r.benzina_servito;
    if (r.gasolio == null) r.gasolio = r.gasolio_servito;
  }

  const rows = [...righe.values()];
  if (rows.length) {
    const supa = createClient(SUPABASE_URL, SERVICE_KEY);
    const { error } = await supa.from("carburanti").upsert(rows, { onConflict: "id_impianto" });
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({
    ok: true,
    raggio_km: RAGGIO_KM,
    impianti: impianti.size,
    con_prezzi: rows.length,
  });
});
