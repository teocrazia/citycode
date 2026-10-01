// Esempiopoli.city — moderazione segnalazioni + animali via Telegram (Edge Function, Deno).
//
// Il bot Telegram è uno solo, quindi questa function gestisce ENTRAMBE le tabelle
// (segnalazioni e animali). La tabella arriva nel body ("tabella") sull'INSERT e nei
// callback_data dei bottoni (formato action:tabella:id; il vecchio action:id = segnalazioni).
//
// Una sola funzione con due comportamenti:
//  1) Trigger DB (INSERT su segnalazioni/animali): invia l'annuncio al chat
//     admin su Telegram con i bottoni Approva/Rifiuta.
//     → chiamata con header  x-mod-secret: <MOD_SECRET>
//  2) Webhook Telegram (callback dei bottoni): aggiorna lo stato della riga
//     (pubblicata/rifiutata/risolta) con la service role.
//     → Telegram invia header  X-Telegram-Bot-Api-Secret-Token: <MOD_SECRET>
//
// Bottoni: "Approva" (solo bacheca), "Approva + FB" (bacheca + post sulla pagina
// Facebook), "Rifiuta". Dopo l'approvazione compare "Risolta" (toglie dalla bacheca).
//
// Secrets richiesti: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID, MOD_SECRET.
// Secret opzionale (solo per il post Facebook), uno dei due — Meta-approved, niente Graph:
//   MAKE_WEBHOOK_URL (consigliato): URL webhook dello scenario Make, oppure
//   IFTTT_KEY: Webhooks key di IFTTT (servono 2 applet, segnalazione_foto/_testo).
//   Se nessuno è impostato, il post su FB viene saltato.
// (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono iniettati automaticamente.)
//
// IMPORTANTE: in fase di deploy disattivare "Verify JWT" per questa funzione.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import {
  annullaAzioneUtente, bottoniUtenti, emailDi, gestisciAzioneUtente, inviaLimbo, inviaSchedeUtenti,
  MARCATORE_CERCA, rilasciaDaLimbo, scartaDaLimbo, schedaRilasciato, TABELLE_LIMBO,
} from "./limbo-utenti.ts";
import { tastieraModerazione } from "../_shared/moderazione.ts";
import { bucketAttesa, cancellaFoto, cancellaMediaRiga, pubblicaFotoSeServe, urlFirmato, urlPubbliciMedia } from "../_shared/foto-attesa.ts";
import { nomeVideoHosting, urlVideoHosting } from "../_shared/video-hosting.ts";
import { applicaModifica, chiediModifica, MARCATORE_MODIFICA, TABELLE_MODIFICA } from "./modifica.ts";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;

/**
 * Manda una scheda con foto facoltativa, rispettando il limite di Telegram.
 * La didascalia di una foto può contenere al massimo 1024 caratteri (un messaggio di testo 4096):
 * oltre quella soglia Telegram RIFIUTA l'invio, e senza questo accorgimento la scheda non compare
 * affatto. È così che tre eventi proposti dai cittadini sono rimasti invisibili fino a tre
 * settimane. Se il testo non ci sta, la foto va da sola e il testo coi bottoni la segue.
 */
async function schedaConFoto(testo: string, reply_markup: unknown, imageUrl?: string | null) {
  const CAPTION_MAX = 1024;
  if (imageUrl && testo.length <= CAPTION_MAX) {
    await tg("sendPhoto", { chat_id: CHAT, photo: imageUrl, caption: testo, reply_markup });
    return;
  }
  if (imageUrl) {
    await tg("sendPhoto", { chat_id: CHAT, photo: imageUrl, caption: testo.slice(0, CAPTION_MAX - 1) });
  }
  await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
}

/**
 * L'update arriva davvero dalla chat dell'admin?
 * Il secret token del webhook garantisce solo che a scrivere sia Telegram, NON che a scrivere sia
 * Nota: quell'header viaggia su ogni update del bot, compresi i messaggi privati di chiunque ne
 * conosca lo username. Senza questo controllo i comandi del pannello — a partire da `/emergenza`,
 * che accende il banner rosso e manda una push con sirena a tutti gli iscritti — sarebbero alla
 * portata di chiunque.
 */
function daAdmin(msg: { chat?: { id?: number | string } } | undefined | null): boolean {
  const id = msg?.chat?.id;
  // trim: uno spazio finale nel secret bloccherebbe l'admin senza che si capisca perché.
  return id != null && String(id).trim() === String(CHAT).trim();
}
const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Web Push (VAPID) per avvisare l'utente sui cambi di stato della sua segnalazione/annuncio.
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC");
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@esempiopoli.city";
if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

// Invia una push a tutti i device iscritti dell'utente (tabella push_utenti). Best-effort:
// non blocca la moderazione; rimuove le iscrizioni morte (404/410).
async function pushUtente(
  supa: ReturnType<typeof createClient>,
  userId: string | null | undefined,
  msg: { title: string; body: string; url?: string },
): Promise<void> {
  if (!userId || !VAPID_PUBLIC || !VAPID_PRIVATE) return;
  const { data: subs } = await supa
    .from("push_utenti").select("endpoint,p256dh,auth").eq("user_id", userId);
  if (!subs?.length) return;
  const payload = JSON.stringify({ ...msg, tag: `segn-${userId}`, url: msg.url ?? "/app/segnala" });
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        payload,
      );
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await supa.from("push_utenti").delete().eq("endpoint", s.endpoint as string);
      }
    }
  }
}

/**
 * Pubblica un avviso a TUTTI: lo salva in `emergenze` (banner Home) e invia una web push a tutti i
 * dispositivi iscritti (rifiuti, traffico, allerte, account), deduplicati per endpoint.
 * livello: "emergenza" (grave, banner rosso + sirena in app) | "avviso" (pubblica utilità, banner verde).
 * Ritorna il numero di push inviate.
 */
async function broadcastEmergenza(
  supa: ReturnType<typeof createClient>,
  messaggio: string,
  livello: "emergenza" | "avviso" = "emergenza",
  link?: string | null,
): Promise<number> {
  // 1) banner in Home: chiudo eventuali avvisi precedenti e inserisco quello nuovo
  await supa.from("emergenze").update({ attivo: false }).eq("attivo", true);
  await supa.from("emergenze").insert({ messaggio, link: link ?? null, attivo: true, livello });

  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return 0;

  // 2) raccolgo TUTTE le subscription push, deduplicate per endpoint
  const subs = new Map<string, { endpoint: string; p256dh: string; auth: string; tab: string }>();
  for (const tab of ["push_iscrizioni", "traffico_iscrizioni", "allerte_iscrizioni", "push_utenti"]) {
    const { data } = await supa.from(tab).select("endpoint,p256dh,auth");
    for (const s of data ?? []) {
      const ep = s.endpoint as string;
      if (ep && !subs.has(ep)) subs.set(ep, { endpoint: ep, p256dh: s.p256dh as string, auth: s.auth as string, tab });
    }
  }

  const emerg = livello === "emergenza";
  const payload = JSON.stringify({
    title: emerg ? "🚨 Emergenza · Esempiopoli" : "📢 Avviso · Esempiopoli",
    body: messaggio,
    url: link || "/app",
    tag: emerg ? "emergenza" : "avviso",
    requireInteraction: emerg,
    vibrate: emerg ? [300, 100, 300, 100, 300] : [200],
  });
  let inviate = 0;
  for (const s of subs.values()) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      inviate++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await supa.from(s.tab).delete().eq("endpoint", s.endpoint);
      }
    }
  }
  return inviate;
}

/** Chiude l'avviso di emergenza attivo (toglie il banner dalla Home). */
async function chiudiEmergenza(supa: ReturnType<typeof createClient>): Promise<void> {
  await supa.from("emergenze").update({ attivo: false }).eq("attivo", true);
}

/** Menu admin a pulsanti (comando /menu). */
async function inviaMenu(): Promise<void> {
  await tg("sendMessage", {
    chat_id: CHAT,
    text: "🛠️ <b>Esempiopoli.city — pannello admin</b>\nScegli un'azione:",
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "📥 Segnalazioni pendenti", callback_data: "menu:segn" }],
        [{ text: "📝 Richieste modifiche", callback_data: "menu:fb" }],
        [{ text: "📰 News pendenti", callback_data: "menu:news" }],
        [{ text: "📊 Statistiche", callback_data: "menu:stats" }],
        [{ text: "👥 Utenti (cerca · sospendi)", callback_data: "menu:utenti" }],
        [{ text: "🔒 Limbo (filtro parole)", callback_data: "menu:limbo" }],
        [{ text: "📰 Comunicati stampa", callback_data: "menu:com" }],
        [{ text: "🚨 Emergenza (rossa)", callback_data: "menu:emerg" }],
        [{ text: "📢 Avviso pubblico (verde)", callback_data: "menu:avviso" }],
      ],
    },
  });
}

/** Utenti registrati: conta gli account (auth.users) via RPC service_role e li riporta nel chat. */
async function inviaUtenti(supabase: ReturnType<typeof createClient>): Promise<void> {
  const { data, error } = await supabase.rpc("conta_utenti");
  if (error || !data) {
    await tg("sendMessage", { chat_id: CHAT, text: `⚠️ Conteggio utenti non disponibile${error ? ` (${error.message})` : ""}.` });
    return;
  }
  const d = data as { totale: number; ultimi7: number; ultimi30: number; push: number };
  await tg("sendMessage", {
    chat_id: CHAT,
    parse_mode: "HTML",
    text: `👥 <b>Utenti registrati: ${d.totale}</b>\n`
      + `🆕 Ultimi 7 giorni: ${d.ultimi7}\n`
      + `📅 Ultimi 30 giorni: ${d.ultimi30}\n`
      + `🔔 Con notifiche attive: ${d.push}`,
    reply_markup: bottoniUtenti(),
  });
}

/** Statistiche: innesca la recap GoatCounter (la analytics-recap manda il messaggio da sola). */
async function inviaStats(): Promise<void> {
  await tg("sendMessage", { chat_id: CHAT, text: "📊 Recupero le statistiche…" });
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/analytics-recap?periodo=settimana`, {
      headers: { "x-mod-secret": SECRET },
    });
    if (!r.ok) await tg("sendMessage", { chat_id: CHAT, text: `⚠️ Statistiche non disponibili (${r.status}).` });
  } catch (e) {
    await tg("sendMessage", { chat_id: CHAT, text: `⚠️ Errore statistiche: ${String(e)}` });
  }
}

// Facebook via intermediario già approvato da Meta (niente token Graph, niente verifica
// business). Si usa Make se è impostato MAKE_WEBHOOK_URL, altrimenti IFTTT se c'è IFTTT_KEY;
// se nessuno dei due è impostato, il post su FB viene semplicemente saltato.
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");
const IFTTT_KEY = Deno.env.get("IFTTT_KEY");
const IFTTT_EVENT_FOTO = "segnalazione_foto"; // applet: Upload photo to FB Page album
const IFTTT_EVENT_TESTO = "segnalazione_testo"; // applet: Create status message

const api = (method: string) => `https://api.telegram.org/bot${TOKEN}/${method}`;

const CATEGORIE: Record<string, string> = {
  buche: "Buche",
  perdite: "Cose pericolanti/danneggiate",
  incidenti: "Incidenti",
  furti: "Furti/scippi",
  rifiuti: "Rifiuti abbandonati",
  oggetti_ritrovati: "Oggetti ritrovati",
  altro: "Altro",
};

// Emoji per categoria, usata come icona nel post Facebook (una diversa per tipologia).
const EMOJI_CAT: Record<string, string> = {
  buche: "🕳️",
  perdite: "🚧",
  incidenti: "⚠️",
  furti: "🚨",
  rifiuti: "🗑️",
  oggetti_ritrovati: "🔑",
  altro: "📌",
};

// Config per tabella moderata (segnalazioni / animali).
interface TabellaCfg {
  titolo: string;
  categorie: Record<string, string>;
  bucket: string;
  fb: boolean; // mostra il bottone "Approva + FB" (solo segnalazioni/animali)
  risolvibile: boolean; // mostra il bottone "Risolto" dopo la pubblicazione
  prendibile: boolean; // mostra "Presa in carico" + notifica push all'utente (segnalazioni/animali)
  etichettaRisolto: string;
  // Vocabolario stati per tabella (eventi usa pubblicato/rifiutato, non pubblicata/rifiutata).
  statoPub: string;
  statoRej: string;
}
const TAVOLE: Record<string, TabellaCfg> = {
  segnalazioni: {
    titolo: "🏙️ SEGNALAZIONE CITTÀ",
    categorie: CATEGORIE,
    bucket: "segnalazioni",
    fb: true,
    risolvibile: true,
    prendibile: true,
    etichettaRisolto: "✔️ Risolta",
    statoPub: "pubblicata",
    statoRej: "rifiutata",
  },
  animali: {
    titolo: "NUOVO ANNUNCIO ANIMALE",
    categorie: { scomparsi: "Scomparso / scappato", ritrovati: "Ritrovato", adozione: "In adozione" },
    bucket: "animali",
    fb: true,
    risolvibile: true,
    prendibile: true,
    etichettaRisolto: "✅ Risolto",
    statoPub: "pubblicata",
    statoRej: "rifiutata",
  },
  news: {
    titolo: "NUOVA NEWS",
    categorie: {},
    bucket: "",
    fb: false,
    risolvibile: false,
    prendibile: false,
    etichettaRisolto: "",
    statoPub: "pubblicata",
    statoRej: "rifiutata",
  },
  eventi: {
    titolo: "NUOVO EVENTO PROPOSTO",
    categorie: {},
    bucket: "",
    fb: true, // "Approva + FB" pubblica anche un post Facebook dell'evento
    risolvibile: false,
    prendibile: false,
    etichettaRisolto: "",
    statoPub: "pubblicato",
    statoRej: "rifiutato",
  },
  // Proposte di società sportive / associazioni (form "Segnala…", EF proponi-luogo).
  // Approva/Rifiuta cambiano solo lo stato → da 'pubblicato' compaiono in Sport/Comunità.
  // prendibile:true SOLO per leggere lo user_id e notificargli l'esito (niente bottone "Presa in
  // carico": nessuna UI lo invoca mai per questa tabella, quindi è inerte per quella parte).
  luoghi_proposti: {
    titolo: "NUOVA PROPOSTA (luogo)",
    categorie: {},
    bucket: "",
    fb: false,
    risolvibile: false,
    prendibile: true,
    etichettaRisolto: "",
    statoPub: "pubblicato",
    statoRej: "rifiutato",
  },
  // Comunicati stampa (EF comunicati-invia, migration 0076). «Pubblica + FB» li posta anche sulla
  // pagina Facebook, con la firma dell'ente e la precisazione che non sono testi di Esempiopoli.city.
  comunicati: {
    titolo: "📰 COMUNICATO STAMPA",
    categorie: {},
    bucket: "",
    fb: true,
    risolvibile: false,
    prendibile: false,
    etichettaRisolto: "",
    statoPub: "pubblicato",
    statoRej: "rifiutato",
  },
};
function cfgPer(tabella: unknown): { nome: string; cfg: TabellaCfg } {
  const nome = typeof tabella === "string" && TAVOLE[tabella] ? tabella : "segnalazioni";
  return { nome, cfg: TAVOLE[nome] };
}

async function tg(method: string, payload: unknown) {
  await fetch(api(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/**
 * Gestione eventi nel chat admin (comando /eventi o endpoint ?admin=eventiproposti):
 *  - eventi IN ATTESA → bottoni Approva / Approva+FB / Rifiuta (ok/fb/no:eventi:<id>): sblocca
 *    un evento la cui notifica originale è fallita/persa (prima restava "incastrato");
 *  - eventi PUBBLICATI dai cittadini → bottone 🗑️ Rimuovi (rim:eventi:<id>) per toglierli a posteriori.
 */
async function inviaGestioneEventi(supabase: ReturnType<typeof createClient>) {
  type Ev = {
    id: string; titolo: string; luogo: string | null; inizio: string | null;
    image_url: string | null; descrizione?: string | null; proposto_da?: string | null;
  };
  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium", timeStyle: "short" }) : "data n/d";

  // 1) IN ATTESA (qualsiasi fonte): riproponi con Approva / Approva+FB / Rifiuta. Serve a sbloccare
  //    un evento la cui notifica originale è fallita/persa (prima restava "incastrato").
  const { data: attesaRaw } = await supabase
    .from("eventi")
    .select("id,titolo,descrizione,luogo,inizio,image_url,image_attesa,user_id,proposto_da")
    .eq("stato", "in_attesa")
    .order("created_at", { ascending: true })
    .limit(20);
  const attesa = (attesaRaw ?? []) as Ev[];

  // 2) PUBBLICATI dai cittadini: bottone Rimuovi (toglie dalla app a posteriori).
  const { data: pubRaw } = await supabase
    .from("eventi")
    .select("id,titolo,luogo,inizio,image_url")
    .eq("stato", "pubblicato")
    .eq("fonte", "Segnalato dai cittadini")
    .order("created_at", { ascending: false })
    .limit(20);
  const pub = (pubRaw ?? []) as Ev[];

  if (!attesa.length && !pub.length) {
    await tg("sendMessage", { chat_id: CHAT, text: "Nessun evento in attesa o proposto da gestire." });
    return;
  }

  if (attesa.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `📥 Eventi in attesa di verifica (${attesa.length}) — approva o rifiuta:` });
    for (const e of attesa) {
      const testo = `NUOVO EVENTO PROPOSTO\n🎉 ${e.titolo}\n🕒 ${fmt(e.inizio)}\n` +
        (e.luogo ? `📍 ${e.luogo}\n` : "") +
        (e.descrizione ? `${e.descrizione}\n` : "") +
        (e.proposto_da ? `Proposto da: ${e.proposto_da}` : "");
      const reply_markup = tastieraModerazione("eventi", e.id, { fb: true });
      const img = (e as any).image_attesa ? await urlFirmato(supabase, "eventi", (e as any).image_attesa) : e.image_url;
      await schedaConFoto(testo, reply_markup, img);
    }
  }

  if (pub.length) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `🗂 Eventi proposti pubblicati (${pub.length}). Tocca 🗑️ per toglierli dalla app:`,
    });
    for (const e of pub) {
      const testo = `🎉 ${e.titolo}\n📍 ${e.luogo ?? "—"}\n🕒 ${fmt(e.inizio)}`;
      const reply_markup = { inline_keyboard: [[{ text: "🗑️ Rimuovi", callback_data: `rim:eventi:${e.id}` }]] };
      await schedaConFoto(testo, reply_markup, e.image_url);
    }
  }
}

/**
 * Comando /segnalazioni: ripropone nel chat admin le segnalazioni IN CODA (da gestire) con i
 * bottoni di moderazione completi, e quelle GIÀ PUBBLICATE con il bottone "🗑️ Rimuovi". Serve a
 * gestire a posteriori sia i nuovi arrivi sia a togliere dalla bacheca una pubblicata.
 * Raggiungibile dal comando /segnalazioni nel chat o dall'endpoint admin ?admin=segnalazioni.
 */
async function inviaGestioneSegnalazioni(supabase: ReturnType<typeof createClient>) {
  const cfg = TAVOLE.segnalazioni;
  const { data: codaRaw } = await supabase
    .from("segnalazioni")
    .select("*")
    .in("stato", ["in_attesa", "in_carico"])
    .order("created_at", { ascending: true })
    .limit(20);
  const { data: pubRaw } = await supabase
    .from("segnalazioni")
    .select("id,categoria,via,descrizione,created_at")
    .eq("stato", "pubblicata")
    .order("created_at", { ascending: false })
    .limit(20);
  const coda = (codaRaw ?? []) as any[];
  const pub = (pubRaw ?? []) as any[];

  if (!coda.length && !pub.length) {
    await tg("sendMessage", { chat_id: CHAT, text: "Nessuna segnalazione in coda o pubblicata." });
    return;
  }

  if (coda.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `📥 Segnalazioni in coda — da gestire (${coda.length}):` });
    for (const r of coda) await notificaAdmin("segnalazioni", cfg, r);
  }

  if (pub.length) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `📋 Segnalazioni pubblicate (${pub.length}). Tocca 🗑️ per toglierle dalla bacheca:`,
    });
    for (const r of pub) {
      const cat = cfg.categorie[r.categoria] ?? r.categoria;
      const quando = new Date(r.created_at).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
      const testo = `${EMOJI_CAT[r.categoria] ?? "📍"} ${cat}\n` +
        (r.descrizione ? `${r.descrizione}\n` : "") +
        (r.via ? `📍 ${r.via}\n` : "") +
        `🕒 ${quando}`;
      const reply_markup = { inline_keyboard: [[{ text: "🗑️ Rimuovi", callback_data: `rim:segnalazioni:${r.id}` }]] };
      await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
    }
  }
}

/** Comando /animali: come /segnalazioni ma sulla tabella animali (in coda + pubblicati con Rimuovi). */
async function inviaGestioneAnimali(supabase: ReturnType<typeof createClient>) {
  const cfg = TAVOLE.animali;
  const { data: codaRaw } = await supabase
    .from("animali").select("*")
    .in("stato", ["in_attesa", "in_carico"]).order("created_at", { ascending: true }).limit(20);
  const { data: pubRaw } = await supabase
    .from("animali").select("id,categoria,specie,via,descrizione,created_at")
    .eq("stato", "pubblicata").order("created_at", { ascending: false }).limit(20);
  const coda = (codaRaw ?? []) as any[];
  const pub = (pubRaw ?? []) as any[];

  if (!coda.length && !pub.length) {
    await tg("sendMessage", { chat_id: CHAT, text: "Nessun annuncio animale in coda o pubblicato." });
    return;
  }
  if (coda.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `📥 Animali in coda — da gestire (${coda.length}):` });
    for (const r of coda) await notificaAdmin("animali", cfg, r);
  }
  if (pub.length) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `📋 Annunci animali pubblicati (${pub.length}). Tocca 🗑️ per togliere dalla bacheca:`,
    });
    for (const r of pub) {
      const cat = cfg.categorie[r.categoria] ?? r.categoria;
      const quando = new Date(r.created_at).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
      const testo = `🐾 ${cat}${r.specie ? ` · ${r.specie}` : ""}\n` +
        (r.descrizione ? `${r.descrizione}\n` : "") +
        (r.via ? `📍 ${r.via}\n` : "") +
        `🕒 ${quando}`;
      const reply_markup = { inline_keyboard: [[{ text: "🗑️ Rimuovi", callback_data: `rim:animali:${r.id}` }]] };
      await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
    }
  }
}

/** Comando /news: news in coda (✅ Pubblica / 🗑 Scarta, come il digest) + pubblicate (🗑️ Rimuovi). */
async function inviaGestioneNews(supabase: ReturnType<typeof createClient>) {
  const { data: codaRaw } = await supabase
    .from("news").select("id,titolo,fonte,url,created_at")
    .eq("stato", "in_attesa").order("created_at", { ascending: true }).limit(20);
  const { data: pubRaw } = await supabase
    .from("news").select("id,titolo,fonte,url,created_at")
    .eq("stato", "pubblicata").order("created_at", { ascending: false }).limit(20);
  const coda = (codaRaw ?? []) as any[];
  const pub = (pubRaw ?? []) as any[];

  if (!coda.length && !pub.length) {
    await tg("sendMessage", { chat_id: CHAT, text: "Nessuna news in coda o pubblicata." });
    return;
  }
  if (coda.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `📥 News in coda — da gestire (${coda.length}):` });
    for (const n of coda) {
      await tg("sendMessage", {
        chat_id: CHAT,
        text: `📰 ${n.titolo}\nFonte: ${n.fonte}${n.url ? `\n${n.url}` : ""}`,
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[
          { text: "✅ Pubblica", callback_data: `ok:news:${n.id}` },
          { text: "🗑 Scarta", callback_data: `no:news:${n.id}` },
        ]] },
      });
    }
  }
  if (pub.length) {
    await tg("sendMessage", { chat_id: CHAT, text: `📋 News pubblicate (${pub.length}). Tocca 🗑️ per togliere:` });
    for (const n of pub) {
      await tg("sendMessage", {
        chat_id: CHAT,
        text: `📰 ${n.titolo}\nFonte: ${n.fonte}`,
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[{ text: "🗑️ Rimuovi", callback_data: `rim:news:${n.id}` }]] },
      });
    }
  }
}

/**
 * Comando /richieste: ripropone nel chat admin le richieste di modifica (tabella feedback:
 * errori/suggerimenti dei cittadini sull'app) ancora DA GESTIRE — stato 'nuovo' (in attesa) e
 * 'in_carico' (presa in carico) — ognuna coi bottoni di risposta a 3 stati (📥/✅/❌). Serve a
 * ritrovare e chiudere a posteriori i ticket per cui l'admin non ha ancora risposto.
 * Raggiungibile dal comando /richieste nel chat, dal pulsante /menu, o dall'endpoint ?admin=feedback.
 */
async function inviaGestioneFeedback(supabase: ReturnType<typeof createClient>) {
  const { data: raw } = await supabase
    .from("feedback")
    .select("id,tipo,messaggio,contatto,pagina,stato,created_at")
    .in("stato", ["nuovo", "in_carico"])
    .order("created_at", { ascending: true })
    .limit(30);
  const coda = (raw ?? []) as any[];

  if (!coda.length) {
    await tg("sendMessage", { chat_id: CHAT, text: "✅ Nessuna richiesta di modifica in attesa o in carico." });
    return;
  }

  const nAttesa = coda.filter((r) => r.stato === "nuovo").length;
  const nCarico = coda.filter((r) => r.stato === "in_carico").length;
  await tg("sendMessage", {
    chat_id: CHAT,
    text: `📝 Richieste di modifica da gestire (${coda.length}) — ⏳ in attesa: ${nAttesa} · 📥 in carico: ${nCarico}`,
  });

  for (const r of coda) {
    const tipoLbl = r.tipo === "errore" ? "🐞 Errore" : "💡 Suggerimento";
    const statoLbl = r.stato === "in_carico" ? "📥 In carico" : "⏳ In attesa";
    const quando = new Date(r.created_at).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
    const testo = `📱 APP · ${tipoLbl} · ${statoLbl}\n\n` +
      `${r.messaggio}\n` +
      (r.pagina ? `\n📄 Pagina: ${r.pagina}` : "") +
      (r.contatto ? `\n✉️ Contatto: ${r.contatto}` : "") +
      `\n🕒 ${quando}`;
    const reply_markup = {
      inline_keyboard: [[
        { text: "📥 Presa in carico", callback_data: `fbr:presa:${r.id}` },
        { text: "✅ Implementato", callback_data: `fbr:impl:${r.id}` },
        { text: "❌ KO", callback_data: `fbr:ko:${r.id}` },
      ]],
    };
    await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
  }
}

/** /comunicati: quelli in attesa con Pubblica/Rifiuta, gli ultimi pubblicati con Rimuovi. */
async function inviaGestioneComunicati(supabase: ReturnType<typeof createClient>) {
  const quando = (iso: string) =>
    new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium", timeStyle: "short" });
  const { data: attesa } = await supabase
    .from("comunicati").select("id,ente,titolo,testo,link,contatto,created_at")
    .eq("stato", "in_attesa").order("created_at", { ascending: true }).limit(20);
  const { data: pubblicati } = await supabase
    .from("comunicati").select("id,ente,titolo,created_at")
    .eq("stato", "pubblicato").order("created_at", { ascending: false }).limit(10);

  await tg("sendMessage", {
    chat_id: CHAT,
    text: `📰 Comunicati stampa — in attesa: ${(attesa ?? []).length} · ultimi pubblicati: ${(pubblicati ?? []).length}`,
  });
  for (const c of (attesa ?? []) as any[]) {
    const estratto = c.testo.length > 2500 ? `${c.testo.slice(0, 2500)}…` : c.testo;
    await tg("sendMessage", {
      chat_id: CHAT,
      disable_web_page_preview: true,
      text: `⏳ IN ATTESA · ${quando(c.created_at)}\nDa: ${c.ente}\nTitolo: ${c.titolo}\n\n${estratto}` +
        (c.link ? `\n\nLink: ${c.link}` : "") + (c.contatto ? `\nRecapito (non pubblico): ${c.contatto}` : ""),
      reply_markup: tastieraModerazione("comunicati", c.id, { verbo: "Pubblica", fb: true }),
    });
  }
  for (const c of (pubblicati ?? []) as any[]) {
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `✅ PUBBLICATO · ${quando(c.created_at)}\n${c.ente} — ${c.titolo}`,
      reply_markup: { inline_keyboard: [[{ text: "🗑️ Rimuovi", callback_data: `rim:comunicati:${c.id}` }]] },
    });
  }
}

// --- Facebook: testo del post (TEMPLATE modificabili) ---------------------
// Privacy: niente cognome (solo il primo nome) e mai il recapito.
const SPECIE_LABEL: Record<string, string> = { cane: "Cane", gatto: "Gatto", altro: "Animale" };

/** handle/URL → link completo per FB/IG. */
function socialLink(base: string, v: unknown): string {
  const s = String(v ?? "").trim();
  return /^https?:\/\//i.test(s) ? s : base + s.replace(/^@/, "");
}

function buildFbMessage(r: any, tabella: string): string {
  const primoNome = r.nome ? String(r.nome).trim().split(/\s+/)[0] : null;

  if (tabella === "comunicati") {
    // Il recapito per la redazione non esce mai: nel post solo ente, titolo, testo e link.
    const righe = [`🗞️ Comunicato stampa · ${String(r.ente).trim()}`, "", String(r.titolo).trim(), "", String(r.testo).trim()];
    if (r.link) { righe.push(""); righe.push(`🔗 ${r.link}`); }
    righe.push("");
    righe.push(
      `ℹ️ Comunicato pubblicato così come ricevuto da ${String(r.ente).trim()}: ` +
      "Esempiopoli City non ne è l'autore. Tutti i comunicati sull'app Esempiopoli City, sezione Comunicati stampa.",
    );
    return righe.join("\n");
  }

  if (tabella === "eventi") {
    const quando = r.inizio
      ? new Date(r.inizio).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "full", timeStyle: "short" })
      : null;
    const righe = [`🎉 Evento a Esempiopoli · ${r.titolo}`, ""];
    if (quando) righe.push(`📅 ${quando}`);
    if (r.luogo) righe.push(`📍 ${r.luogo}`);
    if (r.descrizione) { righe.push(""); righe.push(String(r.descrizione)); }
    righe.push("");
    righe.push("Tutti gli eventi su Esempiopoli City");
    return righe.join("\n");
  }

  if (tabella === "animali") {
    const specie = r.specie ? (SPECIE_LABEL[r.specie] ?? "") : "";
    const testa = r.categoria === "ritrovati" ? "🏡 Animale ritrovato"
      : r.categoria === "adozione" ? "❤️ Animale in adozione"
      : "🆘 Animale scomparso";
    const righe = [`${testa} a Esempiopoli${specie ? ` · ${specie}` : ""}`, ""];
    if (r.descrizione) righe.push(String(r.descrizione));
    if (r.via) righe.push(`📍 ${r.via}`);
    const social: string[] = [];
    if (r.facebook) social.push(`Facebook: ${socialLink("https://facebook.com/", r.facebook)}`);
    if (r.instagram) social.push(`Instagram: ${socialLink("https://instagram.com/", r.instagram)}`);
    if (social.length) { righe.push(""); righe.push(...social); }
    righe.push("");
    righe.push(
      primoNome
        ? r.categoria === "adozione" ? `Per adottarlo contatta ${primoNome} tramite Esempiopoli City`
          : r.categoria === "ritrovati" ? `Contatta ${primoNome} tramite Esempiopoli City`
          : `Se l'hai visto, contatta ${primoNome} tramite Esempiopoli City`
        : "Esempiopoli City",
    );
    return righe.join("\n");
  }

  // segnalazioni
  const cat = CATEGORIE[r.categoria] ?? r.categoria;
  const ico = EMOJI_CAT[r.categoria] ?? "📍";
  const righe = [`${ico} Segnalazione a Esempiopoli · ${cat}`, ""];
  if (r.descrizione) righe.push(String(r.descrizione));
  if (r.via) righe.push(`📍 ${r.via}`);
  const socialSegn: string[] = [];
  if (r.facebook) socialSegn.push(`Facebook: ${socialLink("https://facebook.com/", r.facebook)}`);
  if (r.instagram) socialSegn.push(`Instagram: ${socialLink("https://instagram.com/", r.instagram)}`);
  if (socialSegn.length) { righe.push(""); righe.push(...socialSegn); }
  righe.push("");
  righe.push(
    primoNome
      ? `Segnalato da ${primoNome} tramite Esempiopoli City`
      : "Segnalazione dei cittadini · Esempiopoli City",
  );
  righe.push("");
  righe.push(
    "ℹ️ Segnalazione inviata da un cittadino e pubblicata come servizio informativo: " +
    "non costituisce un endorsement né una posizione ufficiale di Esempiopoli City.",
  );
  return righe.join("\n");
}

async function postWebhook(url: string, payload: unknown, nome: string): Promise<void> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) console.error(`${nome} post fallito:`, res.status, await res.text());
  } catch (e) {
    console.error(`${nome} post errore:`, e);
  }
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
 * (Stessa funzione di `traffico-bot`, che è il percorso normale: questo file è il ripiego quando
 * manca TRAFFICO_BOT_TOKEN, e le due copie vanno tenute allineate.)
 *
 * Perché: il `callback_data` porta solo l'id della tratta, quindi finora il messaggio veniva
 * ricostruito leggendo `traffico` NEL MOMENTO DEL CLIC. Ma quella riga è una fotografia del
 * presente — il cron la riscrive ogni pochi minuti — così se l'incidente nel frattempo è finito
 * non c'era più nessun segmento con `evento` e si finiva nel ramo di ripiego: un post con la sola
 * descrizione generica della tratta, cioè «Scorrevole», senza punto né mappa.
 */
function fbDaAvviso(testo: string, inviatoUnix?: number): string | null {
  const righe = String(testo || "").split("\n").map((r) => r.trim());
  const titolo = righe[0]?.startsWith("🚦") ? righe[0].replace(/^🚦\s*/, "").trim() : "";
  const blocchi: string[][] = [];
  for (const r of righe) {
    if (r.startsWith("⚠️")) blocchi.push([r]);
    else if (!blocchi.length) continue;
    // Dove (📍), tratto (↔️) e mappa (🗺️) si copiano com'erano: è `traffico` a decidere come si
    // dice il posto — indirizzo esatto se ha il civico, altrimenti «vicino a».
    else if (r.startsWith("📍") || r.startsWith("↔️") || r.startsWith("🗺️")) blocchi[blocchi.length - 1].push(r);
  }
  if (!titolo || !blocchi.length) return null;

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
 * si riescono a rileggere dal testo. Senza eventi in corso non si inventa un post: null.
 */
async function buildFbMessageTraffico(nome: string, statoSegmenti: unknown): Promise<string | null> {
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

// Pubblica la segnalazione sulla pagina Facebook via Make o IFTTT (foto se presente).
// Non lancia: se nessun webhook è configurato o fallisce, logga e basta (non blocca la moderazione).
async function postaSuFacebook(r: any, tabella: string): Promise<void> {
  const cfg = TAVOLE[tabella] ?? TAVOLE.segnalazioni;
  const message = buildFbMessage(r, tabella) +
    (tabella === "comunicati" ? "" : "\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App");
  // segnalazioni/animali: foto da Storage via foto_path; eventi: locandina già come URL (image_url);
  // comunicati: solo testo.
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);
  const media = cfg.bucket ? urlPubbliciMedia(supa, cfg.bucket, r) : { foto: [], video: null };
  if (tabella === "eventi" && r.image_url) media.foto = [r.image_url];
  const foto = media.foto[0] ?? null;

  // Make: un solo webhook, JSON libero — lo scenario gestisce testo / foto / video via Router.
  // `photoUrl` + `hasPhoto` restano per compatibilità; `photos` (fino a 3, formato del modulo
  // «Create a Post with Photos») e `videoUrl` + `hasVideo` servono al post completo (migration 0084).
  // Con foto E video escono due post: le foto con il testo completo, il video con una didascalia breve.
  if (MAKE_WEBHOOK_URL) {
    const primaRiga = message.split("\n")[0];
    await postWebhook(
      MAKE_WEBHOOK_URL,
      {
        message, photoUrl: foto, hasPhoto: !!foto,
        photos: media.foto.map((url) => ({ type: "url", url })),
        hasVideo: !!media.video, videoUrl: media.video,
        videoCaption: foto ? `🎥 Il video · ${primaRiga}` : message,
      },
      "Make",
    );
    return;
  }

  // IFTTT: due applet distinti (con foto / solo testo), ingredienti value1/value2.
  if (IFTTT_KEY) {
    const evento = foto ? IFTTT_EVENT_FOTO : IFTTT_EVENT_TESTO;
    const url = `https://maker.ifttt.com/trigger/${evento}/with/key/${IFTTT_KEY}`;
    const payload = foto ? { value1: foto, value2: message } : { value1: message };
    await postWebhook(url, payload, "IFTTT");
  }
}

// Invia al chat admin l'annuncio di un record da moderare, con i bottoni Approva/(+FB)/Presa
// in carico/Rifiuta. Usata sia dal trigger (nuovo record) sia dai solleciti (re-notifica).
/**
 * Email dell'account che ha inviato il contenuto. Il campo "Inviato da" è testo libero digitato
 * nel form, quindi non identifica nessuno: serve l'account vero per capire chi c'è dietro una
 * firma di fantasia o per risalire a chi abusa del servizio.
 * Finalità coperta dalla privacy policy (§5: Telegram come strumento di moderazione interna).
 * Best-effort: se la lettura fallisce la notifica parte comunque, senza la riga.
 */
async function emailAutore(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const supa = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data, error } = await supa.auth.admin.getUserById(userId);
    if (error) return null;
    return data.user?.email ?? null;
  } catch { return null; }
}

async function notificaAdmin(tabella: string, cfg: TabellaCfg, r: any, sollecito = false): Promise<void> {
  const cat = cfg.categorie[r.categoria] ?? r.categoria;
  const email = await emailAutore(r.user_id);
  const testo =
    (sollecito ? `⏰ ANCORA DA GESTIRE (in attesa da oltre 3h)\n` : "") +
    `${cfg.titolo}\n` +
    `Tipo: ${cat}\n` +
    (r.specie ? `Animale: ${r.specie}\n` : "") +
    (r.via ? `Indirizzo: ${r.via}\n` : "") +
    (r.descrizione ? `Descrizione: ${r.descrizione}\n` : "") +
    (r.nome ? `Inviato da: ${r.nome}\n` : "") +
    (email ? `Account: ${email}\n` : "") +
    (r.recapito ? `Recapito: ${r.recapito}\n` : "") +
    (r.facebook ? `Facebook: ${r.facebook}\n` : "") +
    (r.instagram ? `Instagram: ${r.instagram}\n` : "") +
    `Posizione: ${Number(r.lat).toFixed(5)}, ${Number(r.lon).toFixed(5)}\n` +
    `Mappa: https://maps.google.com/?q=${r.lat},${r.lon}`;
  const reply_markup = tastieraModerazione(tabella, r.id, { fb: cfg.fb, prendibile: cfg.prendibile });
  // Testo + bottoni SEMPRE via sendMessage: così un URL foto rotto non blocca la notifica
  // (lezione dal bot Storia). La foto va in anteprima SEPARATA, best-effort.
  await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
  // Foto in anteprima separata, best-effort. Scarichiamo i BYTE dallo Storage (service role) e li
  // carichiamo su Telegram come file (multipart): l'invio via URL Storage è inaffidabile (Telegram
  // non sempre riesce a scaricarlo) — stessa lezione del bot Storia.
  if (r.foto_path) {
    try {
      const supa = createClient(SUPABASE_URL, SERVICE_KEY);
      const { data: blob } = await supa.storage.from(r.foto_in_attesa ? bucketAttesa(cfg.bucket) : cfg.bucket).download(r.foto_path);
      if (blob) {
        const form = new FormData();
        form.append("chat_id", CHAT);
        form.append("caption", `📷 Foto allegata`);
        form.append("photo", blob, "foto.jpg");
        await fetch(api("sendPhoto"), { method: "POST", body: form });
      }
    } catch (_e) { /* foto best-effort: se fallisce, resta la notifica testuale */ }
  }
  // Foto in più e video (migration 0084): stesso metodo, un messaggio ciascuno.
  const supaMedia = createClient(SUPABASE_URL, SERVICE_KEY);
  const extra = (r.foto_extra ?? []) as string[];
  for (let i = 0; i < extra.length; i++) {
    try {
      const { data: blob } = await supaMedia.storage.from(r.foto_in_attesa ? bucketAttesa(cfg.bucket) : cfg.bucket).download(extra[i]);
      if (!blob) continue;
      const form = new FormData();
      form.append("chat_id", CHAT);
      form.append("caption", `📷 Foto ${i + 2}`);
      form.append("photo", blob, "foto.jpg");
      await fetch(api("sendPhoto"), { method: "POST", body: form });
    } catch (_e) { /* best-effort */ }
  }
  if (r.video_path) {
    try {
      // In attesa: dal bucket privato. Già approvato: è sull'hosting del sito (video-hosting.ts).
      const nomehosting del sito = r.foto_in_attesa ? null : nomeVideoHosting(cfg.bucket, r.id, r.video_path);
      const blob = nomehosting del sito
        ? await fetch(urlVideoHosting(nomehosting del sito)).then((x) => (x.ok ? x.blob() : null))
        : (await supaMedia.storage.from(bucketAttesa(`${cfg.bucket}-video`)).download(r.video_path)).data;
      if (blob) {
        const form = new FormData();
        form.append("chat_id", CHAT);
        form.append("caption", "🎥 Video allegato");
        form.append("video", blob, "video.mp4");
        await fetch(api("sendVideo"), { method: "POST", body: form });
      }
    } catch (_e) { /* best-effort */ }
  }
}

/**
 * Esito di un bottone di moderazione (ok · fb · no · done · rim) su una riga: stato, foto da
 * cancellare, post Facebook, push all'autore. La usano i bottoni e la "✏️ Modifica" (che prima
 * salva il testo corretto e poi approva da qui). Ritorna i testi e i bottoni per la scheda.
 */
async function modera(
  supabase: ReturnType<typeof createClient>,
  action: string,
  tabella: string,
  cfg: TabellaCfg,
  id: string,
  modificato = false,
): Promise<{ avviso: string; esito: string; reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] } }> {
  const isPub = action === "ok" || action === "fb";
  const isDone = action === "done";
  const isRim = action === "rim"; // rimuovi un record già pubblicato (lo riporta a "rifiutato")
  const stato = isPub ? cfg.statoPub : isDone ? "risolta" : cfg.statoRej;

  // Stesso esito chiesto due volte (doppio tocco, oppure dall'app e poi dal bottone Telegram che
  // resta sulla scheda): lo stato non cambia e soprattutto NON si ripetono il post Facebook e la
  // notifica all'autore.
  const { data: prima } = await supabase.from(tabella).select("stato").eq("id", id).maybeSingle();
  const giaCosi = (prima as any)?.stato === stato;

  // segnalazioni/animali/luoghi_proposti hanno user_id (eventi/news no): lì leggiamo lo user per
  // la push. Per luoghi_proposti leggiamo anche "tipo" per mandare la notifica alla sezione giusta
  // (Sport per società/impianti, Comunità per associazioni).
  let userId: string | null = null;
  let tipoLuogo: string | null = null;
  let fotoDaCancellare: string | null = null;
  let mediaRiga: { id?: string; foto_path?: string | null; foto_extra?: string[] | null; video_path?: string | null } = {};
  if (cfg.prendibile) {
    const cols = tabella === "luoghi_proposti"
      ? "user_id,tipo"
      : (cfg.bucket ? "user_id,foto_path,foto_extra,video_path" : "user_id");
    const { data: rec } = await supabase
      .from(tabella)
      .update({ stato, moderato_at: new Date().toISOString() })
      .eq("id", id)
      .select(cols)
      .single();
    userId = (rec as any)?.user_id ?? null;
    tipoLuogo = (rec as any)?.tipo ?? null;
    fotoDaCancellare = (rec as any)?.foto_path ?? null;
    mediaRiga = { id, foto_path: (rec as any)?.foto_path, foto_extra: (rec as any)?.foto_extra, video_path: (rec as any)?.video_path };
    // Si cancella solo un file nella cartella dell'autore: un record vecchio o manomesso che punta
    // alla foto di un'altra persona non deve farla sparire (VERIFICA-SICUREZZA S2).
    if (fotoDaCancellare && (!userId || !fotoDaCancellare.startsWith(`${userId}/`) || fotoDaCancellare.includes(".."))) {
      fotoDaCancellare = null;
    }
  } else {
    const { data: rec } = await supabase
      .from(tabella)
      .update({ stato, moderato_at: new Date().toISOString() })
      .eq("id", id)
      .select(tabella === "eventi" ? "user_id,image_attesa" : "id")
      .maybeSingle();
    // Locandina di un evento proposto ancora privata: al rifiuto si cancella.
    if (tabella === "eventi" && !isPub && (rec as any)?.image_attesa) {
      await cancellaFoto(supabase, "eventi", (rec as any).image_attesa, (rec as any).user_id ?? null);
    }
  }

  // Contenuto diventato pubblico: la foto esce dal bucket privato (migration 0081). Prima del post
  // Facebook, che legge l'indirizzo pubblico della foto.
  const erroreFoto = await pubblicaFotoSeServe(supabase, tabella, id);
  if (erroreFoto) {
    await tg("sendMessage", { chat_id: CHAT, text: `⚠️ Contenuto aggiornato, ma la foto non è stata pubblicata.
${tabella} ${id}
${erroreFoto}` });
  }

  // Cancella la foto dallo Storage quando non deve più esistere. Fino al 14/08/2026 il rifiuto
  // cambiava solo lo stato: il file restava scaricabile per sempre, e sono proprio le foto
  // rifiutate — scartate perché mostravano volti o targhe — quelle che non devono sopravvivere.
  // Regole d'esempio (adattale): si cancella su ogni rifiuto/rimozione, e per gli ANNUNCI ANIMALI
  // anche quando si chiudono come risolti (l'animale è stato ritrovato, la foto ha esaurito lo
  // scopo). Le foto delle segnalazioni risolte restano: servono per il "prima e dopo".
  if (cfg.bucket && (fotoDaCancellare || mediaRiga.video_path)) {
    const daRimuovere = !isPub && (stato === cfg.statoRej || (tabella === "animali" && isDone));
    if (daRimuovere) {
      // Da entrambi i bucket: la foto può essere ancora privata (rifiuto) o già pubblica (rimozione).
      // Tutte le foto e il video (migration 0084); cancellaFoto ignora i file fuori dalla cartella dell'autore.
      const error = await cancellaMediaRiga(supabase, tabella, mediaRiga, userId);
      if (error) {
        // Non blocca la moderazione, ma va saputo: un file rimasto è un file scaricabile.
        await tg("sendMessage", {
          chat_id: CHAT,
          text: `⚠️ Stato aggiornato, ma foto o video non sono stati cancellati.\n${tabella} ${id}\n${error}`,
        });
      }
    }
  }

  // "Approva + FB" (solo segnalazioni): rileggi la riga e pubblicala sulla pagina Facebook.
  if (action === "fb" && cfg.fb && !giaCosi) {
    const { data } = await supabase.from(tabella).select("*").eq("id", id).single();
    if (data) await postaSuFacebook(data, tabella);
  }

  // Notifica push all'utente sul cambio di stato della sua segnalazione/annuncio/proposta.
  if (cfg.prendibile && !giaCosi) {
    const msgUtente: Record<string, { title: string; body: string }> = {
      pubblicata: { title: "✅ Segnalazione pubblicata", body: "La tua segnalazione è stata approvata e pubblicata in bacheca." },
      rifiutata: {
        title: isRim ? "Segnalazione rimossa" : "Segnalazione non approvata",
        body: isRim ? "La tua segnalazione è stata rimossa dalla bacheca." : "La tua segnalazione non è stata approvata.",
      },
      risolta: { title: "🏁 Segnalazione risolta", body: "La tua segnalazione è stata segnata come risolta. Grazie!" },
      pubblicato: { title: "✅ Proposta pubblicata", body: "La tua proposta è stata approvata: la trovi ora sulla mappa." },
      rifiutato: {
        title: isRim ? "Proposta rimossa" : "Proposta non approvata",
        body: isRim ? "La tua proposta è stata rimossa dalla mappa." : "La tua proposta non è stata approvata.",
      },
    };
    const m = msgUtente[stato];
    // Deep-link corretto per tabella (il default di pushUtente punta a /app/segnala).
    const url = tabella === "animali" ? "/app/animali"
      : tabella === "luoghi_proposti" ? (tipoLuogo === "associazione" ? "/app/comunita" : "/app/sport")
      : undefined;
    // Testo ritoccato dall'admin: l'autore lo deve sapere, lo ritroverà diverso da come l'ha scritto.
    const body = m && modificato && isPub ? `${m.body} Abbiamo ritoccato un po' il testo.` : m?.body;
    if (m) await pushUtente(supabase, userId, { ...m, body: body!, url });
  }

  const avviso = giaCosi ? "Era già così: nessuna ripetizione"
    : action === "fb"
      ? "Pubblicata ✅ + Facebook 📘"
      : isPub
        ? "Pubblicato ✅"
        : isDone
          ? "Risolto ✔️"
          : isRim
            ? "Rimosso 🗑️"
            : "Rifiutato 🚫";
  const esito =
    action === "fb"
      ? "✅ PUBBLICATA + 📘 FACEBOOK"
      : isPub
        ? "✅ PUBBLICATO"
        : isDone
          ? "✔️ RISOLTO"
          : isRim
            ? "🗑️ RIMOSSO"
            : "🚫 RIFIUTATO";
  // Dopo la pubblicazione restano i bottoni "Risolto/a" (se previsto) + "Rimuovi";
  // dopo rifiuto/risoluzione/rimozione nessun bottone.
  const riga: { text: string; callback_data: string }[] = [];
  if (isPub && cfg.risolvibile) {
    riga.push({ text: cfg.etichettaRisolto, callback_data: `done:${tabella}:${id}` });
  }
  if (isPub) {
    riga.push({ text: "🗑️ Rimuovi", callback_data: `rim:${tabella}:${id}` });
  }
  const reply_markup = { inline_keyboard: riga.length ? [riga] : [] };
  return { avviso, esito: giaCosi ? `${esito} (era già così)` : esito, reply_markup };
}

// --- Pannello admin dell'app (/admin, migration 0078) -----------------------------------------
const CORS_APP = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
};

/**
 * Azione dal pannello admin dell'app. Stessa logica dei bottoni Telegram (`modera`, `applicaModifica`):
 * cambia solo chi la chiede. Qui l'identità la dà il token di sessione dell'utente, verificato con
 * Supabase Auth, e il permesso la tabella `amministratori`.
 * Body: { admin_app: { azione, tabella, id, testo?, risposta? } }
 *   azione: ok · fb · no · done · rim · presa · risp   —   testo: versione corretta (modifica + approva)
 */
async function azioneDaApp(req: Request, richiesta: any): Promise<Response> {
  const risposta = (dati: unknown, status = 200) => Response.json(dati, { status, headers: CORS_APP });
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await supabase.auth.getUser(token) : { data: { user: null } };
  const uid = auth?.user?.id;
  if (!uid) return risposta({ ok: false, error: "Accesso richiesto." }, 401);
  const { data: admin } = await supabase.from("amministratori").select("user_id").eq("user_id", uid).maybeSingle();
  if (!admin) return risposta({ ok: false, error: "Solo per amministratori." }, 403);

  const azione = String(richiesta?.azione ?? "");

  // «Scrivi al cittadino»: un messaggio che compare nella sua posta in app (migration 0087).
  // Non è legato per forza a un contenuto: il contesto serve solo ad aprire la cosa giusta.
  if (azione === "scrivi") {
    const destinatario = String(richiesta?.utente ?? "");
    const testo = String(richiesta?.testo ?? "").trim().slice(0, 1000);
    const contesto = richiesta?.contesto ? String(richiesta.contesto) : null;
    const contestoId = richiesta?.contesto_id ? String(richiesta.contesto_id) : null;
    if (!/^[0-9a-f-]{36}$/i.test(destinatario)) return risposta({ ok: false, error: "Destinatario non valido." }, 400);
    if (!testo) return risposta({ ok: false, error: "Scrivi il messaggio." }, 400);
    const { error } = await supabase.from("messaggi").insert({
      user_id: destinatario, testo, scritto_da: uid,
      contesto: contesto && TAVOLE[contesto] ? (contesto === "luoghi" ? "luoghi_proposti" : contesto) : null,
      contesto_id: contestoId && /^[0-9a-f-]{36}$/i.test(contestoId) ? contestoId : null,
    });
    if (error) return risposta({ ok: false, error: error.message }, 500);
    await pushUtente(supabase, destinatario, {
      title: "✉️ Messaggio da Esempiopoli.city", body: testo.slice(0, 120), url: "/app/posta",
    });
    await tg("sendMessage", { chat_id: CHAT, text: `📱 Dall'app · messaggio a un cittadino\n${testo.slice(0, 200)}` });
    return risposta({ ok: true, esito: "✉️ MESSAGGIO INVIATO" });
  }

  const tabella = String(richiesta?.tabella ?? "");
  const id = String(richiesta?.id ?? "");
  const cfg = TAVOLE[tabella];
  if (!cfg || !TABELLE_MODIFICA[tabella] || !/^[0-9a-f-]{36}$/i.test(id)) {
    return risposta({ ok: false, error: "Contenuto non valido." }, 400);
  }
  const conPresa = tabella === "segnalazioni" || tabella === "animali";
  const ammesse = ["ok", "no", "rim", ...(cfg.fb ? ["fb"] : []), ...(cfg.risolvibile ? ["done"] : []), ...(conPresa ? ["presa", "risp"] : [])];
  if (!ammesse.includes(azione)) return risposta({ ok: false, error: "Azione non disponibile per questo contenuto." }, 400);

  let esito: string;
  if (azione === "presa") {
    const { data: rec } = await supabase.from(tabella)
      .update({ stato: "in_carico", moderato_at: new Date().toISOString() })
      .eq("id", id).in("stato", ["in_attesa", "pubblicata"]).select("user_id").maybeSingle();
    if (!rec) return risposta({ ok: false, error: "Già gestito." }, 409);
    await pubblicaFotoSeServe(supabase, tabella, id);
    await pushUtente(supabase, (rec as any).user_id, {
      title: "📥 Presa in carico",
      body: "La tua segnalazione è stata presa in carico. Ti aggiorneremo sugli sviluppi.",
      url: tabella === "animali" ? "/app/animali" : "/app/segnalazioni",
    });
    esito = "📥 PRESA IN CARICO";
  } else if (azione === "risp") {
    const testo = String(richiesta?.risposta ?? "").trim().slice(0, 1000);
    if (!testo) return risposta({ ok: false, error: "Scrivi l'aggiornamento." }, 400);
    const { data: rec } = await supabase.from(tabella)
      .update({ risposta: testo, risposta_at: new Date().toISOString() })
      .eq("id", id).select("user_id").maybeSingle();
    await pushUtente(supabase, (rec as any)?.user_id, {
      title: "🔔 Aggiornamento", body: testo, url: tabella === "animali" ? "/app/animali" : "/app/segnalazioni",
    });
    esito = "✍️ AGGIORNAMENTO INVIATO";
  } else {
    const modificato = typeof richiesta?.testo === "string";
    if (modificato) {
      if (azione !== "ok" && azione !== "fb") return risposta({ ok: false, error: "La modifica vale solo per approvare." }, 400);
      const salvato = await applicaModifica(supabase, tabella, id, richiesta.testo);
      if (!salvato.ok) return risposta({ ok: false, error: salvato.errore }, 400);
    }
    esito = (await modera(supabase, azione, tabella, cfg, id, modificato)).esito + (modificato ? " (testo corretto)" : "");
  }

  // Nel chat del bot la scheda di questo contenuto resta con i bottoni: almeno si sa che è gestito.
  await tg("sendMessage", { chat_id: CHAT, text: `📱 Dall'app · ${cfg.titolo}\n— ${esito}\nid ${id.slice(0, 8)}` });
  return risposta({ ok: true, esito });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_APP });
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* no body */
  }

  if (body.admin_app) return await azioneDaApp(req, body.admin_app);

  // --- 0) Admin: ri-registra il webhook Telegram col secret corrente (MOD_SECRET) ---
  // Da usare dopo aver ruotato MOD_SECRET: la funzione usa il bot token che ha in env,
  // quindi NON serve il bot token a mano. Una tantum:
  //   curl -X POST ".../segnalazioni-moderazione?admin=resetwebhook" -H "x-mod-secret: <MOD_SECRET>"
  if (new URL(req.url).searchParams.get("admin") === "resetwebhook") {
    if (req.headers.get("x-mod-secret") !== SECRET) {
      return new Response("forbidden", { status: 401 });
    }
    const info = await (await fetch(api("getWebhookInfo"))).json();
    const url = info?.result?.url;
    if (!url) {
      return Response.json({ ok: false, motivo: "nessun webhook attuale da reimpostare" }, { status: 400 });
    }
    const payload: Record<string, unknown> = { url, secret_token: SECRET };
    if (Array.isArray(info.result.allowed_updates) && info.result.allowed_updates.length) {
      payload.allowed_updates = info.result.allowed_updates;
    }
    const res = await fetch(api("setWebhook"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = await res.json();
    return Response.json({ ok: out.ok === true, telegram: out });
  }

  // --- 0b) Admin: ri-pubblica gli eventi proposti con bottone "🗑️ Rimuovi" ---
  //   curl -X POST ".../segnalazioni-moderazione?admin=eventiproposti" -H "x-mod-secret: <MOD_SECRET>"
  // (oppure manda /eventi nel chat admin, vedi sotto)
  if (new URL(req.url).searchParams.get("admin") === "eventiproposti") {
    if (req.headers.get("x-mod-secret") !== SECRET) {
      return new Response("forbidden", { status: 401 });
    }
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
    await inviaGestioneEventi(supabase);
    return Response.json({ ok: true });
  }

  // --- 0c) Admin: elenca le segnalazioni in coda + pubblicate (con Rimuovi) ---
  //   curl -X POST ".../segnalazioni-moderazione?admin=segnalazioni" -H "x-mod-secret: <MOD_SECRET>"
  // (oppure manda /segnalazioni nel chat admin)
  if (new URL(req.url).searchParams.get("admin") === "segnalazioni") {
    if (req.headers.get("x-mod-secret") !== SECRET) {
      return new Response("forbidden", { status: 401 });
    }
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
    await inviaGestioneSegnalazioni(supabase);
    return Response.json({ ok: true });
  }

  // --- 0d) Admin: elenca animali / news (in coda + pubblicati con Rimuovi) ---
  //   curl -X POST ".../segnalazioni-moderazione?admin=animali" -H "x-mod-secret: <MOD_SECRET>"
  //   curl -X POST ".../segnalazioni-moderazione?admin=news"    -H "x-mod-secret: <MOD_SECRET>"
  {
    const adminQ = new URL(req.url).searchParams.get("admin");
    if (adminQ === "animali" || adminQ === "news" || adminQ === "feedback") {
      if (req.headers.get("x-mod-secret") !== SECRET) {
        return new Response("forbidden", { status: 401 });
      }
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      if (adminQ === "animali") await inviaGestioneAnimali(supabase);
      else if (adminQ === "feedback") await inviaGestioneFeedback(supabase);
      else await inviaGestioneNews(supabase);
      return Response.json({ ok: true });
    }
  }

  // --- 1.5) Comando testuale /eventi (o /rimuovi) nel chat admin ---
  // Ripropone gli eventi proposti pubblicati con il bottone Rimuovi. Richiede che il
  // webhook riceva gli update "message" (vedi nota deploy); altrimenti usare ?admin=eventiproposti.
  if (body.message?.text) {
    if (req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
      return new Response("forbidden", { status: 401 });
    }
    // ⚠️ Il secret token NON identifica il mittente: Telegram lo mette su OGNI update di questo
    // bot, compresi i messaggi in DM di un utente qualunque che ne indovini lo username. Senza
    // questo confronto chiunque potrebbe mandare `/emergenza` e far comparire il banner rosso con
    // sirena a TUTTI i cittadini iscritti. Solo la chat dell'admin comanda.
    if (!daAdmin(body.message)) return new Response("ok");

    const replyText: string = body.message.reply_to_message?.text || "";

    // Emergenza/avviso da menu: l'admin ha toccato il pulsante, il bot ha chiesto il testo via
    // force_reply (marcatore [#EMERG] o [#AVVISO]); ora arriva il testo.
    if (/\[#EMERG\]/.test(replyText) || /\[#AVVISO\]/.test(replyText)) {
      const liv: "emergenza" | "avviso" = /\[#AVVISO\]/.test(replyText) ? "avviso" : "emergenza";
      const msg = String(body.message.text).trim();
      if (!msg || msg === "-") {
        await tg("sendMessage", { chat_id: body.message.chat.id, text: "Annullato (testo vuoto)." });
        return new Response("ok");
      }
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      const n = await broadcastEmergenza(supabase, msg.slice(0, 500), liv);
      const et = liv === "emergenza" ? "🚨 Emergenza" : "📢 Avviso";
      await tg("sendMessage", { chat_id: body.message.chat.id, text: `${et} pubblicato in Home.\nNotifiche push inviate: ${n}.\nPer chiudere: /stop_emergenza` });
      return new Response("ok");
    }

    // ✏️ Testo corretto: l'admin ha toccato "Modifica e approva" / "Modifica + FB" e risponde al
    // messaggio col marcatore [#MOD <ok|fb> <tabella> <id> <scheda>]. Salva e approva.
    const mMod = replyText.match(MARCATORE_MODIFICA);
    if (mMod && TAVOLE[mMod[2]]) {
      const [, azione, tab, rid, scheda] = mMod;
      const chat = body.message.chat.id;
      const raw = String(body.message.text).trim();
      if (raw === "-") {
        await tg("sendMessage", { chat_id: chat, text: "Modifica annullata: la scheda resta da moderare." });
        return new Response("ok");
      }
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      const salvato = await applicaModifica(supabase, tab, rid, raw);
      if (!salvato.ok) {
        await tg("sendMessage", {
          chat_id: chat,
          text: `⚠️ ${salvato.errore}
Puoi rispondere di nuovo al messaggio di modifica.`,
        });
        return new Response("ok");
      }
      const { esito, reply_markup } = await modera(supabase, azione, tab, TAVOLE[tab], rid, true);
      // La scheda originale perde i bottoni (è gestita); l'esito con Risolta/Rimuovi arriva qui sotto.
      await tg("editMessageReplyMarkup", {
        chat_id: chat, message_id: Number(scheda), reply_markup: { inline_keyboard: [] },
      });
      await tg("sendMessage", {
        chat_id: chat,
        reply_to_message_id: Number(scheda),
        allow_sending_without_reply: true,
        disable_web_page_preview: true,
        text: `— ✏️ ${esito} con il testo corretto:\n\n${salvato.testo.slice(0, 3500)}`,
        reply_markup,
      });
      return new Response("ok");
    }

    // Ricerca utente: l'admin ha toccato "🔍 Cerca utente" e ora arriva il testo da cercare.
    if (replyText.includes(MARCATORE_CERCA)) {
      const q = String(body.message.text).trim().slice(0, 80);
      await inviaSchedeUtenti(createClient(SUPABASE_URL, SERVICE_KEY), tg, String(body.message.chat.id), { q, lim: 10 });
      return new Response("ok");
    }

    // Risposta a un suggerimento/feedback: l'admin ha toccato un bottone (presa/impl/ko), il bot ha
    // chiesto un commento via force_reply (prompt con marcatore [#FB <id> <stato>]); ora arriva il testo.
    const mFb = replyText.match(/\[#FB ([0-9a-fA-F-]{36}) (presa|impl|ko)\]/);
    if (mFb) {
      const id = mFb[1];
      const statoDb = mFb[2] === "presa" ? "in_carico" : mFb[2] === "impl" ? "implementato" : "ko";
      const raw = String(body.message.text).trim();
      const commento = raw === "-" ? null : raw.slice(0, 1000);
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      const { data: fb } = await supabase
        .from("feedback")
        .update({ stato: statoDb, risposta: commento, risposta_at: new Date().toISOString() })
        .eq("id", id)
        .select("user_id")
        .single();
      const titolo = statoDb === "in_carico" ? "📥 Suggerimento preso in carico"
        : statoDb === "implementato" ? "✅ Suggerimento implementato!"
        : "Suggerimento non accolto";
      const corpoDefault = statoDb === "in_carico" ? "Lo stiamo valutando, grazie!"
        : statoDb === "implementato" ? "Grazie, il tuo suggerimento è stato realizzato!"
        : "Grazie comunque per il contributo.";
      await pushUtente(supabase, (fb as any)?.user_id, {
        title: titolo,
        body: commento || corpoDefault,
        url: "/app/feedback",
      });
      await tg("sendMessage", {
        chat_id: body.message.chat.id,
        text: `✅ Risposta registrata (${statoDb})${(fb as any)?.user_id ? " e notificata all'utente" : ""}.`,
      });
      return new Response("ok");
    }

    // Risposta libera dell'admin a una segnalazione/annuncio: l'admin ha toccato "✍️ Rispondi" e ora
    // arriva il testo (marcatore [#RISP <tabella> <id>]). Salva la risposta e la notifica all'utente.
    const mRisp = replyText.match(/\[#RISP (segnalazioni|animali) ([0-9a-fA-F-]{36})\]/);
    if (mRisp) {
      const tab = mRisp[1];
      const rid = mRisp[2];
      const raw = String(body.message.text).trim();
      if (!raw || raw === "-") {
        await tg("sendMessage", { chat_id: body.message.chat.id, text: "Annullato (nessuna risposta inviata)." });
        return new Response("ok");
      }
      const commento = raw.slice(0, 1000);
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      const { data: rec } = await supabase
        .from(tab)
        .update({ risposta: commento, risposta_at: new Date().toISOString() })
        .eq("id", rid)
        .select("user_id")
        .single();
      await pushUtente(supabase, (rec as any)?.user_id, {
        title: "🔔 Aggiornamento",
        body: commento,
        url: tab === "animali" ? "/app/animali" : "/app/segnalazioni",
      });
      await tg("sendMessage", {
        chat_id: body.message.chat.id,
        text: `✅ Aggiornamento inviato all'utente${(rec as any)?.user_id ? " (notifica push)" : " (utente senza notifiche attive)"}.`,
      });
      return new Response("ok");
    }

    // Avvisi a tutti: /emergenza <testo> (rosso+sirena) · /avviso <testo> (verde, pubblica utilità)
    // · /stop_emergenza toglie il banner. (Gestito prima del lowercase per conservare maiuscole/accenti.)
    const rawMsg = String(body.message.text).trim();
    if (/^\/stop_emergenza\b/i.test(rawMsg)) {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await chiudiEmergenza(supabase);
      await tg("sendMessage", { chat_id: body.message.chat.id, text: "✅ Avviso chiuso: banner rimosso dalla Home." });
      return new Response("ok");
    }
    const mAvv = rawMsg.match(/^\/(emergenza|avviso)\b([\s\S]*)$/i);
    if (mAvv) {
      const liv: "emergenza" | "avviso" = mAvv[1].toLowerCase() === "avviso" ? "avviso" : "emergenza";
      const msg = mAvv[2].trim();
      if (!msg) {
        await tg("sendMessage", { chat_id: body.message.chat.id, text: `Uso: /${liv} <testo>\nPer togliere: /stop_emergenza` });
        return new Response("ok");
      }
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      const n = await broadcastEmergenza(supabase, msg.slice(0, 500), liv);
      const et = liv === "emergenza" ? "🚨 Emergenza" : "📢 Avviso";
      await tg("sendMessage", { chat_id: body.message.chat.id, text: `${et} pubblicato in Home.\nNotifiche push inviate: ${n}.\nPer chiudere: /stop_emergenza` });
      return new Response("ok");
    }

    const txt = String(body.message.text).trim().toLowerCase();
    if (txt === "/menu" || txt === "/start") {
      // registra i comandi nel menu di Telegram (idempotente) + mostra i pulsanti
      await tg("setMyCommands", {
        commands: [
          { command: "menu", description: "Pannello admin (pulsanti)" },
          { command: "segnalazioni", description: "Segnalazioni pendenti" },
          { command: "richieste", description: "Richieste modifiche app (in attesa/in carico)" },
          { command: "news", description: "News pendenti" },
          { command: "stats", description: "Statistiche" },
          { command: "utenti", description: "Utenti: cerca, sospendi, riattiva" },
          { command: "limbo", description: "Contenuti fermati dal filtro parole" },
          { command: "comunicati", description: "Comunicati stampa in attesa e pubblicati" },
          { command: "emergenza", description: "Avviso di emergenza (rosso + sirena)" },
          { command: "avviso", description: "Avviso di pubblica utilità (verde)" },
        ],
      });
      await inviaMenu();
    } else if (txt === "/stats" || txt === "/statistiche") {
      await inviaStats();
    } else if (txt === "/utenti") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaUtenti(supabase);
    } else if (txt === "/eventi" || txt === "/rimuovi") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaGestioneEventi(supabase);
    } else if (txt === "/segnalazioni") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaGestioneSegnalazioni(supabase);
    } else if (txt === "/animali") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaGestioneAnimali(supabase);
    } else if (txt === "/richieste" || txt === "/feedback" || txt === "/suggerimenti") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaGestioneFeedback(supabase);
    } else if (txt === "/news") {
      const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
      await inviaGestioneNews(supabase);
    } else if (txt === "/limbo") {
      await inviaLimbo(createClient(SUPABASE_URL, SERVICE_KEY), tg, CHAT);
    } else if (txt === "/comunicati") {
      await inviaGestioneComunicati(createClient(SUPABASE_URL, SERVICE_KEY));
    }
    return new Response("ok");
  }

  // --- 2) Callback dai bottoni Telegram ---
  if (body.callback_query) {
    if (req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
      return new Response("forbidden", { status: 401 });
    }
    // Stessa ragione del ramo messaggi: i bottoni approvano/rifiutano contenuti pubblici,
    // non possono essere premuti da chi non è l'admin.
    if (!daAdmin(body.callback_query.message)) return new Response("ok");
    const cq = body.callback_query;
    const parti = String(cq.data || "").split(":");
    const action = parti[0];
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    // Menu admin: pulsanti del pannello (/menu)
    if (action === "menu") {
      await tg("answerCallbackQuery", { callback_query_id: cq.id });
      const what = parti[1];
      if (what === "segn") await inviaGestioneSegnalazioni(supabase);
      else if (what === "fb") await inviaGestioneFeedback(supabase);
      else if (what === "news") await inviaGestioneNews(supabase);
      else if (what === "stats") await inviaStats();
      else if (what === "utenti") await inviaUtenti(supabase);
      else if (what === "limbo") await inviaLimbo(supabase, tg, CHAT);
      else if (what === "com") await inviaGestioneComunicati(supabase);
      else if (what === "emerg") {
        await tg("sendMessage", {
          chat_id: cq.message.chat.id,
          text: "🚨 Rispondi a QUESTO messaggio col testo dell'EMERGENZA (banner rosso + sirena + notifica a tutti).\n\n[#EMERG]",
          reply_markup: { force_reply: true, input_field_placeholder: "Testo dell'emergenza…" },
        });
      } else if (what === "avviso") {
        await tg("sendMessage", {
          chat_id: cq.message.chat.id,
          text: "📢 Rispondi a QUESTO messaggio col testo dell'AVVISO di pubblica utilità (banner verde + notifica a tutti).\n\n[#AVVISO]",
          reply_markup: { force_reply: true, input_field_placeholder: "Testo dell'avviso…" },
        });
      }
      return new Response("ok");
    }

    // Utenti: ricerca e liste
    if (action === "ucerca") {
      await tg("answerCallbackQuery", { callback_query_id: cq.id });
      await tg("sendMessage", {
        chat_id: cq.message.chat.id,
        text: `🔍 Rispondi a QUESTO messaggio con l'email o il nome (anche solo una parte).\n\n${MARCATORE_CERCA}`,
        reply_markup: { force_reply: true, input_field_placeholder: "email o nome…" },
      });
      return new Response("ok");
    }
    if (action === "uultimi" || action === "usospesi") {
      await tg("answerCallbackQuery", { callback_query_id: cq.id });
      await inviaSchedeUtenti(supabase, tg, String(cq.message.chat.id),
        action === "usospesi" ? { soloSospesi: true, lim: 25 } : { lim: 10 });
      return new Response("ok");
    }
    if (action === "uannulla") {
      await annullaAzioneUtente(supabase, tg, cq, parti[1]);
      return new Response("ok");
    }
    // Utenti: sospendi / sospendi e nascondi (con conferma) / riattiva
    if (await gestisciAzioneUtente(supabase, tg, cq, action, parti[1] ?? "")) {
      return new Response("ok");
    }

    // Limbo: 🔓 Rilascia (lib:<tabella>:<id>) · 🗑 Scarta (lsc:<tabella>:<id>)
    if ((action === "lib" || action === "lsc") && TABELLE_LIMBO[parti[1]]) {
      const tab = parti[1];
      const rid = parti[2];
      const m = cq.message;
      if (action === "lsc") {
        const ok = await scartaDaLimbo(supabase, tab, rid);
        await tg("answerCallbackQuery", { callback_query_id: cq.id, text: ok ? "Scartato 🗑" : "Già gestito" });
        if (m) await tg("editMessageText", { chat_id: m.chat.id, message_id: m.message_id, text: `${m.text || ""}\n\n— ${ok ? "🗑 SCARTATO" : "già gestito"}` });
        return new Response("ok");
      }
      const riga = await rilasciaDaLimbo(supabase, tab, rid);
      if (!riga) {
        await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Già gestito" });
        return new Response("ok");
      }
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Rilasciato 🔓" });
      if (m) await tg("editMessageText", { chat_id: m.chat.id, message_id: m.message_id, text: `${m.text || ""}\n\n— 🔓 RILASCIATO: scheda di moderazione qui sotto` });
      // La scheda che sarebbe arrivata al momento dell'invio, se il filtro non l'avesse fermato.
      if (tab === "segnalazioni" || tab === "animali") {
        const { cfg } = cfgPer(tab);
        await notificaAdmin(tab, cfg, riga);
      } else if (tab === "feedback") {
        await tg("sendMessage", { chat_id: CHAT, text: "🔓 Suggerimento rilasciato: lo trovi con /richieste insieme agli altri da gestire." });
      } else {
        const email = await emailDi(supabase, riga.user_id ?? null, new Map());
        const s = schedaRilasciato(tab, riga, email);
        await tg("sendMessage", { chat_id: CHAT, text: s.text, reply_markup: s.reply_markup });
      }
      return new Response("ok");
    }

    // Traffico: bottone "Posta su Facebook" su una tratta bloccata (fbtraffico:<id>)
    if (action === "fbtraffico") {
      const id = parti[1];
      // Prima l'avviso che si ha davanti (com'era quando è stato rilevato), poi — solo se non si
      // riesce a rileggerlo — lo stato attuale della tratta.
      let message = fbDaAvviso(cq.message?.text ?? "", cq.message?.date);
      if (!message) {
        const { data: t } = await supabase
          .from("traffico").select("nome,stato_segmenti").eq("id", id).single();
        if (t) message = await buildFbMessageTraffico(t.nome, t.stato_segmenti);
      }
      if (message && MAKE_WEBHOOK_URL) await postWebhook(MAKE_WEBHOOK_URL, { message, hasPhoto: false }, "Make");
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
      return new Response("ok");
    }

    // Feedback: risposta a 3 stati (fbr:<presa|impl|ko>:<id>). Il bot chiede il commento via
    // force_reply; il testo verrà gestito nel ramo body.message (marcatore [#FB id stato]).
    if (action === "fbr") {
      const stato = parti[1];
      const fid = parti[2];
      const label = stato === "presa" ? "Presa in carico" : stato === "impl" ? "Implementato" : "KO";
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: `${label} — scrivi il commento` });
      await tg("sendMessage", {
        chat_id: cq.message.chat.id,
        text: `✍️ Risposta al suggerimento — "${label}".\nRispondi a QUESTO messaggio col commento per l'utente (oppure "-" per nessun commento).\n\n[#FB ${fid} ${stato}]`,
        reply_markup: { force_reply: true, input_field_placeholder: "Commento per l'utente…" },
      });
      return new Response("ok");
    }

    // Risposta libera dell'amministrazione all'utente su una segnalazione/annuncio (risp:<tabella>:<id>).
    // Il bot chiede il testo via force_reply; verrà gestito nel ramo body.message (marcatore [#RISP tab id]).
    if (action === "risp") {
      const tab = parti[1];
      const rid = parti[2];
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Scrivi l'aggiornamento per l'utente" });
      await tg("sendMessage", {
        chat_id: cq.message.chat.id,
        text: `✍️ Aggiornamento per l'utente (es. "ci stanno lavorando").\nRispondi a QUESTO messaggio col testo (oppure "-" per annullare).\n\n[#RISP ${tab} ${rid}]`,
        reply_markup: { force_reply: true, input_field_placeholder: "Aggiornamento per l'utente…" },
      });
      return new Response("ok");
    }

    // Feedback/ticket: vecchio bottone "Segna risolto" (fbk:<id>) — retro-compatibilità
    if (action === "fbk") {
      const id = parti[1];
      await supabase.from("feedback")
        .update({ stato: "risolto", risolto_at: new Date().toISOString() }).eq("id", id);
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Segnato come risolto ✅" });
      const m = cq.message;
      if (m) {
        await tg("editMessageText", {
          chat_id: m.chat.id, message_id: m.message_id,
          text: `${m.text || ""}\n\n— ✅ RISOLTO`,
          reply_markup: { inline_keyboard: [] },
        });
      }
      return new Response("ok");
    }

    // Azioni "bulk" dal digest news: puball:tabella / scartall:tabella
    if (action === "puball" || action === "scartall") {
      const { nome: tab } = cfgPer(parti[1]);
      const nuovo = action === "puball" ? "pubblicata" : "rifiutata";
      await supabase
        .from(tab)
        .update({ stato: nuovo, moderato_at: new Date().toISOString() })
        .eq("stato", "in_attesa");
      await tg("answerCallbackQuery", {
        callback_query_id: cq.id,
        text: action === "puball" ? "Pubblicate tutte ✅" : "Scartate tutte 🗑",
      });
      const m = cq.message;
      if (m) {
        await tg("editMessageText", {
          chat_id: m.chat.id,
          message_id: m.message_id,
          text: `${m.text || ""}\n\n— ${action === "puball" ? "✅ TUTTE PUBBLICATE" : "🗑 TUTTE SCARTATE"}`,
          reply_markup: { inline_keyboard: [] },
        });
      }
      return new Response("ok");
    }

    // ✏️ Modifica e approva (mod:<tabella>:<id>) · ✏️ Modifica + FB (modfb:<tabella>:<id>):
    // il bot manda il testo da correggere; l'approvazione arriva con la risposta (ramo messaggi, [#MOD …]).
    if (action === "mod" || action === "modfb") {
      const esitoRichiesta = await chiediModifica(
        supabase, tg, cq.message.chat.id, parti[1], parti[2], action === "modfb", cq.message.message_id,
      );
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: esitoRichiesta });
      return new Response("ok");
    }

    // formato nuovo: action:tabella:id — vecchio (retro-compat): action:id (= segnalazioni)
    const { nome: tabella, cfg } = cfgPer(parti.length >= 3 ? parti[1] : "segnalazioni");
    const id = parti.length >= 3 ? parti[2] : parti[1];

    // "Presa in carico": stato intermedio + push all'utente. Restano i bottoni per concludere.
    if (action === "presa" && cfg.prendibile) {
      const { data: rec } = await supabase
        .from(tabella)
        .update({ stato: "in_carico", moderato_at: new Date().toISOString() })
        .eq("id", id)
        .neq("stato", "in_carico")   // già in carico: niente seconda notifica all'autore
        .select("user_id")
        .maybeSingle();
      // Una segnalazione presa in carico è visibile a tutti: la foto va pubblicata.
      if (rec) await pubblicaFotoSeServe(supabase, tabella, id);
      if (rec) {
        await pushUtente(supabase, (rec as any)?.user_id, {
          title: "📥 Presa in carico",
          body: "La tua segnalazione è stata presa in carico. Ti aggiorneremo sugli sviluppi.",
        });
      }
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Presa in carico 📥" });
      const m = cq.message;
      if (m) {
        // Dopo la presa in carico resta tutto tranne "Presa in carico" (l'aggiornamento serve ancora).
        const reply_markup = tastieraModerazione(tabella, id, { fb: cfg.fb, prendibile: true });
        reply_markup.inline_keyboard = reply_markup.inline_keyboard
          .map((r) => r.filter((b) => !b.callback_data.startsWith("presa:")))
          .filter((r) => r.length);
        const suffix = `\n\n— 📥 PRESA IN CARICO`;
        if (m.photo) {
          await tg("editMessageCaption", { chat_id: m.chat.id, message_id: m.message_id, caption: `${m.caption || ""}${suffix}`, reply_markup });
        } else {
          await tg("editMessageText", { chat_id: m.chat.id, message_id: m.message_id, text: `${m.text || ""}${suffix}`, reply_markup });
        }
      }
      return new Response("ok");
    }

    const { avviso, esito, reply_markup } = await modera(supabase, action, tabella, cfg, id);
    await tg("answerCallbackQuery", { callback_query_id: cq.id, text: avviso });

    const msg = cq.message;
    if (msg) {
      if (msg.photo) {
        await tg("editMessageCaption", {
          chat_id: msg.chat.id,
          message_id: msg.message_id,
          caption: `${msg.caption || ""}\n\n— ${esito}`,
          reply_markup,
        });
      } else {
        await tg("editMessageText", {
          chat_id: msg.chat.id,
          message_id: msg.message_id,
          text: `${msg.text || ""}\n\n— ${esito}`,
          reply_markup,
        });
      }
    }
    return new Response("ok");
  }

  // --- 1) Nuovo record (trigger DB su segnalazioni o animali) ---
  if (req.headers.get("x-mod-secret") === SECRET && body.record) {
    const { nome: tabella, cfg } = cfgPer(body.tabella);
    await notificaAdmin(tabella, cfg, body.record);
    return new Response("ok");
  }

  // --- 1a) Riepilogo settimanale del limbo (cron del lunedì, docs/cron-limbo-settimanale.sql) ---
  if (req.headers.get("x-mod-secret") === SECRET && body.limbo_settimanale) {
    await inviaLimbo(createClient(SUPABASE_URL, SERVICE_KEY), tg, CHAT, true);
    return Response.json({ ok: true });
  }

  // --- 1b) Solleciti: re-notifica i record rimasti in_attesa oltre 3h (loop anti-buco) ---
  // Chiamata dal cron con header x-mod-secret e body { sollecita: true }. Silenzio 22:00–08:00
  // (Europe/Rome): di notte non si invia (i record verranno ripresi alla prima esecuzione diurna).
  if (req.headers.get("x-mod-secret") === SECRET && body.sollecita) {
    const oraRoma = Number(
      new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(new Date()),
    );
    if (oraRoma < 8 || oraRoma >= 22) {
      return Response.json({ ok: true, skip: "orario notturno" });
    }
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
    const soglia = new Date(Date.now() - 3 * 3600_000).toISOString();
    let rinotificati = 0;
    for (const tabella of ["segnalazioni", "animali"]) {
      const cfg = TAVOLE[tabella];
      const { data: righe } = await supabase
        .from(tabella)
        .select("*")
        .eq("stato", "in_attesa")
        .lt("created_at", soglia);
      // Filtro sollecitato_at lato codice: evita problemi col timestamp nel filtro .or di PostgREST.
      const daRinotificare = (righe ?? []).filter(
        (x: any) => !x.sollecitato_at || x.sollecitato_at < soglia,
      );
      for (const r of daRinotificare) {
        await notificaAdmin(tabella, cfg, r as any, true);
        await supabase.from(tabella).update({ sollecitato_at: new Date().toISOString() }).eq("id", (r as any).id);
        rinotificati++;
      }
    }
    return Response.json({ ok: true, rinotificati });
  }

  return new Response("forbidden", { status: 401 });
});
