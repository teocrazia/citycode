// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — bot Telegram DEDICATO per la sezione Storia.
// Flusso: la pagina partner manda al bot un messaggio (PRIMA RIGA = titolo, resto = testo) con
// foto facoltative (anche ALBUM multi-foto) → la EF salva l'articolo 'in_attesa' e lo inoltra
// all'admin (chat admin) con Approva / Approva+FB / Rifiuta → all'approvazione diventa 'pubblicato'.
// "Approva + FB" posta anche sulla pagina Facebook (via Make) con credito al partner editoriale.
//
// Secrets: STORIA_BOT_TOKEN, MOD_SECRET (secret webhook + auth admin), TELEGRAM_ADMIN_CHAT_ID,
// MAKE_WEBHOOK_URL (per il post FB), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Deploy con "Verify JWT" OFF.
// Setup webhook (una tantum):
//   curl -X POST ".../storia-bot?admin=setwebhook" -H "x-mod-secret: <MOD_SECRET>"

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TOKEN = Deno.env.get("STORIA_BOT_TOKEN")!;
// secret per validare gli update del webhook (dedicato al bot storia; fallback a MOD_SECRET).
const SECRET = Deno.env.get("STORIA_SECRET") ?? Deno.env.get("MOD_SECRET")!;
const ADMIN = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// ⬅️ pagina Facebook del TUO partner editoriale (credito nei post).
const FB_PAGE = "https://www.facebook.com/paginapartner";
const PARTNER = "Storie di Esempiopoli"; // ⬅️ nome del TUO partner editoriale

const ISTRUZIONI =
  "📖 Come pubblicare un articolo di Storia\n\n" +
  "Manda tutto in UN UNICO messaggio:\n" +
  "• le foto come ALBUM (selezionale insieme)\n" +
  "• nella DIDASCALIA scrivi: la 1ª riga è il TITOLO, poi (a capo) il testo.\n\n" +
  "Senza foto va bene anche solo testo (1ª riga = titolo). Evita di mandare foto e testo " +
  "in messaggi separati, altrimenti diventano due articoli diversi.";

const api = (m: string) => `https://api.telegram.org/bot${TOKEN}/${m}`;
async function tg(method: string, payload: unknown): Promise<{ ok?: boolean; description?: string } | null> {
  const r = await fetch(api(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  try { return await r.json(); } catch { return null; }
}

/** Scarica una foto da Telegram (file_id) e la carica nel bucket 'storia'. Lancia errore se fallisce. */
async function salvaFoto(supa: ReturnType<typeof createClient>, fileId: string): Promise<string> {
  const info = await (await fetch(api(`getFile?file_id=${fileId}`))).json();
  const path = info?.result?.file_path;
  if (!path) throw new Error("getFile: " + JSON.stringify(info).slice(0, 150));
  const dl = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${path}`);
  if (!dl.ok) throw new Error("download HTTP " + dl.status);
  const bytes = new Uint8Array(await dl.arrayBuffer());
  const ext = (path.split(".").pop() || "jpg").toLowerCase();
  const ct = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const dest = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supa.storage.from("storia").upload(dest, bytes, { contentType: ct, upsert: false });
  if (error) throw new Error("upload: " + ((error as { message?: string }).message ?? JSON.stringify(error)));
  return supa.storage.from("storia").getPublicUrl(dest).data.publicUrl;
}

Deno.serve(async (req) => {
  // --- Setup: registra il webhook su se stesso (secret_token = MOD_SECRET) ---
  const u = new URL(req.url);
  if (u.searchParams.get("admin") === "setwebhook") {
    if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 401 });
    const webhookUrl = `${u.origin}${u.pathname}`;
    const res = await fetch(api("setWebhook"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: webhookUrl, secret_token: SECRET, allowed_updates: ["message", "callback_query"] }),
    });
    return Response.json({ ok: true, telegram: await res.json(), webhook: webhookUrl });
  }

  if (req.method !== "POST") return new Response("ok");
  if (req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
    return new Response("forbidden", { status: 401 });
  }

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // --- Idempotenza: Telegram può riconsegnare lo stesso update (se rispondiamo lenti).
  // Ogni update_id va processato UNA volta sola, altrimenti l'ingest riappende il testo
  // (articolo pubblicato 2 volte) o ripubblica su FB. Registriamo l'update_id: se esiste
  // già, è un re-invio → rispondiamo ok senza rifare nulla.
  if (typeof body.update_id === "number") {
    const { error: dupErr } = await supa.from("storia_updates").insert({ update_id: body.update_id });
    if (dupErr) {
      // 23505 = unique_violation → update già visto (re-invio Telegram): ignora.
      // Altri errori: non blocchiamo l'elaborazione (meglio processare che perdere un update).
      if (dupErr.code === "23505") return new Response("ok");
    }
  }

  // --- Approvazione / rifiuto dal chat admin ---
  if (body.callback_query) {
    // Il secret token dice che scrive Telegram, non CHI: i bottoni di pubblicazione devono
    // rispondere solo alla chat dell'admin. (L'invio di articoli, sotto, resta aperto: è il
    // canale con cui il partner editoriale manda i contenuti, che poi vanno comunque approvati.)
    if (String(body.callback_query.message?.chat?.id ?? "") !== String(ADMIN)) {
      return new Response("ok");
    }
    const cq = body.callback_query;
    const [action, id] = String(cq.data || "").split(":");
    const pub = action === "storiaok" || action === "storiafb";
    const fb = action === "storiafb";
    await supa.from("storia_articoli")
      .update({ stato: pub ? "pubblicato" : "rifiutato", moderato_at: new Date().toISOString() })
      .eq("id", id);

    let avviso = pub ? "Pubblicato ✅" : "Rifiutato 🚫";
    if (fb && pub && MAKE_WEBHOOK_URL) {
      const { data: art } = await supa.from("storia_articoli")
        .select("titolo,contenuto,image_url").eq("id", id).single();
      if (art) {
        const message =
          `📖 ${art.titolo}\n\n${art.contenuto}\n\n` +
          `📜 In collaborazione con ${PARTNER}\n${FB_PAGE}\n\n` +
          `Leggi su Esempiopoli City\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;
        try {
          await fetch(MAKE_WEBHOOK_URL, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ message, photoUrl: art.image_url, hasPhoto: !!art.image_url }),
          });
          avviso = "Pubblicato ✅ + Facebook 📘";
        } catch { /* il post FB non è bloccante */ }
      }
    }

    await tg("answerCallbackQuery", { callback_query_id: cq.id, text: avviso });
    const m = cq.message;
    if (m) {
      const esito = !pub ? "🚫 RIFIUTATO" : fb ? "✅ PUBBLICATO + 📘 FB" : "✅ PUBBLICATO";
      const edit = m.photo ? "editMessageCaption" : "editMessageText";
      const key = m.photo ? { caption: `${m.caption || ""}\n\n— ${esito}` } : { text: `${m.text || ""}\n\n— ${esito}` };
      await tg(edit, { chat_id: m.chat.id, message_id: m.message_id, ...key, reply_markup: { inline_keyboard: [] } });
    }
    return new Response("ok");
  }

  // --- Nuovo articolo / foto dalla pagina partner ---
  const msg = body.message;
  if (msg) {
    // comandi (/start, /help, …): mostra le istruzioni, non creare articoli
    if (typeof msg.text === "string" && msg.text.startsWith("/")) {
      await tg("sendMessage", { chat_id: msg.chat.id, text: ISTRUZIONI });
      return new Response("ok");
    }
  }
  if (msg && (msg.text || msg.caption || msg.photo || msg.document)) {
    const group = msg.media_group_id ? String(msg.media_group_id) : null;
    const chat = String(msg.chat.id);
    const raw = (msg.caption ?? msg.text ?? "").trim();
    // foto compressa (msg.photo) OPPURE immagine inviata come file (msg.document image/*)
    let fileId: string | null = null;
    if (Array.isArray(msg.photo) && msg.photo.length) {
      fileId = msg.photo[msg.photo.length - 1].file_id;
    } else if (msg.document && typeof msg.document.mime_type === "string" && msg.document.mime_type.startsWith("image/")) {
      fileId = msg.document.file_id;
    }
    let photoUrl: string | null = null;
    if (fileId) {
      try {
        photoUrl = await salvaFoto(supa, fileId);
      } catch (e) {
        await tg("sendMessage", {
          chat_id: msg.chat.id,
          text: "⚠️ Foto non caricata: " + (e instanceof Error ? e.message : String(e)),
        });
      }
    }

    // niente di utile (nessuna foto e nessun testo)
    if (!photoUrl && !raw) {
      await tg("sendMessage", { chat_id: msg.chat.id, text: ISTRUZIONI });
      return new Response("ok");
    }

    // Ingest bufferizzato: unisce album + foto/testo spezzati da Telegram (stessa chat, ravvicinati).
    const autore = (msg.from?.first_name ?? "") + (msg.from?.username ? ` (@${msg.from.username})` : "");
    const { data: ing } = await supa.rpc("storia_ingest", {
      p_group: group, p_chat: chat, p_url: photoUrl, p_raw: raw, p_autore: autore,
    });
    const row = Array.isArray(ing) ? ing[0] : ing;
    if (!row?.id || !row?.notifica) return new Response("ok"); // notifica una sola volta per articolo

    await tg("sendMessage", { chat_id: msg.chat.id, text: "Ricevuto! L'articolo è in attesa di approvazione. 📝" });

    const { data: art } = await supa.from("storia_articoli")
      .select("titolo,contenuto,image_url,images").eq("id", row.id).single();
    const nFoto = Array.isArray(art?.images) ? art!.images.length : 0;

    // Foto in anteprima: best-effort e SEPARATA (se l'URL non è raggiungibile da Telegram non
    // blocca l'arrivo dei bottoni). Se fallisce, lo segnalo (utile per capire l'URL Storage).
    if (art?.image_url) {
      const r = await tg("sendPhoto", { chat_id: ADMIN, photo: art.image_url });
      if (!r?.ok) {
        await tg("sendMessage", { chat_id: ADMIN, text: `⚠️ Anteprima foto non caricata da Telegram.\nURL: ${art.image_url}\n${r?.description ?? ""}` });
      }
    }

    // Messaggio coi bottoni: testo semplice (niente parse_mode → niente errori di parsing).
    const anteprima =
      `📖 NUOVO ARTICOLO STORIA\n\n${art?.titolo}\n\n${(art?.contenuto || "").slice(0, 600)}` +
      `${(art?.contenuto || "").length > 600 ? "…" : ""}\n\n` +
      `${nFoto ? `🖼 ${nFoto} foto · ` : ""}Da: ${autore || "—"}`;
    const reply_markup = {
      inline_keyboard: [
        [
          { text: "✅ Approva", callback_data: `storiaok:${row.id}` },
          { text: "📘 Approva + FB", callback_data: `storiafb:${row.id}` },
        ],
        [{ text: "🚫 Rifiuta", callback_data: `storiano:${row.id}` }],
      ],
    };
    await tg("sendMessage", { chat_id: ADMIN, text: anteprima, reply_markup });
    return new Response("ok");
  }

  return new Response("ok");
});
