// Esempiopoli.city — raccolta delle violazioni della Content Security Policy (Edge Function, Deno).
//
// La CSP è in modalità Report-Only (public/.htaccess, VERIFICA-SICUREZZA S6): i browser mandano qui
// cosa verrebbe bloccato. Si salva solo direttiva, ORIGINE bloccata (schema + host, mai l'URL
// completo) e percorso della pagina, contati in `csp_violazioni` (migration 0085).
// Accetta sia il vecchio formato `report-uri` (application/csp-report) sia la Reporting API
// (application/reports+json). Risponde sempre 204: a un browser non serve altro.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Deploy con "Verify JWT" OFF (i browser non
// mandano token).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" };
const fine = () => new Response(null, { status: 204, headers: cors });

/** Solo l'origine: «https://esempio.it», oppure la parola chiave del browser («inline», «eval», «data»…). */
function origine(valore: unknown): string {
  const s = String(valore ?? "").trim();
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" || u.protocol === "wss:" ? u.origin : u.protocol.replace(":", "");
  } catch {
    return s.slice(0, 40) || "sconosciuto";
  }
}

function percorso(valore: unknown): string | null {
  try { return new URL(String(valore)).pathname; } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return fine();
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });
  const testo = await req.text();
  if (testo.length > 20_000) return fine();

  let dati: unknown;
  try { dati = JSON.parse(testo); } catch { return fine(); }
  const voci: Record<string, unknown>[] = Array.isArray(dati)
    ? dati.filter((r) => r?.type === "csp-violation").map((r) => r.body ?? {})
    : [(dati as any)?.["csp-report"] ?? {}];

  for (const v of voci.slice(0, 10)) {
    const direttiva = String(v["effective-directive"] ?? v.effectiveDirective ?? v["violated-directive"] ?? "").split(" ")[0];
    const bloccato = origine(v["blocked-uri"] ?? v.blockedURL);
    // Estensioni del browser: non dipendono dall'app, solo rumore.
    if (!direttiva || /extension/.test(bloccato)) continue;
    await supa.rpc("csp_registra", {
      p_direttiva: direttiva, p_bloccato: bloccato, p_pagina: percorso(v["document-uri"] ?? v.documentURL),
    });
  }
  return fine();
});
