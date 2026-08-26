// ⚠️ TIER 2 (fonte dati locale) — risultato live della squadra sportiva cittadina: la fonte
// e la regex della squadra sono specifiche del campionato/club. Vigevano.city segue la
// squadra di basket cittadina in Serie A2 via lo scoreboard live ufficiale della lega LNP
// (HTML server-rendered, si aggiorna ~ogni 60s, gratuito, nessuna chiave): sostituisci FEED
// e SQUADRA con la fonte del campionato della tua squadra. Vedi docs/ADATTARE.md
//
// Lo scarichiamo, parsiamo la riga della partita della squadra target e restituiamo JSON
// pulito. La risposta è popolata solo nei giorni di gara (altrimenti partita = null).
// Endpoint PUBBLICO (no x-mod-secret): lo chiama il browser. Deploy con "Verify JWT" OFF.

// ⚠️ PLACEHOLDER: URL dello scoreboard del campionato e regex che riconosce la squadra.
const FEED = "https://scoreboard.example.com/?nat=ita2";
const SQUADRA = /esempiopoli/i;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&#176;/g, "°").trim();

// Riga partita: <td class=team align=right>CASA</td> <td>-</td> <td class=team>OSPITE</td> <td class=score>…PUNTEGGIO…</td>
const RE =
  /<td class=team align=right>(.*?)<\/td>\s*<td>-<\/td>\s*<td class=team>(.*?)<\/td>\s*<td class=score>(.*?)<\/td>/gis;

interface Partita {
  casa: string;
  ospite: string;
  casaScore: number | null;
  ospiteScore: number | null;
  testoPunteggio: string; // es. "80-85" oppure orario di inizio se non ancora giocata
  link: string | null;
  inCasa: boolean;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  let html: string;
  try {
    const r = await fetch(FEED, { headers: { "User-Agent": "Mozilla/5.0 (esempiopoli.city)" } });
    if (!r.ok) return Response.json({ ok: false, error: `scoreboard ${r.status}` }, { status: 502, headers: cors });
    html = await r.text();
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }

  let partita: Partita | null = null;
  for (const m of html.matchAll(RE)) {
    const casa = strip(m[1]), ospite = strip(m[2]);
    if (!SQUADRA.test(casa) && !SQUADRA.test(ospite)) continue;
    const scoreCell = m[3];
    const linkM = scoreCell.match(/href=["']?([^"' >]+)/i);
    const txt = strip(scoreCell);
    const sc = txt.match(/(\d+)\s*-\s*(\d+)/);
    partita = {
      casa, ospite,
      casaScore: sc ? Number(sc[1]) : null,
      ospiteScore: sc ? Number(sc[2]) : null,
      testoPunteggio: txt,
      link: linkM ? linkM[1] : null,
      inCasa: SQUADRA.test(casa),
    };
    break;
  }

  return new Response(JSON.stringify({ ok: true, partita, aggiornato: new Date().toISOString() }), {
    headers: { ...cors, "content-type": "application/json", "cache-control": "public, max-age=60" },
  });
});
