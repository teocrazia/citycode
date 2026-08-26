// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — REM (ARPA Lombardia, Reti di Monitoraggio 2.0) via API E015, Edge Function (Deno).
// Qualità aria in tempo reale (NRT) per la zona del proprio comune: PM10, PM2.5, NO2, O3, ecc.
//
// ✅ ATTIVA dal 27/07/2026. Storia dei due blocchi superati: (1) l'accesso a wsrem.arpalombardia.it
// rispondeva 401 lato IIS finché ARPA non ha autorizzato il nostro certificato client; (2) il login
// rispondeva "Username o password errati" perché **il campo è `username`, non `utente` come scrive
// il manuale**, e il corpo va in JSON (confermato dall'API Provider via TMB il 27/07).
//
// Auth: mutua TLS (helper _shared/e015.ts) + login REST (username/password → token, una sessione per utente).
// Secret: E015_CLIENT_CERT/KEY (già impostati) + REM_USER, REM_PASSWORD.
//
// 📦 COMPONENTE DI CACHING (Linee Guida E015 §3.2.1): l'API si interroga SOLO dal cron
// (`x-mod-secret`); l'app legge da `e015_cache` e non tocca mai E015.
// ⚠️ Senza secret l'endpoint è comunque raggiungibile da chiunque (serve all'app): non aggiungere
// qui diagnostiche che rivelino alcunché sulle credenziali.
//
// ⚠️ IL MANUALE È INAFFIDABILE su quasi tutto: qui sotto c'è il protocollo REALE, verificato
// endpoint per endpoint il 27/07/2026. Tre punti in cui il descrittore sbaglia:
//   1. il login vuole `username`, non `utente`;
//   2. il filtro dei dati è PIATTO (`{SiglaProv:"XX"}`), non annidato in `parametri`, altrimenti
//      risponde 400 «Devi specificare almeno un filtro»;
//   3. entrambe le risposte sono ARRAY NUDI, non oggetti con una chiave dentro.
//
//   POST /api/autenticazione/login          {username,password} → {token,scadenza}
//   POST /api/anagrafica/sensoriqarianrt    (header `token`), body {} → [{IdSensore, NomeTipoSensore,
//        UnitaMisura, NomeStazione, Comune, Latitudine, Longitudine, …}]  — centinaia di sensori per provincia
//   POST /api/dati/datiqarianrt             (header `token`), body {SiglaProv:"XX"}
//        → [{idsensore (minuscolo!), Data, Valore, idOperatore}]
//
// In un comune medio ci sono pochi sensori, tipicamente in una sola stazione.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchE015, e015Configured } from "../_shared/e015.ts";
import { modoChiamata, rispondiDaCache, salvaCache } from "../_shared/e015-cache.ts";

const SERVIZIO = "rem";

const BASE = "https://wsrem.arpalombardia.it/api";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

// Token cache in memoria (una sola sessione per utente; lo riusiamo finché valido).
let tok: { token: string; scadenza: number } | null = null;

async function login(): Promise<string> {
  if (tok && Date.now() < tok.scadenza) return tok.token;
  const utente = Deno.env.get("REM_USER");
  const password = Deno.env.get("REM_PASSWORD");
  if (!utente || !password) throw new Error("Credenziali REM mancanti.");
  // ⚠️ Il campo è `username`, non `utente` come dice il manuale, e il corpo va in JSON.
  // Confermato dall'API Provider via TMB il 27/07/2026 dopo che il login rispondeva
  // "Username o password errati" con entrambe le forme documentate.
  const res = await fetchE015(`${BASE}/autenticazione/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: utente, password }),
  });
  if (!res.ok) throw new Error(`Login REM ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  // scadenza formato "AAAA-MM-GG HH:mm:ss" (UTC+1); rinnovo con 1 min di anticipo.
  const ms = Date.parse((j.scadenza ?? "").replace(" ", "T") + "+01:00");
  tok = { token: j.token, scadenza: Number.isFinite(ms) ? ms - 60_000 : Date.now() + 25 * 60_000 };
  return tok.token;
}

async function postREM(path: string, token: string, body: unknown): Promise<Response> {
  return await fetchE015(`${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token },
    body: JSON.stringify(body),
  });
}

// ⬅️ sigla della TUA provincia (filtro dati) e nome del TUO comune come compare nell'anagrafica ARPA.
const SIGLA_PROV = "XX";
const COMUNE_RE = /esempiopoli/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // L'app legge dalla cache e non tocca E015 (Linee Guida §3.2.1).
  if (modoChiamata(req) === "app") return await rispondiDaCache(supa, SERVIZIO, cors);

  if (!e015Configured()) {
    return Response.json({ ok: false, error: "Certificato E015 non configurato." }, { status: 503, headers: cors });
  }


  try {
    const token = await login();

    // 1) anagrafica sensori QAria NRT → mappa idSensore → {tipo, comune, lat, lon}
    const an = await postREM("anagrafica/sensoriqarianrt", token, {});
    if (!an.ok) {
      // Il corpo dell'errore è l'unica cosa che spiega un 4xx di questa API (il manuale è
      // inaffidabile: il login documentava `utente` invece di `username`). Nessun dato sensibile.
      return Response.json({ ok: false, error: `anagrafica ${an.status}`, dettaglio: (await an.text()).slice(0, 300) },
        { status: 502, headers: cors });
    }
    // Risposta: array nudo (il manuale dice `{sensoriqarianrt:[…]}`; l'oggetto non esiste).
    const anagJson = await an.json();
    const anag: Record<string, any>[] = Array.isArray(anagJson) ? anagJson : (anagJson?.sensoriqarianrt ?? []);
    const meta = new Map<number, { tipo: string; um: string; comune: string; stazione: string; lat: number; lon: number }>();
    for (const s of anag) {
      meta.set(s.IdSensore, {
        tipo: s.NomeTipoSensore, um: s.UnitaMisura, comune: s.Comune ?? "",
        stazione: s.NomeStazione ?? "", lat: s.Latitudine, lon: s.Longitudine,
      });
    }

    // 2) dati NRT per la propria provincia — filtro PIATTO, vedi nota in testa al file.
    const dr = await postREM("dati/datiqarianrt", token, { SiglaProv: SIGLA_PROV });
    if (!dr.ok) {
      return Response.json({ ok: false, error: `dati ${dr.status}`, dettaglio: (await dr.text()).slice(0, 300) },
        { status: 502, headers: cors });
    }
    const datiJson = await dr.json();
    const dati: Record<string, any>[] = Array.isArray(datiJson) ? datiJson : (datiJson?.datisensore ?? []);

    // Ultimo valore valido per sensore, solo stazioni del proprio comune.
    // ⚠️ Qui la chiave è `idsensore` minuscolo e il valore sta in `Valore` (nell'anagrafica invece
    // è `IdSensore`): la stessa API usa due convenzioni diverse. -999 = dato non disponibile.
    const ultimo = new Map<number, { data: string; valore: number }>();
    for (const d of dati) {
      const id = d.idsensore ?? d.IdSensore;
      const val = typeof d.Valore === "number" ? d.Valore : d.Dato;
      if (typeof val !== "number" || val === -999) continue;
      const m = meta.get(id);
      if (!m || !COMUNE_RE.test(m.comune)) continue;
      const prev = ultimo.get(id);
      if (!prev || d.Data > prev.data) ultimo.set(id, { data: d.Data, valore: val });
    }

    const sensori = [...ultimo.entries()].map(([id, v]) => {
      const m = meta.get(id)!;
      return {
        inquinante: m.tipo, unita: m.um, valore: v.valore, data: v.data,
        stazione: m.stazione, lat: m.lat, lon: m.lon,
      };
    });

    await salvaCache(supa, SERVIZIO, {
      ok: true, fonte: "ARPA Lombardia · REM (qualità aria NRT) via E015", comune: "Esempiopoli", sensori,
    });
    return Response.json({ ok: true, aggiornato: true, servizio: SERVIZIO, sensori: sensori.length },
      { headers: cors });
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }
});
