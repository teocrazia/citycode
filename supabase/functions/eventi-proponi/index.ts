// Esempiopoli.city — "Proponi un evento" (Edge Function, Deno). Endpoint PUBBLICO.
//
// Riceve dal sito un evento proposto da un cittadino, lo inserisce in public.eventi con
// stato 'in_attesa' (fonte "Segnalato dai cittadini") e manda l'annuncio al chat admin su
// Telegram con i bottoni Approva/Rifiuta (callback ok:eventi:id / no:eventi:id, gestiti dalla
// function segnalazioni-moderazione). NIENTE post Facebook ad-hoc: una volta approvato l'evento
// entra nella sezione e nella rassegna FB.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID.
// Endpoint pubblico (no x-mod-secret): lo chiama il browser. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { inLimbo, rispostaInvioBloccato, tastieraModerazione } from "../_shared/moderazione.ts";
import { urlFirmato } from "../_shared/foto-attesa.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // `authorization` è indispensabile: il client manda il token della sessione. Senza, il preflight
  // fallisce e il browser mostra solo "Failed to fetch" (regressione del 03/07/2026, commit b8cb215).
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const clip = (s: unknown, n: number) =>
  typeof s === "string" ? s.trim().slice(0, n) : null;

// L'input <input type="datetime-local"> manda un orario "ingenuo" (senza fuso), es.
// "2026-07-20T21:00" — è l'ora sul MURO in Italia, non UTC. `new Date(stringaSenzaOffset)`
// la interpreta come ora LOCALE DEL RUNTIME che esegue il parsing: sul server (Deno Deploy) il
// fuso è UTC, non Europe/Rome → un evento delle 21:00 diventava 21:00 UTC = 23:00 in Italia
// (+2h in estate/CEST, +1h in inverno/CET). Conversione corretta: interpretiamo la stringa come
// ora locale di Europe/Rome (gestendo CET/CEST automaticamente) e la convertiamo in UTC vero.
function romaLocaleAUtcIso(naive: string): string | null {
  const m = naive.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  // 1° tentativo: trattiamo i numeri come se fossero già UTC.
  const guessUtcMs = Date.UTC(y, mo - 1, d, h, mi);
  // Scopriamo che ora è quell'istante a Roma, per calcolare l'offset reale in quel momento.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Rome", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(guessUtcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const oraRoma = get("hour") === 24 ? 0 : get("hour"); // mezzanotte a volte formattata "24"
  const romaComeSeUtcMs = Date.UTC(get("year"), get("month") - 1, get("day"), oraRoma, get("minute"));
  const offsetMs = romaComeSeUtcMs - guessUtcMs; // offset di Roma da UTC in quell'istante
  return new Date(guessUtcMs - offsetMs).toISOString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  const titolo = clip(body.titolo, 140);
  const luogo = clip(body.luogo, 160);
  const descrizioneIn = clip(body.descrizione, 1200);
  const proposto_da = clip(body.proposto_da, 80);
  const inizio = clip(body.inizio, 40); // datetime-local
  // Locandina: percorso nel bucket PRIVATO eventi-attesa (migration 0081). Un URL qualsiasi non si
  // accetta più: la locandina diventa pubblica solo all'approvazione.
  const image_path = clip(body.image_path, 200);
  const ingresso = body.ingresso === "pagamento" ? "pagamento" : body.ingresso === "gratuito" ? "gratuito" : null;

  // Campi obbligatori: titolo (nome), data, luogo, ingresso.
  if (!titolo || titolo.length < 4) {
    return Response.json({ ok: false, error: "Il nome dell'evento è obbligatorio." }, { status: 400, headers: cors });
  }
  if (!luogo) {
    return Response.json({ ok: false, error: "Il luogo è obbligatorio." }, { status: 400, headers: cors });
  }
  if (!ingresso) {
    return Response.json({ ok: false, error: "Indica se l'ingresso è gratuito o a pagamento." }, { status: 400, headers: cors });
  }

  let inizioIso: string | null = null;
  if (inizio) {
    inizioIso = romaLocaleAUtcIso(inizio);
  }
  if (!inizioIso) {
    return Response.json({ ok: false, error: "La data dell'evento è obbligatoria." }, { status: 400, headers: cors });
  }

  // L'info ingresso entra nella descrizione (così compare in sezione, FB e rassegna).
  const tagIngresso = ingresso === "gratuito" ? "🎟️ Ingresso gratuito" : "🎟️ Ingresso a pagamento";
  const descrizione = descrizioneIn ? `${tagIngresso}\n${descrizioneIn}` : tagIngresso;

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Utente proponente dal token JWT (non spoofabile). OBBLIGATORIO da settembre 2026: senza un
  // account non si possono applicare regolamento e sospensioni, quindi niente proposte anonime.
  let user_id: string | null = null;
  let account: string | null = null;
  let nomeAccount: string | null = null;
  const authz = req.headers.get("Authorization");
  if (authz?.startsWith("Bearer ")) {
    try {
      const { data: u } = await supa.auth.getUser(authz.slice(7));
      user_id = u.user?.id ?? null;
      // Nome e email dell'account: nella scheda di moderazione servono a capire CHI propone,
      // perché «proposto da» è un campo scritto a mano e può dire qualsiasi cosa.
      account = u.user?.email ?? null;
      nomeAccount = (u.user?.user_metadata?.full_name ?? u.user?.user_metadata?.name ?? null) as string | null;
    } catch { /* token non valido → user_id resta null */ }
  }

  if (!user_id) {
    return Response.json({ ok: false, error: "Per proporre un evento devi aver effettuato l'accesso." }, { status: 401, headers: cors });
  }
  if (image_path && !new RegExp(`^${user_id}/[\\w.-]+$`).test(image_path)) {
    return Response.json({ ok: false, error: "Locandina non valida: caricala di nuovo." }, { status: 400, headers: cors });
  }

  // Freno anti-flood: se la coda di moderazione è già piena, rifiuta (evita di gonfiare la tabella).
  const { count } = await supa
    .from("eventi").select("id", { count: "exact", head: true }).eq("stato", "in_attesa");
  if ((count ?? 0) >= 50) {
    return Response.json({ ok: false, error: "Troppe proposte in attesa di verifica, riprova più tardi." }, { status: 429, headers: cors });
  }

  const { data, error } = await supa
    .from("eventi")
    .insert({
      titolo,
      descrizione,
      luogo,
      inizio: inizioIso,
      fonte: "Segnalato dai cittadini",
      url: null,
      image_url: null,
      image_attesa: image_path || null,
      stato: "in_attesa",
      proposto_da,
      user_id,
    })
    .select("id,stato")
    .single();

  const bloccato = rispostaInvioBloccato(error, cors);
  if (bloccato) return bloccato;
  if (error || !data) {
    return Response.json({ ok: false, error: error?.message ?? "Inserimento non riuscito." }, { status: 500, headers: cors });
  }

  // Filtro parole (migration 0076): in limbo → niente Telegram, e all'utente la risposta di sempre.
  if (inLimbo(data)) return Response.json({ ok: true }, { headers: cors });

  // Annuncio Telegram con i bottoni di moderazione (gestiti da segnalazioni-moderazione).
  const quando = inizioIso
    ? new Date(inizioIso).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium", timeStyle: "short" })
    : "(data non indicata)";
  const testo =
    `NUOVO EVENTO PROPOSTO\n` +
    `Titolo: ${titolo}\n` +
    `Quando: ${quando}\n` +
    (luogo ? `Luogo: ${luogo}\n` : "") +
    (descrizione ? `Descrizione: ${descrizione}\n` : "") +
    (proposto_da ? `Proposto da: ${proposto_da}\n` : "") +
    `Account: ${[nomeAccount, account].filter(Boolean).join(" · ") || "(non disponibile)"}`;
  const reply_markup = tastieraModerazione("eventi", data.id, { fb: true });
  // ⚠️ Telegram accetta al massimo 1024 caratteri di didascalia su una foto (contro i 4096 di un
  // messaggio di testo). Superata la soglia rifiuta l'invio — e prima questo codice non guardava
  // mai la risposta, quindi l'evento restava in attesa senza che nessuno lo sapesse: tre proposte
  // di cittadini sono rimaste ferme fino a tre settimane, tutte e tre con la descrizione lunga.
  // Ora: se il testo non ci sta, la foto va da sola e il testo coi bottoni in un secondo messaggio.
  const CAPTION_MAX = 1024;

  async function tg(metodo: string, payload: unknown): Promise<boolean> {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${metodo}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => null);
      return Boolean(j?.ok);       // Telegram risponde 200 anche quando rifiuta: conta `ok`
    } catch {
      return false;
    }
  }

  // Il moderatore vede la locandina ancora privata tramite un link firmato a tempo.
  const image_url = image_path ? await urlFirmato(supa, "eventi", image_path) : null;

  let notificato = false;
  if (image_url && testo.length <= CAPTION_MAX) {
    notificato = await tg("sendPhoto", { chat_id: CHAT, photo: image_url, caption: testo, reply_markup });
  } else if (image_url) {
    // Foto senza bottoni (anteprima) + testo completo con i bottoni: i bottoni devono stare sul
    // messaggio che li può contenere, altrimenti si perde la possibilità di moderare.
    await tg("sendPhoto", { chat_id: CHAT, photo: image_url, caption: titolo.slice(0, CAPTION_MAX) });
    notificato = await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
  }
  if (!notificato) {
    // Ultima rete: se anche la foto fallisce (URL irraggiungibile, formato rifiutato) l'evento
    // deve comunque comparire in coda con i suoi bottoni.
    notificato = await tg("sendMessage", { chat_id: CHAT, text: testo, reply_markup });
  }
  if (!notificato) {
    // Nemmeno il testo semplice è passato: meglio un avviso spoglio che il silenzio.
    await tg("sendMessage", {
      chat_id: CHAT,
      text: `⚠️ Nuovo evento proposto ma la notifica completa non è partita.\nID: ${data.id}\nUsa /eventi per gestirlo.`,
    });
  }

  return Response.json({ ok: true }, { headers: cors });
});
