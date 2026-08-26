// Client per l'API E015 «Allerte di Protezione Civile» (GESTCOM.WSE015_WS v2.0.0),
// esposta dal gateway `api.servizirl.it` (WSO2) di Aria S.p.A. / Regione Lombardia.
//
// ATTENZIONE 1 — auth: è un meccanismo DIVERSO da `_shared/e015.ts`, che fa mutua TLS con certificato
// client (RicaricaEV, REM, InfoAria). Qui niente certificati: OAuth2 client_credentials.
//
// ATTENZIONE 2 — il MANUALE UFFICIALE È FUORVIANTE. Descrive chiamate POST con i campi form
// `metadata` + `jsonBusinessArg0`. Il gateway invece:
//   - risponde 405 "Method not allowed" al POST;
//   - espone i metodi come GET su `{BASE}/cerca/<metodo>` con i parametri in QUERY STRING semplice.
// Verificato dal vivo il 10/07/2026 contro PROD. (La SANDBOX non risponde: va in timeout.)
//
// Secret necessari (`supabase secrets set`, mai nel repo):
//   E015_ALLERTE_CK — consumer key (Production)
//   E015_ALLERTE_CS — consumer secret (Production)

const TOKEN_URL = "https://api.servizirl.it/token";
const SCOPE = "gestcom_wse015";
const BASE = "https://api.servizirl.it/c/servizi.rl/gcwse015/api/app/v2.0.0";

/** Il metodo vuole l'ISTAT a 8 cifre = "03" + ISTAT a 6 cifre del comune. */
export const ISTAT_COMUNE = "03000000"; // ⬅️ "03" + codice ISTAT a 6 cifre del TUO comune (elenco ufficiale ISTAT)

// I codici rischio NON sono hardcoded: si leggono da `allRischiZoneRischio`, perché le linee guida
// impongono di mostrare la nomenclatura così come trasmessa dall'API. Per riferimento:
// 9 idrogeologico · 10 idraulico · 7 temporali · 8 vento forte (zona-rischio 169) · 2 neve (170)
// · 3 incendi boschivi (167) · 1 valanghe (171, nessun dato per i comuni di pianura).

// Token valido 30 min: lo teniamo in memoria per non chiederne uno a ogni chiamata.
let _token: string | null = null;
let _scadenza = 0;

/** true se i secret sono presenti (feature-flag / health-check). */
export function allerteConfigured(): boolean {
  return Boolean(Deno.env.get("E015_ALLERTE_CK") && Deno.env.get("E015_ALLERTE_CS"));
}

async function getToken(forza = false): Promise<string> {
  if (!forza && _token && Date.now() < _scadenza) return _token;

  const ck = Deno.env.get("E015_ALLERTE_CK");
  const cs = Deno.env.get("E015_ALLERTE_CS");
  if (!ck || !cs) throw new Error("Secret E015_ALLERTE_CK / E015_ALLERTE_CS mancanti.");

  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${ck}:${cs}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(SCOPE)}`,
  });
  if (!r.ok) throw new Error(`Token E015 non ottenuto (HTTP ${r.status}).`);

  const d = (await r.json()) as { access_token: string; expires_in?: number };
  _token = d.access_token;
  _scadenza = Date.now() + Math.max(0, (d.expires_in ?? 1800) - 60) * 1000; // 60s di margine
  return _token;
}

/** Errore applicativo del servizio: `error.code !== 0` (il campo `error` è sempre presente). */
export interface ErroreE015 {
  code: number;
  message: string;
}

/**
 * Invoca un metodo dell'API. GET su `{BASE}/cerca/<metodo>` con i parametri in query string.
 * Su 401 rinnova il token e riprova UNA sola volta. Lancia se `error.code !== 0`.
 */
export async function chiamaAllerte<T = Record<string, unknown>>(
  metodo: string,
  params: Record<string, string> = {},
): Promise<T> {
  const qs = new URLSearchParams(params).toString();
  const url = `${BASE}/cerca/${metodo}${qs ? `?${qs}` : ""}`;

  const vai = async (tok: string) => await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });

  let r = await vai(await getToken());
  if (r.status === 401) r = await vai(await getToken(true));
  if (!r.ok) throw new Error(`E015 ${metodo}: HTTP ${r.status}`);

  const d = (await r.json()) as T & { error?: ErroreE015 };
  if (d.error && d.error.code !== 0) {
    throw new Error(`E015 ${metodo}: ${d.error.message} (code ${d.error.code})`);
  }
  return d;
}

export interface VoceAllertamento {
  codiceRischio: number;
  /** "dd/mm/yyyy hh:00" */
  dataPrevisione: string;
  codiceLivello: number;
  codiceIstatComune: string;
  codiceZonaOmogenea: string;
}

export interface RispostaAllertamento {
  allertamento?: VoceAllertamento[];
  /** "dd/mm/yyyy hh:mm" — data di emissione della previsione da Regione Lombardia. */
  dataEmissionePrevisione: string | null;
  dataEmissioneAllerta: string | null;
  linkAllertaLOM: string | null;
  /** Link al documento di allerta; scade al rientro in codice verde. */
  linkDownloadAvviso: string | null;
}

/** Livelli previsti ora per ora (36h) per un rischio, per il comune configurato (ISTAT_COMUNE). */
export function allertamentoCitta(codiceRischio: number): Promise<RispostaAllertamento> {
  return chiamaAllerte<RispostaAllertamento>("allertamentoComuni", {
    codiceRischio: String(codiceRischio),
    codiceIstatComune: ISTAT_COMUNE,
  });
}
