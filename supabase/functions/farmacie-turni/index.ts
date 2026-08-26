// ⚠️ TIER 2 (fonte dati locale) — Vigevano.city usa l'API di Federfarma Pavia; ogni
// provincia ha il suo sistema turni: adatta _shared/federpavia.ts alla tua provincia.
// Vedi docs/ADATTARE.md
//
// Farmacie di turno (Edge Function, Deno), eseguita da un cron ogni ~3 giorni.
//
// 1) pre-carica una finestra di GIORNI_FINESTRA giorni dalla fonte ufficiale provinciale
//    (su Vigevano.city: Federfarma Pavia, GET /Actions/PharmaciesOnDuty/{yyyyMMdd}),
//    filtrando i comuni in COMUNI.
// 2) fa upsert nella tabella public.farmacie_turni (chiave: data+nome).
// 3) opzionale: rimuove i turni passati per tenere la tabella snella.
//
// L'app legge da farmacie_turni la farmacia "di oggi" + prossimi giorni → resta consultabile
// anche se la fonte è momentaneamente irraggiungibile.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET.
// Protezione endpoint: header  x-mod-secret: <MOD_SECRET>  (lo passa il cron).
// IMPORTANTE: in deploy disattivare "Verify JWT".

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchWindow } from "../_shared/federpavia.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;

// Quanti giorni pre-caricare in avanti (il cron gira ~ogni 3 gg, finestra ampia = margine).
const GIORNI_FINESTRA = Number(Deno.env.get("FARMACIE_GIORNI") || "30");
// Comuni da tenere (MAIUSCOLO). Default: solo il comune target. Aggiungi qui i comuni vicini.
const COMUNI = (Deno.env.get("FARMACIE_COMUNI") || "ESEMPIOPOLI")
  .split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);

function todayIsoRome(): string {
  // data odierna in fuso Europe/Rome (evita scivolamenti a mezzanotte UTC)
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);
  const start = todayIsoRome();

  let turni;
  try {
    turni = await fetchWindow(start, GIORNI_FINESTRA, fetch, COMUNI);
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }

  if (turni.length) {
    const { error } = await supa
      .from("farmacie_turni")
      .upsert(
        turni.map((t) => ({ ...t, updated_at: new Date().toISOString() })),
        { onConflict: "data,nome" },
      );
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  // pulizia: rimuovi i turni più vecchi di ieri
  await supa.from("farmacie_turni").delete().lt("data", start);

  return Response.json({
    ok: true,
    da: start,
    giorni: GIORNI_FINESTRA,
    comuni: COMUNI,
    inseriti: turni.length,
  });
});
