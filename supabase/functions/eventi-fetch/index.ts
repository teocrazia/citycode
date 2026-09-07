// ⚠️ TIER 2 (fonte dati locale) — questa function integra fonti eventi specifiche della
// città (RSS locali, API eventi del portale cittadino, ricerca Eventbrite): sostituiscile
// con l'equivalente della tua città. Vedi docs/ADATTARE.md
//
// Aggregatore Eventi (Edge Function, Deno), eseguita da un cron giornaliero.
//
// Fonti MVP:
//  - Portale eventi locale → RSS categoria eventi (ogni voce è un evento)
//  - Comune                → RSS generale (Gemini decide se è un evento)
//  - Eventbrite            → JSON-LD @type:Event, FILTRATO sul comune target (l'area "vicino a"
//                            di Eventbrite include le grandi città limitrofe: senza filtro floderebbe).
// Per gli RSS la data dell'item è quella dell'articolo, non dell'evento: Gemini estrae
// data/luogo dell'evento dal testo. Dedup per url. Auto-pubblica (stato 'pubblicato').
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, GEMINI_API_KEYS (o GEMINI_API_KEY).
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>. In deploy: "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  parseRssItems,
  extractEventbriteEvents,
  parseEventiVigevanoXml,
  type EventoGrezzo,
} from "../_shared/eventi-sources.ts";

// ⚠️ PLACEHOLDER — API eventi del portale cittadino, XML in schema E015 v1.2 (endpoint REST
// diretto, no mTLS). Vigevano.city usa l'API E015 «Eventi a Vigevano» del portale Vigevano
// Network. Se la tua città non ha un'API simile, rimuovi questa fonte (vedi sotto).
const EVENTI_API_VIGEVANO = "https://api.esempiopoli.example/eventi/?filter=all";

/** Giorno (YYYY-MM-DD) di una data ISO, "" se assente/invalida. */
function giornoDi(inizio: string | null): string {
  if (!inizio) return "";
  const d = new Date(inizio);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

/** Firma di un evento per il dedup cross-fonte: titolo normalizzato + giorno di inizio.
 * Serve perché lo stesso evento su fonti diverse ha URL diversi (l'url-dedup non lo becca). */
function sigEvento(titolo: string, inizio: string | null): string {
  const t = titolo.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
  return `${t}|${giornoDi(inizio)}`;
}

// --- dedup "fuzzy" per titoli diversi dello stesso evento (es. l'RSS via Gemini riformula
//     il titolo dell'API): stesso giorno + abbastanza parole chiave in comune = stesso evento. ---
const STOP = new Set(
  ("di a da in con su per tra fra il lo la i gli le un uno una e ed o od ma se che chi cui non del della " +
   "dello dei degli delle dal dalla dallo dai dagli al allo alla ai agli sul sulla come dopo prima anche " +
   // in coda: nome della città e aggettivo degli abitanti (adattali alla tua città)
   "piu meno oggi ieri sera notte verso circa esempiopoli esempiopolese evento eventi presso via piazza")
    .split(" "),
);
function firma(s: string): Set<string> {
  return new Set(
    s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      .filter((w) => (w.length >= 4 || /^\d{4,}$/.test(w)) && !STOP.has(w)),
  );
}
function simili(a: Set<string>, b: Set<string>): boolean {
  if (a.size < 2 || b.size < 2) return false;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  // overlap coefficient: ≥2 parole chiave condivise e ≥60% del titolo più corto (come news-fetch).
  return inter >= 2 && inter / Math.min(a.size, b.size) >= 0.6;
}
type Info = { url: string; sig: string; giorno: string; f: Set<string> };
function infoDi(titolo: string, inizio: string | null, url: string): Info {
  return { url, sig: sigEvento(titolo, inizio), giorno: giornoDi(inizio), f: firma(titolo) };
}
/** e è doppione di uno degli `esistenti`? url uguale, oppure firma esatta, oppure stesso giorno + titoli simili. */
function eDoppione(e: Info, esistenti: Info[]): boolean {
  for (const x of esistenti) {
    if (e.url && x.url === e.url) return true;
    if (x.sig === e.sig) return true;
    if (e.giorno && x.giorno === e.giorno && simili(e.f, x.f)) return true;
  }
  return false;
}

/** Deduplica (per firma titolo+data e per url — internamente e vs DB) e inserisce gli eventi nuovi.
 * Chiamata più volte per inserire in modo INCREMENTALE: le fonti veloci vengono salvate per prime
 * (sotto i 5s), così restano anche se il runtime viene tagliato dal timeout pg_net durante la parte
 * lenta (Gemini). Ritorna il numero di eventi inseriti. */
async function salvaEventi(
  supabase: ReturnType<typeof createClient>,
  grezzi: EventoGrezzo[],
  ieri: Date,
): Promise<number> {
  // "Passato" solo se la FINE è passata (gli eventi multi-giorno in corso — es. mostre iniziate
  // settimane fa ma ancora aperte — hanno inizio nel passato ma vanno tenuti). Senza date: tieni.
  const candidati = grezzi.filter((e) => {
    const fine = e.fine ? new Date(e.fine) : null;
    if (fine && !isNaN(fine.getTime())) return fine >= ieri;
    const inizio = e.inizio ? new Date(e.inizio) : null;
    if (inizio && !isNaN(inizio.getTime())) return inizio >= ieri;
    return true;
  });
  if (!candidati.length) return 0;
  // dedup vs DB: url esatto, firma esatta, o stesso giorno + titoli simili (fuzzy, per i titoli
  // riformulati da Gemini). Il filtro include anche gli eventi IN CORSO (inizio passato, fine
  // futura — es. mostre): con il solo inizio>=ieri l'API li riproporrebbe a ogni run.
  const iso = ieri.toISOString();
  const { data: esistentiRaw } = await supabase
    .from("eventi").select("titolo,inizio,url")
    .or(`inizio.gte.${iso},fine.gte.${iso}`);
  const noti: Info[] = (esistentiRaw ?? []).map((r: any) => infoDi(r.titolo, r.inizio, r.url));
  // Aggiunge man mano i tenuti, così il dedup vale anche DENTRO questo run (stesso evento da fonti diverse).
  const nuovi: EventoGrezzo[] = [];
  for (const e of candidati) {
    const info = infoDi(e.titolo, e.inizio, e.url);
    if (eDoppione(info, noti)) continue;
    nuovi.push(e);
    noti.push(info);
  }
  if (!nuovi.length) return 0;
  // upsert ignoreDuplicates su url: se una dedup sfugge, il doppione viene ignorato
  // invece di far fallire l'INTERO batch (url è unique in tabella).
  const { error } = await supabase.from("eventi").upsert(
    nuovi.map((e) => ({
      titolo: e.titolo, descrizione: e.descrizione, luogo: e.luogo,
      inizio: e.inizio, fine: e.fine, fonte: e.fonte, url: e.url, image_url: e.imageUrl,
    })),
    { onConflict: "url", ignoreDuplicates: true },
  );
  if (error) throw error;
  return nuovi.length;
}

const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GEMINI_KEYS = (Deno.env.get("GEMINI_API_KEYS") || Deno.env.get("GEMINI_API_KEY") || "")
  .split(",").map((s) => s.trim()).filter(Boolean);
const GEMINI_MODEL = "gemini-2.5-flash-lite";
let geminiIdx = 0;

// comuni accettati (lower-case) per filtrare Eventbrite ed eventuali eventi geolocalizzati
const COMUNI = (Deno.env.get("EVENTI_COMUNI") || "esempiopoli")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
// Pagina di ricerca Eventbrite per la città (formato: /d/italy--<citta>/all-events/)
const EVENTBRITE_URL = Deno.env.get("EVENTBRITE_URL") ||
  "https://www.eventbrite.it/d/italy--esempiopoli/all-events/";
const MAX_RSS_AI = 24; // limite chiamate Gemini per run (rate limit free)
const UA = "Mozilla/5.0 (compatible; EsempiopoliCity/1.0)";

// ⚠️ PLACEHOLDER: sostituisci con i feed reali della tua città, stesso formato.
// Su Vigevano.city: un portale turistico/eventi locale con feed RSS di sola categoria eventi
// (soloEventi: true) + il feed WordPress generale del sito del Comune (soloEventi: false).
// `schedaEventi`: regex degli URL che sono SCHEDE EVENTO del sito comunale (template Bootstrap
// Italia, lo standard dei siti dei comuni italiani): per quei link la data si estrae dal markup
// strutturato della pagina con parseSchedaComune(), MAI dedotta da Gemini. Vedi il commento del
// parser: nell'app originale Gemini ha inventato date di eventi reali, e la gente ci va davvero.
const RSS_FEEDS = [
  { fonte: "Portale eventi locale", url: "https://example.com/eventi/feed/", soloEventi: true, schedaEventi: null as RegExp | null },
  // NB: se una fonte è già coperta dall'API eventi E015 qui sopra, NON metterla anche come RSS:
  // creerebbe doppioni (URL diversi, stesso evento).
  { fonte: "Comune di Esempiopoli", url: "https://comune.esempiopoli.example/feed/", soloEventi: false, schedaEventi: /comune\.esempiopoli\.example\/eventi\// as RegExp | null },
];

interface AiEvento {
  eEvento: boolean;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  inizio: string | null;
  fine: string | null;
}

const get = (u: string) => fetch(u, { headers: { "user-agent": UA } }).then((r) => r.text());

function inComune(luogo: string | null): boolean {
  if (!luogo) return false;
  const l = luogo.toLowerCase();
  return COMUNI.some((c) => l.includes(c));
}

/** Estrae data/luogo dell'evento dal testo dell'articolo RSS (Gemini). */
async function estraiEvento(titolo: string, testo: string, oggiIso: string): Promise<AiEvento | null> {
  if (!GEMINI_KEYS.length) return null;
  const prompt =
    `Sei l'editor di un'app civica di Esempiopoli. Dato il testo di un articolo, estrai i dati ` +
    `dell'EVENTO descritto (se ce n'è uno con una data). Oggi è ${oggiIso} (Europe/Rome). ` +
    `Le date sono nel futuro vicino: deducile dal testo, in ISO 8601 con offset (es. ` +
    `2026-06-21T21:00:00+02:00); se manca l'ora usa 00:00. Rispondi SOLO con JSON: ` +
    `{"eEvento":true|false,"titolo":"...","descrizione":"1-2 frasi","luogo":"sede o citta",` +
    `"inizio":"ISO o null","fine":"ISO o null"}. eEvento=false se NON è un evento con data.\n\n` +
    `Titolo: ${titolo}\nTesto: ${testo.slice(0, 2500)}`;
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
  });
  for (let attempt = 0; attempt < GEMINI_KEYS.length; attempt++) {
    const key = GEMINI_KEYS[geminiIdx % GEMINI_KEYS.length];
    geminiIdx++;
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`,
        { method: "POST", headers: { "content-type": "application/json" }, body },
      );
      if (res.status === 429) continue;
      if (!res.ok) { console.error("Gemini", res.status, await res.text()); return null; }
      const data = await res.json();
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!txt) return null;
      const j = JSON.parse(txt);
      return {
        eEvento: !!j.eEvento,
        titolo: String(j.titolo || titolo),
        descrizione: j.descrizione ? String(j.descrizione) : null,
        luogo: j.luogo ? String(j.luogo) : null,
        inizio: j.inizio ? String(j.inizio) : null,
        fine: j.fine ? String(j.fine) : null,
      };
    } catch (e) {
      console.error("Gemini errore", e);
      continue;
    }
  }
  return null;
}

// ---- Schede evento del sito comunale (Bootstrap Italia): data STRUTTURATA, mai dedotta -------
// Nell'app originale Gemini ha "dedotto" per due volte date inesistenti da schede il cui excerpt
// RSS non conteneva la data: la gente si presenta davvero agli eventi, quindi la regola è dura.
// Le schede evento dei siti comunali su template Bootstrap Italia (lo standard dei comuni
// italiani) hanno la data solo nel markup visibile (#date-e-orari): niente <time>, niente JSON-LD
// Event. ⚠️ La classe `point-month` è usata DUE volte nello stesso blocco (anno E mese): mai
// selezionare per classe, sempre per contenuto.
const MESI_NUM: Record<string, string> = {
  gen: "01", feb: "02", mar: "03", apr: "04", mag: "05", giu: "06",
  lug: "07", ago: "08", set: "09", ott: "10", nov: "11", dic: "12",
};

/** Offset di Europe/Rome per una certa data ("+01:00"/"+02:00"). */
function offsetRoma(anno: number, mese: number, giorno: number): string {
  const dt = new Date(Date.UTC(anno, mese - 1, giorno, 12));
  const tz = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", timeZoneName: "longOffset" })
    .formatToParts(dt).find((p) => p.type === "timeZoneName")?.value ?? "";
  return tz.match(/([+-]\d{2}:\d{2})/)?.[1] ?? "+01:00";
}

/** Estrae inizio/fine dai blocchi data di una scheda evento Bootstrap Italia.
 * Ogni `.point-list` ha un aside con tre div (anno, giorno, mese abbreviato — riconosciuti per
 * CONTENUTO: 4 cifre / 1-2 cifre / testo alfabetico) e un `card-title` "16:00 - Inizio evento" /
 * "18:00 - Fine evento". Ritorna null se la data non è estraibile: in quel caso l'evento NON si
 * pubblica (meglio un buco in calendario che un appuntamento inventato). */
function parseSchedaComune(html: string): { inizio: string; fine: string | null } | null {
  type Blocco = { iso: string; ora: string; tipo: "inizio" | "fine" | null };
  const blocchi: Blocco[] = [];
  const re = /point-list-aside[\s\S]{0,800}?point-list-content[\s\S]{0,400}?card-title[^>]*>([^<]+)</g;
  for (const m of html.matchAll(re)) {
    const aside = m[0].slice(0, m[0].indexOf("point-list-content"));
    const testi = aside.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean);
    const anno = testi.find((t) => /^\d{4}$/.test(t));
    const giorno = testi.find((t) => /^\d{1,2}$/.test(t));
    const mese = testi.find((t) => /^[A-Za-zÀ-ù]{3,}$/.test(t));
    const mm = mese ? MESI_NUM[mese.slice(0, 3).toLowerCase()] : undefined;
    if (!anno || !giorno || !mm) continue;
    const titolo = m[1];
    const ora = titolo.match(/(\d{1,2}):(\d{2})/);
    const tipo = /inizio/i.test(titolo) ? "inizio" as const : /fine/i.test(titolo) ? "fine" as const : null;
    const hhmm = ora ? `${ora[1].padStart(2, "0")}:${ora[2]}` : "00:00";
    blocchi.push({ iso: `${anno}-${mm}-${giorno.padStart(2, "0")}`, ora: hhmm, tipo });
  }
  const ini = blocchi.find((b) => b.tipo === "inizio") ?? blocchi[0];
  if (!ini) return null;
  const fin = [...blocchi].reverse().find((b) => b.tipo === "fine") ?? null;
  const conOffset = (b: Blocco) => {
    const [y, mo, d] = b.iso.split("-").map(Number);
    return `${b.iso}T${b.ora}:00${offsetRoma(y, mo, d)}`;
  };
  return { inizio: conOffset(ini), fine: fin ? conOffset(fin) : null };
}

// Coerenza giorno della settimana: se il testo cita UN SOLO giorno ("domenica 15 novembre",
// "una domenica al mese") e la data estratta cade in un giorno diverso, l'estrazione è sbagliata
// → scarta. Con più giorni citati (orari di apertura ecc.) il controllo non si applica.
const GIORNI_SETTIMANA = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
function giornoIncoerente(testo: string, isoInizio: string | null): boolean {
  if (!isoInizio) return false;
  const d = new Date(isoInizio);
  if (isNaN(d.getTime())) return false;
  const t = testo.toLowerCase().replace(/lunedi/g, "lunedì").replace(/martedi/g, "martedì")
    .replace(/mercoledi/g, "mercoledì").replace(/giovedi/g, "giovedì").replace(/venerdi/g, "venerdì");
  const citati = GIORNI_SETTIMANA.filter((g) => t.includes(g));
  if (citati.length !== 1) return false;
  const reale = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "long" })
    .format(d).toLowerCase();
  return reale !== citati[0];
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 401 });
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const oggiIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const ieri = new Date(Date.now() - 36 * 3600 * 1000); // tieni eventi da ~ieri in poi

  // === FONTI VELOCI (API eventi del portale locale + Eventbrite) — raccolte e SALVATE SUBITO (sotto i 5s) ===
  // Così atterrano sempre, anche se il runtime viene tagliato dal timeout pg_net durante la parte lenta.
  const veloci: EventoGrezzo[] = [];
  try {
    veloci.push(...parseEventiVigevanoXml(await get(EVENTI_API_VIGEVANO)));
  } catch (e) { console.error("Eventi API portale locale", e); }
  try {
    const eb = extractEventbriteEvents(await get(EVENTBRITE_URL));
    for (const e of eb) if (inComune(e.luogo)) veloci.push(e);
  } catch (e) { console.error("Eventbrite", e); }

  let nVeloci = 0;
  try { nVeloci = await salvaEventi(supabase, veloci, ieri); }
  catch (e) { return Response.json({ ok: false, fase: "veloci", error: String(e) }, { status: 500 }); }

  // === FONTI LENTE (RSS → Gemini per data/luogo) — best-effort, salvate dopo ===
  // Dedup anche vs i veloci appena inseriti. Se il runtime viene tagliato qui, i veloci restano.
  const lenti: EventoGrezzo[] = [];
  let aiUsate = 0;
  let scartati = 0;
  for (const feed of RSS_FEEDS) {
    let items;
    try { items = parseRssItems(await get(feed.url)); }
    catch (e) { console.error("RSS", feed.fonte, e); continue; }
    for (const it of items) {
      if (aiUsate >= MAX_RSS_AI) break;

      // Scheda evento del sito comunale: la data viene SOLO dal markup strutturato della pagina.
      // Se non si estrae, l'evento non si pubblica (niente fallback su deduzioni o date odierne).
      if (feed.schedaEventi?.test(it.link)) {
        let strut: { inizio: string; fine: string | null } | null = null;
        try { strut = parseSchedaComune(await get(it.link)); }
        catch (e) { console.error("scheda evento", it.link, e); }
        if (!strut) {
          scartati++;
          console.error("SCARTATO (data non estraibile dalla scheda):", it.link);
          continue;
        }
        // Gemini solo per titolo pulito/descrizione/luogo: la data strutturata vince comunque.
        aiUsate++;
        const ai = await estraiEvento(it.title, it.description, oggiIso);
        lenti.push({
          titolo: (ai?.titolo ?? it.title).slice(0, 200),
          descrizione: ai?.descrizione ?? null,
          luogo: ai?.luogo ?? COMUNI[0],
          inizio: strut.inizio, fine: strut.fine,
          fonte: feed.fonte, url: it.link, imageUrl: it.image,
        });
        continue;
      }

      aiUsate++;
      const ai = await estraiEvento(it.title, it.description, oggiIso);
      if (!ai) continue;
      if (!feed.soloEventi && !ai.eEvento) continue; // feed generale: tieni solo gli eventi
      if (giornoIncoerente(`${it.title} ${it.description}`, ai.inizio)) {
        scartati++;
        console.error("SCARTATO (giorno settimana incoerente col testo):", it.link, ai.inizio);
        continue;
      }
      lenti.push({
        titolo: ai.titolo.slice(0, 200), descrizione: ai.descrizione, luogo: ai.luogo,
        inizio: ai.inizio, fine: ai.fine, fonte: feed.fonte, url: it.link, imageUrl: it.image,
      });
    }
  }
  let nLenti = 0;
  try { nLenti = await salvaEventi(supabase, lenti, ieri); }
  catch (e) { console.error("salva lenti", e); }

  return Response.json({ ok: true, veloci: nVeloci, lenti: nLenti, scartati });
});
