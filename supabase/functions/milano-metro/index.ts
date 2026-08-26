// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
// (Qui la fonte è la home pubblica di atm.it, non E015: utile solo alle città il cui capoluogo
// di riferimento è Milano.)
//
// Esempiopoli.city — Stato delle metropolitane di Milano (Edge Function, Deno), cron ogni 30 minuti.
//
// A COSA SERVE. Per chi dalla città prende il treno per Milano, la metro è l'ultimo pezzo del
// viaggio: sapere che la M2 è sospesa tra Gobba e Cologno cambia il piano prima di partire, non
// una volta arrivati in Cadorna.
//
// PERCHÉ SCRAPING E NON API. L'API E015 «Stato Linee Metropolitane» è stata respinta da ATM
// (concessione discrezionale). Lo stesso dato è però pubblicato in chiaro sulla home di atm.it,
// che lo rende LATO SERVER: una tabella `#StatusLinee` con una riga per linea, e sotto un blocco
// di messaggi separati da <br><br>, ognuno introdotto da «M1.» o «M2:».
//
// ⚠️ Fragile per natura, come ogni scraping: se ATM cambia la pagina questa function trova zero
// linee. In quel caso NON tocca il database — meglio un dato di mezz'ora fa che una tabella
// svuotata — e avvisa su Telegram una volta al giorno. Stesso principio del fetch del cinema.
//
// NB: la frase di sintesi del banner ATM («M2 è chiusa tra Gobba e Cologno…») si prenderebbe dal
// servizio che alimenta GiroMilano, ma quell'endpoint è dietro Akamai e risponde «Access Denied» a
// chi non si presenta come browser. Fingersi un browser per aggirare un blocco esplicito è un'altra
// cosa rispetto a leggere una pagina pubblica: si rinuncia. I messaggi per linea dicono già tutto.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TELEGRAM_BOT_TOKEN,
//          TELEGRAM_ADMIN_CHAT_ID. Deploy con "Verify JWT" OFF (la chiama il cron).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const TG_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN");
const TG_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

const HOME_ATM = "https://www.atm.it/it/Pagine/default.aspx";
// Ci si presenta per quel che si è: se ATM vuole scriverci o bloccarci, deve poterlo fare.
const UA = "Mozilla/5.0 (compatible; EsempiopoliCity/1.0; +https://www.esempiopoli.city)";

async function notificaTelegram(testo: string) {
  if (!TG_TOKEN || !TG_CHAT) return;
  try {
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text: testo, disable_web_page_preview: true }),
    });
  } catch { /* la notifica non deve mai far fallire il giro */ }
}

/** Da HTML a testo: via i tag, via le entità più comuni, spazi normalizzati. */
function testo(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&(a|e|i|o|u)(grave|acute);/gi, (_m, v, t) =>
      ({ agrave: "à", egrave: "è", eacute: "é", igrave: "ì", ograve: "ò", ugrave: "ù" } as Record<string, string>)[
        (v + t).toLowerCase()
      ] ?? "")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

interface Linea { linea: string; stato: string; messaggio: string | null }

/**
 * Legge la tabella `#StatusLinee`. Ogni riga ha l'immagine della linea (`alt="M1"`) e, poco dopo,
 * lo span con l'id che finisce in `lb_M1_Stato` e dentro la parola di stato.
 */
function leggiStati(html: string): { linea: string; stato: string }[] {
  const i = html.indexOf('id="StatusLinee"');
  if (i < 0) return [];
  const blocco = html.slice(i, i + 8000);
  const out: { linea: string; stato: string }[] = [];
  for (const m of blocco.matchAll(/alt="(M\d)"[\s\S]{0,600}?lb_\1_Stato"[^>]*>([^<]*)</g)) {
    const stato = testo(m[2]);
    if (stato) out.push({ linea: m[1], stato });
  }
  return out;
}

/**
 * I messaggi stanno tutti in uno span solo, separati da <br><br>, ognuno che comincia con la
 * linea a cui si riferisce («M1.», «M2:»). Si spezza lì e si assegna.
 */
function leggiMessaggi(html: string): Map<string, string> {
  // ⚠️ Nella pagina servita questo <span> NON viene mai chiuso: fermarsi al primo </span> voleva
  // dire correre fino a un tag lontanissimo e portarsi dentro mezza pagina (il 24/08 il messaggio
  // della M2 finiva con "Newsletter Aggiornamenti e novità da ATM"). Ci si ferma al primo tag di
  // chiusura che comunque delimita il blocco.
  const m = html.match(/class="StatusLinee_Mex_Testo"[^>]*>([\s\S]*?)<\/(?:span|div|td|table)>/);
  const mappa = new Map<string, string>();
  if (!m) return mappa;
  for (const pezzo of m[1].split(/<br\s*\/?>\s*<br\s*\/?>/i)) {
    const t = testo(pezzo);
    const q = t.match(/^(M\d)\s*[.:)-]?\s*(.+)$/);
    if (q && q[2].length > 3) mappa.set(q[1], q[2].trim());
  }
  return mappa;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  let html = "";
  try {
    const r = await fetch(HOME_ATM, { headers: { "user-agent": UA, "accept-language": "it" } });
    if (r.ok) html = await r.text();
    else html = "";
  } catch { html = ""; }

  const stati = leggiStati(html);
  if (!stati.length) {
    // Niente linee: pagina cambiata, o irraggiungibile. Si lascia in piedi l'ultimo dato buono e
    // si avvisa una volta al giorno — un'app che mostra "Regolare" perché la tabella è vuota
    // sarebbe peggio di un'app che mostra un dato di ieri con la sua data.
    const oggi = new Date().toISOString().slice(0, 10);
    const { data: mem } = await supa.from("impostazioni")
      .select("valore").eq("chiave", "milano_metro_ko").maybeSingle();
    if ((mem?.valore as string | undefined) !== oggi) {
      await supa.from("impostazioni").upsert({ chiave: "milano_metro_ko", valore: oggi });
      await notificaTelegram(
        "🚇⚠️ Stato metro Milano: lettura non riuscita.\n\n" +
        "La home di atm.it non ha restituito la tabella delle linee (pagina cambiata o sito " +
        "irraggiungibile). In app resta l'ultimo stato letto, con la sua data.",
      );
    }
    return Response.json({ ok: false, motivo: "nessuna linea letta" }, { status: 200 });
  }

  const messaggi = leggiMessaggi(html);
  const ora = new Date().toISOString();
  const righe: Linea[] = stati.map((s) => ({
    linea: s.linea,
    stato: s.stato,
    messaggio: messaggi.get(s.linea) ?? null,
  }));

  const { error } = await supa.from("milano_metro").upsert(
    righe.map((r) => ({ ...r, aggiornato_at: ora })),
    { onConflict: "linea" },
  );
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  return Response.json({ ok: true, linee: righe });
});
