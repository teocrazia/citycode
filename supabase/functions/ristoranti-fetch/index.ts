// ⚠️ DA NON USARE (novembre 2026): salvare dati Google Places nel proprio database e mostrarli
// su una mappa non Google (qui OpenStreetMap) viola i termini di Google Maps Platform (Service
// Specific Terms §14.2-14.3, clausole «No Scraping» e «No Use With Non-Google Maps»).
// La sezione Bar e ristoranti passa a OpenStreetMap + elenco curato a mano: vedi
// docs/ADATTARE.md, «Bar e ristoranti: perché non Google Places». File tenuto solo come riferimento.
//
// ⚠️ TIER 2 (fonte dati locale) — questa function interroga Google Places con query e
// coordinate della città: sostituisci LAT/LNG e le QUERIES con quelle della tua città.
// Vedi docs/ADATTARE.md
//
// Ristoranti e Bar: costruzione della LISTA base (Edge Function, Deno).
// Eseguita da un cron settimanale. Fa qualche Text Search (Places API New) per categoria,
// deduplica per place_id e fa upsert in public.ristoranti. L'app legge quella tabella.
//
// Costo: ~poche decine di chiamate Text Search al mese → dentro il free tier (€0).
// La parte "ricca" e on-demand (orari/telefono) è nell'altra EF (ristoranti-dettaglio).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, GOOGLE_PLACES_KEY.
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const GKEY = Deno.env.get("GOOGLE_PLACES_KEY")!;

// ⚠️ PLACEHOLDER: centro città + raggio che copre l'abitato (Text Search lo usa come
// restrizione locale). Sostituisci con le coordinate reali della tua città.
const LAT = 45.0;
const LNG = 9.0;
const RAGGIO_M = 3500;

// Query per macro-categoria. La categoria nostra etichetta i risultati di quella query;
// se un locale compare in più query vince la prima (l'ordine qui è la priorità).
// ⚠️ Sostituisci "Esempiopoli" con il nome reale della tua città.
const QUERIES: { categoria: string; q: string }[] = [
  { categoria: "ristorante", q: "ristoranti a Esempiopoli" },
  { categoria: "pizzeria", q: "pizzerie a Esempiopoli" },
  { categoria: "gelateria", q: "gelaterie a Esempiopoli" },
  { categoria: "pub", q: "pub e birrerie a Esempiopoli" },
  { categoria: "bar", q: "bar e caffè a Esempiopoli" },
];

// Solo campi "lista" (niente orari/telefono): tiene il costo basso e i dati stabili.
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryType",
  "places.types",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
].join(",");

interface Ristorante {
  place_id: string;
  nome: string;
  categoria: string;
  tipi: string[];
  indirizzo: string | null;
  lat: number;
  lng: number;
  valutazione: number | null;
  recensioni: number | null;
  prezzo: number | null;
  updated_at: string;
}

// priceLevel (New) è una stringa enum → 0..4.
function prezzoNum(p: string | undefined): number | null {
  switch (p) {
    case "PRICE_LEVEL_FREE": return 0;
    case "PRICE_LEVEL_INEXPENSIVE": return 1;
    case "PRICE_LEVEL_MODERATE": return 2;
    case "PRICE_LEVEL_EXPENSIVE": return 3;
    case "PRICE_LEVEL_VERY_EXPENSIVE": return 4;
    default: return null;
  }
}

async function textSearch(q: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 3; page++) {        // max 3 pagine = 60 risultati/query
    const body: Record<string, unknown> = {
      textQuery: q,
      languageCode: "it",
      regionCode: "IT",
      // Text Search (New): il cerchio è ammesso solo in locationBias (locationRestriction = solo rettangolo).
      locationBias: { circle: { center: { latitude: LAT, longitude: LNG }, radius: RAGGIO_M } },
    };
    if (pageToken) body.pageToken = pageToken;
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GKEY,
        "X-Goog-FieldMask": FIELD_MASK + ",nextPageToken",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Places ${res.status}: ${await res.text()}`);
    const d = await res.json();
    for (const p of d.places ?? []) out.push(p);
    pageToken = d.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }

  const byId = new Map<string, Ristorante>();
  const now = new Date().toISOString();
  try {
    for (const { categoria, q } of QUERIES) {
      const places = await textSearch(q);
      for (const p of places) {
        const id: string | undefined = p.id;
        const loc = p.location;
        if (!id || typeof loc?.latitude !== "number" || typeof loc?.longitude !== "number") continue;
        if (byId.has(id)) continue;            // già preso da una query a priorità più alta
        byId.set(id, {
          place_id: id,
          nome: p.displayName?.text ?? "Locale",
          categoria,
          tipi: Array.isArray(p.types) ? p.types : [],
          indirizzo: p.formattedAddress ?? null,
          lat: loc.latitude,
          lng: loc.longitude,
          valutazione: typeof p.rating === "number" ? p.rating : null,
          recensioni: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
          prezzo: prezzoNum(p.priceLevel),
          updated_at: now,
        });
      }
    }
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }

  const rows = [...byId.values()];
  if (rows.length) {
    const supa = createClient(SUPABASE_URL, SERVICE_KEY);
    const { error } = await supa.from("ristoranti").upsert(rows, { onConflict: "place_id" });
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({ ok: true, totale: rows.length });
});
