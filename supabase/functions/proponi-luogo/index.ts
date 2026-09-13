// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — "Segnala una società sportiva / un'associazione" (Edge Function, Deno). PUBBLICO.
//
// Flusso come gli eventi: inserisce la proposta in public.luoghi_proposti (stato 'in_attesa'),
// geocodifica l'indirizzo (Nominatim, best-effort) e manda l'annuncio al chat admin su Telegram
// coi bottoni Approva/Rifiuta (callback ok:luoghi_proposti:id / no:luoghi_proposti:id, gestiti da
// segnalazioni-moderazione). Da 'pubblicato' il luogo compare in Sport/Comunità.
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
  // `authorization`: il client manda il token della sessione; senza, il preflight fallisce.
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);

/** Geocodifica l'indirizzo via Nominatim (best-effort, timeout 8s). Free-form con bias sull'area
 * della propria città (viewbox): rispetta il comune se indicato, senza forzare il capoluogo
 * — così le società dei comuni vicini non finiscono al centro città. Due tentativi. */
async function geocodifica(indirizzo: string): Promise<{ lat: number; lng: number } | null> {
  // ⬅️ città e provincia TUE nelle due query di tentativo.
  const tries = [`${indirizzo}, provincia di Esempio, Italia`, `${indirizzo}, Esempiopoli, Esempio, Italia`];
  for (const q of tries) {
    try {
      const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
        format: "json", limit: "1", q, countrycodes: "it",
        viewbox: "8.90,45.10,9.10,44.90", bounded: "0", // ⬅️ coordinate della TUA città (bias, non restringe)
      });
      const r = await fetch(url, {
        headers: { "User-Agent": "esempiopoli-city-app/1.0 (contatto@esempiopoli.city)" }, // ⬅️ il TUO contatto (policy Nominatim)
        signal: AbortSignal.timeout(8000),
      });
      const d = await r.json();
      if (Array.isArray(d) && d[0]?.lat && d[0]?.lon) return { lat: Number(d[0].lat), lng: Number(d[0].lon) };
    } catch { /* prova successiva */ }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  const tipo = ["societa", "associazione", "impianto"].includes(body.tipo) ? body.tipo as string : null;
  const nome = clip(body.nome, 140);
  const categoria = clip(body.categoria, 120);
  const indirizzo = clip(body.indirizzo, 200);
  const tel = clip(body.tel, 60);
  const email = clip(body.email, 120);
  const sito = clip(body.sito, 200);
  const facebook = clip(body.facebook, 200);
  const instagram = clip(body.instagram, 200);
  const descrizione = clip(body.descrizione, 600);
  const note = clip(body.note, 600);
  const proposto_da = clip(body.proposto_da, 100);

  if (!tipo) return Response.json({ ok: false, error: "Tipo non valido." }, { status: 400, headers: cors });
  if (!nome || nome.length < 2) return Response.json({ ok: false, error: "Il nome è obbligatorio." }, { status: 400, headers: cors });
  // Società e impianti sono realtà verificabili sul territorio: servono anche indirizzo e un contatto
  // (un'associazione può restare informale, per lei basta il nome).
  if (tipo === "societa" || tipo === "impianto") {
    if (!categoria) return Response.json({ ok: false, error: "Indica lo sport o il tipo di impianto." }, { status: 400, headers: cors });
    if (!indirizzo) return Response.json({ ok: false, error: "L'indirizzo è obbligatorio." }, { status: 400, headers: cors });
    if (!tel && !email) return Response.json({ ok: false, error: "Serve almeno un contatto: telefono o email." }, { status: 400, headers: cors });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Utente proponente dal token JWT (non spoofabile): serve per notificargli l'esito
  // (approvata/rifiutata) — stesso pattern di eventi-proponi. Opzionale/non-breaking.
  let user_id: string | null = null;
  const authz = req.headers.get("Authorization");
  if (authz?.startsWith("Bearer ")) {
    try {
      const { data: u } = await supa.auth.getUser(authz.slice(7));
      user_id = u.user?.id ?? null;
    } catch { /* token non valido → user_id resta null */ }
  }

  // Account obbligatorio: senza, regolamento e sospensioni non si possono applicare.
  if (!user_id) {
    return Response.json({ ok: false, error: "Per inviare una proposta devi aver effettuato l'accesso." }, { status: 401, headers: cors });
  }

  // Anti-flood: se ci sono troppe proposte in coda, rifiuta.
  const { count } = await supa
    .from("luoghi_proposti").select("id", { count: "exact", head: true }).eq("stato", "in_attesa");
  if ((count ?? 0) >= 60) {
    return Response.json({ ok: false, error: "Troppe proposte in attesa, riprova più tardi." }, { status: 429, headers: cors });
  }

  const geo = indirizzo ? await geocodifica(indirizzo) : null;

  const { data, error } = await supa
    .from("luoghi_proposti")
    .insert({
      tipo, nome, categoria, indirizzo, tel, email, sito, facebook, instagram, descrizione, note, proposto_da,
      lat: geo?.lat ?? null, lng: geo?.lng ?? null, user_id,
    })
    .select("id")
    .single();

  const bloccato = rispostaInvioBloccato(error, cors);
  if (bloccato) return bloccato;
  if (error || !data) {
    return Response.json({ ok: false, error: error?.message ?? "Inserimento non riuscito." }, { status: 500, headers: cors });
  }

  const intest = tipo === "societa" ? "🏆 NUOVA SOCIETÀ SPORTIVA (proposta)"
    : tipo === "impianto" ? "🏟️ NUOVO IMPIANTO SPORTIVO (proposta)"
    : "🤝 NUOVA ASSOCIAZIONE (proposta)";
  const etichettaCat = tipo === "associazione" ? "Ambito" : tipo === "impianto" ? "Tipo" : "Sport";
  const testo =
    `${intest}\n\n` +
    `Nome: ${nome}\n` +
    (categoria ? `${etichettaCat}: ${categoria}\n` : "") +
    (indirizzo ? `Indirizzo: ${indirizzo}${geo ? " ✅ geolocalizzato" : " ⚠️ non geolocalizzato"}\n` : "⚠️ senza indirizzo\n") +
    (tel ? `Tel: ${tel}\n` : "") +
    (email ? `Email: ${email}\n` : "") +
    (sito ? `Sito: ${sito}\n` : "") +
    (facebook ? `Facebook: ${facebook}\n` : "") +
    (instagram ? `Instagram: ${instagram}\n` : "") +
    (descrizione ? `Descrizione: ${descrizione}\n` : "") +
    (note ? `Note (private): ${note}\n` : "") +
    (proposto_da ? `\nSegnalato da: ${proposto_da}` : "");
  const reply_markup = {
    inline_keyboard: [[
      { text: "✅ Approva", callback_data: `ok:luoghi_proposti:${data.id}` },
      { text: "🚫 Rifiuta", callback_data: `no:luoghi_proposti:${data.id}` },
    ]],
  };
  try {
    await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: CHAT, text: testo, reply_markup, disable_web_page_preview: true }),
    });
  } catch { /* la notifica non blocca l'inserimento */ }

  return Response.json({ ok: true }, { headers: cors });
});
