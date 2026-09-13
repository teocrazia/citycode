// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Ticketing feedback (Edge Function, Deno). Endpoint PUBBLICO.
//
// Riceve da chiunque (browser) una segnalazione di errore o un suggerimento, la salva in
// public.feedback (stato 'nuovo') e notifica l'admin su Telegram con un bottone
// "✅ Segna risolto" (callback fbk:<id>, gestito da segnalazioni-moderazione).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID.
// Endpoint pubblico (no x-mod-secret): lo chiama il browser. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { rispostaInvioBloccato } from "../_shared/moderazione.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : null);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  const tipo = body.tipo === "errore" ? "errore" : body.tipo === "suggerimento" ? "suggerimento" : null;
  const messaggio = clip(body.messaggio, 2000);
  const contatto = clip(body.contatto, 200);
  const pagina = clip(body.pagina, 200);
  const user_agent = clip(body.user_agent, 300);

  if (!tipo) {
    return Response.json({ ok: false, error: "Tipo non valido." }, { status: 400, headers: cors });
  }
  if (!messaggio || messaggio.length < 4) {
    return Response.json({ ok: false, error: "Scrivi un messaggio (almeno 4 caratteri)." }, { status: 400, headers: cors });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Login obbligatorio: verifichiamo il JWT per legare il feedback all'account (così l'utente
  // riceve la risposta via push e la vede nella sua area "I miei suggerimenti").
  const token = typeof body.access_token === "string" ? body.access_token : "";
  const { data: ures } = await supa.auth.getUser(token);
  const userId = ures?.user?.id;
  if (!userId) {
    return Response.json({ ok: false, error: "Devi aver effettuato l'accesso." }, { status: 401, headers: cors });
  }

  // Freno anti-flood: se ci sono troppi ticket non ancora risolti, rifiuta.
  const { count } = await supa
    .from("feedback").select("id", { count: "exact", head: true }).eq("stato", "nuovo");
  if ((count ?? 0) >= 300) {
    return Response.json({ ok: false, error: "Troppe segnalazioni in coda, riprova più tardi." }, { status: 429, headers: cors });
  }

  const { data, error } = await supa
    .from("feedback")
    .insert({ tipo, messaggio, contatto, pagina, user_agent, user_id: userId })
    .select("id")
    .single();

  const bloccato = rispostaInvioBloccato(error, cors);
  if (bloccato) return bloccato;
  if (error || !data) {
    return Response.json({ ok: false, error: error?.message ?? "Invio non riuscito." }, { status: 500, headers: cors });
  }

  // Notifica Telegram all'admin con bottone "Segna risolto".
  const intestazione = tipo === "errore" ? "📱 APP · Errore" : "📱 APP · Suggerimento";
  const testo =
    `🎫 ${intestazione} — Esempiopoli.city\n\n` +
    `${messaggio}\n` +
    (pagina ? `\n📄 Pagina: ${pagina}` : "") +
    (contatto ? `\n✉️ Contatto: ${contatto}` : "") +
    (user_agent ? `\n📱 ${user_agent}` : "");
  const reply_markup = {
    inline_keyboard: [[
      { text: "📥 Presa in carico", callback_data: `fbr:presa:${data.id}` },
      { text: "✅ Implementato", callback_data: `fbr:impl:${data.id}` },
      { text: "❌ KO", callback_data: `fbr:ko:${data.id}` },
    ]],
  };
  try {
    await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: CHAT, text: testo, reply_markup }),
    });
  } catch { /* la notifica non blocca il salvataggio del ticket */ }

  return Response.json({ ok: true }, { headers: cors });
});
