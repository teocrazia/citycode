// Esempiopoli.city — "Segna come risolta" (Edge Function, Deno). Endpoint PUBBLICO.
//
// Permette all'AUTORE (verificato via JWT, non un id passato dal client) di chiudere una propria
// segnalazione o un proprio annuncio animali già pubblicato, senza passare dal bot Telegram admin.
// La RLS blocca ogni update lato client (solo service_role scrive su queste tabelle): questa EF fa
// da intermediario verificato, stesso pattern di `eventi-proponi`/`account-delete`.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Deploy con "Verify JWT" OFF (verifichiamo noi
// il JWT a mano per ricavare l'utente, non basta che sia presente/valido per Supabase).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cancellaMediaRiga } from "../_shared/foto-attesa.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const TABELLE = new Set(["segnalazioni", "animali"]);
// Stati da cui l'autore può chiudere. Una SEGNALAZIONE si chiude solo dopo l'approvazione: da
// «risolta» diventa pubblica per 30 giorni, quindi chiuderla mentre è in attesa la pubblicava senza
// moderazione (VERIFICA-SICUREZZA S1). Gli annunci animali risolti non sono mai pubblici: lì chiudere
// un annuncio in attesa (animale ritrovato prima dell'approvazione) resta possibile.
const CHIUDIBILE_DA: Record<string, string[]> = {
  segnalazioni: ["in_carico", "pubblicata"],
  animali: ["in_attesa", "in_carico", "pubblicata"],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }

  const tipo = typeof body.tipo === "string" && TABELLE.has(body.tipo) ? body.tipo : null;
  const id = typeof body.id === "string" ? body.id : null;
  if (!tipo || !id) {
    return Response.json({ ok: false, error: "Parametri mancanti." }, { status: 400, headers: cors });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  const authz = req.headers.get("Authorization");
  if (!authz?.startsWith("Bearer ")) {
    return Response.json({ ok: false, error: "Devi aver effettuato l'accesso." }, { status: 401, headers: cors });
  }
  const { data: u, error: aerr } = await supa.auth.getUser(authz.slice(7));
  if (aerr || !u.user) {
    return Response.json({ ok: false, error: "Sessione non valida." }, { status: 401, headers: cors });
  }

  const { data: riga, error: selErr } = await supa
    .from(tipo).select("id,user_id,stato").eq("id", id).maybeSingle();
  if (selErr) {
    return Response.json({ ok: false, error: selErr.message }, { status: 500, headers: cors });
  }
  if (!riga || riga.user_id !== u.user.id) {
    return Response.json({ ok: false, error: "Non trovata." }, { status: 404, headers: cors });
  }
  if (!CHIUDIBILE_DA[tipo].includes(riga.stato as string)) {
    return Response.json({ ok: false, error: "Non può essere chiusa in questo momento." }, { status: 409, headers: cors });
  }

  // Aggiornamento ATOMICO su id, autore e stato: se nel frattempo il moderatore l'ha rifiutata, la
  // chiusura non sovrascrive la sua decisione.
  const { data: chiusa, error: updErr } = await supa
    .from(tipo).update({ stato: "risolta", moderato_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", u.user.id).in("stato", CHIUDIBILE_DA[tipo])
    .select("id,foto_path,foto_extra,video_path").maybeSingle();
  if (updErr) {
    return Response.json({ ok: false, error: updErr.message }, { status: 500, headers: cors });
  }
  if (!chiusa) {
    return Response.json({ ok: false, error: "Nel frattempo è cambiata: ricarica la pagina." }, { status: 409, headers: cors });
  }
  // Annuncio animale chiuso: la foto ha esaurito lo scopo e si cancella, come quando lo chiude il
  // moderatore. Prima la chiusura dall'app la lasciava online (VERIFICA-SICUREZZA N5). Le foto delle
  // segnalazioni risolte restano: servono per il «prima e dopo».
  if (tipo === "animali") {
    await cancellaMediaRiga(supa, "animali", chiusa as any, u.user.id);
  }

  return Response.json({ ok: true }, { headers: cors });
});
