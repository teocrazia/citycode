// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Colonnine di ricarica EV (Edge Function, Deno).
// Proxy verso Open Charge Map: la chiave OCM resta lato server (secret), il frontend chiama
// questa funzione e riceve un JSON pulito per la mappa. Endpoint pubblico (dati pubblici);
// niente x-mod-secret così la mappa lo chiama diretto.
//
// Secret: OPENCHARGEMAP_KEY.  Deploy con "Verify JWT" OFF.

const OCM_KEY = Deno.env.get("OPENCHARGEMAP_KEY")!;

// Città + dintorni
const LAT = 45.0000; // ⬅️ coordinate della TUA città
const LON = 9.0000;  // ⬅️ coordinate della TUA città
const RAGGIO_KM = 6;

interface Colonnina {
  nome: string;
  comune: string | null;
  indirizzo: string | null;
  lat: number;
  lng: number;
  operatore: string | null;
  punti: number;        // numero di connessioni
  maxKw: number;        // potenza massima
  url: string;          // scheda OCM
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const url =
    `https://api.openchargemap.io/v3/poi/?output=json&latitude=${LAT}&longitude=${LON}` +
    `&distance=${RAGGIO_KM}&distanceunit=KM&countrycode=IT&maxresults=200&compact=true&verbose=false&key=${OCM_KEY}`;

  // Open Charge Map a volte va in timeout gateway (HTTP 524) o è lento: riproviamo qualche
  // volta con un timeout per tentativo, così un singolo intoppo non svuota la mappa.
  async function fetchOCM(): Promise<any[]> {
    let lastErr = "OCM unreachable";
    for (let i = 0; i < 4; i++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      try {
        const res = await fetch(url, { headers: { "User-Agent": "esempiopoli.city" }, signal: ctrl.signal });
        if (res.ok) return await res.json();
        lastErr = `OCM ${res.status}`;
        // 4xx (es. chiave) non si risolve coi retry: esci subito.
        if (res.status >= 400 && res.status < 500) break;
      } catch (e) {
        lastErr = String(e);
      } finally {
        clearTimeout(timer);
      }
      if (i < 3) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
    throw new Error(lastErr);
  }

  let raw: any[];
  try {
    raw = await fetchOCM();
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }

  const colonnine: Colonnina[] = [];
  for (const e of raw) {
    const ai = e.AddressInfo ?? {};
    if (typeof ai.Latitude !== "number" || typeof ai.Longitude !== "number") continue;
    const conns: any[] = e.Connections ?? [];
    const maxKw = conns.reduce((m, c) => Math.max(m, c?.PowerKW ?? 0), 0);
    colonnine.push({
      nome: ai.Title ?? "Colonnina",
      comune: ai.Town ?? null,
      indirizzo: ai.AddressLine1 ?? null,
      lat: ai.Latitude,
      lng: ai.Longitude,
      operatore: e.OperatorInfo?.Title ?? null,
      punti: conns.length || (e.NumberOfPoints ?? 0),
      maxKw: Math.round(maxKw),
      url: ai.ID ? `https://openchargemap.org/site/poi/details/${e.ID ?? ai.ID}` : "https://openchargemap.org",
    });
  }

  return new Response(JSON.stringify({ ok: true, colonnine }), {
    headers: { ...cors, "content-type": "application/json", "cache-control": "public, max-age=3600" },
  });
});
