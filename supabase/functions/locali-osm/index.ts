// citycode — Bar e ristoranti da OpenStreetMap (Edge Function, Deno). Eseguita da un cron
// settimanale (supabase/cron/cron-locali-osm.sql).
//
// Scarica da Overpass bar, caffè, ristoranti, fast food, pub e gelaterie del bounding box della
// città e aggiorna public.locali (migration 0090). Dati ODbL: si possono salvare, con
// l'attribuzione «© OpenStreetMap contributors» (la sezione la mostra in fondo).
//
// Regole della sincronizzazione:
//   • chiave = osm_id ('node/123', 'way/456'): un locale aggiornato su OSM si aggiorna anche qui;
//   • se l'admin ha spostato il pallino (precisione 'manuale') la posizione NON viene toccata;
//   • se l'admin l'ha nascosto (nascosto_admin) resta nascosto;
//   • un locale sparito da OSM viene disattivato (attivo = false), non cancellato;
//   • le righe con fonte 'elenco' (un vostro elenco, se lo avete) non vengono mai toccate.
//
// Perché non Google Places: vedi docs/ADATTARE.md, «Bar e ristoranti: perché non Google Places».
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET.
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;

// PERSONALIZZA: bounding box della TUA città (sud, ovest, nord, est). Usate un riquadro e non
// `area["name"=…]`: la query per area va spesso in timeout sui server Overpass pubblici.
// Se il riquadro tocca i comuni vicini, stringetelo o filtrate con il confine comunale.
const BBOX = { sud: 44.98, ovest: 8.97, nord: 45.02, est: 9.03 }; // DATI D'ESEMPIO (Esempiopoli)

// Server Overpass pubblici: si prova il successivo se uno è saturo (succede spesso).
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

type Categoria = "ristorante" | "pizzeria" | "bar" | "gelateria" | "pub";

interface ElementoOsm {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function categoria(t: Record<string, string>): Categoria {
  const testo = `${t.name ?? ""} ${t.cuisine ?? ""}`.toLowerCase();
  switch (t.amenity) {
    case "ice_cream": return "gelateria";
    case "pub":
    case "biergarten": return "pub";
    case "bar":
    case "cafe": return /gelat|ice_cream/.test(testo) ? "gelateria" : "bar";
    default: return /pizz/.test(testo) ? "pizzeria" : "ristorante"; // restaurant, fast_food
  }
}

async function scaricaOsm(): Promise<ElementoOsm[]> {
  const { sud, ovest, nord, est } = BBOX;
  const query =
    `[out:json][timeout:60];` +
    `nwr["amenity"~"^(restaurant|fast_food|bar|cafe|pub|biergarten|ice_cream)$"]["name"](${sud},${ovest},${nord},${est});` +
    `out tags center;`;
  let ultimoErrore = "";
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "citycode/1.0" },
        body: "data=" + encodeURIComponent(query),
      });
      const testo = await res.text();
      if (!res.ok || !testo.startsWith("{")) { ultimoErrore = `${url}: ${res.status}`; continue; }
      return (JSON.parse(testo).elements ?? []) as ElementoOsm[];
    } catch (e) {
      ultimoErrore = `${url}: ${e}`;
    }
  }
  throw new Error(`Overpass non disponibile (${ultimoErrore})`);
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  let elementi: ElementoOsm[];
  try {
    elementi = await scaricaOsm();
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }

  // Stato attuale delle righe OSM: serve per rispettare le scelte dell'admin.
  const { data: esistenti, error: errLettura } = await supa
    .from("locali")
    .select("osm_id,lat,lng,precisione,attivo,nascosto_admin")
    .eq("fonte", "osm");
  if (errLettura) return Response.json({ ok: false, error: errLettura.message }, { status: 500 });
  const prima = new Map((esistenti ?? []).map((r) => [r.osm_id as string, r]));

  const ora = new Date().toISOString();
  const visti = new Set<string>();
  const righe = [];
  for (const e of elementi) {
    const t = e.tags ?? {};
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (!t.name || typeof lat !== "number" || typeof lng !== "number") continue;
    const osmId = `${e.type}/${e.id}`;
    if (visti.has(osmId)) continue;
    visti.add(osmId);
    const p = prima.get(osmId);
    const manuale = p?.precisione === "manuale";
    righe.push({
      osm_id: osmId,
      fonte: "osm",
      nome: t.name,
      categoria: categoria(t),
      via: t["addr:street"] ?? null,
      civico: t["addr:housenumber"] ?? null,
      lat: manuale ? p.lat : lat,
      lng: manuale ? p.lng : lng,
      precisione: manuale ? "manuale" : "osm",
      telefono: t.phone ?? t["contact:phone"] ?? null,
      sito: t.website ?? t["contact:website"] ?? null,
      orari_osm: t.opening_hours ?? null,
      attivo: !p?.nascosto_admin,
      nascosto_admin: p?.nascosto_admin ?? false,
      aggiornato: ora,
    });
  }

  if (righe.length) {
    const { error } = await supa.from("locali").upsert(righe, { onConflict: "osm_id" });
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  // Spariti da OSM (chiusi o cancellati): disattivati, non cancellati. Se Overpass restituisce
  // un elenco vuoto per un problema suo, non si disattiva niente.
  const spariti = [...prima.keys()].filter((id) => !visti.has(id));
  if (righe.length && spariti.length) {
    const { error } = await supa.from("locali").update({ attivo: false, aggiornato: ora }).in("osm_id", spariti);
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({ ok: true, locali: righe.length, disattivati: righe.length ? spariti.length : 0 });
});
