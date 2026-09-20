// Esempiopoli.city — iscrizione/disiscrizione alle notifiche push (Edge Function, Deno). PUBBLICA.
//
// Il browser non scrive più direttamente le tabelle (la anon key `sb_publishable` non passa l'RLS
// in scrittura): chiama questa function, che fa l'upsert/delete con la SERVICE ROLE (bypassa RLS).
//   body: { tipo: "traffico"|"rifiuti", op: "on"|"off", endpoint, p256dh?, auth?, tratta?, zona?, utenza? }
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Endpoint pubblico (no x-mod-secret): lo chiama
// il browser. Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization",
};

// ── Chi può finire nella colonna `endpoint` ──────────────────────────────────────────────────
// L'endpoint non è un dato qualunque: è l'indirizzo a cui le nostre Edge Function faranno una
// POST a ogni notifica. Accettandolo alla lettera, chiunque poteva riempire le tabelle di URL
// arbitrari e trasformare i job delle notifiche in un piccolo motore di richieste verso terzi
// (con dentro un payload che noi firmiamo). Da qui l'elenco dei servizi di push realmente
// esistenti: sono quelli che i browser assegnano, nessuno può ottenerne uno diverso.
const HOST_PUSH = [
  "fcm.googleapis.com", "android.googleapis.com",          // Chrome, Edge, Brave, Opera
  ".push.services.mozilla.com",                            // Firefox
  "web.push.apple.com",                                    // Safari / iOS (PWA installata)
  ".notify.windows.com",                                   // Edge legacy / Windows
  ".push.samsungosp.com",                                  // Samsung Internet
  "push-api.cloud.huawei.com",                             // Huawei
];

function endpointValido(url: string): boolean {
  if (url.length > 800) return false;
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return HOST_PUSH.some((v) => (v.startsWith(".") ? h.endsWith(v) : h === v));
}

/** Le chiavi della PushSubscription: base64url, lunghezze fissate dalla specifica Web Push. */
function chiaviValide(p256dh: unknown, auth: unknown): boolean {
  const b64 = /^[A-Za-z0-9_-]+=*$/;
  return typeof p256dh === "string" && p256dh.length >= 80 && p256dh.length <= 100 && b64.test(p256dh)
    && typeof auth === "string" && auth.length >= 16 && auth.length <= 32 && b64.test(auth);
}

// ── Freno per IP ─────────────────────────────────────────────────────────────────────────────
// Il contatore sta nel DATABASE (`push_freno`, migration 0073) e non in memoria: su questa
// piattaforma ogni richiesta può capitare su un isolate diverso, e infatti 24 chiamate di fila
// non incrementavano mai lo stesso contatore in RAM. L'IP non viene mai scritto in chiaro (la
// funzione SQL ne salva l'md5).
// Se il contatore non risponde: le ISCRIZIONI si rifiutano (un guasto non deve aprire iscrizioni
// illimitate), le DISISCRIZIONI passano (chi vuole smettere di ricevere notifiche deve poterlo fare
// sempre). VERIFICA-SICUREZZA S5.
const MAX_AL_MINUTO = 20;

async function troppiTentativi(supa: any, ip: string): Promise<boolean | null> {
  try {
    const { data, error } = await supa.rpc("push_freno_conta", { p_ip: ip });
    if (error || typeof data !== "number") return null;
    return data > MAX_AL_MINUTO;
  } catch {
    return null;
  }
}

/**
 * Chi può modificare o cancellare un'iscrizione già esistente: solo chi presenta la stessa chiave
 * `auth` della PushSubscription, che conosce soltanto il browser iscritto. Prima bastava conoscere
 * l'endpoint per disiscrivere qualcun altro o cambiargli le fasce orarie.
 */
async function chiaveCorrisponde(supa: any, tabella: string, endpoint: string, auth: unknown): Promise<boolean> {
  const { data } = await supa.from(tabella).select("auth").eq("endpoint", endpoint).limit(1);
  const righe = (data ?? []) as { auth: string }[];
  if (!righe.length) return true;                 // niente da proteggere
  return typeof auth === "string" && righe.some((r) => r.auth === auth);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);
  // L'IP del client lo scrive Cloudflare in cf-connecting-ip e non si può falsificare (verificato il
  // 17/09/2026: una richiesta con quell'intestazione finta viene respinta). La prima voce di
  // x-forwarded-for invece la può mandare il client: resta solo come ripiego.
  const ip = req.headers.get("cf-connecting-ip")?.trim()
    || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim()
    || "ignoto";

  let b: any = {};
  try { b = await req.json(); } catch { /* vuoto */ }

  const freno = await troppiTentativi(supa, ip);
  if (freno === true) {
    return Response.json({ ok: false, error: "Troppe richieste, riprova tra un minuto." }, { status: 429, headers: cors });
  }
  if (freno === null && b?.op !== "off") {
    return Response.json({ ok: false, error: "Servizio momentaneamente non disponibile, riprova tra poco." }, { status: 503, headers: cors });
  }

  const tipo = b.tipo === "rifiuti" ? "rifiuti"
    : b.tipo === "traffico" ? "traffico"
    : b.tipo === "segnalazioni" ? "segnalazioni"
    : b.tipo === "allerte" ? "allerte"
    : b.tipo === "treni" ? "treni"
    : null;
  const op = b.op === "off" ? "off" : "on";
  const endpoint = typeof b.endpoint === "string" ? b.endpoint : null;
  if (!tipo || !endpoint) {
    return Response.json({ ok: false, error: "Parametri mancanti." }, { status: 400, headers: cors });
  }
  if (!endpointValido(endpoint)) {
    return Response.json({ ok: false, error: "Indirizzo di notifica non valido." }, { status: 400, headers: cors });
  }
  // Le chiavi servono solo per iscriversi: la disiscrizione ("off", e "fasce" che aggiorna righe
  // già esistenti) cancella per endpoint e non le riceve nemmeno.
  if (op === "on" && b.op !== "fasce" && !chiaviValide(b.p256dh, b.auth)) {
    return Response.json({ ok: false, error: "Chiavi di notifica non valide." }, { status: 400, headers: cors });
  }

  // Modifiche e cancellazioni di un'iscrizione esistente: servono le chiavi del browser iscritto.
  // Vale anche per «on», che sovrascriverebbe le chiavi di chi è già iscritto con quell'endpoint.
  const tabella = { rifiuti: "push_iscrizioni", traffico: "traffico_iscrizioni", allerte: "allerte_iscrizioni", treni: "treni_iscrizioni", segnalazioni: null }[tipo];
  if (tabella && !(await chiaveCorrisponde(supa, tabella, endpoint, b.auth))) {
    return Response.json({ ok: false, error: "Iscrizione non modificabile da questo dispositivo. Aggiorna l'app e riprova." }, { status: 403, headers: cors });
  }

  try {
    if (tipo === "segnalazioni") {
      // Notifiche sui cambi di stato delle PROPRIE segnalazioni/annunci: l'iscrizione va legata
      // all'ACCOUNT. Verifichiamo il JWT dell'utente per ricavare lo user_id reale (non ci fidiamo
      // di uno user_id passato nel body).
      const token = typeof b.access_token === "string" ? b.access_token : "";
      const { data: ures, error: aerr } = await supa.auth.getUser(token);
      const uid = ures?.user?.id;
      if (aerr || !uid) {
        return Response.json({ ok: false, error: "Sessione non valida." }, { status: 401, headers: cors });
      }
      if (op === "off") {
        await supa.from("push_utenti").delete().eq("user_id", uid).eq("endpoint", endpoint);
      } else {
        const { error } = await supa.from("push_utenti")
          .upsert({ user_id: uid, endpoint, p256dh: b.p256dh, auth: b.auth }, { onConflict: "user_id,endpoint" });
        if (error) throw error;
      }
    } else if (tipo === "allerte") {
      // Allerte Protezione Civile per la zona di Esempiopoli: iscrizione per device (endpoint).
      if (op === "off") {
        await supa.from("allerte_iscrizioni").delete().eq("endpoint", endpoint);
      } else {
        const { error } = await supa.from("allerte_iscrizioni")
          .upsert({ endpoint, p256dh: b.p256dh, auth: b.auth }, { onConflict: "endpoint" });
        if (error) throw error;
      }
    } else if (tipo === "treni") {
      // Un'iscrizione per device (come allerte): stazione + direzione + fasce orarie.
      if (op === "off") {
        await supa.from("treni_iscrizioni").delete().eq("endpoint", endpoint);
      } else {
        const stazione = typeof b.stazione === "string" ? b.stazione : null;
        if (!stazione) return Response.json({ ok: false, error: "stazione mancante" }, { status: 400, headers: cors });
        const direzione = b.direzione === "milano" || b.direzione === "mortara" ? b.direzione : null;
        const fasce = Array.isArray(b.fasce)
          ? (b.fasce as unknown[]).filter((x): x is string => typeof x === "string")
          : [];
        const { error } = await supa.from("treni_iscrizioni")
          .upsert({ endpoint, p256dh: b.p256dh, auth: b.auth, stazione, direzione, fasce }, { onConflict: "endpoint" });
        if (error) throw error;
      }
    } else if (tipo === "traffico") {
      // fasce orarie scelte dall'utente (array di id; vuoto/assente = tutte le fasce).
      const fasce = Array.isArray(b.fasce)
        ? (b.fasce as unknown[]).filter((x): x is string => typeof x === "string")
        : null;

      // op "fasce": aggiorna solo le fasce su TUTTE le iscrizioni traffico di questo device.
      if (b.op === "fasce") {
        await supa.from("traffico_iscrizioni").update({ fasce }).eq("endpoint", endpoint);
        return Response.json({ ok: true }, { headers: cors });
      }

      const tratta = typeof b.tratta === "string" ? b.tratta : null;
      if (!tratta) return Response.json({ ok: false, error: "tratta mancante" }, { status: 400, headers: cors });
      if (op === "off") {
        await supa.from("traffico_iscrizioni").delete().eq("endpoint", endpoint).eq("tratta", tratta);
      } else {
        const { error } = await supa.from("traffico_iscrizioni")
          .upsert({ endpoint, tratta, p256dh: b.p256dh, auth: b.auth, fasce }, { onConflict: "endpoint,tratta" });
        if (error) throw error;
      }
    } else {
      if (op === "off") {
        await supa.from("push_iscrizioni").delete().eq("endpoint", endpoint);
      } else {
        const zona = ["centro", "citta", "misto"].includes(b.zona) ? b.zona : "centro";
        const utenza = ["domestica", "negozi", "bar_ristoranti"].includes(b.utenza) ? b.utenza : "domestica";
        const { error } = await supa.from("push_iscrizioni")
          .upsert({ endpoint, p256dh: b.p256dh, auth: b.auth, zona, utenza }, { onConflict: "endpoint" });
        if (error) throw error;
      }
    }
  } catch (e: any) {
    return Response.json({ ok: false, error: e?.message ?? String(e) }, { status: 500, headers: cors });
  }

  return Response.json({ ok: true }, { headers: cors });
});
