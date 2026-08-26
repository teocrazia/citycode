// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — Colonnine evway (Route220) via API E015, Edge Function (Deno).
// Richiesta E015 "evway-charging-stations" (api-detail id 191).
// API key semplice (UUID) nel secret Supabase EVWAY_API_KEY.
//
// Endpoint (dal descrittore Route220, "Manuale_API - Evway Charging Stations"):
//   GET https://platform.evway.net/api/e015/stations   → tutte le stazioni evway (array JSON)
// Il metodo non accetta parametri; lo stato è in tempo reale (AVAILABLE / NOT AVAILABLE,
// per i singoli punti anche OCCUPIED / RESERVED / OUT_OF_ORDER / UNKNOWN). power è in kW.
//
// ⚠️ Il manuale NON dice in quale header passare l'API key: si prova una catena di candidati
// e ci si ferma al primo accettato. Se il collaudo rivela l'header giusto, fissarlo nel secret
// EVWAY_APIKEY_HEADER e la catena non parte nemmeno.
//
// Policy Route220: dati mostrati come trasmessi, niente pubblicità, vietato lo storico —
// la cache E015 sovrascrive l'ultimo dato e basta (helper _shared/e015-cache.ts, §3.2.1).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { modoChiamata, rispondiDaCache, salvaCache } from "../_shared/e015-cache.ts";

const SERVIZIO = "evway";

// Città + dintorni, stesso raggio "da viaggio" di RicaricaEV: la rete evway è nazionale.
const LAT = 45.0000; // ⬅️ coordinate della TUA città
const LON = 9.0000;  // ⬅️ coordinate della TUA città
const RAGGIO_KM = 25;

const URL_STATIONS = "https://platform.evway.net/api/e015/stations";

interface ChargingPointRaw {
  externalId?: string;
  status?: string | null;    // AVAILABLE/OCCUPIED/RESERVED/OUT_OF_ORDER/UNKNOWN
  connector?: string | null; // Type2/Combo/Chademo
  power?: number | null;     // kW
}

interface StationRaw {
  provider?: string;
  externalId?: string;
  name?: string;
  status?: string | null;    // AVAILABLE / NOT AVAILABLE
  isGreen?: boolean | string;
  isFree?: boolean | string;
  isPrivate?: boolean | string;
  coordinates?: { latitude?: number; longitude?: number };
  address?: {
    street?: string | null;
    streetNumber?: string | number | null;
    city?: string | null;
  };
  chargingPoints?: ChargingPointRaw[];
}

// Stessa forma delle altre colonnine (vedi colonnine-ricaricaev), così la mappa Mobilità
// riusa mapping e legenda senza casi speciali.
interface Colonnina {
  nome: string;
  comune: string | null;
  indirizzo: string | null;
  lat: number;
  lng: number;
  operatore: string; // "evway"
  punti: number;
  maxKw: number;
  url: string;
  stato: string | null;
  disponibile: boolean;
  rinnovabile: boolean;
  prese: string[];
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

/** Prova la chiamata con i possibili header per l'API key, fermandosi al primo accettato. */
async function fetchEvway(apiKey: string): Promise<{ res: Response; header: string }> {
  const fisso = Deno.env.get("EVWAY_APIKEY_HEADER");
  const candidati: [string, string][] = fisso
    ? [[fisso, apiKey]]
    : [["x-api-key", apiKey], ["apikey", apiKey], ["Authorization", `Bearer ${apiKey}`]];

  let ultimo: { res: Response; header: string } | null = null;
  for (const [nome, valore] of candidati) {
    const res = await fetch(URL_STATIONS, {
      headers: { Accept: "application/json", [nome]: valore },
    });
    ultimo = { res, header: nome };
    // 401/403 = header sbagliato (o key non attiva): si prova il prossimo. Altri esiti sono definitivi.
    if (res.status !== 401 && res.status !== 403) return ultimo;
  }
  return ultimo!;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (modoChiamata(req) === "app") return await rispondiDaCache(supa, SERVIZIO, cors);

  const apiKey = Deno.env.get("EVWAY_API_KEY");
  if (!apiKey) {
    return Response.json({ ok: false, error: "EVWAY_API_KEY non configurata." }, { status: 503, headers: cors });
  }

  let res: Response;
  let headerUsato: string;
  try {
    ({ res, header: headerUsato } = await fetchEvway(apiKey));
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }

  // Sonda per il collaudo: status e un estratto grezzo, senza toccare la cache.
  // Utile finché la key è in attivazione (comunicazione TMB 05/08: fino a 48h).
  const url = new URL(req.url);
  if (url.searchParams.get("probe") === "1") {
    const text = await res.text();
    return Response.json(
      { ok: res.ok, status: res.status, header: headerUsato, estratto: text.slice(0, 2000) },
      { headers: cors },
    );
  }

  if (!res.ok) {
    return Response.json({ ok: false, error: `evway stations ${res.status} (header ${headerUsato})` },
      { status: 502, headers: cors });
  }

  const body = await res.json();
  const stations: StationRaw[] = Array.isArray(body) ? body : (body?.results ?? []);

  const colonnine: Colonnina[] = stations
    .map((s) => {
      const lat = Number(s.coordinates?.latitude);
      const lng = Number(s.coordinates?.longitude);
      return { s, lat, lng };
    })
    .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng) && km(LAT, LON, x.lat, x.lng) <= RAGGIO_KM)
    .map(({ s, lat, lng }) => {
      const punti = s.chargingPoints ?? [];
      const prese: string[] = [];
      let maxKw = 0;
      for (const p of punti) {
        if (typeof p.power === "number") maxKw = Math.max(maxKw, p.power); // già kW
        if (p.connector && !prese.includes(p.connector)) prese.push(p.connector);
      }
      const via = [s.address?.street, s.address?.streetNumber].filter(Boolean).join(" ");
      return {
        nome: s.name ?? "Stazione evway",
        comune: s.address?.city ?? null,
        indirizzo: via || null,
        lat,
        lng,
        operatore: s.provider || "evway",
        punti: punti.length,
        maxKw: Math.round(maxKw),
        url: "https://evway.net",
        stato: s.status ?? null, // testo come trasmesso (policy: nessuna manipolazione)
        disponibile: (s.status ?? "").toUpperCase() === "AVAILABLE",
        rinnovabile: asBool(s.isGreen),
        prese,
      };
    });

  await salvaCache(supa, SERVIZIO, { ok: true, fonte: "evway (Route220) via E015", colonnine });
  return Response.json({ ok: true, aggiornato: true, servizio: SERVIZIO, stazioni: colonnine.length },
    { headers: cors });
});
