// ⚠️ TIER 2 (fonte dati locale) — questa function integra fonti specifiche della città
// (feed RSS del Comune e delle testate locali): sostituisci i FEEDS qui sotto con
// l'equivalente della tua città. Vedi docs/ADATTARE.md
//
// Aggregatore News (Edge Function, Deno), eseguita da un cron.
//
// 1) scarica i feed (Comune + testate locali; per le testate senza feed proprio si usa
//    una ricerca Google News RSS ristretta al loro sito).
//    Tiene solo gli articoli pubblicati nelle ultime FRESCHEZZA_ORE ore (no arretrati).
// 2) tiene solo le notizie nuove (dedup per url) e rilevanti (testate: deve citare la città)
// 3) riscrive titolo+riassunto con Gemini (parole nuove, fattuale) → tabella news (in_attesa)
// 4) manda un "digest" su Telegram: ogni news con Pubblica/Scarta + bottoni "tutte"
//    (i callback dei bottoni sono gestiti da segnalazioni-moderazione, unico webhook del bot)
//
// Privacy/copyright: immagini SOLO dalle fonti ufficiali (Comune); per le testate niente foto,
// solo titolo riscritto + link all'originale.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID, MOD_SECRET, e per l'AI
//   GEMINI_API_KEYS = "chiave1,chiave2,..." (rotazione anti rate-limit) oppure GEMINI_API_KEY.
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { XMLParser } from "https://esm.sh/fast-xml-parser@4.5.0";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Più chiavi Gemini a rotazione (il free ha rate limit bassi):
// GEMINI_API_KEYS = "chiave1,chiave2,chiave3"  (oppure GEMINI_API_KEY singola).
const GEMINI_KEYS = (Deno.env.get("GEMINI_API_KEYS") || Deno.env.get("GEMINI_API_KEY") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
// gemini-2.0-flash è stato ritirato (mar 2026). Free attuali: 2.5-flash (10 RPM/250 al giorno),
// 2.5-flash-lite (15 RPM/1000 al giorno). Usiamo flash-lite per più margine; modificabile.
const GEMINI_MODEL = "gemini-2.5-flash-lite";
let geminiIdx = 0;

// tipo: "rss" feed nativo · "gnews" Google News RSS (per fonti senza feed proprio)
// ⚠️ PLACEHOLDER: sostituisci con le fonti reali della tua città, stesso formato.
// Su Esempiopoli.city la lista reale è: il feed WordPress del sito del Comune (ufficiale: true),
// 6 testate locali/provinciali con feed RSS proprio, e 2 quotidiani senza feed dedicato
// letti via ricerca Google News RSS ristretta al loro dominio (tipo: "gnews").
const FEEDS = [
  { fonte: "Comune di Esempiopoli", url: "https://comune.esempiopoli.example/feed/", ufficiale: true, tipo: "rss" },
  { fonte: "Testata locale 1", url: "https://example.com/testata1/feed.xml", ufficiale: false, tipo: "rss" },
  { fonte: "Testata locale 2", url: "https://example.com/testata2/feed.xml", ufficiale: false, tipo: "rss" },
  // Testata senza feed proprio: ricerca Google News RSS limitata al suo sito.
  { fonte: "Quotidiano provinciale", url: "https://news.google.com/rss/search?q=Esempiopoli%20site:example.com&hl=it&gl=IT&ceid=IT:it", ufficiale: false, tipo: "gnews" },
];
const MAX_NUOVE = 14; // limite per run (rispetta il rate limit di Gemini free)
const FRESCHEZZA_ORE = 12; // ingerisci solo articoli pubblicati nelle ultime N ore

const tgApi = (m: string) => `https://api.telegram.org/bot${TOKEN}/${m}`;
async function tg(method: string, payload: unknown) {
  await fetch(tgApi(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function pulisci(s: unknown): string {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8217;|&#8216;|&#0?39;|&apos;/g, "'")
    .replace(/&#8220;|&#8221;|&quot;/g, '"')
    .replace(/&#8211;|&#8212;/g, "–")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// --- Dedup "stessa storia da fonti diverse" (near-duplicate) --------------------------------------
// Firma del titolo = insieme di parole significative (senza accenti/stopword, len>=4 o numeri).
// Due notizie sono la stessa storia se condividono abbastanza parole chiave (entità, numeri, luoghi).
const STOP = new Set(
  ("di a da in con su per tra fra il lo la i gli le un uno una e ed o od ma se che chi cui non del " +
   "della dello dei degli delle dal dalla dallo dai dagli al allo alla ai agli sul sulla come dopo " +
   // in coda: nome della città, aggettivo degli abitanti e nome del territorio (adattali)
   "prima anche piu meno oggi ieri sera notte ecco dopo verso circa esempiopoli esempiopolese " +
   "video foto ultimora cronaca").split(" "),
);
function firma(s: string): Set<string> {
  return new Set(
    s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      // parole >=4 lettere o numeri lunghi (anni); scarto punteggi/numeri corti (80-75, orari) che diluiscono
      .filter((w) => (w.length >= 4 || /^\d{4,}$/.test(w)) && !STOP.has(w)),
  );
}
function simili(a: Set<string>, b: Set<string>): boolean {
  if (a.size < 2 || b.size < 2) return false;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  // overlap coefficient (robusto per titoli di lunghezza diversa): almeno 2 parole chiave condivise
  // e >=60% del titolo più corto. Taratura: fonde i doppioni (anche con sinonimi) senza unire storie diverse.
  return inter >= 2 && inter / Math.min(a.size, b.size) >= 0.6;
}

// Estrae la prima immagine valida dal feed (media:content / media:thumbnail / enclosure / thumbnail / image)
function estraiImg(it: any): string | null {
  const cand = [
    it["media:content"],
    it["media:thumbnail"],
    it.enclosure,
    it.thumbnail,
    it.image,
  ];
  for (let c of cand) {
    if (!c) continue;
    if (Array.isArray(c)) c = c[0];
    const url = typeof c === "string" ? c : c?.["@_url"];
    if (url && /\.(jpe?g|png|webp)(\?|$)/i.test(String(url))) return String(url);
  }
  return null;
}

interface AiOut {
  titolo: string;
  riassunto: string;
  categoria: string | null;
  scade_il: string | null;
}

/** Data valida solo se è «oggi o dopo» rispetto al giorno della notizia e non oltre un anno. */
function scadenzaValida(valore: unknown, riferimento: string | null): string | null {
  const g = String(valore ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g)) return null;
  const quando = Date.parse(`${g}T23:59:59Z`);
  const base = riferimento ? Date.parse(riferimento) : Date.now();
  if (!Number.isFinite(quando) || quando < base - 86400_000 || quando > base + 366 * 86400_000) return null;
  return g;
}

const MESI = ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
// Parole che dicono «questo deve ancora succedere»: senza una di queste non si cerca la data,
// per non far scadere la cronaca che cita un giorno futuro di passaggio.
const ANNUNCIO = /(si terr|si riunir|si svolger|in programma|ospiter|appuntamento|convocazion|riunion|incontro|conferenza|assemblea|spettacol|concert|festival|rassegna|mostra|corso |laboratorio|gara |torneo|mercatino|fiera|sagra|apertur|chiusur|iscrizion|domande|bando|scadenz|entro il|fino al|dalle ore|si comincia|prender[aà] il via)/i;

/**
 * Data dell'annuncio letta dal testo, senza intelligenza artificiale: rete di sicurezza per quando
 * Gemini è a quota esaurita (succede spesso sul piano gratuito) e per l'arretrato.
 * Tiene la data PIÙ LONTANA tra quelle trovate (un «dal 17 al 20» dura fino al 20).
 */
function dataDaTesto(testo: string, riferimento: string | null): string | null {
  if (!ANNUNCIO.test(testo)) return null;
  const base = riferimento ? new Date(riferimento) : new Date();
  const annoBase = base.getFullYear();
  const re = new RegExp(`\\b(\\d{1,2})\\s*(?:°|º)?\\s+(${MESI.join("|")})(?:\\s+(\\d{4}))?`, "gi");
  let trovata: string | null = null;
  let soloInizio = true; // «dal 15 settembre» è una data di PARTENZA: da sola non fa scadere niente
  for (const m of testo.matchAll(re)) {
    const prima = testo.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
    const inizio = /(a partire d(a|al|alle)|dal|dalle|da)\s*(luned[ìi]|marted[ìi]|mercoled[ìi]|gioved[ìi]|venerd[ìi]|sabato|domenica)?\s*$/i.test(prima);
    const giorno = Number(m[1]);
    const mese = MESI.indexOf(m[2].toLowerCase());
    if (giorno < 1 || giorno > 31 || mese < 0) continue;
    // Senza anno vale l'anno della notizia; si passa al successivo SOLO a cavallo di capodanno
    // (una notizia di dicembre che parla di gennaio). Altrimenti «lo scorso 9 settembre»
    // diventerebbe una scadenza tra un anno.
    const anni = m[3]
      ? [Number(m[3])]
      : base.getMonth() >= 10 && mese <= 1 ? [annoBase, annoBase + 1] : [annoBase];
    for (const anno of anni) {
      const d = new Date(Date.UTC(anno, mese, giorno, 23, 59, 59));
      const g = d.toISOString().slice(0, 10);
      if (!scadenzaValida(g, riferimento)) continue;
      if (!trovata || g > trovata) { trovata = g; soloInizio = inizio; }
      else if (!inizio) soloInizio = false;
      break;
    }
  }
  return soloInizio ? null : trovata;
}

async function riscrivi(titolo: string, testo: string, pubblicato: string | null): Promise<AiOut | null> {
  if (!GEMINI_KEYS.length) return null;
  const giorno = (pubblicato ?? new Date().toISOString()).slice(0, 10);
  const prompt =
    `Sei l'editor di un'app civica di Esempiopoli. Riscrivi questa notizia in italiano, ` +
    `in modo fattuale e neutrale, CON PAROLE TUE (non copiare frasi dall'originale). ` +
    `Rispondi SOLO con JSON: {"titolo":"...","riassunto":"3-4 frasi","categoria":"cronaca|eventi|avvisi|sport|cultura","scade_il":"AAAA-MM-GG oppure null"}.\n\n` +
    `"scade_il" è l'ULTIMO giorno in cui la notizia serve ancora al lettore. Mettilo SEMPRE quando ` +
    `il testo annuncia qualcosa che deve ancora succedere e ha una data: una riunione, un evento, ` +
    `una manifestazione, uno spettacolo, una scadenza, una chiusura, un'apertura straordinaria. ` +
    `Esempi: "la commissione si riunirà giovedì 17 settembre 2026" -> "2026-09-17"; ` +
    `"festival da giovedì 17 a domenica 20 settembre" -> "2026-09-20"; ` +
    `"domande entro il 3 ottobre" -> "2026-10-03"; ` +
    `"mostra visitabile fino al 30 novembre" -> "2026-11-30". ` +
    `Usa null SOLO per ciò che racconta fatti già accaduti o senza data: cronaca, arresti, ` +
    `incidenti, bilanci, interviste, partite già giocate, decisioni già prese. ` +
    `Risolvi le date relative ("sabato", "domani", "questo fine settimana") rispetto al giorno ` +
    `di pubblicazione: ${giorno}. Rispondi con la data nel formato AAAA-MM-GG.\n\n` +
    `Titolo originale: ${titolo}\nTesto: ${testo.slice(0, 2500)}`;
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
  });

  // prova le chiavi a rotazione; su rate limit (429) passa alla successiva
  for (let attempt = 0; attempt < GEMINI_KEYS.length; attempt++) {
    const key = GEMINI_KEYS[geminiIdx % GEMINI_KEYS.length];
    geminiIdx++;
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`,
        { method: "POST", headers: { "content-type": "application/json" }, body },
      );
      if (res.status === 429) {
        console.warn("Gemini 429 (rate limit): ruoto chiave");
        continue;
      }
      if (!res.ok) {
        console.error("Gemini", res.status, await res.text());
        return null;
      }
      const data = await res.json();
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!txt) return null;
      const j = JSON.parse(txt);
      if (!j.titolo || !j.riassunto) return null;
      return {
        titolo: String(j.titolo),
        riassunto: String(j.riassunto),
        categoria: j.categoria ? String(j.categoria).toLowerCase() : null,
          // Se l'AI non vede la data, ci prova il riconoscitore di date sul testo originale.
        scade_il: scadenzaValida(j.scade_il, pubblicato) ?? dataDaTesto(`${titolo} ${testo}`, pubblicato),
      };
    } catch (e) {
      console.error("Gemini errore", e);
      continue;
    }
  }
  return null; // tutte le chiavi esaurite/in rate limit
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 401 });
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  // Recupero dell'arretrato: «?scadenze=<n>» riguarda le notizie già in archivio senza `scade_il`
  // e chiede a Gemini la data di cui parlano (migration 0086). Si lancia a mano, non dal cron.
  const quante = Number(new URL(req.url).searchParams.get("scadenze") ?? 0);
  if (quante > 0) {
    const { data: righe } = await supabase
      .from("news")
      .select("id,titolo,riassunto,pubblicato_il")
      .is("scade_il", null)
      .order("pubblicato_il", { ascending: false })
      .limit(Math.min(quante, 300));
    let assegnate = 0, senzaData = 0;
    const esempi: string[] = [];
    for (const r of (righe ?? []) as { id: string; titolo: string; riassunto: string; pubblicato_il: string | null }[]) {
      // Solo il riconoscitore di date: l'arretrato è già riscritto, e Gemini sul piano gratuito
      // finisce la quota giornaliera prima di arrivare in fondo all'elenco.
      const quando = dataDaTesto(`${r.titolo} ${r.riassunto ?? ""}`, r.pubblicato_il);
      if (!quando) { senzaData++; if (esempi.length < 3) esempi.push(`no-data: ${r.titolo.slice(0, 40)}`); continue; }
      await supabase.from("news").update({ scade_il: quando }).eq("id", r.id);
      assegnate++;
    }
    return Response.json({ ok: true, esaminate: righe?.length ?? 0, assegnate, senzaData, esempi });
  }

  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

  // 1) raccogli dai feed
  const raccolti: {
    fonte: string;
    titolo: string;
    link: string;
    descr: string;
    pub: string | null;
    img: string | null;
  }[] = [];
  for (const f of FEEDS) {
    try {
      const xml = await (
        await fetch(f.url, { headers: { "user-agent": "Mozilla/5.0 EsempiopoliCity" } })
      ).text();
      const doc = parser.parse(xml);
      const raw = doc?.rss?.channel?.item ?? [];
      const items = Array.isArray(raw) ? raw : [raw];
      for (const it of items) {
        let titolo = pulisci(it.title);
        // Google News mette " - Editore" in coda al titolo: lo rimuovo
        if (f.tipo === "gnews" && it.source) {
          const pub =
            typeof it.source === "object" ? pulisci(it.source["#text"]) : pulisci(it.source);
          if (pub && titolo.endsWith(` - ${pub}`)) {
            titolo = titolo.slice(0, -(pub.length + 3)).trim();
          }
        }
        const link = String(it.link || "").trim();
        if (!titolo || !link) continue;
        const descr = pulisci(it["content:encoded"] || it.description || "");
        let pub: string | null = null;
        if (it.pubDate) {
          const d = new Date(it.pubDate);
          if (!isNaN(d.getTime())) pub = d.toISOString();
        }
        // freschezza: solo articoli pubblicati nelle ultime FRESCHEZZA_ORE ore
        if (!pub || Date.parse(pub) < Date.now() - FRESCHEZZA_ORE * 3600 * 1000) continue;
        // immagine dal feed (le gnews/Google News non ne hanno)
        const img = f.tipo === "rss" ? estraiImg(it) : null;
        // Solo notizie della città (nome + aggettivo degli abitanti): le testate coprono tutta la provincia.
        if (!f.ufficiale) {
          const blob = `${titolo} ${descr}`.toLowerCase();
          if (!blob.includes("esempiopoli")) continue;
        }
        raccolti.push({ fonte: f.fonte, titolo, link, descr, pub, img });
      }
    } catch (e) {
      console.error("feed", f.url, e);
    }
  }

  // 2a) dedup "stessa storia" DENTRO questo run: le ufficiali (Comune) hanno priorità, così in caso
  //     di doppione teniamo la versione ufficiale; per le altre, la prima incontrata.
  raccolti.sort((a, b) =>
    (b.fonte === "Comune di Esempiopoli" ? 1 : 0) - (a.fonte === "Comune di Esempiopoli" ? 1 : 0));
  const firmeTenute: Set<string>[] = [];
  const unici: typeof raccolti = [];
  for (const r of raccolti) {
    const f = firma(r.titolo);
    if (firmeTenute.some((t) => simili(t, f))) continue; // stessa storia già presa da un'altra fonte
    firmeTenute.push(f);
    unici.push(r);
  }

  // 2b) dedup vs DB: per URL esatto E per similarità con le news inserite di recente (48h).
  const urls = unici.map((r) => r.link);
  const { data: gia } = urls.length
    ? await supabase.from("news").select("url").in("url", urls)
    : { data: [] };
  const visti = new Set((gia ?? []).map((r: { url: string }) => r.url));
  const dueGiorniFa = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const { data: recenti } = await supabase.from("news").select("titolo").gte("created_at", dueGiorniFa);
  const firmeRecenti = (recenti ?? []).map((r: { titolo: string }) => firma(r.titolo));
  const nuovi = unici
    .filter((r) => !visti.has(r.link))
    .filter((r) => {
      const f = firma(r.titolo);
      return !firmeRecenti.some((fr) => simili(fr, f)); // già pubblicata una storia uguale di recente
    })
    .slice(0, MAX_NUOVE);

  // 3) riscrivi + inserisci (in_attesa)
  const inseriti: { id: string; titolo: string; fonte: string }[] = [];
  for (const n of nuovi) {
    const ai = await riscrivi(n.titolo, n.descr || n.titolo, n.pub);
    const rec = {
      titolo: ai?.titolo || n.titolo,
      riassunto: ai?.riassunto || (n.descr ? n.descr.slice(0, 300) : n.titolo),
      categoria: ai?.categoria || null,
      fonte: n.fonte,
      url: n.link,
      image_url: n.img,
      pubblicato_il: n.pub,
      scade_il: ai?.scade_il ?? dataDaTesto(`${n.titolo} ${n.descr ?? ""}`, n.pub),
      stato: "in_attesa",
    };
    const { data, error } = await supabase
      .from("news")
      .insert(rec)
      .select("id,titolo,fonte")
      .single();
    if (!error && data) inseriti.push(data as { id: string; titolo: string; fonte: string });
  }

  // 4) digest Telegram
  for (const it of inseriti) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `📰 ${it.titolo}\nFonte: ${it.fonte}`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Pubblica", callback_data: `ok:news:${it.id}` },
            { text: "🗑 Scarta", callback_data: `no:news:${it.id}` },
          ],
        ],
      },
    });
  }
  if (inseriti.length) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `${inseriti.length} nuove news in attesa di revisione.`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Pubblica tutte", callback_data: "puball:news" },
            { text: "🗑 Scarta tutte", callback_data: "scartall:news" },
          ],
        ],
      },
    });
  }

  return new Response(
    JSON.stringify({ raccolti: raccolti.length, nuovi: nuovi.length, inseriti: inseriti.length }),
    { headers: { "content-type": "application/json" } },
  );
});
