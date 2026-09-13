import { supabase } from "@/shared/supabase/client";

const SUPA = import.meta.env.VITE_SUPABASE_URL;

export interface Comunicato {
  id: string;
  ente: string;
  titolo: string;
  testo: string;
  link: string | null;
  created_at: string;
}

/**
 * Comunicati pubblicati. Colonne esplicite: autore e recapito per la redazione non sono leggibili
 * dall'app (permessi per colonna, migration 0076), quindi un select("*") verrebbe rifiutato.
 */
export async function getComunicati(): Promise<Comunicato[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("comunicati")
    .select("id,ente,titolo,testo,link,created_at")
    .eq("stato", "pubblicato")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error || !data) return [];
  return data as Comunicato[];
}

export interface NuovoComunicato {
  ente: string;
  titolo: string;
  testo: string;
  link: string;
  contatto: string;
}

export async function inviaComunicato(c: NuovoComunicato): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  const r = await fetch(`${SUPA}/functions/v1/comunicati-invia`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(c),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Invio non riuscito.");
}
