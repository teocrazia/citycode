// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — GTFS Realtime di Trenord (via API E015): ritardi e soppressioni alle stazioni chiave.
//
// Per un tabellone multi-stazione serve il ritardo ALLA stazione scelta, non solo in città: quindi
// registriamo il ritardo per ogni (corsa × stazione chiave). Le corse e le loro fermate chiave sono
// già in `treni_fermate`, caricate da `treni-static`.
//
// ⚠️ Due cose imparate dal feed vero:
//  1. Si può chiedere in JSON (`Accept: application/json`): niente protobuf da decodificare in Deno.
//  2. Trenord pubblica il ritardo in MINUTI, non in secondi (standard GTFS). Lo esponiamo così com'è.
// ⚠️ La policy vieta la storicizzazione: la tabella è una fotografia dell'ultimo feed.
//
// Notifiche push (facoltative): un'iscrizione per device (`treni_iscrizioni`) con stazione +
// direzione + fasce orarie tra 6-9/9-17/17-22, SOLO giorni feriali. Per evitare spam, avvisiamo
// solo sulle corse che DIVENTANO critiche (ritardo >15 min o soppresse) rispetto al giro precedente,
// non a ogni minuto in cui restano tali (stesso pattern della EF `traffico`).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TRENORD_CLIENT_ID/KID/PRIVATE_KEY,
//          VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (opzionale).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { fetchTrenord, trenordConfigured, GTFS_REALTIME, STAZIONI_CHIAVE } from "../_shared/trenord.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC");
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@esempiopoli.city";
const CHIAVE = new Set(STAZIONI_CHIAVE.map((s) => s.id));

// Avvisi al gestore sul bot dedicato al traffico (TRAFFICO_BOT_TOKEN): stesso canale degli eventi
// sulla viabilità, con lo stesso tasto "Posta su Facebook".
const TG_TOKEN = Deno.env.get("TRAFFICO_BOT_TOKEN") ?? Deno.env.get("TELEGRAM_BOT_TOKEN");
const TG_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

/**
 * Da dove si guardano i treni per decidere se avvisare. Sono i due flussi che interessano davvero
 * un pendolare della tua città: l'andata verso il capoluogo vista dalla stazione cittadina, e il
 * ritorno verso casa visto dalla prima stazione utile in uscita dal capoluogo sul tuo corridoio.
 * Senza questo filtro la stessa corsa in ritardo genererebbe un avviso per ognuna delle
 * stazioni monitorate, e la chat diventerebbe inservibile.
 */
const PUNTI_AVVISO: { stop: string; versoMilano: boolean }[] = [
  { stop: "S00000", versoMilano: true },   // ⬅️ stazione della TUA città → capoluogo (id GTFS in STAZIONI_CHIAVE, _shared/trenord.ts)
  { stop: "S00001", versoMilano: false },  // ⬅️ prima stazione in uscita dal capoluogo verso la TUA città
];

/** Oltre questo numero di avvisi in un solo giro si manda un riepilogo unico invece di N messaggi. */
const MAX_AVVISI = 5;

/** Soppressioni nuove nello stesso minuto oltre le quali si parla di possibile interruzione di linea. */
const SOGLIA_INTERRUZIONE = 3;

async function tg(method: string, payload: unknown) {
  if (!TG_TOKEN) return;
  try {
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch { /* l'avviso non deve mai far fallire l'aggiornamento del tabellone */ }
}

/** "24:23:00" → "00:23": il GTFS prosegue oltre le 24 dopo mezzanotte, per l'utente no. */
function oraBreve(hhmmss: string | null | undefined): string {
  if (!hhmmss) return "";
  const [h, m] = hhmmss.split(":");
  return `${String(Number(h) % 24).padStart(2, "0")}:${m}`;
}

/** Fasce orarie per le notifiche treni (ora di Roma). null = fuori fascia (niente notifiche). */
function fasciaCorrente(): "6-9" | "9-17" | "17-22" | null {
  const now = new Date();
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(now),
  );
  if (h >= 6 && h < 9) return "6-9";
  if (h >= 9 && h < 17) return "9-17";
  if (h >= 17 && h < 22) return "17-22";
  return null;
}
/** Lun-Ven a Roma (le notifiche treni sono solo nei giorni feriali). */
function giornoFeriale(): boolean {
  const dow = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", weekday: "short" }).format(new Date());
  return !["Sat", "Sun"].includes(dow);
}

interface StopTimeUpdate {
  stopId?: string;
  scheduleRelationship?: string;
  arrival?: { delay?: number };
  departure?: { delay?: number };
}
interface Entity {
  id: string;
  tripUpdate?: {
    trip?: { tripId?: string; scheduleRelationship?: string };
    delay?: number;
    stopTimeUpdate?: StopTimeUpdate[];
  };
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  if (!trenordConfigured()) {
    return Response.json({ ok: false, error: "Secret TRENORD_* mancanti." }, { status: 500 });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC ?? "", VAPID_PRIVATE ?? "");
  const pushOk = Boolean(VAPID_PUBLIC && VAPID_PRIVATE);

  try {
    // Quali (corsa, stazione chiave) ci interessano.
    // stop_name/partenza servono a raccontare l'avviso ("treno delle 7:42 da Esempiopoli").
    const { data: fermate, error: eF } = await supa
      .from("treni_fermate")
      .select("trip_id,stop_id,stop_name,partenza,arrivo");
    if (eF) throw eF;
    if (!fermate?.length) {
      return Response.json({ ok: false, error: "treni_fermate vuota: lancia prima treni-static." }, { status: 409 });
    }
    const attese = new Set(fermate.map((f) => `${f.trip_id}|${f.stop_id}`));
    const tripNostri = new Set(fermate.map((f) => f.trip_id as string));

    // Stato PRIMA di sovrascrivere (per capire quali corse DIVENTANO critiche) + dati corsa (per
    // direzione/numero nel testo della notifica) + iscrizioni push attive.
    const [{ data: prima }, { data: corse }, { data: iscrizioni }] = await Promise.all([
      supa.from("treni_realtime").select("trip_id,stop_id,ritardo_min,soppresso"),
      supa.from("treni_corse").select("trip_id,numero,destinazione,verso_milano"),
      pushOk ? supa.from("treni_iscrizioni").select("*") : Promise.resolve({ data: [] as unknown[] }),
    ]);
    const primaMap = new Map(
      (prima ?? []).map((r) => [`${r.trip_id}|${r.stop_id}`, { ritardo_min: r.ritardo_min as number | null, soppresso: r.soppresso as boolean }]),
    );
    const corseMap = new Map(
      (corse ?? []).map((c) => [c.trip_id as string, c as { numero: string; destinazione: string; verso_milano: boolean }]),
    );

    const r = await fetchTrenord(GTFS_REALTIME, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`GTFS realtime: HTTP ${r.status}`);
    const feed = (await r.json()) as { header?: { timestamp?: string }; entity?: Entity[] };

    // Diagnostica (?feed=1): per ogni nostra corsa presente nel feed mostra se c'è il ritardo di
    // corsa e per quali fermate arriva l'aggiornamento. Serve a capire perché un treno già passato
    // dalla stazione scelta perde lo stato. Non scrive nulla e non manda notifiche.
    if (new URL(req.url).searchParams.get("feed") === "1") {
      const nostre = (feed.entity ?? []).filter((e) => e.tripUpdate?.trip?.tripId && tripNostri.has(e.tripUpdate.trip.tripId));
      return Response.json({
        ok: true, entitaTotali: feed.entity?.length ?? 0, nostre: nostre.length,
        corse: nostre.map((e) => {
          const tu = e.tripUpdate!;
          return {
            trip: tu.trip?.tripId,
            tripDelay: tu.delay ?? null,
            rel: tu.trip?.scheduleRelationship ?? null,
            fermateAggiornate: (tu.stopTimeUpdate ?? []).length,
            nostreFermate: (tu.stopTimeUpdate ?? [])
              .filter((u) => u.stopId && CHIAVE.has(u.stopId))
              .map((u) => ({ stop: u.stopId, delay: u.departure?.delay ?? u.arrival?.delay ?? null })),
          };
        }),
      });
    }

    // trip_id → { ritardo di corsa, soppressione, ritardo per singola stopId }
    const perTrip = new Map<string, { tripDelay: number | null; canc: boolean; perStop: Map<string, { delay: number | null; skip: boolean }> }>();
    for (const e of feed.entity ?? []) {
      const tu = e.tripUpdate;
      const tripId = tu?.trip?.tripId;
      if (!tu || !tripId || !tripNostri.has(tripId)) continue;

      const rec = perTrip.get(tripId) ?? { tripDelay: null, canc: false, perStop: new Map() };
      if (tu.trip?.scheduleRelationship === "CANCELED") rec.canc = true;
      if (tu.delay != null) rec.tripDelay = tu.delay;
      for (const u of tu.stopTimeUpdate ?? []) {
        // Il ritardo della PRIMA fermata ancora annunciata è il ritardo attuale del treno: il feed
        // elenca solo le fermate future, quindi la prima è quella verso cui sta viaggiando.
        // Si prende da qualunque fermata, anche non chiave, perché per un treno a fine corsa le
        // nostre stazioni possono essere tutte già superate.
        const d = u.departure?.delay ?? u.arrival?.delay ?? null;
        if (rec.tripDelay == null && d != null) rec.tripDelay = d;
        if (!u.stopId || !CHIAVE.has(u.stopId)) continue;
        const skip = u.scheduleRelationship === "SKIPPED";
        rec.perStop.set(u.stopId, { delay: d, skip });
      }
      perTrip.set(tripId, rec);
    }

    // Una riga per ogni (corsa, stazione chiave) che ha un dato realtime.
    const righe: Record<string, unknown>[] = [];
    for (const f of fermate) {
      const rec = perTrip.get(f.trip_id as string);
      if (!rec) continue;
      const st = rec.perStop.get(f.stop_id as string);
      // Ritardo alla stazione se il feed la annuncia ancora; altrimenti quello attuale della corsa.
      // Serve per i treni GIÀ PASSATI da questa stazione: il feed smette di elencarla e senza
      // ripiego il tabellone tornava a "atteso" per un treno che stava viaggiando regolarmente
      // (segnalato il 26/07/2026: il 10082 delle 21:45 risultava "atteso" alle 22:02, mentre
      // ViaggiaTreno lo dava ad Albairate con 1 minuto di ritardo).
      const ritardo = st?.delay ?? rec.tripDelay ?? null;
      const soppresso = rec.canc || (st?.skip ?? false);
      if (ritardo == null && !soppresso) continue;           // niente da dire su questa fermata
      righe.push({ trip_id: f.trip_id, stop_id: f.stop_id, ritardo_min: ritardo, soppresso, aggiornato_at: new Date().toISOString() });
    }

    // Sovrascrittura: le corse sparite dal feed non devono restare appese con un ritardo vecchio.
    await supa.from("treni_realtime").delete().neq("trip_id", "");
    if (righe.length) {
      for (let i = 0; i < righe.length; i += 1000) {
        const { error } = await supa.from("treni_realtime").insert(righe.slice(i, i + 1000));
        if (error) throw error;
      }
    }

    const ts = feed.header?.timestamp ? new Date(Number(feed.header.timestamp) * 1000).toISOString() : null;
    await supa.from("treni_meta").update({ feed_ts: ts, aggiornato_at: new Date().toISOString() }).eq("id", 1);

    // Notifiche: solo corse che DIVENTANO critiche (ritardo >15 min o soppresse) rispetto al giro
    // precedente, solo feriali, solo dentro le 3 fasce, solo per chi si è iscritto a quella
    // stazione (+ direzione, se scelta).
    // Soglie con isteresi: si avvisa sopra i 15 minuti, ma finché resta sopra i 12 la corsa è
    // considerata "già segnalata". Senza, un ritardo che oscilla (16 → 14 → 16) rimanderebbe
    // l'avviso a ogni rimbalzo.
    // ⚠️ I parametri di collaudo qui sotto valgono SOLO per gli avvisi al gestore su Telegram.
    // Le notifiche push ai cittadini restano ancorate ai 15 minuti veri: il 23/07/2026 un test con
    // soglia abbassata è finito addosso a 20 device reali, perché le due cose condividevano la
    // stessa soglia. Da qui in poi sono due liste separate, e quella degli utenti non è pilotabile
    // da querystring.
    const params = new URL(req.url).searchParams;
    const sogliaTest = Number(params.get("soglia"));
    const forza = params.get("forza") === "1";

    // Minuti dalla mezzanotte, ora di Roma: per capire se un treno è già transitato.
    const adessoMin = (() => {
      const p = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(new Date()).split(":");
      return Number(p[0]) * 60 + Number(p[1]);
    })();
    const orarioMin = (hhmmss: string | null | undefined) => {
      if (!hhmmss) return null;
      const [h, m] = hhmmss.split(":");
      return (Number(h) % 24) * 60 + Number(m);
    };
    const fermataDi = new Map(fermate.map((f) => [`${f.trip_id}|${f.stop_id}`, f]));

    /**
     * Il treno deve ancora passare da questa stazione?
     * Da quando il ritardo si ricava anche dalle corse che la stazione l'hanno già superata
     * (il feed smette di elencarla), senza questo controllo si avviserebbe di un treno ormai
     * partito: inutile per chi lo aspetta lì. Si tiene conto del ritardo, perché un treno delle
     * 7:45 con 20 minuti di ritardo passa davvero alle 8:05.
     */
    const daPassare = (r: Record<string, unknown>) => {
      const f = fermataDi.get(`${r.trip_id}|${r.stop_id}`);
      const prog = orarioMin((f?.partenza ?? f?.arrivo) as string | null);
      if (prog == null) return true;                       // senza orario non si esclude nulla
      const atteso = prog + Math.max(0, (r.ritardo_min as number | null) ?? 0);
      return atteso >= adessoMin - 2;                      // 2 min di tolleranza
    };

    /** Soglia di legge: >15 minuti o soppressione. Isteresi a 12 per i ritardi che oscillano. */
    const nuoviCriticiCon = (soglia: number, ignoraPrecedente: boolean) => {
      const rientro = Math.max(0, soglia - 3);
      const critica = (r: { ritardo_min: number | null; soppresso: boolean }) =>
        r.soppresso || (r.ritardo_min ?? 0) > soglia;
      const ancoraCritica = (r: { ritardo_min: number | null; soppresso: boolean }) =>
        r.soppresso || (r.ritardo_min ?? 0) > rientro;
      return righe.filter((r) => {
        const adesso = { ritardo_min: r.ritardo_min as number | null, soppresso: r.soppresso as boolean };
        if (!critica(adesso)) return false;
        if (!daPassare(r)) return false;   // già transitato: avvisarne non serve a chi lo aspetta
        if (ignoraPrecedente) return true;
        const prec = primaMap.get(`${r.trip_id}|${r.stop_id}`);
        return !prec || !ancoraCritica(prec); // non era già critica: evita di ri-avvisare ogni minuto
      });
    };

    // Cittadini: sempre e solo la soglia vera, nessuna scorciatoia di collaudo.
    const nuoviCriticiUtenti = nuoviCriticiCon(15, false);

    // Gestore: stessa regola, ma `?soglia=<minuti>` e `?forza=1` permettono di provare l'avviso
    // senza aspettare un guasto vero. Il cron non li passa mai.
    const nuoviCritici = (Number.isFinite(sogliaTest) && sogliaTest > 0) || forza
      ? nuoviCriticiCon(Number.isFinite(sogliaTest) && sogliaTest > 0 ? sogliaTest : 15, forza)
      : nuoviCriticiUtenti;

    let push = 0;
    const fascia = fasciaCorrente();
    if (pushOk && fascia && giornoFeriale() && iscrizioni?.length) {
      for (const r of nuoviCriticiUtenti) {   // mai la lista di collaudo: sono device di cittadini
        const c = corseMap.get(r.trip_id as string);
        // ⬅️ etichette direzione della TUA linea: devono combaciare con quelle che il client
        // salva in `treni_iscrizioni.direzione` (vedi push-iscrivi).
        const direzioneTreno = c?.verso_milano ? "milano" : "mortara";
        const dest = c?.destinazione ?? direzioneTreno;
        const testo = r.soppresso
          ? `🚫 Treno ${c?.numero ?? ""} per ${dest} soppresso`
          : `🟠 Treno ${c?.numero ?? ""} per ${dest}: ritardo di ${r.ritardo_min} min`;
        const payload = JSON.stringify({ title: "🚆 Treni Esempiopoli", body: testo, url: "/app/treni" });

        for (const iscr of (iscrizioni ?? []) as {
          endpoint: string; p256dh: string; auth: string;
          stazione: string; direzione: string | null; fasce: string[] | null;
        }[]) {
          if (iscr.stazione !== r.stop_id) continue;
          if (iscr.direzione && iscr.direzione !== direzioneTreno) continue;
          if (iscr.fasce && iscr.fasce.length && !iscr.fasce.includes(fascia)) continue;
          try {
            await webpush.sendNotification(
              { endpoint: iscr.endpoint, keys: { p256dh: iscr.p256dh, auth: iscr.auth } }, payload,
            );
            push++;
          } catch (e: any) {
            if (e?.statusCode === 404 || e?.statusCode === 410) {
              await supa.from("treni_iscrizioni").delete().eq("endpoint", iscr.endpoint);
            }
          }
        }
      }
    }

    // ── Avviso al gestore sul bot del traffico (TRAFFICO_BOT_TOKEN) ─────────────────────────────
    // Una corsa critica produce una riga per OGNI stazione chiave che attraversa: qui si raggruppa
    // per corsa, altrimenti lo stesso treno genererebbe fino a sette messaggi identici. La corsa si
    // racconta dalla fermata della tua città quando c'è (è l'app della città), altrimenti da quella
    // su cui è scattato l'avviso.
    // Solo i due flussi di PUNTI_AVVISO: la corsa va raccontata dalla stazione da cui la si
    // aspetta, non da una qualsiasi delle nove monitorate.
    const daAvvisare = nuoviCritici.filter((r) => {
      const c = corseMap.get(r.trip_id as string);
      if (!c) return false;
      return PUNTI_AVVISO.some((p) => p.stop === r.stop_id && p.versoMilano === c.verso_milano);
    });

    let avvisi = 0;

    // Molte soppressioni tutte insieme: più che N treni saltati, è la linea che si è fermata.
    // Si contano TUTTE le corse soppresse, non solo quelle dei due punti di osservazione:
    // un'interruzione riguarda la linea intera. Il feed Trenord non ha un campo "interruzione",
    // quindi è una deduzione nostra e il messaggio lo dichiara.
    const soppresseNuove = new Set(
      nuoviCritici.filter((r) => r.soppresso).map((r) => r.trip_id as string),
    ).size;
    if (TG_CHAT && TG_TOKEN && soppresseNuove >= SOGLIA_INTERRUZIONE) {
      await tg("sendMessage", {
        chat_id: TG_CHAT,
        text: `🚆🚫 Possibile interruzione della linea\n`
          + `${soppresseNuove} corse risultano soppresse in questo momento.\n\n`
          + `(dedotto dal numero di soppressioni: il feed Trenord non dichiara le interruzioni)`,
        disable_web_page_preview: true,
      });
      avvisi++;
    }

    if (TG_CHAT && TG_TOKEN && daAvvisare.length) {
      // Una corsa può combaciare con un solo punto di osservazione (un treno o va verso Milano o
      // ne torna), ma il raggruppamento resta come rete di sicurezza.
      const perCorsa = new Map<string, { stop_id: string; ritardo: number | null; soppresso: boolean }>();
      for (const r of daAvvisare) {
        const trip = r.trip_id as string;
        const cand = {
          stop_id: r.stop_id as string,
          ritardo: r.ritardo_min as number | null,
          soppresso: r.soppresso as boolean,
        };
        const gia = perCorsa.get(trip);
        if (!gia || cand.soppresso || (cand.ritardo ?? 0) > (gia.ritardo ?? 0)) perCorsa.set(trip, cand);
      }

      const descrivi = (trip: string, v: { stop_id: string; ritardo: number | null; soppresso: boolean }) => {
        const c = corseMap.get(trip);
        const rif = fermate.find((f) => f.trip_id === trip && f.stop_id === v.stop_id);
        const ora = oraBreve((rif?.partenza ?? rif?.arrivo) as string | null);
        const da = (rif?.stop_name as string | undefined) ?? "";
        const per = c?.destinazione ?? "";
        return { ora, da, per, numero: c?.numero ?? "", stopRif: v.stop_id };
      };

      const elenco = [...perCorsa.entries()];
      if (elenco.length > MAX_AVVISI) {
        // Guasto grosso: un riepilogo solo, invece di sommergere la chat di messaggi singoli.
        const righeTxt = elenco.slice(0, 12).map(([trip, v]) => {
          const d = descrivi(trip, v);
          const stato = v.soppresso ? "soppresso" : `+${v.ritardo} min`;
          return `• ${d.ora} ${d.da} → ${d.per}: ${stato}`;
        }).join("\n");
        const altri = elenco.length > 12 ? `\n…e altre ${elenco.length - 12} corse.` : "";
        await tg("sendMessage", {
          chat_id: TG_CHAT,
          text: `🚆 ${elenco.length} corse in difficoltà in questo momento\n\n${righeTxt}${altri}`,
          disable_web_page_preview: true,
        });
        avvisi++;
      } else {
        for (const [trip, v] of elenco) {
          const d = descrivi(trip, v);
          const stato = v.soppresso
            ? `🚫 Corsa soppressa · ${d.numero}`
            : `🟠 Ritardo di ${v.ritardo} minuti · ${d.numero}`;
          // I dati volatili (ritardo/soppressione) viaggiano nel bottone: la policy Trenord vieta di
          // storicizzare il realtime, quindi non li salviamo in nessuna tabella per rileggerli dopo.
          // "S" = soppresso. Restano ben sotto i 64 byte ammessi da Telegram per callback_data.
          const dato = v.soppresso ? "S" : String(v.ritardo ?? 0);
          await tg("sendMessage", {
            chat_id: TG_CHAT,
            text: `🚆 Treno delle ${d.ora} da ${d.da} per ${d.per}\n${stato}\n\nVuoi pubblicare un avviso su Facebook?`,
            reply_markup: {
              inline_keyboard: [[{
                text: "📘 Posta su Facebook",
                callback_data: `fbtreno:${trip}:${d.stopRif}:${dato}`,
              }]],
            },
            disable_web_page_preview: true,
          });
          avvisi++;
        }
      }
    }

    return Response.json({
      ok: true, feed_ts: ts, entita: feed.entity?.length ?? 0,
      righe: righe.length, soppresse: righe.filter((r) => r.soppresso).length, push, avvisi,
    });
  } catch (e) {
    const err = e instanceof Error ? e.message : JSON.stringify(e);
    return Response.json({ ok: false, error: err }, { status: 502 });
  }
});
