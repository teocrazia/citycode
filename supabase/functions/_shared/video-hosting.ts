// Video approvati archiviati sull'HOSTING DEL SITO invece che su Supabase.
//
// Un video pesa fino a 20 MB: servito dallo Storage di Supabase consumerebbe la banda del piano
// gratuito a ogni riproduzione. Finché è in attesa resta nel bucket privato «<tabella>-video-attesa»;
// all'approvazione si sposta su https://www.esempiopoli.city/video/<tabella>/<id>.<ext> tramite
// public/api/video.php, che accetta solo richieste firmate con la chiave Ed25519 privata.
//
// Secret: VIDEO_FIRMA_SEGRETA (64 byte in base64: seme + chiave pubblica, formato tweetnacl).

import nacl from "https://esm.sh/tweetnacl@1.0.3";

// Indirizzi del TUO hosting: lo script PHP che riceve i video e la cartella da cui vengono serviti.
// Si impostano come secret della Edge Function (VIDEO_ENDPOINT, VIDEO_BASE).
const ENDPOINT = Deno.env.get("VIDEO_ENDPOINT") || "https://www.esempiopoli.example/app/api/video.php";
const BASE_PUBBLICA = Deno.env.get("VIDEO_BASE") || "https://www.esempiopoli.example/video";
const ESTENSIONI = new Set(["mp4", "mov", "webm"]);

/** Nome del file su hosting («segnalazioni/<id>.mp4»), dall'estensione del file caricato. */
export function nomeVideohosting(tabella: string, id: string, videoPath: string | null | undefined): string | null {
  const ext = videoPath?.split(".").pop()?.toLowerCase() ?? "";
  if (!ESTENSIONI.has(ext) || !/^(segnalazioni|animali)$/.test(tabella)) return null;
  return `${tabella}/${id}.${ext}`;
}

export const urlVideohosting = (nome: string) => `${BASE_PUBBLICA}/${nome}`;

async function intestazioni(azione: string, nome: string, corpo: Uint8Array): Promise<Record<string, string>> {
  const segreta = Deno.env.get("VIDEO_FIRMA_SEGRETA");
  if (!segreta) throw new Error("VIDEO_FIRMA_SEGRETA non configurato");
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", corpo))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const ts = String(Math.floor(Date.now() / 1000));
  const chiave = Uint8Array.from(atob(segreta), (c) => c.charCodeAt(0));
  const firma = nacl.sign.detached(new TextEncoder().encode(`${azione}\n${nome}\n${ts}\n${hash}`), chiave);
  return { "X-Ts": ts, "X-Firma": btoa(String.fromCharCode(...firma)) };
}

async function esito(r: Response): Promise<void> {
  const testo = await r.text();
  let dati: { ok?: boolean; errore?: string } = {};
  try { dati = JSON.parse(testo); } catch { /* risposta non JSON */ }
  if (!r.ok || !dati.ok) throw new Error(`archivio video: ${dati.errore ?? `HTTP ${r.status}`}`);
}

/** Carica il video su hosting. Lancia in caso di errore. */
export async function caricaVideohosting(nome: string, video: Blob): Promise<void> {
  const corpo = new Uint8Array(await video.arrayBuffer());
  const r = await fetch(`${ENDPOINT}?nome=${encodeURIComponent(nome)}`, {
    method: "PUT",
    headers: { ...(await intestazioni("CARICA", nome, corpo)), "Content-Type": "application/octet-stream" },
    body: corpo,
  });
  await esito(r);
}

/** Cancella il video da hosting (nessun errore se non c'è). Ritorna un messaggio d'errore o null. */
export async function eliminaVideohosting(nome: string): Promise<string | null> {
  try {
    const r = await fetch(`${ENDPOINT}?nome=${encodeURIComponent(nome)}&azione=elimina`, {
      method: "POST",
      headers: await intestazioni("ELIMINA", nome, new Uint8Array()),
    });
    await esito(r);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
