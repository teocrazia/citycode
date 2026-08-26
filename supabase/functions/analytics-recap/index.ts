// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Recap analytics su Telegram (Edge Function, Deno).
// Cron settimanale e mensile: legge le statistiche da GoatCounter (visite, visitatori, sezioni
// più viste) e manda un riepilogo al chat admin su Telegram.
//   ?periodo=settimana  → ultimi 7 giorni
//   ?periodo=mese       → ultimi 30 giorni
//
// Secrets: MOD_SECRET (protezione, lo passa il cron), TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID,
//          GOATCOUNTER_CODE (sottodominio, es. "esempiopolicity"), GOATCOUNTER_TOKEN (API token).
// Deploy con "Verify JWT" OFF.

const SECRET = Deno.env.get("MOD_SECRET")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;
const GC_CODE = Deno.env.get("GOATCOUNTER_CODE");
const GC_TOKEN = Deno.env.get("GOATCOUNTER_TOKEN");

// path → etichetta leggibile per le sezioni
const LABEL: Record<string, string> = {
  "/": "🏠 Home", "/rifiuti": "🗑️ Rifiuti", "/segnalazioni": "📍 Segnalazioni",
  "/animali": "🐾 Animali", "/news": "📰 News", "/eventi": "🎉 Eventi",
  "/traffico": "🚦 Traffico", "/mappa": "🗺️ Mappa", "/farmacie": "💊 Farmacie",
  "/numeri": "📞 Numeri utili", "/treni": "🚆 Treni",
};

function dataIso(offsetGiorni: number): string {
  return new Date(Date.now() + offsetGiorni * 86400000).toISOString().slice(0, 10);
}
function fmt(n: number): string {
  return n.toLocaleString("it-IT");
}

async function gc(path: string): Promise<any> {
  const url = `https://${GC_CODE}.goatcounter.com/api/v0${path}`;
  let ultimo = "";
  // GoatCounter ogni tanto ha intoppi transitori (es. 404/5xx) → qualche retry per non saltare il recap.
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${GC_TOKEN}` } });
    if (r.ok) return await r.json();
    ultimo = `GoatCounter ${r.status} @code='${GC_CODE}' path='${path.split("?")[0]}' body='${(await r.text()).slice(0, 160).replace(/\s+/g, " ")}'`;
    if (r.status >= 400 && r.status < 500 && r.status !== 404) break; // 401/403 non si risolvono coi retry
    await new Promise((res) => setTimeout(res, 700 * (i + 1)));
  }
  throw new Error(ultimo);
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  if (!GC_CODE || !GC_TOKEN) {
    return Response.json({ ok: false, error: "GoatCounter non configurato (GOATCOUNTER_CODE/TOKEN)." }, { status: 400 });
  }

  const periodo = new URL(req.url).searchParams.get("periodo") === "mese" ? "mese" : "settimana";
  const giorni = periodo === "mese" ? 30 : 7;
  const start = dataIso(-giorni), end = dataIso(0);
  const titolo = periodo === "mese" ? "Recap mensile" : "Recap settimanale";

  let hits: any;
  try {
    // /stats/hits restituisce sia le pagine sia il totale del periodo.
    hits = await gc(`/stats/hits?start=${start}&end=${end}&limit=8`);
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }

  const visite = Number(hits?.total ?? 0);
  const lista = (hits?.hits ?? [])
    .map((h: any) => ({ path: String(h.path || ""), count: Number(h.count ?? 0) }))
    .sort((a: any, b: any) => b.count - a.count)
    .slice(0, 6);

  const righe = [
    `📊 Esempiopoli.city — ${titolo}`,
    `Periodo: ${start} → ${end}`,
    `Visite (pageview): ${fmt(visite)}`,
    "",
    "Sezioni più viste:",
    ...lista.map((h: any) => `• ${LABEL[h.path] ?? h.path} — ${fmt(h.count)}`),
  ];
  if (!lista.length) righe.push("(nessun dato nel periodo)");

  await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT, text: righe.join("\n"), disable_web_page_preview: true }),
  });

  return Response.json({ ok: true, periodo, visite, sezioni: lista.length });
});
