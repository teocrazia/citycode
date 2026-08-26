// Autenticazione alle API B2B di Trenord (GTFS Static e Real Time v2.0), su piattaforma mia-platform.
//
// È il TERZO meccanismo di auth del progetto, diverso dagli altri due:
//   - `_shared/e015.ts`       → mutua TLS con certificato client (RicaricaEV, REM, InfoAria)
//   - `_shared/e015-oauth.ts` → OAuth2 client_credentials con consumer key/secret (Allerte)
//   - questo                  → OAuth2 client_credentials con **private_key_jwt**: ci autentichiamo
//     firmando un JWT (`client_assertion`) con la nostra chiave privata RSA. La chiave privata non
//     lascia mai il server.
//
// VERIFICATO dal vivo (10/07/2026):
//   - funziona SOLO in produzione (`cloud.mp.trenord.it`): su test/preprod il client_id assegnato
//     risponde `invalid_client`.
//   - `aud` del client_assertion = `trenord-idp` (l'issuer), `requested_audiences` = ["b2b"].
//   - il token torna con `client_name` = il nome assegnato al vostro client, `aud: ["b2b"]`, TTL 3600s.
//   - il controllo sugli IP in uscita (che la guida cita per la produzione) NON blocca il token
//     endpoint: abbiamo ottenuto un token da un IP non in allowlist. Da riverificare sulle chiamate
//     agli endpoint dati, perché Supabase Edge Functions non ha un IP di uscita statico.
//   - NON serve convertire la chiave in JWK (come suggerito dal TMB): si firma direttamente dal PEM.
//
// Secret necessari (`supabase secrets set`, mai nel repo):
//   TRENORD_CLIENT_ID   — client_id assegnato da Trenord/TMB
//   TRENORD_KID         — Key ID della chiave pubblica registrata presso Trenord
//   TRENORD_PRIVATE_KEY — chiave privata RSA in PEM (PKCS#8), quella di PRODUZIONE

export const TRENORD_BASE = "https://cloud.mp.trenord.it";
const ISSUER = "trenord-idp";
const AUDIENCE = "b2b";

/** ZIP GTFS Static (topologia, linee, orari). ~1,6 MB. */
export const GTFS_STATIC = "/b2b/gtfs/static/latest";
/** GTFS Realtime (protobuf `FeedMessage`): ritardi effettivi, ritardi previsti, soppressioni. ~115 KB. */
export const GTFS_REALTIME = "/b2b/gtfs/realtime/latest";

/**
 * Stazioni chiave della propria linea mostrate nell'app: l'utente sceglie da quale vedere le
 * partenze, in entrambe le direzioni. Poche e curate — l'app resta centrata sulla propria città.
 * In ordine geografico, dal capolinea verso il capoluogo.
 *
 * ⬅️ stazioni della TUA linea: gli id GTFS reali si trovano con l'utility di lookup di
 * `treni-static` (`?cerca=<nome stazione>`).
 */
export const STAZIONI_CHIAVE = [
  { id: "S00000", nome: "Esempiopoli" },
  { id: "S00001", nome: "Capoluogo Stazione Sud" },
  { id: "S00002", nome: "Capoluogo Centrale" },
] as const;

/** Stazione di default del selettore (quella della TUA città). */
export const STOP_CITTA = "S00000";

// ⚠️ POLICY TRENORD (vincolanti, vedi docs/treni-e015/stato-auth-b2b.md):
// «non è ammessa la storicizzazione dei Dati TRENORD» → si tiene solo l'ULTIMO feed, mai un archivio.
// «è obbligatorio esporre all'utenza l'ultimo aggiornamento dei Dati» → mostrare sempre il timestamp.
// «non è ammessa la manipolazione, modifica e/o integrazione dei Dati».
// Vietata la pubblicità nella pagina che espone i dati; vietato l'uso comparativo.

function b64u(b: ArrayBuffer | Uint8Array): string {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const b64uTesto = (s: string) => b64u(new TextEncoder().encode(s));

/** Importa la chiave privata PEM (PKCS#8) come chiave di firma RS256. */
async function importaChiave(pem: string): Promise<CryptoKey> {
  const corpo = pem
    .replace(/-----BEGIN [^-]+-----/, "")
    .replace(/-----END [^-]+-----/, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
  return await crypto.subtle.importKey(
    "pkcs8", der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["sign"],
  );
}

/** JWT RS256 di autenticazione: `jti` è monouso, quindi se ne firma uno nuovo a ogni token. */
async function clientAssertion(): Promise<string> {
  const clientId = Deno.env.get("TRENORD_CLIENT_ID");
  const kid = Deno.env.get("TRENORD_KID");
  const pem = Deno.env.get("TRENORD_PRIVATE_KEY");
  if (!clientId || !kid || !pem) throw new Error("Secret TRENORD_* mancanti.");

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid };
  const payload = {
    iss: clientId, sub: clientId, aud: ISSUER,
    jti: crypto.randomUUID(), iat: now, exp: now + 3600,
    requested_audiences: [AUDIENCE],
  };
  const base = `${b64uTesto(JSON.stringify(header))}.${b64uTesto(JSON.stringify(payload))}`;
  const firma = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", await importaChiave(pem), new TextEncoder().encode(base),
  );
  return `${base}.${b64u(firma)}`;
}

// Il token dura 3600s: lo teniamo in memoria finché l'istanza della EF è viva.
let _token: string | null = null;
let _scadenza = 0;

export function trenordConfigured(): boolean {
  return Boolean(
    Deno.env.get("TRENORD_CLIENT_ID") && Deno.env.get("TRENORD_KID") && Deno.env.get("TRENORD_PRIVATE_KEY"),
  );
}

async function getToken(forza = false): Promise<string> {
  if (!forza && _token && Date.now() < _scadenza) return _token;

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    client_id: Deno.env.get("TRENORD_CLIENT_ID")!,
    client_assertion: await clientAssertion(),
    token_endpoint_auth_method: "private_key_jwt",
  });
  const r = await fetch(`${TRENORD_BASE}/b2b/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!r.ok) throw new Error(`Token Trenord non ottenuto (HTTP ${r.status}): ${await r.text()}`);

  const d = (await r.json()) as { access_token: string; expires_in?: number };
  _token = d.access_token;
  _scadenza = Date.now() + Math.max(0, (d.expires_in ?? 3600) - 60) * 1000; // 60s di margine
  return _token;
}

/** Chiamata autenticata a un endpoint B2B. Su 401 rinnova il token e riprova una volta sola. */
export async function fetchTrenord(path: string, init: RequestInit = {}): Promise<Response> {
  const vai = async (tok: string) =>
    await fetch(`${TRENORD_BASE}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${tok}` },
    });

  let r = await vai(await getToken());
  if (r.status === 401) r = await vai(await getToken(true));
  return r;
}
