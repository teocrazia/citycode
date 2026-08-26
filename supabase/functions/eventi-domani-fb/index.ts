// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — promemoria Eventi su Facebook "il giorno prima" (Edge Function, Deno).
//
// Cron giornaliero: trova gli eventi PUBBLICATI che iniziano DOMANI e non ancora promemorati,
// e pubblica UN post per evento sulla pagina Facebook (via lo stesso webhook Make della rassegna).
// Dopo il post valorizza fb_promemoria_at → niente doppioni anche se il cron gira due volte.
//
// Secrets: MOD_SECRET (protezione), MAKE_WEBHOOK_URL (post FB via Make), SUPABASE_URL, SERVICE_KEY.
// Protezione endpoint: header x-mod-secret: <MOD_SECRET>. In deploy: "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");
const TZ = "Europe/Rome";

/** Data Rome (YYYY-MM-DD) a `offset` giorni da oggi. */
function romeDate(offset: number): string {
  const d = new Date(Date.now() + offset * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function etichettaGiorno(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("it-IT", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
}
function ora(inizioIso: string): string {
  const t = new Date(inizioIso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return t === "00:00" ? "" : ` ore ${t}`;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 401 });
  if (!MAKE_WEBHOOK_URL) return Response.json({ posted: false, motivo: "MAKE_WEBHOOK_URL mancante" });

  const domani = romeDate(1);
  const start = `${domani}T00:00:00+02:00`;
  const end = `${domani}T23:59:59+02:00`;

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data, error } = await supabase
    .from("eventi")
    .select("id,titolo,descrizione,luogo,inizio,image_url")
    .eq("stato", "pubblicato")
    .is("fb_promemoria_at", null)
    .gte("inizio", start)
    .lte("inizio", end)
    .order("inizio", { ascending: true })
    .limit(20);
  if (error) return Response.json({ posted: false, motivo: "errore query" }, { status: 500 });

  const items = (data ?? []).filter((e) => e.inizio);
  if (!items.length) return Response.json({ posted: false, motivo: "nessun evento domani" });

  let postati = 0;
  const giornoLbl = etichettaGiorno(domani);
  for (const e of items) {
    const desc = e.descrizione ? `\n\n${String(e.descrizione).slice(0, 400)}` : "";
    const message =
      `📅 Domani a Esempiopoli — ${giornoLbl}\n\n` +
      `🎉 ${e.titolo}${ora(e.inizio as string)}` +
      `${e.luogo ? `\n📍 ${e.luogo}` : ""}` +
      `${desc}\n\n` +
      `Tutti gli eventi sull'app Esempiopoli City\n\n` +
      `🤖 Post automatico fatto con Esempiopoli City App`;
    try {
      const res = await fetch(MAKE_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, photoUrl: e.image_url ?? null, hasPhoto: !!e.image_url }),
      });
      if (!res.ok) { console.error("Make", res.status, await res.text()); continue; }
    } catch (err) {
      console.error("Make errore", err);
      continue;
    }
    // marca come promemorato solo dopo l'invio riuscito
    await supabase.from("eventi").update({ fb_promemoria_at: new Date().toISOString() }).eq("id", e.id);
    postati++;
  }

  return Response.json({ posted: postati > 0, domani, eventi: items.length, postati });
});
