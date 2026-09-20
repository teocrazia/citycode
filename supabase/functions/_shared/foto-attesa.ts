// Foto degli utenti private fino all'approvazione (migration 0081).
//
// Il browser carica nei bucket privati «<bucket>-attesa». Quando un contenuto diventa visibile al
// pubblico, la foto si sposta nel bucket pubblico con lo stesso percorso; quando viene rifiutato,
// si cancella da entrambi. Le righe precedenti alla 0081 hanno `foto_in_attesa = false`: la loro
// foto è già pubblica e non si sposta.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { caricaVideoHosting, eliminaVideoHosting, nomeVideoHosting, urlVideoHosting } from "./video-hosting.ts";

type Supa = ReturnType<typeof createClient>;

export const bucketAttesa = (bucket: string) => `${bucket}-attesa`;

/** Stati in cui il contenuto è leggibile da chiunque (policy «public read» delle tabelle). */
const STATI_PUBBLICI: Record<string, string[]> = {
  segnalazioni: ["pubblicata", "in_carico", "risolta"],
  animali: ["pubblicata"],
  eventi: ["pubblicato"],
};

const percorsoValido = (p: string, userId: string | null) =>
  Boolean(userId) && p.startsWith(`${userId}/`) && !p.includes("..");

/** Copia dal bucket privato a quello pubblico, poi cancella l'originale. Lancia in caso di errore. */
async function sposta(supa: Supa, bucket: string, path: string): Promise<void> {
  const { data: blob, error: eGiu } = await supa.storage.from(bucketAttesa(bucket)).download(path);
  if (eGiu || !blob) throw new Error(`lettura foto in attesa: ${eGiu?.message ?? "file assente"}`);
  const { error: eSu } = await supa.storage.from(bucket).upload(path, blob, {
    upsert: true, contentType: blob.type || "image/jpeg", cacheControl: "2592000",
  });
  if (eSu) throw new Error(`pubblicazione foto: ${eSu.message}`);
  await supa.storage.from(bucketAttesa(bucket)).remove([path]); // se fallisce resta un doppione privato, non un danno
}

/**
 * Se il contenuto è ora pubblico e la sua foto è ancora privata, la pubblica e aggiorna la riga.
 * Ritorna un messaggio d'errore da mostrare al moderatore, oppure null.
 */
export async function pubblicaFotoSeServe(supa: Supa, tabella: string, id: string): Promise<string | null> {
  const stati = STATI_PUBBLICI[tabella];
  if (!stati) return null;
  try {
    if (tabella === "eventi") {
      const { data: r } = await supa.from("eventi").select("stato,user_id,image_attesa").eq("id", id).maybeSingle();
      const p = (r as any)?.image_attesa as string | null;
      if (!r || !p || !stati.includes((r as any).stato) || !percorsoValido(p, (r as any).user_id)) return null;
      await sposta(supa, "eventi", p);
      const image_url = supa.storage.from("eventi").getPublicUrl(p).data.publicUrl;
      await supa.from("eventi").update({ image_url, image_attesa: null }).eq("id", id);
      return null;
    }
    const { data: r } = await supa.from(tabella)
      .select("stato,user_id,foto_path,foto_extra,video_path,foto_in_attesa").eq("id", id).maybeSingle();
    if (!r || !(r as any).foto_in_attesa || !stati.includes((r as any).stato)) return null;
    const uid = (r as any).user_id as string | null;
    // Tutte le foto (la prima e fino a due in più, migration 0084) e il video, ognuno nel suo bucket.
    const foto = [(r as any).foto_path, ...((r as any).foto_extra ?? [])].filter((p): p is string => typeof p === "string");
    for (const p of foto) if (percorsoValido(p, uid)) await sposta(supa, tabella, p);
    // Il video non va nel bucket pubblico ma sull'hosting del sito (video-hosting.ts), per la banda.
    const video = (r as any).video_path as string | null;
    const nome = nomeVideoHosting(tabella, id, video);
    if (video && nome && percorsoValido(video, uid)) {
      const bucketVideo = bucketAttesa(`${tabella}-video`);
      const { data: blob, error: eGiu } = await supa.storage.from(bucketVideo).download(video);
      if (eGiu || !blob) throw new Error(`lettura video in attesa: ${eGiu?.message ?? "file assente"}`);
      await caricaVideoHosting(nome, blob);
      await supa.storage.from(bucketVideo).remove([video]); // se fallisce resta un doppione privato
    }
    await supa.from(tabella).update({ foto_in_attesa: false }).eq("id", id);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Cancella la foto di un contenuto ovunque si trovi (bucket privato e pubblico). */
export async function cancellaFoto(supa: Supa, bucket: string, path: string, userId: string | null): Promise<string | null> {
  if (!percorsoValido(path, userId)) return null; // non è un file dell'autore: non si tocca
  const [a, b] = await Promise.all([
    supa.storage.from(bucketAttesa(bucket)).remove([path]),
    supa.storage.from(bucket).remove([path]),
  ]);
  return a.error?.message ?? b.error?.message ?? null;
}

/** URL firmato per mostrare al moderatore una foto ancora privata (Telegram la scarica subito). */
export async function urlFirmato(supa: Supa, bucket: string, path: string, secondi = 7 * 86400): Promise<string | null> {
  const { data } = await supa.storage.from(bucketAttesa(bucket)).createSignedUrl(path, secondi);
  return data?.signedUrl ?? null;
}

/** Tutti i media di una segnalazione o di un annuncio: foto principale, foto in più e video. */
export async function cancellaMediaRiga(
  supa: Supa, tabella: string,
  riga: { id?: string | null; foto_path?: string | null; foto_extra?: string[] | null; video_path?: string | null },
  userId: string | null,
): Promise<string | null> {
  const errori: string[] = [];
  for (const p of [riga.foto_path, ...(riga.foto_extra ?? [])]) {
    if (p) { const e = await cancellaFoto(supa, tabella, p, userId); if (e) errori.push(e); }
  }
  if (riga.video_path) {
    const e = await cancellaFoto(supa, `${tabella}-video`, riga.video_path, userId);
    if (e) errori.push(e);
    const nome = riga.id ? nomeVideoHosting(tabella, riga.id, riga.video_path) : null;
    if (nome) { const e2 = await eliminaVideoHosting(nome); if (e2) errori.push(e2); }
  }
  return errori.length ? errori.join("; ") : null;
}

/** Indirizzi pubblici dei media di una riga già pubblicata (per il post Facebook). */
export function urlPubbliciMedia(
  supa: Supa, tabella: string,
  riga: { id?: string | null; foto_path?: string | null; foto_extra?: string[] | null; video_path?: string | null },
): { foto: string[]; video: string | null } {
  const foto = [riga.foto_path, ...(riga.foto_extra ?? [])]
    .filter((p): p is string => Boolean(p))
    .map((p) => supa.storage.from(tabella).getPublicUrl(p).data.publicUrl);
  const nome = riga.id ? nomeVideoHosting(tabella, riga.id, riga.video_path) : null;
  const video = nome ? urlVideoHosting(nome) : null;
  return { foto, video };
}
