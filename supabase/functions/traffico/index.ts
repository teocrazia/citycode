// Esempiopoli.city — Traffico SP (Edge Function, Deno), cron ~ogni 15 min.
//
// Ogni tratta ha più SEGMENTI nominati (es. Esempiopoli→Abbiategrasso). Per ogni segmento si
// interroga TomTom Flow sui suoi punti (stato = media, così un punto lento non marca tutto) e si
// assegnano gli incidenti vicini (≤0.8 km, "sul percorso"). Si salva lo stato di ogni segmento
// (barra in app) e lo stato complessivo = peggiore. Notifiche (push iscritti + avviso Telegram
// admin con bottone "Posta su FB") SOLO su strada chiusa / incidente appena comparsi; il semplice
// traffico intenso resta visibile sulla tratta ma non genera notifiche.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TOMTOM_KEY, VAPID_*,
//          TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { aggiornaCitta, BBOX_COMUNE, type IncidenteCitta } from "./citta.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const TOMTOM_KEY = Deno.env.get("TOMTOM_KEY")!;
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC")!;
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@esempiopoli.city";
// Bot DEDICATO al traffico se configurato (@vigetraffico_bot), altrimenti il bot principale.
const TG_TOKEN = Deno.env.get("TRAFFICO_BOT_TOKEN") ?? Deno.env.get("TELEGRAM_BOT_TOKEN");
const TG_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

type Punto = [number, number];
// `percorso` = polilinea reale della strada (un vertice ogni ~100 m, migration 0066). Serve solo
// per capire se un incidente è DAVVERO su questa strada; il flusso continua a leggersi su `punti`.
interface Segmento { nome: string; punti: Punto[]; percorso?: Punto[] }
interface Tratta {
  id: string; nome: string; segmenti: Segmento[]; livello: number; incidente: boolean;
  flow_ogni_min?: number; flow_agg_at?: string | null; stato_segmenti?: StatoSeg[] | null;
  evento_dal?: string | null;
}
// lat/lng = posizione PRECISA dell'evento da TomTom (coord. incidente o punto chiuso), per il link mappa.
// `flow` = ultima lettura TomTom del segmento, conservata per i giri in cui non la si rinfresca
// (migration 0067): gli incidenti si rileggono ogni 5 min, il flusso ogni 30-60.
interface LetturaFlow { media: number; minimo: number; chiusa: boolean; punto?: Punto }
interface StatoSeg {
  nome: string; livello: number; descrizione: string; evento?: boolean;
  // Posizione precisa dell'evento e nome del luogo (reverse-geocoding), salvati perché l'app li
  // mostri a TUTTI: chi non ha attivato le notifiche deve comunque poter vedere dov'è il problema.
  // `preciso` distingue un indirizzo col civico da un riferimento di massima («vicino a…»);
  // `tra` è il tratto interessato come lo descrive TomTom («tra la X e la Y»).
  lat?: number; lng?: number; luogo?: string | null; preciso?: boolean; tra?: string | null;
  flow?: LetturaFlow | null;
}

/** La riga «dove»: indirizzo esatto se c'è il civico, altrimenti riferimento approssimato. */
function rigaDove(s: { luogo?: string | null; preciso?: boolean }): string {
  if (!s.luogo) return "";
  return `\n📍 ${s.preciso ? "" : "vicino a "}${s.luogo}`;
}

/** La riga «tratto», quando TomTom dice tra quali due punti si estende l'evento. */
function rigaTratto(s: { tra?: string | null }): string {
  return s.tra ? `\n↔️ ${s.tra}` : "";
}

function distKm(a: Punto, b: Punto): number {
  const dlat = (a[0] - b[0]) * 111;
  const dlng = (a[1] - b[1]) * 111 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dlat, dlng);
}

// Quanto un incidente può distare per essere considerato "su questa strada".
// 70 m dalla polilinea. Misurato sugli incidenti veri del 27/07/2026, la distribuzione ha un
// salto netto: quelli davvero sul percorso stanno a 1, 11, 14, 38, 53, 56 m; poi si passa a 94 m
// (una residenziale del Quartiere Zingone, parallela alla SP494), 149 m (Via Cilea a Trezzano),
// fino a 1.977 m (la SS596 vicino a Garlasco). La soglia sta in quel vuoto: più larga e si
// pescano le parallele e le complanari, che in area urbana sono ovunque.
const RAGGIO_PERCORSO = 0.07;
// Fallback per i segmenti senza polilinea (le uscite della tangenziale, definite da un solo
// punto): un'uscita è un'area piccola, 300 m la coprono senza pescare la viabilità attorno.
const RAGGIO_PUNTO = 0.3;

/**
 * L'incidente è sulla strada di questo segmento?
 * Prima si confronta con il percorso reale; solo se manca si ripiega sui punti campione.
 * Il vecchio criterio (800 m da un punto campione) prendeva strade parallele e paesi vicini,
 * e lasciava cieca la metà di tratta lontana dai due punti.
 */
function suQuestoSegmento(seg: Segmento, p: Punto): boolean {
  if (seg.percorso?.length) return seg.percorso.some((q) => distKm(q, p) <= RAGGIO_PERCORSO);
  return seg.punti.some((q) => distKm(q, p) <= RAGGIO_PUNTO);
}

// Normalizza la descrizione TomTom: "Traffico bloccato/fermo/coda" → wording più morbido
// "Traffico intenso" (scelta editoriale). Lascia invariati "Lavori in corso", "Chiuso", "Incidente", ecc.
function normalizzaDesc(t: string | null): string | null {
  if (!t) return t;
  if (/traffico\s+(blocc|ferm)|incolonnament|\bcod[ae]\b/i.test(t)) return "Traffico intenso";
  return t;
}

async function flow(p: Punto): Promise<{ ratio: number; chiusa: boolean } | null> {
  const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json` +
    `?point=${p[0]},${p[1]}&unit=KMPH&key=${TOMTOM_KEY}`;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const f = (await r.json()).flowSegmentData;
    if (!f) return null;
    const free = Number(f.freeFlowSpeed);
    return { ratio: free > 0 ? Number(f.currentSpeed) / free : 1, chiusa: Boolean(f.roadClosure) };
  } catch { return null; }
}

interface Incidente extends IncidenteCitta { punto: Punto; critico: boolean; lavori: boolean; testo: string | null; da: string | null; a: string | null }

/** Esito dell'ultima chiamata incidenti a TomTom: lo espone la diagnostica `?incidenti=1`. */
let diagnosticaTomTom = "";
/** true se TomTom ha RIFIUTATO la chiamata incidenti (403/429): la tratta resta cieca. */
let incidentiRifiutati = false;

async function tuttiIncidenti(bbox: string): Promise<Incidente[]> {
  // `from` e `to` sono la descrizione testuale che TomTom dà del tratto interessato (di solito due
  // strade o due svincoli): è il modo più preciso di dire DOVE, e viene da chi il dato lo rileva.
  // Per il traffico in città servono anche id, orari, ritardo e sigla della strada.
  const completi = encodeURIComponent(
    "{incidents{geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},from,to,startTime,endTime,delay,length,roadNumbers}}}",
  );
  const fields = encodeURIComponent(
    "{incidents{geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description},from,to}}}",
  );
  // Rete di sicurezza: se l'espressione estesa venisse rifiutata (campo rinominato, API cambiata)
  // si perderebbero TUTTI gli incidenti, non solo il nome del tratto. Meglio ritentare con i campi
  // minimi di prima, che sono in produzione da mesi.
  const minimi = encodeURIComponent(
    "{incidents{geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description}}}}",
  );
  const chiama = (f: string) =>
    fetch(`https://api.tomtom.com/traffic/services/5/incidentDetails` +
      `?bbox=${bbox}&fields=${f}&language=it-IT&timeValidityFilter=present&key=${TOMTOM_KEY}`);
  incidentiRifiutati = false;
  try {
    let r = await chiama(completi);
    diagnosticaTomTom = `completo:${r.status}`;
    // 400 = espressione dei campi rifiutata: si riprova con quella in produzione da mesi. Su un
    // 403 (credito finito, chiave) non si insiste: ogni tentativo in più consuma quota.
    if (r.status === 400) {
      r = await chiama(fields);
      diagnosticaTomTom += ` esteso:${r.status}`;
    }
    if (r.status === 400) {
      r = await chiama(minimi);
      diagnosticaTomTom += ` minimi:${r.status}`;
    }
    if (!r.ok) {
      // Il perché sta nel corpo (quota, prodotto non abilitato, chiave revocata): senza, un 403
      // resta un mistero e la sezione traffico è cieca sugli incidenti senza che nessuno lo sappia.
      diagnosticaTomTom += ` — ${(await r.text().catch(() => "")).slice(0, 200)}`;
      incidentiRifiutati = true;
      return [];
    }
    const inc: any[] = (await r.json()).incidents ?? [];
    return inc.map((e) => {
      const p = e.properties ?? {};
      const cat = Number(p.iconCategory);
      const c = e.geometry?.coordinates;
      const linea = Array.isArray(c?.[0]);
      const coord = linea ? c[0] : c;
      const punto: Punto = coord ? [coord[1], coord[0]] : [0, 0];
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
      // "critico" = incidente (1), strada chiusa (8), allagamento (11), veicolo in avaria (14).
      // NON il ritardo elevato (mag>=3): marcherebbe critico anche ingorghi/lavori/code → spam.
      // "lavori" = cantiere (9) o corsia chiusa (7): impatta il traffico ma la strada resta
      // percorribile (tipicamente con deviazione a un bivio/incrocio) — va distinto da "critico".
      return {
        punto,
        critico: cat === 1 || cat === 8 || cat === 11 || cat === 14,
        lavori: cat === 7 || cat === 9,
        testo: p.events?.[0]?.description ?? null,
        da: typeof p.from === "string" && p.from.trim() ? p.from.trim() : null,
        a: typeof p.to === "string" && p.to.trim() ? p.to.trim() : null,
        id: typeof p.id === "string" ? p.id : null,
        categoria: Number.isFinite(cat) ? cat : null,
        geometria: linea ? (c as number[][]).map((q) => [q[1], q[0]] as Punto) : null,
        inizio: typeof p.startTime === "string" ? p.startTime : null,
        fine: typeof p.endTime === "string" ? p.endTime : null,
        ritardo: num(p.delay),
        lunghezza: num(p.length) != null ? Math.round(p.length) : null,
        magnitudo: num(p.magnitudeOfDelay),
        strada: Array.isArray(p.roadNumbers) && p.roadNumbers.length ? p.roadNumbers.join(", ") : null,
      };
    });
  } catch { return []; }
}

async function tg(method: string, payload: unknown) {
  if (!TG_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
}

/** Località più vicina a delle coordinate (reverse-geocoding Nominatim, best-effort). Es. "Via X, Abbiategrasso". */
/**
 * Indirizzo del punto dell'evento (reverse-geocoding Nominatim, best-effort).
 *
 * Si interroga a `zoom=18`, il livello dell'INDIRIZZO: è quello che restituisce il civico quando
 * c'è, mentre lo zoom 16 usato prima si fermava di norma alla via e al quartiere. Su una strada
 * extraurbana il civico non esiste comunque, quindi il chiamante sa se ha in mano un indirizzo
 * vero (`preciso`) oppure un riferimento approssimativo, e può scriverlo in modo onesto:
 * «📍 Via Giulio Natta 226, Milano» contro «📍 vicino a Strada Provinciale 494, Abbiategrasso».
 * Si geocodifica una volta sola per evento (il risultato resta nel segmento finché il punto non
 * cambia), quindi la richiesta in più non pesa su Nominatim.
 */
interface Luogo { testo: string; preciso: boolean }

async function localitaVicina(lat: number, lng: number): Promise<Luogo | null> {
  const chiedi = async (zoom: number) => {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=${zoom}&addressdetails=1&lat=${lat}&lon=${lng}`,
      { headers: { "user-agent": "EsempiopoliCity/1.0 (traffico)", "accept-language": "it" } },
    );
    return r.ok ? await r.json() : null;
  };
  const componi = (d: any): Luogo | null => {
    const a = d?.address ?? {};
    const via = a.road || a.pedestrian || a.footway || null;
    const comune = a.village || a.town || a.city || a.municipality ||
      a.suburb || a.city_district || a.neighbourhood || a.county || null;
    if (via) {
      const civico = a.house_number ? ` ${a.house_number}` : "";
      return { testo: [`${via}${civico}`, comune].filter(Boolean).join(", "), preciso: Boolean(a.house_number) };
    }
    const grezzo = (d?.display_name ?? "").split(",").slice(0, 2).join(",").trim();
    return grezzo ? { testo: grezzo, preciso: false } : null;
  };
  try {
    const preciso = componi(await chiedi(18));
    if (preciso) return preciso;
    return componi(await chiedi(16)); // fuori dall'abitato lo zoom 18 può non trovare nulla
  } catch { return null; }
}

/** Fascia oraria corrente (ora di Roma): l'utente sceglie in quali ricevere gli avvisi. */
function fasciaCorrente(): string {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(new Date()),
  );
  if (h >= 7 && h < 10) return "7-10";
  if (h >= 10 && h < 14) return "10-14";
  if (h >= 14 && h < 17) return "14-17";
  if (h >= 17 && h < 20) return "17-20";
  return "notte";
}

// Quota giornaliera del piano TomTom. Il gratuito è 2.500 richieste/giorno; se il piano cambia
// basta impostare il secret TOMTOM_QUOTA_GIORNO senza toccare il codice.
const QUOTA_GIORNO = Number(Deno.env.get("TOMTOM_QUOTA_GIORNO") ?? 2500);
// Il piano gratuito TomTom dà un credito MENSILE per prodotto (verificato su docs.tomtom.com il
// 24/08/2026): 2.500 letture di «Traffic Incidents API Details» e 20.000 di «Traffic Flow Segment
// Data». Sono queste le soglie che contano, non quella giornaliera qui sopra.
const QUOTA_MESE_INCIDENTI = Number(Deno.env.get("TOMTOM_QUOTA_MESE_INCIDENTI") ?? 2500);
const QUOTA_MESE_FLOW = Number(Deno.env.get("TOMTOM_QUOTA_MESE_FLOW") ?? 20000);

// ── Quanto spesso si chiedono gli incidenti a TomTom ─────────────────────────────────────────
//
// Il piano gratuito di TomTom NON è più 2.500 richieste al giorno uguali per tutti: è un tot al
// MESE, diverso per ogni API, e «Traffic Incidents API Details» ne dà **2.500 al mese**. A una
// lettura ogni 5 minuti (288 al giorno) quel credito finisce in otto giorni e mezzo: ecco perché
// dal 9-10 di ogni mese la chiamata tornava 403 «InsufficientFunds» e la sezione smetteva di
// vedere gli incidenti fino al primo del mese dopo, senza che nessuno se ne accorgesse.
//
// Da qui la cadenza adattiva: fitta quando la strada conta davvero, larga
// quando conta poco. Nei giorni feriali 10 minuti nelle punte del pendolarismo (7-10 e 16-20),
// 30 minuti nel resto della giornata; nel weekend 30 minuti sempre.
//   feriale = 7h × 6 + 17h × 2 = 76 letture · weekend = 48 letture
//   mese tipo = 21 × 76 + 10 × 48 ≈ 2.076 letture, sotto le 2.500 con margine.
// Il flusso ha un credito suo (20.000/mese) e la sua cadenza: vedi moltiplicatoreFlow().
const CHIAVE_INCIDENTI = "traffico_incidenti"; // ultima lettura + incidenti sul percorso

/**
 * Il FLUSSO ha un credito suo di 20.000 letture al mese, ma ad agosto 2026 ne consumava ~29.000: dal
 * 19-20 del mese `flow()` tornava null e code e rallentamenti sulle tratte restavano fermi fino al 1°.
 * Cadenza per fascia oraria, moltiplicando `flow_ogni_min` di ogni tratta:
 *   notte 00-06 → nessuna lettura (resta l'ultima; le chiusure arrivano comunque dagli incidenti)
 *   feriali 7-10 e 16-20 → ×1 (Milano/Pavia 30 min, altre 60)
 *   resto del giorno e weekend → ×2 (Milano/Pavia 60 min, altre 120)
 * Stima sui consumi reali: ~550 letture nei feriali, ~400 nel weekend, ~15.000 al mese.
 */
function moltiplicatoreFlow(): number | null {
  const adesso = new Date();
  const ora = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(adesso),
  );
  if (ora < 6) return null;
  const giorno = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", weekday: "short" }).format(adesso);
  const weekend = giorno === "Sat" || giorno === "Sun";
  const punta = (ora >= 7 && ora < 10) || (ora >= 16 && ora < 20);
  return !weekend && punta ? 1 : 2;
}

function minutiTraLetture(): number {
  const adesso = new Date();
  const ora = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(adesso),
  );
  const giorno = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", weekday: "short" }).format(adesso);
  const weekend = giorno === "Sat" || giorno === "Sun";
  const punta = (ora >= 7 && ora < 10) || (ora >= 16 && ora < 20);
  return !weekend && punta ? 10 : 30;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Riepilogo serale del consumo TomTom (?quota=1, cron delle 21). Non tocca il traffico:
  // legge solo il contatore e scrive su Telegram.
  if (new URL(req.url).searchParams.get("quota") === "1") {
    const { data: righe, error } = await supa.from("traffico_consumo")
      .select("giorno,giri,chiamate_flow,chiamate_incidenti")
      .order("giorno", { ascending: false }).limit(40); // serve tutto il mese, non una settimana
    if (error) {
      await tg("sendMessage", { chat_id: TG_CHAT, text: `🚦 Quota TomTom\n⚠️ contatore non leggibile: ${error.message}` });
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    const oggi = righe?.[0];
    if (!oggi) {
      await tg("sendMessage", { chat_id: TG_CHAT, text: "🚦 Quota TomTom\nNessun dato per oggi (il traffico non ha girato?)." });
      return Response.json({ ok: true, vuoto: true });
    }
    // Il credito TomTom è MENSILE e diverso per prodotto: 2.500 letture di incidenti e 20.000 di
    // flusso. Il conto per giornata non diceva nulla di utile — a 288 incidenti al giorno il mese
    // finiva il 9 e il guardiano continuava a segnare verde.
    const meseCorrente = String(oggi.giorno).slice(0, 7);
    const delMese = (righe ?? []).filter((r) => String(r.giorno).startsWith(meseCorrente));
    const incMese = delMese.reduce((n, r) => n + r.chiamate_incidenti, 0);
    const flowMese = delMese.reduce((n, r) => n + r.chiamate_flow, 0);
    const percInc = Math.round((incMese / QUOTA_MESE_INCIDENTI) * 100);
    const percFlow = Math.round((flowMese / QUOTA_MESE_FLOW) * 100);
    const semaforo = (p: number) => (p >= 90 ? "🔴" : p >= 70 ? "🟠" : "🟢");
    // Proiezione a fine mese sul ritmo tenuto finora.
    const giorniPassati = Number(String(oggi.giorno).slice(8));
    const giorniMese = new Date(Date.UTC(Number(meseCorrente.slice(0, 4)), Number(meseCorrente.slice(5, 7)), 0)).getUTCDate();
    const stimaInc = Math.round((incMese / giorniPassati) * giorniMese);
    const testo = `${semaforo(Math.max(percInc, percFlow))} Consumo TomTom — ${meseCorrente}\n\n`
      + `${semaforo(percInc)} incidenti: ${incMese} su ${QUOTA_MESE_INCIDENTI} (${percInc}%)\n`
      + `   proiezione a fine mese: ~${stimaInc}${stimaInc > QUOTA_MESE_INCIDENTI ? " ⚠️ oltre" : ""}\n`
      + `${semaforo(percFlow)} flusso: ${flowMese} su ${QUOTA_MESE_FLOW} (${percFlow}%)\n\n`
      + `Oggi: ${oggi.chiamate_incidenti} incidenti, ${oggi.chiamate_flow} flusso, ${oggi.giri} giri.\n`
      + (percInc >= 90
        ? "\n⚠️ A credito esaurito TomTom risponde 403 «InsufficientFunds» e non vediamo più gli incidenti fino al 1° del mese."
        : "");
    await tg("sendMessage", { chat_id: TG_CHAT, text: testo, disable_web_page_preview: true });
    return Response.json({ ok: true, mese: meseCorrente, incMese, flowMese, percInc, percFlow, stimaInc });
  }

  // Le colonne delle cadenze arrivano con la migration 0067: finché non è stata eseguita si
  // ripiega sul set base (stesso accorgimento di `getTraffico` lato app), così la funzione
  // continua a girare invece di fermarsi con un errore di colonna mancante.
  const COLS = "id,nome,segmenti,livello,incidente,stato_segmenti";
  let { data: raw, error: eSel } = await supa.from("traffico")
    .select(`${COLS},flow_ogni_min,flow_agg_at,evento_dal`);
  if (eSel) ({ data: raw } = await supa.from("traffico").select(COLS));
  const tratte = (raw ?? []) as Tratta[];
  if (!tratte.length) return Response.json({ ok: true, tratte: 0 });

  const allPts = tratte.flatMap((t) => (t.segmenti ?? []).flatMap((s) => s.punti));
  const lats = allPts.map((p) => p[0]), lngs = allPts.map((p) => p[1]);
  const m = 0.02;
  // Il riquadro contiene sempre tutto il comune: serve al traffico in città (citta.ts).
  const bbox = `${Math.min(...lngs, BBOX_COMUNE[0]) - m},${Math.min(...lats, BBOX_COMUNE[1]) - m},` +
    `${Math.max(...lngs, BBOX_COMUNE[2]) + m},${Math.max(...lats, BBOX_COMUNE[3]) + m}`;
  // `?bbox=` serve a guardare gli incidenti di UN'ALTRA zona (è così che il 24/08 si è scoperto
  // che TomTom rifiutava le chiamate: nel riquadro di Esempiopoli non c'era nulla e lo zero sembrava
  // normale). Vale SOLO insieme a `?incidenti=1`, che è di sola lettura: se agisse anche sul giro
  // normale, un riquadro sbagliato assegnerebbe incidenti altrui alle nostre tratte e farebbe
  // partire notifiche vere. Un interruttore di collaudo non deve poter raggiungere i cittadini.
  const param = new URL(req.url).searchParams;
  const soloDiagnostica = param.get("incidenti") === "1";

  // Cadenza adattiva: se la lettura precedente è ancora "giovane" si riusa, senza chiamare TomTom.
  // Riusare è obbligatorio, non un'ottimizzazione: trattare un giro saltato come «nessun incidente»
  // farebbe sparire e ricomparire l'evento a ogni ciclo, con una raffica di avvisi doppi.
  // La diagnostica legge sempre dal vivo: serve proprio a vedere cosa risponde TomTom adesso.
  const { data: memInc } = await supa.from("impostazioni")
    .select("valore").eq("chiave", CHIAVE_INCIDENTI).maybeSingle();
  // `at` = ultimo TENTATIVO (decide la cadenza), `okAt` = ultima lettura RIUSCITA (decide se la
  // lista è ancora spendibile). Tenerli distinti serve a non ribussare ogni 5 minuti quando TomTom
  // rifiuta, e insieme a non far sopravvivere per sempre una lista vecchia a furia di tentativi.
  const cache = (memInc?.valore ?? null) as { at?: string; okAt?: string; lista?: Incidente[] } | null;
  const trascosiOk = cache?.okAt ? Date.now() - Date.parse(cache.okAt) : Infinity;
  const trascorsi = cache?.at ? Date.now() - Date.parse(cache.at) : Infinity;
  const ogniMin = minutiTraLetture();
  // Un minuto di tolleranza: il cron gira ogni 5 minuti e senza margine si salterebbe un giro.
  const scadutaLettura = trascorsi >= ogniMin * 60_000 - 60_000;
  const leggoIncidenti = soloDiagnostica || scadutaLettura;
  // Oltre le due ore la lettura vecchia non si riusa più: se TomTom è irraggiungibile da un
  // pezzo, meglio dire che non vediamo incidenti che tenere in piedi un evento finito da un'ora.
  const cacheAncoraBuona = trascosiOk < 120 * 60_000;

  const incidenti = leggoIncidenti
    ? await tuttiIncidenti((soloDiagnostica && param.get("bbox")) || bbox)
    : (cacheAncoraBuona ? (cache?.lista ?? []) : []);

  // Si conserva solo ciò che finisce comunque in app: gli incidenti che cadono su una delle nostre
  // strade. Il resto del riquadro (tutta la viabilità attorno) non ci serve e non va tenuto.
  // Il tentativo si segna SEMPRE, anche quando TomTom rifiuta: altrimenti la cadenza non parte mai
  // e si continua a bussare a vuoto ogni cinque minuti.
  if (leggoIncidenti && !soloDiagnostica) {
    const ora = new Date().toISOString();
    const utili = incidentiRifiutati
      ? (cache?.lista ?? [])
      : incidenti.filter((inc) =>
          tratte.some((t) => (t.segmenti ?? []).some((s) => suQuestoSegmento(s, inc.punto))));
    await supa.from("impostazioni").upsert({
      chiave: CHIAVE_INCIDENTI,
      valore: { at: ora, okAt: incidentiRifiutati ? (cache?.okAt ?? null) : ora, lista: utili },
    });
  }

  // Traffico in città: solo con una lettura VERA e riuscita. Con la lista riusata dalla cache o
  // con TomTom che rifiuta si lascia tutto com'è, altrimenti gli eventi in corso risulterebbero
  // conclusi e poi ricomparirebbero, con avvisi Telegram doppi.
  let citta: Awaited<ReturnType<typeof aggiornaCitta>> | null = null;
  if (leggoIncidenti && !soloDiagnostica && !incidentiRifiutati) {
    try {
      citta = await aggiornaCitta(supa, incidenti, { localita: localitaVicina, tg, chat: TG_CHAT });
    } catch (e) {
      console.error("traffico in città:", e);
    }
  }

  // TomTom ha detto di no (credito esaurito, prodotto non abilitato, chiave revocata): da questo
  // momento la sezione NON vede più incidenti — resta solo la chiusura strada dedotta dal flusso,
  // e nessuno se ne accorgerebbe, perché il contatore di consumo conta i tentativi, non gli esiti.
  // È successo davvero: il 24/08/2026 la chiamata incidenti tornava 403 «InsufficientFunds».
  // Si avvisa una volta al giorno, non a ogni giro (il cron gira ogni 5 minuti).
  if (incidentiRifiutati && TG_CHAT) {
    const oggi = new Date().toISOString().slice(0, 10);
    const { data: mem } = await supa.from("impostazioni")
      .select("valore").eq("chiave", "traffico_tomtom_rifiuto").maybeSingle();
    if ((mem?.valore as string | undefined) !== oggi) {
      await supa.from("impostazioni").upsert({ chiave: "traffico_tomtom_rifiuto", valore: oggi });
      await tg("sendMessage", {
        chat_id: TG_CHAT,
        text: "🚦⛔️ TomTom rifiuta la lettura degli incidenti.\n\n"
          + `${diagnosticaTomTom}\n\n`
          + "Finché dura, il traffico vede solo i rallentamenti e le chiusure dedotte dal flusso: "
          + "niente incidenti, quindi niente avvisi né post su Facebook per quelli.",
        disable_web_page_preview: true,
      });
    }
  }

  // Diagnostica (?incidenti=1): elenca gli incidenti grezzi del bbox con la distanza dal punto
  // campione più vicino, per capire quali vengono attribuiti a una tratta e con che margine.
  // Non tocca il database e non manda notifiche. Temporanea, per tarare la soglia.
  if (soloDiagnostica) {
    const elenco = incidenti.map((inc) => {
      let dPunto = Infinity, dStrada = Infinity, seg = "", segStrada = "";
      for (const t of tratte) {
        for (const s of t.segmenti ?? []) {
          for (const p of s.punti) {
            const d = distKm(p, inc.punto);
            if (d < dPunto) { dPunto = d; seg = `${t.id} · ${s.nome}`; }
          }
          for (const p of s.percorso ?? []) {
            const d = distKm(p, inc.punto);
            if (d < dStrada) { dStrada = d; segStrada = `${t.id} · ${s.nome}`; }
          }
        }
      }
      return {
        testo: inc.testo, critico: inc.critico, lavori: inc.lavori,
        da: inc.da, a: inc.a,
        lat: inc.punto[0], lng: inc.punto[1],
        metriDalPunto: Math.round(dPunto * 1000), segmento: seg,
        metriDallaStrada: Number.isFinite(dStrada) ? Math.round(dStrada * 1000) : null,
        segmentoStrada: segStrada || null,
        prima: dPunto <= 0.8,                        // vecchio criterio
        adesso: Number.isFinite(dStrada) && dStrada <= RAGGIO_PERCORSO, // nuovo
      };
    }).sort((a, b) => a.metriDalPunto - b.metriDalPunto);
    const cambiati = elenco.filter((e) => e.prima !== e.adesso);
    return Response.json({
      ok: true, tomtom: diagnosticaTomTom, totale: elenco.length,
      attribuitiPrima: elenco.filter((e) => e.prima).length,
      attribuitiAdesso: elenco.filter((e) => e.adesso).length,
      cambiati, incidenti: elenco.slice(0, 30),
    });
  }

  // memoizza il flow per punto: andata e ritorno condividono gli stessi punti (stessa strada),
  // così non raddoppiamo le chiamate TomTom.
  const cacheFlow = new Map<string, { ratio: number; chiusa: boolean } | null>();
  const flowCached = async (p: Punto) => {
    const k = `${p[0]},${p[1]}`;
    if (!cacheFlow.has(k)) cacheFlow.set(k, await flow(p));
    return cacheFlow.get(k) ?? null;
  };

  let push = 0;
  let flowRinfrescati = 0;
  const moltiplicatore = moltiplicatoreFlow();
  for (const t of tratte) {
    const stati: StatoSeg[] = [];
    let incidenteTratta = false;

    // Il flusso si rinfresca solo se la tratta è "scaduta" (migration 0067): è la voce cara in
    // termini di chiamate TomTom. Gli incidenti, che sono quelli che generano le notifiche, si
    // rileggono invece a ogni giro perché costano una richiesta sola per tutti.
    // Senza la migration 0067 `flow_ogni_min` è undefined: si rinfresca sempre, come prima.
    // In più la cadenza per fascia oraria (moltiplicatoreFlow): di notte il flusso non si legge.
    const ogniMin = t.flow_ogni_min;
    const scaduto = moltiplicatore !== null && (ogniMin == null
      || !t.flow_agg_at
      || (Date.now() - Date.parse(t.flow_agg_at)) >= ogniMin * moltiplicatore * 60_000);
    const precedenti = new Map((t.stato_segmenti ?? []).map((s) => [s.nome, s]));
    if (scaduto) flowRinfrescati++;

    for (const seg of t.segmenti ?? []) {
      let letturaFlow: LetturaFlow | null = null;
      if (scaduto) {
        const ratios: number[] = [];
        let chiusa = false;
        let puntoChiuso: Punto | undefined;
        for (const p of seg.punti) {
          const f = await flowCached(p);
          if (!f) continue;
          ratios.push(f.ratio);
          if (f.chiusa && !chiusa) { chiusa = true; puntoChiuso = p; } // 1° punto chiuso
        }
        if (ratios.length) {
          letturaFlow = {
            media: ratios.reduce((a, b) => a + b, 0) / ratios.length,
            minimo: Math.min(...ratios),
            chiusa,
            ...(puntoChiuso ? { punto: puntoChiuso } : {}),
          };
        }
      } else {
        letturaFlow = precedenti.get(seg.nome)?.flow ?? null; // riuso l'ultima lettura valida
      }
      const chiusaFlow = letturaFlow?.chiusa ?? false;
      const puntoChiuso: Punto | null = letturaFlow?.punto ?? null;

      const vicini = incidenti.filter((inc) => suQuestoSegmento(seg, inc.punto));
      const incCritico = vicini.find((v) => v.critico);
      const incLavori = vicini.find((v) => v.lavori);
      const testoInc = normalizzaDesc(incCritico?.testo ?? vicini.find((v) => v.testo)?.testo ?? null);
      const testoLavori = normalizzaDesc(incLavori?.testo ?? null);

      let liv = 0, desc = "Scorrevole", evento = false;
      let evPunto: Punto | null = null; // posizione precisa dell'evento (per il link mappa)
      let evTra: string | null = null;  // il tratto come lo descrive TomTom ("tra la X e la Y")
      if (!letturaFlow) { liv = -1; desc = "n/d"; }
      else {
        const { media, minimo } = letturaFlow;
        if (chiusaFlow && !incCritico && incLavori) {
          // TomTom segnala il punto come "chiuso", ma nelle vicinanze c'è un cantiere/corsia
          // chiusa (non un incidente vero): tipicamente un bivio con un ramo interessato dai
          // lavori, il resto resta percorribile con deviazione → non allarmare come "Chiuso".
          liv = 1; desc = testoLavori || "Lavori in corso (percorribile con deviazione)";
        }
        else if (chiusaFlow) { liv = 2; desc = "Chiuso"; evento = true; evPunto = puntoChiuso; }
        else if (media < 0.55) { liv = 2; desc = "Traffico intenso"; }
        else if (media < 0.8 || minimo < 0.45) { liv = 1; desc = "Medio"; }
      }
      if (incCritico) {
        liv = Math.max(liv, 2); desc = testoInc || "Incidente"; incidenteTratta = true; evento = true;
        // l'incidente porta la posizione PRECISA da TomTom → preferiscila al punto di chiusura
        if (incCritico.punto[0] !== 0 || incCritico.punto[1] !== 0) evPunto = incCritico.punto;
        // …e spesso anche il tratto interessato, che è il modo più esatto di dire dov'è.
        if (incCritico.da && incCritico.a) evTra = `tra ${incCritico.da} e ${incCritico.a}`;
        else if (incCritico.da) evTra = `altezza ${incCritico.da}`;
      }
      else if (testoInc && liv < 1) { liv = 1; desc = testoInc; }
      stati.push({
        nome: seg.nome, livello: liv, descrizione: desc, evento,
        ...(evPunto ? { lat: evPunto[0], lng: evPunto[1] } : {}),
        ...(evTra ? { tra: evTra } : {}),
        ...(letturaFlow ? { flow: letturaFlow } : {}),  // da riusare nei giri senza rinfresco
      });
    }

    const validi = stati.map((s) => s.livello).filter((l) => l >= 0);
    const overall = validi.length ? Math.max(...validi) : -1;
    const peggiore = stati.find((s) => s.livello === overall && overall > 0);
    const descOverall = overall < 0 ? "Dato non disponibile"
      : overall === 0 ? "Scorrevole"
      : peggiore ? `${peggiore.descrizione} (${peggiore.nome})` : "Medio";

    // Evento critico = incidente o strada chiusa (≠ semplice traffico intenso).
    const segEventi = stati.filter((s) => s.evento);
    const eventoCritico = segEventi.length > 0;
    const eventoNuovo = eventoCritico && !t.incidente; // appena comparso (no spam ad ogni giro)

    // Nome del luogo per i segmenti con evento, salvato in `stato_segmenti` così l'app lo mostra
    // anche a chi NON ha le notifiche attive. Si ri-geocodifica solo se il punto è cambiato: un
    // evento può durare ore e il cron gira ogni 5 minuti, Nominatim non va martellato.
    for (const s of stati) {
      if (!s.evento || s.lat == null || s.lng == null) continue;
      const prec = precedenti.get(s.nome);
      const stessoPunto = prec?.lat === s.lat && prec?.lng === s.lng && prec?.luogo !== undefined;
      if (stessoPunto) {
        s.luogo = prec!.luogo;
        s.preciso = prec!.preciso;
      } else {
        const l = await localitaVicina(s.lat, s.lng);
        s.luogo = l?.testo ?? null;
        s.preciso = l?.preciso ?? false;
      }
    }

    // Da quando è in corso l'evento attuale (migration 0069): resta fermo finché l'evento dura,
    // così si distingue "chi non è ancora stato avvisato di QUESTO evento" da chi lo è già stato.
    const evendoDalPrec = t.evento_dal ?? null;
    const eventoDal = eventoCritico ? (evendoDalPrec ?? new Date().toISOString()) : null;

    await supa.from("traffico").update({
      livello: overall, descrizione: descOverall, incidente: eventoCritico,
      stato_segmenti: stati, updated_at: new Date().toISOString(),
      ...(scaduto ? { flow_agg_at: new Date().toISOString() } : {}),
      ...(eventoDal !== evendoDalPrec ? { evento_dal: eventoDal } : {}),
    }).eq("id", t.id);

    // Notifiche SOLO per eventi critici (strada chiusa / incidente): il semplice traffico intenso
    // resta visibile sulla tratta in app (barra e livello) ma non genera avvisi.
    //
    // Si ragiona per ISCRITTO, non per istante (migration 0069): finché l'evento è in corso si
    // avvisa chi è in fascia ADESSO e non è ancora stato avvisato di QUESTO evento. Così chi alle
    // 5:30 era fuori fascia lo riceve quando la sua fascia si apre, invece di non saperlo mai.
    const fascia = fasciaCorrente();
    const inFascia = (f: string[] | null | undefined) => !f || !f.length || f.includes(fascia);

    let daAvvisare: { endpoint: string; p256dh: string; auth: string }[] = [];
    let tracciaAvvisi = true; // false finché la 0069 non è stata eseguita
    if (eventoCritico && eventoDal) {
      const SUB_COLS = "endpoint,p256dh,auth,fasce";
      let { data: subs, error: eSub } = await supa.from("traffico_iscrizioni")
        .select(`${SUB_COLS},avvisato_at`).eq("tratta", t.id);
      if (eSub) {
        // Senza la 0069 si ricade sul comportamento precedente: avviso solo alla comparsa
        // dell'evento, a chi è in fascia in quel momento. Meglio del silenzio totale.
        tracciaAvvisi = false;
        ({ data: subs } = await supa.from("traffico_iscrizioni").select(SUB_COLS).eq("tratta", t.id));
        if (!eventoNuovo) subs = [];
      }
      daAvvisare = (subs ?? []).filter((s) => {
        const r = s as { fasce?: string[] | null; avvisato_at?: string | null };
        if (!inFascia(r.fasce)) return false;
        if (!tracciaAvvisi) return true;
        // già avvisato DOPO l'inizio di questo evento → non ripetere
        return !r.avvisato_at || Date.parse(r.avvisato_at) < Date.parse(eventoDal);
      }) as typeof daAvvisare;
    }

    if (daAvvisare.length) {
      const ev = segEventi[0]; // incidente/chiusura, se presente
      // Nella push c'è una riga sola: si mette l'indirizzo (o il tratto, se TomTom lo dà), non
      // entrambi — il dettaglio completo è nell'app e nell'avviso Telegram.
      const dove = ev?.luogo || ev?.tra || ev?.nome || "";
      // Se l'evento è cominciato da un po' (tipico di chi viene avvisato all'apertura della sua
      // fascia) lo si dice, così è chiaro che è una situazione in corso e non appena accaduta.
      const daMin = Math.round((Date.now() - Date.parse(eventoDal!)) / 60_000);
      const dalle = daMin >= 20
        ? ` (dalle ${new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(new Date(eventoDal!))})`
        : "";
      const body = ev ? `⚠️ ${ev.descrizione}${dove ? ` · ${dove}` : ""}${dalle}` : descOverall;
      const url = ev && ev.lat != null && ev.lng != null
        ? `https://www.google.com/maps?q=${ev.lat.toFixed(5)},${ev.lng.toFixed(5)}`
        : "/app/traffico";
      const payload = JSON.stringify({ title: `🚦 ${t.nome}`, body, url });
      const avvisati: string[] = [];
      for (const s of daAvvisare) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
          push++;
          avvisati.push(s.endpoint);
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) {
            await supa.from("traffico_iscrizioni").delete().eq("endpoint", s.endpoint).eq("tratta", t.id);
          }
        }
      }
      // Segna avvisati solo quelli a cui la push è partita davvero: se fallisce, riproveremo.
      if (tracciaAvvisi && avvisati.length) {
        await supa.from("traffico_iscrizioni")
          .update({ avvisato_at: new Date().toISOString() })
          .eq("tratta", t.id).in("endpoint", avvisati);
      }
    }

    // Incidente / strada chiusa appena rilevato → notifica Telegram all'admin con la posizione
    // PRECISA da TomTom (link Google Maps al punto esatto) + bottone per pubblicare su Facebook.
    if (eventoNuovo && TG_CHAT) {
      const righe = segEventi.map((s) => {
        const pos = (s.lat != null && s.lng != null)
          ? `\n🗺️ https://www.google.com/maps?q=${s.lat.toFixed(5)},${s.lng.toFixed(5)}`
          : "";
        return `⚠️ ${s.descrizione} (${s.nome})${rigaDove(s)}${rigaTratto(s)}${pos}`;
      }).join("\n");
      await tg("sendMessage", {
        chat_id: TG_CHAT,
        text: `🚦 ${t.nome}\nEvento sulla viabilità:\n${righe}\n\nVuoi pubblicare un avviso su Facebook?`,
        reply_markup: { inline_keyboard: [[{ text: "📘 Posta su Facebook", callback_data: `fbtraffico:${t.id}` }]] },
        disable_web_page_preview: true,
      });
    }
  }

  // Registra il consumo TomTom di questo giro (migration 0068). Best-effort: se la tabella non
  // c'è ancora, o la scrittura fallisce, il traffico non deve fermarsi per un contatore.
  // Si conta la chiamata agli incidenti solo se è stata fatta davvero: ora che la cadenza è
  // adattiva, contare un giro come una richiesta falserebbe il consumo di quattro volte.
  try {
    await supa.rpc("traffico_conta", { p_flow: cacheFlow.size, p_incidenti: leggoIncidenti ? 1 : 0 });
  } catch { /* contatore non disponibile */ }

  return Response.json({
    ok: true, tratte: tratte.length, incidenti: incidenti.length, push,
    flowRinfrescati, chiamateFlow: cacheFlow.size,   // per tenere d'occhio la quota TomTom
    incidentiLetti: leggoIncidenti, prossimaLetturaOgniMin: ogniMin,
    tomtom: leggoIncidenti ? diagnosticaTomTom : null, citta,
  });
});
