// Esempiopoli.city — cancellazione account in-app (Edge Function, Deno). Endpoint autenticato.
//
// Requisito store (Apple 5.1.1(v) / Google Play): l'utente deve poter eliminare il proprio
// account dall'app. Ordine, pensato perché un errore a metà non lasci dati identificativi senza
// più un account a cui ricondurli (VERIFICA-SICUREZZA S4):
//  1. database: `anonimizza_account` (migration 0082) cancella suggerimenti, contenuti non
//     pubblicati, segnalazioni e annunci; dai contenuti pubblicati toglie nomi, note e recapiti;
//  2. foto: tutta la cartella <uid>/ di ogni bucket, a pagine, con controllo degli errori. Restano
//     solo le locandine degli eventi ancora pubblicati, che fanno parte dell'evento;
//  3. solo se 1 e 2 sono riusciti: eliminazione dell'utente.
// Se un passo fallisce si risponde con un errore e l'account resta: l'utente riprova, e i passi
// già fatti si ripetono senza danni.
//
// Fuori dalla portata di questa funzione: le copie già inviate al bot Telegram di moderazione e i
// post già pubblicati su Facebook.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Deploy con "Verify JWT" OFF (verifica in-code).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { eliminaVideoHosting, nomeVideoHosting } from "../_shared/video-hosting.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

const BUCKETS = [
  "segnalazioni", "animali", "eventi", "segnalazioni-attesa", "animali-attesa", "eventi-attesa",
  "segnalazioni-video", "animali-video", "segnalazioni-video-attesa", "animali-video-attesa",
];
const risposta = (dati: unknown, status = 200) => Response.json(dati, { status, headers: cors });

type Supa = ReturnType<typeof createClient>;

/** Tutti i file della cartella <uid>/ di un bucket, a pagine. Lancia se lo Storage risponde con errore. */
async function fileDellUtente(supa: Supa, bucket: string, uid: string): Promise<string[]> {
  const percorsi: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supa.storage.from(bucket).list(uid, { limit: 1000, offset });
    if (error) throw new Error(`${bucket}: ${error.message}`);
    for (const f of data ?? []) percorsi.push(`${uid}/${f.name}`);
    if (!data || data.length < 1000) break;
  }
  return percorsi;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  const authz = req.headers.get("Authorization");
  if (!authz?.startsWith("Bearer ")) {
    return risposta({ ok: false, error: "Non autenticato." }, 401);
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Identità dal token: si può cancellare SOLO il proprio account.
  const { data: u, error: authErr } = await supa.auth.getUser(authz.slice(7));
  const uid = u?.user?.id;
  if (authErr || !uid) {
    return risposta({ ok: false, error: "Sessione non valida, accedi di nuovo." }, 401);
  }

  // Locandine degli eventi pubblicati da conservare (letto prima: dopo la pulizia il collegamento
  // all'utente c'è ancora, ma è più semplice ragionare sui dati di partenza).
  const { data: pubblicati, error: eEv } = await supa
    .from("eventi").select("image_url").eq("user_id", uid).eq("stato", "pubblicato").not("image_url", "is", null);
  if (eEv) return risposta({ ok: false, error: "Cancellazione non riuscita, riprova tra poco." }, 500);
  const marcatore = "/storage/v1/object/public/eventi/";
  const daTenere = new Set(
    (pubblicati ?? [])
      .map((e) => String((e as { image_url: string }).image_url))
      .filter((url) => url.includes(marcatore))
      .map((url) => decodeURIComponent(url.split(marcatore)[1].split("?")[0])),
  );

  // 0) Video approvati sull'hosting del sito (_shared/video-hosting.ts): vanno tolti PRIMA di cancellare
  //    le righe, che sono l'unico modo per ritrovarli.
  for (const tabella of ["segnalazioni", "animali"]) {
    const { data: righe, error: eV } = await supa.from(tabella).select("id,video_path").eq("user_id", uid).not("video_path", "is", null);
    if (eV) return risposta({ ok: false, error: "Cancellazione non riuscita, riprova tra poco." }, 500);
    for (const r of (righe ?? []) as { id: string; video_path: string }[]) {
      const nome = nomeVideoHosting(tabella, r.id, r.video_path);
      const errore = nome ? await eliminaVideoHosting(nome) : null;
      if (errore) {
        console.error("video hosting", errore);
        return risposta({ ok: false, error: "Non sono riuscito a cancellare i tuoi video: l'account non è stato eliminato, riprova tra poco." }, 500);
      }
    }
  }

  // 1) Database
  const { data: esito, error: eDb } = await supa.rpc("anonimizza_account", { p_user: uid });
  if (eDb) {
    console.error("anonimizza_account", eDb);
    return risposta({ ok: false, error: "Cancellazione non riuscita, riprova tra poco." }, 500);
  }

  // 2) Foto
  let fotoCancellate = 0;
  try {
    for (const bucket of BUCKETS) {
      const percorsi = (await fileDellUtente(supa, bucket, uid))
        .filter((p) => !(bucket === "eventi" && daTenere.has(p)));
      for (let i = 0; i < percorsi.length; i += 100) {
        const { error } = await supa.storage.from(bucket).remove(percorsi.slice(i, i + 100));
        if (error) throw new Error(`${bucket}: ${error.message}`);
      }
      fotoCancellate += percorsi.length;
    }
  } catch (e) {
    console.error("pulizia foto", e);
    return risposta({ ok: false, error: "Non sono riuscito a cancellare tutte le tue foto: l'account non è stato eliminato, riprova tra poco." }, 500);
  }

  // 3) Account (preferenze, notifiche, stato di moderazione: cascade)
  const { error } = await supa.auth.admin.deleteUser(uid);
  if (error) {
    console.error("deleteUser", error);
    return risposta({ ok: false, error: "Cancellazione non riuscita, riprova." }, 500);
  }

  return risposta({ ok: true, esito, fotoCancellate });
});
