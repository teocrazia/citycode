// ⚠️ TIER 2 (fonte dati locale) — i testi del post citano la città e l'app: adatta nome
// città e nome app ai tuoi. Vedi docs/ADATTARE.md
//
// Rassegna stampa giornaliera su Facebook (Edge Function, Deno).
//
// Eseguita da un cron 2 volte al giorno (8 e 20): prende le news PUBBLICATE nelle ultime
// 12 ore e crea UN solo post Facebook con l'elenco dei titoli (via lo stesso webhook Make).
// Se almeno una news ha un'immagine (di norma quelle del Comune), il post la usa.
//
// Secrets: MOD_SECRET (protezione endpoint), MAKE_WEBHOOK_URL (lo stesso del post FB).
// Protezione: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");

const ORE = 12;

function dataOggi(): string {
  try {
    return new Date().toLocaleDateString("it-IT", {
      day: "numeric",
      month: "long",
      timeZone: "Europe/Rome",
    });
  } catch {
    return "";
  }
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 401 });
  }
  if (!MAKE_WEBHOOK_URL) {
    return new Response(JSON.stringify({ posted: false, motivo: "MAKE_WEBHOOK_URL mancante" }), {
      headers: { "content-type": "application/json" },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const cutoff = new Date(Date.now() - ORE * 3600 * 1000).toISOString();
  const { data, error } = await supabase
    .from("news")
    .select("titolo,image_url,pubblicato_il")
    .eq("stato", "pubblicata")
    .gte("pubblicato_il", cutoff)
    .order("pubblicato_il", { ascending: false })
    .limit(25);

  if (error) {
    console.error("query news", error);
    return new Response(JSON.stringify({ posted: false, motivo: "errore query" }), {
      headers: { "content-type": "application/json" },
      status: 500,
    });
  }

  const items = data ?? [];
  if (items.length === 0) {
    return new Response(JSON.stringify({ posted: false, motivo: "nessuna news nelle ultime ore" }), {
      headers: { "content-type": "application/json" },
    });
  }

  const oggi = dataOggi();
  const righe = items.map((n) => `• ${n.titolo}`);
  const message =
    `📰 Rassegna stampa Esempiopoli${oggi ? ` — ${oggi}` : ""}\n\n` +
    `${righe.join("\n")}\n\n` +
    `Tutte le notizie sull'app Esempiopoli City\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;

  // immagine dalla prima news che ne ha una (di norma una notizia del Comune)
  const foto = items.find((n) => n.image_url)?.image_url ?? null;

  try {
    const res = await fetch(MAKE_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, photoUrl: foto, hasPhoto: !!foto }),
    });
    if (!res.ok) console.error("Make", res.status, await res.text());
  } catch (e) {
    console.error("Make errore", e);
  }

  return new Response(JSON.stringify({ posted: true, n: items.length, conFoto: !!foto }), {
    headers: { "content-type": "application/json" },
  });
});
