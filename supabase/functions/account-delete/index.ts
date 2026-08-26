// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — cancellazione account in-app (Edge Function, Deno). Endpoint autenticato.
//
// Requisito store (Apple 5.1.1(v) / Google Play): l'utente deve poter eliminare il proprio
// account dall'app. Flusso: il client manda il proprio token (Authorization: Bearer) → la EF
// verifica l'identità → rimuove le FOTO dell'utente dallo Storage (segnalazioni/animali/eventi,
// cartella <uid>/) → auth.admin.deleteUser. Le righe nelle tabelle si puliscono da sole via FK:
// cascade su segnalazioni/animali/push_utenti/home_prefs, set null su feedback/eventi (i
// contenuti pubblici restano, anonimizzati).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Deploy con "Verify JWT" OFF (verifica in-code).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

/** Rimuove tutti i file dell'utente da un bucket (cartella <uid>/), best-effort. */
async function svuotaCartella(supa: ReturnType<typeof createClient>, bucket: string, uid: string) {
  try {
    const { data: files } = await supa.storage.from(bucket).list(uid, { limit: 1000 });
    const paths = (files ?? []).map((f) => `${uid}/${f.name}`);
    if (paths.length) await supa.storage.from(bucket).remove(paths);
  } catch (e) {
    console.error(`storage ${bucket}`, e); // best-effort: non blocca la cancellazione account
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  const authz = req.headers.get("Authorization");
  if (!authz?.startsWith("Bearer ")) {
    return Response.json({ ok: false, error: "Non autenticato." }, { status: 401, headers: cors });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Identità dal token: si può cancellare SOLO il proprio account.
  const { data: u, error: authErr } = await supa.auth.getUser(authz.slice(7));
  const uid = u?.user?.id;
  if (authErr || !uid) {
    return Response.json({ ok: false, error: "Sessione non valida, accedi di nuovo." }, { status: 401, headers: cors });
  }

  // 1) Foto dell'utente nello Storage (le FK non cascano sui file).
  for (const bucket of ["segnalazioni", "animali", "eventi"]) {
    await svuotaCartella(supa, bucket, uid);
  }

  // 2) Account: le righe collegate si puliscono via FK (cascade / set null).
  const { error } = await supa.auth.admin.deleteUser(uid);
  if (error) {
    console.error("deleteUser", error);
    return Response.json({ ok: false, error: "Cancellazione non riuscita, riprova." }, { status: 500, headers: cors });
  }

  return Response.json({ ok: true }, { headers: cors });
});
