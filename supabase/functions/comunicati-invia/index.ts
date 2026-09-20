// Esempiopoli.city — "Invia un comunicato stampa" (Edge Function, Deno). Endpoint PUBBLICO.
//
// Un utente registrato (associazione, ente, azienda, ufficio stampa) invia un comunicato. Finisce
// in public.comunicati con stato 'in_attesa' e arriva al chat admin su Telegram con Approva/Rifiuta
// (callback ok:comunicati:id / no:comunicati:id, gestiti da segnalazioni-moderazione). Approvato,
// compare nella sezione Comunicati dell'app.
//
// Passa dallo stesso controllo di tutti gli invii (trigger controlla_invio, migration 0076):
// account sospeso o regolamento non accettato → 403; parole vietate → limbo, nessuna notifica.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID.
// Endpoint pubblico (no x-mod-secret): lo chiama il browser. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { inLimbo, rispostaInvioBloccato, tastieraModerazione } from "../_shared/moderazione.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // `authorization` è indispensabile: senza, il preflight fallisce e il browser mostra "Failed to fetch".
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const errore = (msg: string, status = 400) =>
  Response.json({ ok: false, error: msg }, { status, headers: cors });

// Un messaggio Telegram regge 4096 caratteri: un comunicato può arrivare a 6000. Si manda un
// estratto; il testo completo resta nel database e si legge in app dopo l'approvazione.
const ESTRATTO_MAX = 2800;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  const ente = clip(body.ente, 120);
  const titolo = clip(body.titolo, 160);
  const testo = clip(body.testo, 6000);
  const contatto = clip(body.contatto, 160) || null;
  let link = clip(body.link, 500) || null;

  if (ente.length < 2) return errore("Indica chi firma il comunicato (ente, associazione, azienda).");
  if (titolo.length < 5) return errore("Il titolo è troppo corto.");
  if (testo.length < 30) return errore("Il testo del comunicato è troppo corto (almeno 30 caratteri).");
  if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  const authz = req.headers.get("Authorization");
  let user_id: string | null = null;
  let email: string | null = null;
  if (authz?.startsWith("Bearer ")) {
    try {
      const { data: u } = await supa.auth.getUser(authz.slice(7));
      user_id = u.user?.id ?? null;
      email = u.user?.email ?? null;
    } catch { /* token non valido */ }
  }
  if (!user_id) return errore("Per inviare un comunicato devi aver effettuato l'accesso.", 401);

  // Anti-flood: coda globale e coda del singolo account.
  const { count: inCoda } = await supa
    .from("comunicati").select("id", { count: "exact", head: true }).eq("stato", "in_attesa");
  if ((inCoda ?? 0) >= 40) return errore("Troppi comunicati in attesa di verifica, riprova più tardi.", 429);
  const { count: mieiInCoda } = await supa
    .from("comunicati").select("id", { count: "exact", head: true })
    .eq("stato", "in_attesa").eq("user_id", user_id);
  if ((mieiInCoda ?? 0) >= 3) {
    return errore("Hai già 3 comunicati in attesa di verifica: aspetta che vengano esaminati.", 429);
  }

  const { data, error } = await supa
    .from("comunicati")
    .insert({ user_id, ente, titolo, testo, link, contatto, stato: "in_attesa" })
    .select("id,stato")
    .single();

  const bloccato = rispostaInvioBloccato(error, cors);
  if (bloccato) return bloccato;
  if (error || !data) return errore(error?.message ?? "Invio non riuscito.", 500);

  // Filtro parole: in limbo → niente Telegram, e all'utente la risposta di sempre.
  if (inLimbo(data)) return Response.json({ ok: true }, { headers: cors });

  const estratto = testo.length > ESTRATTO_MAX
    ? `${testo.slice(0, ESTRATTO_MAX)}…\n(testo completo: ${testo.length} caratteri)`
    : testo;
  const messaggio =
    `📰 NUOVO COMUNICATO STAMPA\n` +
    `Da: ${ente}\n` +
    `Titolo: ${titolo}\n\n` +
    `${estratto}\n\n` +
    (link ? `Link: ${link}\n` : "") +
    (contatto ? `Recapito (non pubblico): ${contatto}\n` : "") +
    (email ? `Account: ${email}` : "");

  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: CHAT,
      text: messaggio,
      disable_web_page_preview: true,
      reply_markup: tastieraModerazione("comunicati", data.id, { verbo: "Pubblica", fb: true }),
    }),
  }).catch(() => null);
  // Telegram risponde 200 anche quando rifiuta: se la scheda non passa, il comunicato resta
  // comunque recuperabile con /comunicati nel bot.
  if (!r || !(await r.json().catch(() => null))?.ok) {
    console.error("comunicati-invia: notifica Telegram non riuscita per", data.id);
  }

  return Response.json({ ok: true }, { headers: cors });
});
