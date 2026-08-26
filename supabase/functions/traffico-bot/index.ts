// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — bot Telegram DEDICATO al traffico (bot separato da quello di moderazione).
// Gli avvisi traffico li INVIA la Edge Function `traffico` (con TRAFFICO_BOT_TOKEN); QUESTA EF
// gestisce il webhook del bot dedicato: il tasto "📘 Posta su Facebook" (callback fbtraffico:<id>)
// e un /start di cortesia. Così il bot di moderazione resta pulito (segnalazioni/animali/news/eventi).
//
// Secrets: TRAFFICO_BOT_TOKEN, TRAFFICO_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MAKE_WEBHOOK_URL.
// Il webhook va registrato con secret_token = TRAFFICO_SECRET. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TOKEN = Deno.env.get("TRAFFICO_BOT_TOKEN")!;
const SECRET = Deno.env.get("TRAFFICO_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");
// Chat dell'admin: serve a distinguere CHI scrive. Il secret token del webhook garantisce solo
// che l'update arrivi da Telegram, non che arrivi dall'admin.
const ADMIN_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID") ?? "";

const api = (m: string) => `https://api.telegram.org/bot${TOKEN}/${m}`;
async function tg(method: string, payload: unknown) {
  await fetch(api(method), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
}

// Segmento con evento, come salvato da `traffico` in `stato_segmenti` (jsonb).
interface StatoSeg {
  nome: string; livello: number; descrizione: string; evento?: boolean;
  lat?: number; lng?: number; luogo?: string | null; preciso?: boolean; tra?: string | null;
}

/** "24 agosto alle 09:15" — quando l'avviso è stato mandato, non quando si preme il bottone. */
function quandoRilevato(unix: number): string {
  const d = new Date(unix * 1000);
  const giorno = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" }).format(d);
  const ora = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${giorno} alle ${ora}`;
}

/**
 * Il post Facebook si ricava dal TESTO dell'avviso Telegram, non dallo stato attuale del database.
 *
 * Perché: il `callback_data` porta solo l'id della tratta, quindi finora il messaggio veniva
 * ricostruito leggendo `traffico` NEL MOMENTO DEL CLIC. Ma quella riga è una fotografia del
 * presente — il cron la riscrive ogni pochi minuti e la policy è di non storicizzare — così se
 * l'incidente nel frattempo è finito, `stato_segmenti` non ha più nessun segmento con `evento` e
 * si finiva nel ramo di ripiego: un post con la sola descrizione generica della tratta, cioè
 * «Scorrevole». Nessun punto, nessuna mappa, e per giunta il contrario di quel che si voleva dire.
 * Il testo dell'avviso, invece, è la fotografia del momento in cui l'evento è stato rilevato: c'è
 * già tutto (descrizione, località, link alla posizione esatta) e non scade.
 */
function fbDaAvviso(testo: string, inviatoUnix?: number): string | null {
  const righe = String(testo || "").split("\n").map((r) => r.trim());
  const titolo = righe[0]?.startsWith("🚦") ? righe[0].replace(/^🚦\s*/, "").trim() : "";
  const blocchi: string[][] = [];
  for (const r of righe) {
    if (r.startsWith("⚠️")) blocchi.push([r]);
    else if (!blocchi.length) continue;
    // Le righe dove (📍 indirizzo), tratto (↔️ tra X e Y) e mappa (🗺️) si copiano com'erano:
    // è `traffico` a decidere come si dice il posto — se ha il civico scrive l'indirizzo esatto,
    // altrimenti «vicino a». Qui non si riformula, si riporta.
    else if (r.startsWith("📍") || r.startsWith("↔️") || r.startsWith("🗺️")) blocchi[blocchi.length - 1].push(r);
  }
  if (!titolo || !blocchi.length) return null;

  // Un post resta nel feed per giorni: senza l'ora, un avviso ripescato sembra di adesso.
  const quando = inviatoUnix ? `\n\n🕒 Rilevato il ${quandoRilevato(inviatoUnix)}` : "";
  const corpo = blocchi.map((b) => b.join("\n")).join("\n\n");
  return `🚦 Traffico Esempiopoli · ${titolo}\n\n${corpo}${quando}\n\nAggiornamenti su Esempiopoli City\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;
}

/** Località più vicina a delle coordinate (reverse-geocoding Nominatim, best-effort). Stessa logica di `traffico`. */
async function localitaVicina(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&addressdetails=1&lat=${lat}&lon=${lng}`,
      { headers: { "user-agent": "EsempiopoliCity/1.0 (traffico)", "accept-language": "it" } },
    );
    if (!r.ok) return null;
    const d = await r.json();
    const a = d.address ?? {};
    const strada = a.road || a.pedestrian || null;
    const posto = a.village || a.town || a.suburb || a.city_district || a.neighbourhood ||
      a.city || a.municipality || a.county || null;
    const parts = [strada, posto].filter(Boolean);
    if (parts.length) return parts.join(", ");
    return (d.display_name ?? "").split(",").slice(0, 2).join(",").trim() || null;
  } catch { return null; }
}

/**
 * Ripiego: messaggio FB costruito dallo stato ATTUALE della tratta, per gli avvisi vecchi che non
 * si riescono a rileggere dal testo. Se in questo momento non c'è nessun evento in corso non si
 * inventa un post: restituisce null e il bottone non pubblica niente.
 */
async function buildFbMessage(nome: string, statoSegmenti: unknown): Promise<string | null> {
  const stati: StatoSeg[] = Array.isArray(statoSegmenti) ? (statoSegmenti as StatoSeg[]) : [];
  const eventi = stati.filter((s) => s.evento);
  if (!eventi.length) return null;
  const righe = await Promise.all(eventi.map(async (s) => {
    // `traffico` salva già indirizzo e tratto nel segmento: si ri-geocodifica solo se manca.
    const loc = s.luogo ?? ((s.lat != null && s.lng != null) ? await localitaVicina(s.lat, s.lng) : null);
    const dove = loc ? `\n📍 ${s.preciso ? "" : "vicino a "}${loc}` : "";
    const tratto = s.tra ? `\n↔️ ${s.tra}` : "";
    const mappa = (s.lat != null && s.lng != null)
      ? `\n🗺️ https://www.google.com/maps?q=${s.lat.toFixed(5)},${s.lng.toFixed(5)}`
      : "";
    return `⚠️ ${s.descrizione} (${s.nome})${dove}${tratto}${mappa}`;
  }));
  return `🚦 Traffico Esempiopoli · ${nome}\n\n${righe.join("\n\n")}\n\nAggiornamenti su Esempiopoli City\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;
}

/** "24:23:00" → "00:23" (il GTFS prosegue oltre le 24 dopo mezzanotte). */
function oraBreve(hhmmss: string | null | undefined): string {
  if (!hhmmss) return "";
  const [h, m] = hhmmss.split(":");
  return `${String(Number(h) % 24).padStart(2, "0")}:${m}`;
}

/**
 * Messaggio FB per un avviso treni. Il ritardo arriva dal `callback_data` e non dal database:
 * la policy Trenord vieta di storicizzare il realtime, quindi `treni_realtime` viene sovrascritta
 * ogni minuto e al momento del click il valore di allora non esiste più. Orario, stazione e
 * destinazione si rileggono invece dalle tabelle d'orario, che sono dati statici.
 */
async function buildFbMessageTreno(
  supa: ReturnType<typeof createClient>,
  tripId: string,
  stopId: string,
  dato: string,
): Promise<string | null> {
  const [{ data: corsa }, { data: fermata }] = await Promise.all([
    supa.from("treni_corse").select("numero,destinazione").eq("trip_id", tripId).single(),
    supa.from("treni_fermate").select("stop_name,partenza,arrivo").eq("trip_id", tripId).eq("stop_id", stopId).single(),
  ]);
  if (!corsa || !fermata) return null;

  const ora = oraBreve((fermata.partenza ?? fermata.arrivo) as string | null);
  const stato = dato === "S"
    ? "🚫 Corsa soppressa"
    : `⏱️ Ritardo stimato di ${dato} minuti`;

  // Il post racconta ciò che l'app mostra in quel momento, non è un bollettino del vettore: va
  // detto da dove arriva l'informazione e QUANDO è stata letta. Serve la data e non solo l'ora:
  // un post resta nel feed di Facebook per giorni, e "ritardo di 18 minuti" letto due giorni dopo
  // sembrerebbe riferito a oggi. Vale anche come rispetto dell'obbligo Trenord di esporre sempre
  // il momento dell'ultimo aggiornamento del dato.
  const quando = new Date();
  const data = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(quando);
  const adesso = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit",
  }).format(quando);

  return `🚆 Treno delle ${ora} da ${fermata.stop_name} per ${corsa.destinazione}\n${stato}\n\n`
    + `ℹ️ Rilevato sull'app Esempiopoli City il ${data} alle ${adesso} — dati in tempo reale di Trenord\n`
    + `📲 Tutti i treni della linea: www.esempiopoli.city/app/treni\n\n`
    + `🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;
}

Deno.serve(async (req) => {
  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  // Telegram invia il secret_token come header: verifichiamo che sia il nostro.
  if (req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
    return new Response("forbidden", { status: 401 });
  }

  // /start (o qualsiasi messaggio): conferma di attivazione.
  if (body.message?.text) {
    await tg("sendMessage", {
      chat_id: body.message.chat.id,
      text: "🚦 Bot avvisi traffico di Esempiopoli City attivo. Qui riceverai gli avvisi su incidenti e chiusure delle tratte seguite.",
    });
    return new Response("ok");
  }

  // Tasto "Posta su Facebook" su un avviso traffico.
  if (body.callback_query) {
    // Questi bottoni PUBBLICANO su Facebook: solo la chat dell'admin può premerli. Il secret
    // token del webhook garantisce che scriva Telegram, non che scriva l'admin.
    if (String(body.callback_query.message?.chat?.id ?? "") !== String(ADMIN_CHAT)) {
      return new Response("ok");
    }
    const cq = body.callback_query;
    const parti = String(cq.data || "").split(":");
    if (parti[0] === "fbtraffico") {
      const id = parti[1];
      // Prima l'avviso che si ha davanti (com'era quando è stato rilevato), poi — solo se non si
      // riesce a rileggerlo — lo stato attuale della tratta.
      let message = fbDaAvviso(cq.message?.text ?? "", cq.message?.date);
      if (!message) {
        const supa = createClient(SUPABASE_URL, SERVICE_KEY);
        const { data: t } = await supa.from("traffico").select("nome,stato_segmenti").eq("id", id).single();
        if (t) message = await buildFbMessage(t.nome, t.stato_segmenti);
      }
      if (message && MAKE_WEBHOOK_URL) {
        try {
          await fetch(MAKE_WEBHOOK_URL, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ message, hasPhoto: false }),
          });
        } catch (_e) { /* best-effort */ }
      }
      await tg("answerCallbackQuery", {
        callback_query_id: cq.id,
        text: message ? "Postato su Facebook 📘" : "Evento non più disponibile: non ho pubblicato nulla",
      });
      const m = cq.message;
      if (m && message) {
        await tg("editMessageText", {
          chat_id: m.chat.id, message_id: m.message_id,
          text: `${m.text || ""}\n\n— 📘 POSTATO SU FACEBOOK`,
          reply_markup: { inline_keyboard: [] },
        });
      }
    } else if (parti[0] === "fbtreno") {
      // fbtreno:<trip_id>:<stop_id>:<minuti|S>
      const [, tripId, stopId, dato] = parti;
      const supa = createClient(SUPABASE_URL, SERVICE_KEY);
      const message = await buildFbMessageTreno(supa, tripId, stopId, dato);
      if (message && MAKE_WEBHOOK_URL) {
        try {
          await fetch(MAKE_WEBHOOK_URL, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ message, hasPhoto: false }),
          });
        } catch (_e) { /* best-effort */ }
      }
      await tg("answerCallbackQuery", {
        callback_query_id: cq.id,
        text: message ? "Postato su Facebook 📘" : "Corsa non più in orario: dati non disponibili",
      });
      const m = cq.message;
      if (m && message) {
        await tg("editMessageText", {
          chat_id: m.chat.id, message_id: m.message_id,
          text: `${m.text || ""}\n\n— 📘 POSTATO SU FACEBOOK`,
          reply_markup: { inline_keyboard: [] },
        });
      }
    } else {
      await tg("answerCallbackQuery", { callback_query_id: cq.id });
    }
    return new Response("ok");
  }

  return new Response("ok");
});
