import { useEffect, useState } from "react";
import { supabase } from "@/shared/supabase/client";

/**
 * Foto degli utenti private fino all'approvazione (migration 0081).
 * Il browser carica in «<bucket>-attesa»; il server sposta la foto nel bucket pubblico quando il
 * contenuto viene pubblicato. Qui: messaggi d'errore chiari per i limiti e la visualizzazione di
 * una foto ancora privata, che vedono solo l'autore e gli amministratori (URL firmato a tempo).
 */

export const FOTO_MAX_MB = 2;

/** Traduce gli errori dello Storage sui limiti del bucket in un messaggio per chi invia. */
export function erroreFoto(messaggio: string): string {
  if (/size|too large|exceeded|payload/i.test(messaggio)) {
    return `La foto è troppo pesante: il massimo è ${FOTO_MAX_MB} MB. Prova con un'altra foto.`;
  }
  if (/row-level security|policy/i.test(messaggio)) {
    // quota giornaliera (migration 0083) o account che non può inviare
    return "Non è stato possibile caricare la foto: hai raggiunto il limite di foto per oggi. Riprova domani.";
  }
  if (/mime|type|format/i.test(messaggio)) {
    return "Formato della foto non supportato: usa una foto JPEG, PNG o WebP.";
  }
  return `Caricamento della foto non riuscito: ${messaggio}`;
}

/** URL da mostrare: pubblico se la foto è già pubblicata, firmato (1 ora) se è ancora in attesa. */
export function useUrlFoto(bucket: string, path: string | null | undefined, inAttesa: boolean | null | undefined): string | null {
  const [firmato, setFirmato] = useState<string | null>(null);
  useEffect(() => {
    setFirmato(null);
    if (!supabase || !path || !inAttesa) return;
    let vivo = true;
    supabase.storage.from(`${bucket}-attesa`).createSignedUrl(path, 3600).then(({ data }) => {
      if (vivo) setFirmato(data?.signedUrl ?? null);
    });
    return () => { vivo = false; };
  }, [bucket, path, inAttesa]);
  if (!supabase || !path) return null;
  if (inAttesa) return firmato;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** Immagine di una foto utente, pubblica o ancora privata. */
export function FotoUtente({ bucket, path, inAttesa, alt, className }: {
  bucket: string; path: string | null | undefined; inAttesa?: boolean | null; alt: string; className?: string;
}) {
  const url = useUrlFoto(bucket, path, inAttesa);
  if (!url) return null;
  return <img className={className} src={url} alt={alt} loading="lazy" />;
}
