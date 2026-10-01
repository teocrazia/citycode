import { useEffect, useState } from "react";
import { supabase } from "@/shared/supabase/client";
import { useAuth } from "@/shared/auth/useAuth";

/**
 * Pannello admin (migration 0078). Le letture passano da funzioni SQL che controllano la tabella
 * `amministratori`; le azioni dalla Edge Function del bot Telegram, che ricontrolla lo stesso
 * permesso. L'app qui decide solo cosa MOSTRARE: un utente qualunque che aprisse /admin vedrebbe
 * errori, non dati.
 */

export type Tabella = "segnalazioni" | "animali" | "eventi" | "luoghi_proposti" | "comunicati";
export type Filtro = "coda" | "pubblicati" | "chiusi" | "limbo" | "tutti";
export type Azione = "ok" | "fb" | "no" | "done" | "rim" | "presa" | "risp";

export interface Contenuto {
  tabella: Tabella;
  id: string;
  /** Account di chi ha inviato: serve per scrivergli (migration 0088). */
  user_id: string | null;
  stato: string;
  categoria: string | null;
  titolo: string | null;
  testo: string | null;
  luogo: string | null;
  inizio: string | null;
  foto_path: string | null;
  /** Foto ancora nel bucket privato (migration 0081): per gli eventi `foto_path` è la locandina in attesa. */
  foto_in_attesa: boolean;
  foto_extra: string[] | null;
  video_path: string | null;
  image_url: string | null;
  lat: number | null;
  lon: number | null;
  nome: string | null;
  recapito: string | null;
  email: string | null;
  limbo_motivo: string | null;
  created_at: string;
  moderato_at: string | null;
}

export interface UtenteAdmin {
  user_id: string;
  email: string | null;
  nome: string | null;
  iscritto_at: string;
  ultimo_accesso: string | null;
  bannato_at: string | null;
  ban_motivo: string | null;
  invii: number;
  in_limbo: number;
}

export const TIPI: Record<Tabella, { label: string; icon: string; fb: boolean; risolvibile: boolean; presa: boolean; conTitolo: boolean }> = {
  segnalazioni: { label: "Segnalazione", icon: "📍", fb: true, risolvibile: true, presa: true, conTitolo: false },
  animali: { label: "Animale", icon: "🐾", fb: true, risolvibile: true, presa: true, conTitolo: false },
  eventi: { label: "Evento", icon: "🎉", fb: true, risolvibile: false, presa: false, conTitolo: true },
  luoghi_proposti: { label: "Luogo", icon: "🏟️", fb: false, risolvibile: false, presa: false, conTitolo: true },
  comunicati: { label: "Comunicato", icon: "🗞️", fb: true, risolvibile: false, presa: false, conTitolo: true },
};

// Si ricorda solo una risposta arrivata davvero: un errore di rete non deve togliere il pannello
// per tutta la sessione.
let cache: { uid: string; admin: Promise<boolean | null> } | null = null;

/** L'utente collegato è amministratore? null finché non si sa. */
export function useSonoAdmin(): boolean | null {
  const { user, loading } = useAuth();
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!user || !supabase) { setAdmin(false); return; }
    if (cache?.uid !== user.id) {
      const client = supabase;
      cache = {
        uid: user.id,
        admin: Promise.resolve(client.rpc("sono_admin"))
          .then(({ data, error }) => (error ? null : data === true))
          .catch(() => null),
      };
    }
    let vivo = true;
    cache.admin.then((a) => {
      if (a === null) cache = null;
      if (vivo) setAdmin(a ?? false);
    });
    return () => { vivo = false; };
  }, [user?.id, loading]);
  return admin;
}

export async function cercaContenuti(q: string, filtro: Filtro, tabella: Tabella | null): Promise<Contenuto[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("admin_contenuti", {
    p_q: q.trim() || null, p_filtro: filtro, p_tabella: tabella, p_lim: 100,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as Contenuto[];
}

export async function eseguiAzione(
  c: Pick<Contenuto, "tabella" | "id">,
  azione: Azione,
  extra: { testo?: string; risposta?: string } = {},
): Promise<string> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/segnalazioni-moderazione`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ admin_app: { azione, tabella: c.tabella, id: c.id, ...extra } }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Azione non riuscita.");
  return d.esito as string;
}

export async function cercaUtenti(q: string, soloSospesi: boolean): Promise<UtenteAdmin[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("admin_cerca_utenti", {
    q: q.trim() || null, lim: 25, solo_sospesi: soloSospesi,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as UtenteAdmin[];
}

export async function impostaSospensione(userId: string, sospeso: boolean, motivo: string | null, nascondi = false): Promise<number> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data, error } = await supabase.rpc("admin_imposta_ban", {
    p_user: userId, p_sospeso: sospeso, p_motivo: motivo, p_nascondi: nascondi,
  });
  if (error) throw new Error(error.message);
  return (data as { nascosti?: number } | null)?.nascosti ?? 0;
}

/** Bucket della foto di un contenuto: tabella e bucket hanno lo stesso nome. */
export const bucketDi = (c: Contenuto): string => c.tabella;

/** Scrive un messaggio a un cittadino: compare nella sua posta in app e gli arriva una notifica. */
export async function scriviAUtente(
  userId: string,
  testo: string,
  contesto?: { tabella: string; id: string },
): Promise<string> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/segnalazioni-moderazione`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      admin_app: {
        azione: "scrivi", utente: userId, testo,
        contesto: contesto?.tabella, contesto_id: contesto?.id,
      },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Invio non riuscito.");
  return d.esito as string;
}
