// Helper condiviso per chiamare le API E015 (Regione Lombardia) in mutua TLS.
//
// VERIFICATO (28/06/2026, probe e015-mtls-probe): il runtime Edge di Supabase
// (deno v2.1.4) supporta il client certificate via Deno.createHttpClient({cert,key}).
// Quindi NIENTE relay: chiamiamo E015 direttamente dalla Edge Function.
//
// Secret necessari (impostati con `supabase secrets set`):
//   E015_CLIENT_CERT — contenuto PEM di client.crt
//   E015_CLIENT_KEY  — contenuto PEM di client-key.pem (chiave privata)
//   E015_CA_CERT     — (opzionale) PEM della CA, se serve aggiungerla ai CA root
//
// Le chiavi NON stanno nel repo: vivono solo come secret Supabase.

// deno-lint-ignore no-explicit-any
const D = Deno as any;

let _client: unknown | null = null;
let _initError: string | null = null;

/** Crea (una sola volta) l'HttpClient con il certificato client E015. */
function getClient(): unknown {
  if (_client) return _client;
  if (_initError) throw new Error(_initError);

  const cert = Deno.env.get("E015_CLIENT_CERT");
  const key = Deno.env.get("E015_CLIENT_KEY");
  if (!cert || !key) {
    _initError = "Secret E015_CLIENT_CERT / E015_CLIENT_KEY mancanti.";
    throw new Error(_initError);
  }
  if (typeof D.createHttpClient !== "function") {
    _initError = "Deno.createHttpClient non disponibile in questo runtime.";
    throw new Error(_initError);
  }

  const caCerts: string[] = [];
  const ca = Deno.env.get("E015_CA_CERT");
  if (ca) caCerts.push(ca);

  // http2:false → forza HTTP/1.1: alcuni endpoint E015 (es. IIS di ARPA/wsrem) rifiutano l'HTTP/2
  // ("endpoint requires HTTP/1.1"). HTTP/1.1 è supportato da tutti i provider, quindi è sicuro per tutti.
  _client = D.createHttpClient({ cert, key, http1: true, http2: false, ...(caCerts.length ? { caCerts } : {}) });
  return _client;
}

/**
 * Esegue una fetch verso un endpoint E015 presentando il certificato client (mTLS).
 * Stessa firma di fetch(), ma inietta l'HttpClient con il cert.
 */
export async function fetchE015(url: string | URL, init: RequestInit = {}): Promise<Response> {
  const client = getClient();
  return await fetch(url, { ...init, client } as RequestInit);
}

/** true se i secret del certificato sono presenti (per feature-flag/health-check). */
export function e015Configured(): boolean {
  return Boolean(Deno.env.get("E015_CLIENT_CERT") && Deno.env.get("E015_CLIENT_KEY"));
}
