// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — Colonnine RicaricaEV (S&H) via API E015, Edge Function (Deno).
// Fonte ufficiale E015 con STATO IN TEMPO REALE delle stazioni (Disponibile / In carica / Guasto…).
// Auth: mutua TLS col certificato client E015 (helper _shared/e015.ts). Dati pubblici → endpoint pubblico.
//
// Endpoint provider (dal descrittore S&H):
//   GET https://ricaricaev.it/api/e015/stations/                       → elenco stazioni (array)
//   GET https://ricaricaev.it/api/e015/stations/{id}/connectors/        → connettori della stazione
//
// La risposta reale è un ARRAY semplice (non l'envelope paginato della doc); status in italiano;
// availability/sustainability sono boolean.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchE015, e015Configured } from "../_shared/e015.ts";
import { modoChiamata, rispondiDaCache, salvaCache } from "../_shared/e015-cache.ts";

const SERVIZIO = "ricaricaev";

// Città + dintorni. Raggio ampio: la rete RicaricaEV può non avere stazioni in città (le più
// vicine possono stare a ~10–20 km), quindi un raggio EV "da viaggio" ha senso.
const LAT = 45.0000; // ⬅️ coordinate della TUA città
const LON = 9.0000;  // ⬅️ coordinate della TUA città
const RAGGIO_KM = 25;

const BASE = "https://ricaricaev.it/api/e015";

interface StationRaw {
  operator?: string;
  id?: number;
  name?: string;
  gps_latitude?: string | null;
  gps_longitude?: string | null;
  address?: string | null;
  zip_code?: string | null;
  city?: string | null;
  province?: string | null;
  status?: string | null;        // real-time, in italiano ("Disponibile"…)
  accessibility?: string | null; // "Pubblico"
  availability?: boolean | string | null;
  sustainability?: boolean | string | null;
}

interface ConnectorRaw {
  id?: number;
  fmt?: string;          // S=Socket C=Cable W=Wireless
  plug_type?: string;
  power_max?: number;    // Watt
  status?: string | null;
}

interface Colonnina {
  nome: string;
  comune: string | null;
  indirizzo: string | null;
  lat: number;
  lng: number;
  operatore: string;     // "RicaricaEV"
  punti: number;
  maxKw: number;
  url: string;
  // estensioni RicaricaEV (real-time):
  stato: string | null;       // testo stato stazione
  disponibile: boolean;       // availability
  rinnovabile: boolean;       // sustainability
  prese: string[];            // tipi di presa (plug_type) dai connettori
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function asBool(v: unknown): boolean {
  return v === true || v === "true" || v === "True" || v === 1 || v === "1";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // L'app legge dalla cache e non tocca E015 (Linee Guida §3.2.1): senza, ogni apertura della
  // mappa era una invocazione al Service Provider.
  if (modoChiamata(req) === "app") return await rispondiDaCache(supa, SERVIZIO, cors);

  if (!e015Configured()) {
    return Response.json({ ok: false, error: "Certificato E015 non configurato." }, { status: 503, headers: cors });
  }

  // 1) Elenco stazioni (mTLS)
  let stations: StationRaw[];
  try {
    const res = await fetchE015(`${BASE}/stations/`, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      return Response.json({ ok: false, error: `RicaricaEV stations ${res.status}` }, { status: 502, headers: cors });
    }
    const body = await res.json();
    // La risposta reale è un array; tolleriamo anche l'envelope {results:[...]} della doc.
    stations = Array.isArray(body) ? body : (body?.results ?? []);
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }

  // 2) Filtro all'area della città
  const vicine = stations
    .map((s) => {
      const lat = parseFloat(String(s.gps_latitude ?? ""));
      const lng = parseFloat(String(s.gps_longitude ?? ""));
      return { s, lat, lng };
    })
    .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng) && km(LAT, LON, x.lat, x.lng) <= RAGGIO_KM);

  // 3) Per ogni stazione vicina, leggo i connettori (potenza/tipo presa). Poche stazioni → in parallelo,
  //    con try/catch individuale così un errore singolo non svuota la mappa.
  const colonnine: Colonnina[] = await Promise.all(
    vicine.map(async ({ s, lat, lng }) => {
      let maxKw = 0;
      let punti = 0;
      const prese: string[] = [];
      try {
        const cr = await fetchE015(`${BASE}/stations/${s.id}/connectors/`, { headers: { Accept: "application/json" } });
        if (cr.ok) {
          const cb = await cr.json();
          const conns: ConnectorRaw[] = Array.isArray(cb) ? cb : (cb?.results ?? []);
          punti = conns.length;
          for (const c of conns) {
            if (typeof c.power_max === "number") maxKw = Math.max(maxKw, c.power_max / 1000);
            if (c.plug_type && !prese.includes(c.plug_type)) prese.push(c.plug_type);
          }
        }
      } catch {
        // ignora: mostriamo comunque la stazione senza dettaglio connettori
      }
      return {
        nome: s.name ?? "Stazione RicaricaEV",
        comune: s.city ?? null,
        indirizzo: s.address ?? null,
        lat,
        lng,
        operatore: s.operator || "RicaricaEV",
        punti,
        maxKw: Math.round(maxKw),
        url: "https://www.ricaricaev.it",
        stato: s.status ?? null,
        disponibile: asBool(s.availability),
        rinnovabile: asBool(s.sustainability),
        prese,
      };
    }),
  );

  await salvaCache(supa, SERVIZIO, { ok: true, fonte: "RicaricaEV via E015", colonnine });
  return Response.json({ ok: true, aggiornato: true, servizio: SERVIZIO, stazioni: colonnine.length },
    { headers: cors });
});
