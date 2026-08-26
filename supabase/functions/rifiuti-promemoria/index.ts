// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Promemoria rifiuti via Web Push (Edge Function, Deno), cron serale (~18 IT).
//
// Per ogni iscrizione (push_iscrizioni) calcola le frazioni da esporre "stasera" in base alla
// zona e manda una notifica push:
//   - centro/misto: si espone la sera STESSA del ritiro → frazioni di OGGI;
//   - citta: si espone la sera PRIMA → frazioni di DOMANI.
// Le frazioni vengono dal calendario in DB (con fallback all'utenza domestica) + "Verde e
// ramaglie" (date fisse, come nel client). Non invia nulla se non c'è niente da esporre.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, VAPID_PUBLIC, VAPID_PRIVATE,
//          VAPID_SUBJECT (mailto:...). Protezione endpoint: header x-mod-secret (lo passa il cron).
// Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC")!;
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@esempiopoli.city";

// Date "Verde e ramaglie" 2026 (servizio su richiesta, mostrato a tutti). Tenere allineate al client.
// ⬅️ date del calendario verde della TUA città (o svuota il Set se il servizio non esiste).
const VERDE_DATE = new Set([
  "2026-02-02", "2026-03-02", "2026-03-23", "2026-04-13", "2026-04-27",
  "2026-05-04", "2026-05-18", "2026-05-25", "2026-06-08", "2026-06-22",
  "2026-07-06", "2026-07-20", "2026-07-27", "2026-08-10", "2026-08-24",
  "2026-09-07", "2026-09-21", "2026-10-05", "2026-10-19", "2026-11-09",
  "2026-11-30", "2026-12-21",
]);

function isoRoma(offsetGiorni = 0): string {
  const ms = Date.now() + offsetGiorni * 86400000;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(ms));
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });

  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  const oggi = isoRoma(0);
  const domani = isoRoma(1);

  // tipi_rifiuto: codice -> nome
  const { data: tipi } = await supa.from("tipi_rifiuto").select("codice,nome");
  const nome = new Map<string, string>((tipi ?? []).map((t: any) => [t.codice, t.nome]));
  nome.set("verde", "Verde e ramaglie");

  // calendario per le due date rilevanti
  const { data: cal } = await supa
    .from("calendario").select("data,zona,utenza,tipo_rifiuto").in("data", [oggi, domani]);

  // frazioni(set) per (zona,utenza,data) con fallback a domestica
  function frazioni(zona: "centro" | "citta", utenza: string, data: string): string[] {
    const scelta = new Set<string>();
    const dom = new Set<string>();
    for (const r of cal ?? []) {
      if (r.zona !== zona || r.data !== data) continue;
      if (r.utenza === utenza) scelta.add(r.tipo_rifiuto);
      else if (r.utenza === "domestica") dom.add(r.tipo_rifiuto);
    }
    const out = scelta.size ? [...scelta] : [...dom];
    if (VERDE_DATE.has(data) && !out.includes("verde")) out.push("verde");
    return out.map((c) => nome.get(c) ?? c);
  }

  const { data: subs } = await supa
    .from("push_iscrizioni").select("endpoint,p256dh,auth,zona,utenza");

  let inviati = 0, rimossi = 0;
  for (const s of subs ?? []) {
    const zonaCal = s.zona === "citta" ? "citta" : "centro";
    const data = zonaCal === "citta" ? domani : oggi;
    const fr = frazioni(zonaCal as "centro" | "citta", s.utenza, data);
    if (!fr.length) continue; // niente da esporre → niente notifica

    const quando = zonaCal === "citta" ? "Stasera esponi (ritiro domani)" : "Stasera esponi";
    const payload = JSON.stringify({
      title: "🗑️ Promemoria rifiuti",
      body: `${quando}: ${fr.join(", ")}`,
      url: "/app/rifiuti",
    });

    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
      );
      inviati++;
    } catch (e: any) {
      const code = e?.statusCode;
      if (code === 404 || code === 410) {
        await supa.from("push_iscrizioni").delete().eq("endpoint", s.endpoint);
        rimossi++;
      }
    }
  }

  return Response.json({ ok: true, oggi, domani, iscritti: (subs ?? []).length, inviati, rimossi });
});
