// ⚠️ TIER 2 (fonte dati locale) — questa function fa scraping della programmazione del
// cinema locale: sostituisci URL_PROG e il parsing con l'equivalente del cinema della
// tua città. Vedi docs/ADATTARE.md
//
// Programmazione del cinema locale (Edge Function, Deno), cron giornaliero.
//
// Nessuna API ufficiale per la programmazione cinema in zona. Su Vigevano.city l'unica
// fonte strutturata e analizzabile trovata è la pagina "stampa" del sito ufficiale del
// gruppo del multisala (una printProg.php): HTML semplice, generato lato server (non
// richiede JS), pensato per la stampa — quindi più stabile nel tempo della pagina
// interattiva con il form di prenotazione. Cerca una pagina analoga per il tuo cinema.
//
// Formato pagina: intestazione "PROGRAMMAZIONE DAL <gg> AL <gg> <mese>" (settimana Giovedì→Mercoledì),
// poi per ogni film un blocco <li class="titoloOrari">TITOLO</li> seguito da 7 <li class="hours">
// con "<span class="dayName">Giorno:</span>&nbsp;HH:MM HH:MM " oppure "n.d." se non programmato.
//
// ⚠️ Fragile per natura (scraping, nessun contratto stabile): se il sito cambia struttura questa EF
// smette di trovare corrispondenze e torna 0 righe (fallisce "silenziosamente" verso un elenco vuoto,
// non con dati sbagliati — vedi il controllo `righe.length` sotto).
//
// Chiamata con ?notifica=1 (un cron settimanale a parte, oltre a quello giornaliero silenzioso):
// manda un riepilogo al bot di moderazione su Telegram, per accorgersi se lo scraping smette di
// funzionare (film/righe a 0) senza dover controllare il DB a mano.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TELEGRAM_BOT_TOKEN,
//          TELEGRAM_ADMIN_CHAT_ID (serve solo per ?notifica=1).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const TG_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN");
const TG_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

async function notificaTelegram(testo: string) {
  if (!TG_TOKEN || !TG_CHAT) return; // notifica facoltativa: se mancano i secret, non blocca il fetch
  try {
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text: testo }),
    });
  } catch { /* la notifica non deve mai far fallire il fetch */ }
}

// ⚠️ PLACEHOLDER: slug del cinema (chiave nella tabella cinema_programmazione) e URL della
// pagina "stampa" della programmazione. Vigevano.city usa il multisala Movie Planet della
// zona; sostituisci con il cinema della tua città (e adatta le regex qui sotto al suo HTML).
const CINEMA = "cinema-esempiopoli";
const URL_PROG = "https://example.com/cinema/printProg.php";

const MESI: Record<string, number> = {
  gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6,
  luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "PROGRAMMAZIONE DAL 23 AL 29 LUGLIO" → data di inizio (anno dedotto da oggi). */
function dataInizio(html: string): Date | null {
  const m = html.match(/PROGRAMMAZIONE\s+DAL\s+(\d{1,2})\s+AL\s+\d{1,2}\s+([A-ZÀ-Ù]+)/i);
  if (!m) return null;
  const giorno = Number(m[1]);
  const mese = MESI[m[2].toLowerCase()];
  if (!mese) return null;
  const oggi = new Date();
  let anno = oggi.getFullYear();
  // Se il mese dedotto è molto più "avanti" del mese corrente, la settimana appartiene a fine anno
  // scorso o inizio prossimo (caso limite dicembre/gennaio): correggo di conseguenza.
  const meseOggi = oggi.getMonth() + 1;
  if (mese === 1 && meseOggi === 12) anno += 1;
  if (mese === 12 && meseOggi === 1) anno -= 1;
  return new Date(Date.UTC(anno, mese - 1, giorno));
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  const notifica = new URL(req.url).searchParams.get("notifica") === "1";

  try {
    const r = await fetch(URL_PROG, { headers: { "User-Agent": "Mozilla/5.0 (EsempiopoliCityBot)" } });
    if (!r.ok) throw new Error(`printProg.php: HTTP ${r.status}`);
    const html = await r.text();

    const inizio = dataInizio(html);
    if (!inizio) throw new Error("Intestazione data non trovata nella pagina.");

    const righe: { cinema: string; film: string; giorno: string; orari: string[] }[] = [];

    // Ogni film: <li class="titoloOrari">TITOLO</li> poi 7 <li class="hours">...</li>.
    const blocRe = /<li class="titoloOrari">([^<]+)<\/li>((?:\s*<li class="hours">.*?<\/li>){7})/gs;
    let mb: RegExpExecArray | null;
    while ((mb = blocRe.exec(html))) {
      const film = mb[1].replace(/&amp;/g, "&").trim();
      const giorniHtml = mb[2];
      const giornoRe = /<li class="hours">.*?<\/span>&nbsp;([^<]*)<\/li>/gs;
      let mg: RegExpExecArray | null;
      let i = 0;
      while ((mg = giornoRe.exec(giorniHtml))) {
        const testo = mg[1].trim();
        if (testo && testo.toLowerCase() !== "n.d.") {
          const d = new Date(inizio);
          d.setUTCDate(d.getUTCDate() + i);
          const giorno = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
          const orari = testo.split(/\s+/).filter(Boolean);
          if (orari.length) righe.push({ cinema: CINEMA, film, giorno, orari });
        }
        i++;
      }
    }

    const supa = createClient(SUPABASE_URL, SERVICE_KEY);
    // Sovrascrittura: è una cache della settimana in corso, non un archivio.
    await supa.from("cinema_programmazione").delete().eq("cinema", CINEMA);
    if (righe.length) {
      const conTimestamp = righe.map((r) => ({ ...r, aggiornato_at: new Date().toISOString() }));
      const { error } = await supa.from("cinema_programmazione").insert(conTimestamp);
      if (error) throw error;
    }

    const film = new Set(righe.map((r) => r.film)).size;
    if (notifica) {
      const stato = righe.length ? "✅" : "⚠️ ATTENZIONE";
      await notificaTelegram(
        `🎬 Cinema di Esempiopoli — recap settimanale\n` +
        `${stato}: ${film} film, ${righe.length} proiezioni trovate.` +
        (righe.length ? "" : "\nProbabile che il sito abbia cambiato struttura: controlla printProg.php."),
      );
    }

    return Response.json({ ok: true, film, righe: righe.length });
  } catch (e) {
    const err = e instanceof Error ? e.message : JSON.stringify(e);
    if (notifica) {
      await notificaTelegram(`🎬 Cinema di Esempiopoli — recap settimanale\n⚠️ ERRORE: ${err}`);
    }
    return Response.json({ ok: false, error: err }, { status: 502 });
  }
});
