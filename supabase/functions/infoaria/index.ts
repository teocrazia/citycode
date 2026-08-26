// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — InfoAria (ARIA / Regione Lombardia) via API E015, Edge Function (Deno).
// Limitazioni antismog attive (Accordo Aria / Bacino Padano) per il proprio comune.
//
// ⚠️ Verificato dal vivo il 22/07/2026 (credenziali arrivate quel giorno) — CORREGGE lo skeleton
// precedente su tre punti:
//  1. Niente mutua TLS: è OAuth2 client_credentials puro sul gateway api.servizirl.it (come le
//     Allerte di Protezione Civile), non _shared/e015.ts (quello è per RicaricaEV/REM).
//  2. Lo scope è "e015pm10_infoaria" (non "personale_read").
//  3. `codComune` vuole l'ISTAT a **6 cifre** (non 8 come per le Allerte): verifica il codice del
//     TUO comune scorrendo l'elenco dei comuni della tua provincia restituito dall'API stessa
//     (i codici a 6 cifre di comuni vicini differiscono di poco: facile sbagliare).
// L'endpoint `/services/cerca/limitazioniAttive` invece era già corretto nello skeleton originale.
//
// Secret: INFOARIA_CONSUMER_KEY, INFOARIA_CONSUMER_SECRET (Production, da supabase secrets set)
//         + SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET per la cache.
//
// 📦 COMPONENTE DI CACHING (Linee Guida E015 §3.2.1): l'API si interroga SOLO dal cron
// (`x-mod-secret`), che salva in `e015_cache`; l'app legge da lì. Prima si chiamava E015 a ogni
// apertura della sezione, cioè una invocazione per ogni azione dell'utente — proprio ciò che le
// Linee Guida vietano.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { modoChiamata, rispondiDaCache, salvaCache } from "../_shared/e015-cache.ts";

const SERVIZIO = "infoaria";
const TOKEN_URL = "https://api.servizirl.it/token";
const API_BASE = "https://api.servizirl.it/c/servizi.rl/e015pm10";
const SCOPE = "e015pm10_infoaria";

// ISTAT a 6 cifre per QUESTA api (diverso dal formato 8 cifre delle Allerte).
const COD_COMUNE = "000000"; // ⬅️ codice ISTAT a 6 cifre del TUO comune (elenco ufficiale ISTAT o API stessa)

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

// Cache token in memoria (durata 30 min lato ARIA; rinnoviamo con un po' di anticipo).
let tokenCache: { value: string; scadenza: number } | null = null;

async function getToken(forza = false): Promise<string> {
  if (!forza && tokenCache && Date.now() < tokenCache.scadenza) return tokenCache.value;

  const key = Deno.env.get("INFOARIA_CONSUMER_KEY");
  const secret = Deno.env.get("INFOARIA_CONSUMER_SECRET");
  if (!key || !secret) throw new Error("Credenziali InfoAria (ConsumerKey/Secret) non configurate.");

  const basic = btoa(`${key}:${secret}`);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(SCOPE)}`,
  });
  if (!res.ok) throw new Error(`Token InfoAria ${res.status}`);
  const j = await res.json();
  const ttl = (Number(j.expires_in) || 1800) * 1000;
  tokenCache = { value: j.access_token, scadenza: Date.now() + ttl - 60_000 };
  return tokenCache.value;
}

/** Sintesi leggibile + livello di gravità a partire dal testo LIMITAZIONI di ARIA. */
function classificaLimitazioni(s: string): { livello: "nessuna" | "info" | "attive"; testo: string } {
  const t = (s ?? "").trim();
  if (!t || /NESSUNA LIMITAZIONE/i.test(t)) return { livello: "nessuna", testo: "Nessuna limitazione attiva" };
  if (/ATTIVE DA DOMANI|ULTIMO GIORNO/i.test(t)) return { livello: "info", testo: t };
  if (/ATTIVE/i.test(t)) return { livello: "attive", testo: t };
  return { livello: "info", testo: t };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // L'app legge dalla cache e non tocca E015 (Linee Guida §3.2.1).
  if (modoChiamata(req) === "app") return await rispondiDaCache(supa, SERVIZIO, cors);

  try {
    let token = await getToken();
    const url = `${API_BASE}/services/cerca/limitazioniAttive?codComune=${COD_COMUNE}`;
    let res = await fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
    if (res.status === 401) {
      token = await getToken(true);
      res = await fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
    }
    if (!res.ok) {
      return Response.json({ ok: false, error: `InfoAria ${res.status}` }, { status: 502, headers: cors });
    }
    const data = await res.json();
    const attr = (data?.features?.[0]?.attributes ?? {}) as Record<string, unknown>;

    const lim = classificaLimitazioni(String(attr.LIMITAZIONI ?? ""));
    const aggMs = Number(attr.DT_ULTIMO_AGG);
    const corpo = {
      ok: true,
      fonte: "InfoAria · ARIA/Regione Lombardia via E015",
      comune: attr.NOME_COM ?? "Esempiopoli",
      adesione: attr.ADESIONE ?? null,
      limitazioni: lim.testo,
      livello: lim.livello,
      aggiornato: Number.isFinite(aggMs) ? new Date(aggMs).toISOString() : null,
    };
    await salvaCache(supa, SERVIZIO, corpo);
    return Response.json({ ok: true, aggiornato: true, servizio: SERVIZIO }, { headers: cors });
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }
});
