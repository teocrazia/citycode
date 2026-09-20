// Esempiopoli.city — «Elimina i miei dati» di Segnalazioni e Animali (Edge Function, Deno).
//
// Cancella TUTTE le segnalazioni (o gli annunci animali) dell'utente e le loro foto. Prima lo faceva
// il browser con una delete diretta, ma sulle tabelle e sullo Storage non esiste una policy DELETE:
// la richiesta veniva rifiutata in silenzio e l'app diceva «Dati eliminati» senza aver cancellato
// nulla (VERIFICA-SICUREZZA-2026-09-15, N1). Qui l'identità viene dal token e si risponde ok SOLO
// se la cancellazione è davvero avvenuta.
//
// Ordine: prima le foto, poi le righe. Se lo Storage fallisce non si tocca il database e l'utente
// può riprovare; al contrario resterebbero foto pubbliche senza più un record che le ritrovi.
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

const TABELLE = new Set(["segnalazioni", "animali"]); // tabella e bucket hanno lo stesso nome
const risposta = (dati: unknown, status = 200) => Response.json(dati, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let body: any = {};
  try { body = await req.json(); } catch { /* vuoto */ }
  const tipo = typeof body.tipo === "string" && TABELLE.has(body.tipo) ? body.tipo : null;
  if (!tipo) return risposta({ ok: false, error: "Parametri mancanti." }, 400);

  const authz = req.headers.get("Authorization");
  if (!authz?.startsWith("Bearer ")) return risposta({ ok: false, error: "Devi aver effettuato l'accesso." }, 401);
  const supa = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data: u, error: aerr } = await supa.auth.getUser(authz.slice(7));
  const uid = u?.user?.id;
  if (aerr || !uid) return risposta({ ok: false, error: "Sessione non valida, accedi di nuovo." }, 401);

  // 1) Foto: tutta la cartella <uid>/ del bucket (a pagine) + i percorsi indicati nei record, se
  //    stanno nella stessa cartella (altrove non sono dell'utente e non si toccano).
  const daRimuovere = new Set<string>();
  // Sia il bucket pubblico sia quello delle foto in attesa (migration 0081): stessi percorsi.
  const buckets = [tipo, `${tipo}-attesa`, `${tipo}-video`, `${tipo}-video-attesa`];
  for (const bucket of buckets) {
    for (let offset = 0; ; offset += 1000) {
      const { data: files, error } = await supa.storage.from(bucket).list(uid, { limit: 1000, offset });
      if (error) return risposta({ ok: false, error: "Non riesco a leggere le tue foto, riprova tra poco." }, 500);
      for (const f of files ?? []) daRimuovere.add(`${uid}/${f.name}`);
      if (!files || files.length < 1000) break;
    }
  }
  const { data: righe, error: selErr } = await supa.from(tipo).select("id,foto_path,video_path").eq("user_id", uid);
  if (selErr) return risposta({ ok: false, error: "Non riesco a leggere i tuoi dati, riprova tra poco." }, 500);
  // Video approvati, archiviati sull'hosting del sito (_shared/video-hosting.ts).
  for (const r of (righe ?? []) as { id: string; video_path: string | null }[]) {
    const nome = nomeVideoHosting(tipo, r.id, r.video_path);
    if (nome && await eliminaVideoHosting(nome)) {
      return risposta({ ok: false, error: "Non sono riuscito a cancellare i tuoi video, riprova tra poco." }, 500);
    }
  }
  for (const r of righe ?? []) {
    const p = (r as { foto_path: string | null }).foto_path;
    if (p && p.startsWith(`${uid}/`) && !p.includes("..")) daRimuovere.add(p);
  }
  const elenco = [...daRimuovere];
  for (let i = 0; i < elenco.length; i += 100) {
    for (const bucket of buckets) {
      const { error } = await supa.storage.from(bucket).remove(elenco.slice(i, i + 100));
      if (error) return risposta({ ok: false, error: "Non sono riuscito a cancellare le foto, riprova tra poco." }, 500);
    }
  }

  // 2) Righe.
  const { data: cancellate, error: delErr } = await supa.from(tipo).delete().eq("user_id", uid).select("id");
  if (delErr) return risposta({ ok: false, error: "Foto cancellate, ma non i contenuti: riprova." }, 500);

  return risposta({ ok: true, contenuti: cancellate?.length ?? 0, foto: elenco.length });
});
