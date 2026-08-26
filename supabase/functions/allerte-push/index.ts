// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — Push allerte Protezione Civile (Edge Function, Deno), cron.
//
// Legge il livello di allerta ODIERNO per il comune dalla tabella `allerte` (dati ufficiali E015,
// scaricati da `allerte-fetch`) e su NUOVA allerta (giallo+) invia una web push agli iscritti.
// Unica fonte per push e sezione: così le due non possono mostrare livelli diversi.
// Dedup via tabella `allerte_stato` (no spam: una notifica per allerta/giorno, e di nuovo solo se
// il livello sale).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, VAPID_PUBLIC/PRIVATE/SUBJECT.
// Deploy con "Verify JWT" OFF. Cron consigliato: ogni 30 min (più fitto 13:30–15:00 se si vuole).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC")!;
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@esempiopoli.city";

const LAB: Record<number, string> = { 1: "gialla", 2: "arancione", 3: "rossa" };

function dataRoma(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(ms));
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // 1) livello di allerta ODIERNO per il comune: il massimo tra tutti i rischi, dai dati E015.
  const { data: righe, error: errAll } = await supa
    .from("allerte")
    .select("livello_oggi")
    .order("livello_oggi", { ascending: false })
    .limit(1);
  if (errAll) return Response.json({ ok: false, error: errAll.message }, { status: 502 });
  if (!righe?.length) return Response.json({ ok: true, saltato: "nessun dato allerte" });
  const maxOggi = Number(righe[0].livello_oggi ?? -1);

  const oggi = dataRoma(Date.now());
  const livOggi = Math.max(maxOggi, 0); // -1 (nessuna previsione) trattato come 0 nel confronto
  const { data: st } = await supa.from("allerte_stato").select("ultimo_liv,ultima_data,notificato_at").eq("id", 1).single();
  const prevLiv = (st as any)?.ultimo_liv ?? 0;
  const prevData = (st as any)?.ultima_data ?? null;

  // Nuova allerta da notificare: giallo+ e (giorno diverso dall'ultima notifica, oppure livello salito).
  const nuova = livOggi >= 1 && (prevData !== oggi || livOggi > prevLiv);

  // Aggiorna sempre lo stato (così domani una nuova allerta riparte pulita).
  await supa.from("allerte_stato").update({
    ultimo_liv: livOggi, ultima_data: oggi,
    notificato_at: nuova ? new Date().toISOString() : (st as any)?.notificato_at ?? null,
  }).eq("id", 1);

  if (!nuova) return Response.json({ ok: true, livOggi, notificati: 0 });

  const lab = LAB[Math.min(livOggi, 3)];
  const { data: subs } = await supa.from("allerte_iscrizioni").select("endpoint,p256dh,auth");
  const payload = JSON.stringify({
    title: `⚠️ Allerta ${lab} a Esempiopoli`,
    body: `Protezione Civile: oggi allerta ${lab} per la zona di Esempiopoli. Tocca per i dettagli.`,
    url: "/app/protezione-civile",
  });
  let push = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      push++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await supa.from("allerte_iscrizioni").delete().eq("endpoint", s.endpoint as string);
      }
    }
  }
  return Response.json({ ok: true, livOggi, notificati: push });
});
