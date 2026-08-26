import { supabase } from "@/shared/supabase/client";

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export type TipoLuogo = "societa" | "associazione" | "impianto";

export interface PropostaLuogo {
  tipo: TipoLuogo;
  nome: string;
  categoria?: string; // sport (società) o ambito (associazione)
  indirizzo?: string;
  tel?: string;
  email?: string;
  sito?: string;
  facebook?: string;
  instagram?: string;
  descrizione?: string; // pubblica, mostrata nel popup
  note?: string; // solo per chi modera, non pubblicata
  proposto_da?: string;
}

/** Invia la proposta di una società/impianto sportivo/associazione: va al bot admin per l'approvazione.
 * Passa il token della sessione: l'EF ne ricava l'utente (non spoofabile) per potergli notificare
 * l'esito (approvata/rifiutata), come già avviene per gli eventi proposti. */
export async function proponiLuogo(p: PropostaLuogo): Promise<void> {
  if (!SUPA) throw new Error("Servizio non disponibile.");
  const { data: sess } = await supabase?.auth.getSession() ?? { data: { session: null } };
  const token = sess.session?.access_token;
  const r = await fetch(`${SUPA}/functions/v1/proponi-luogo`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(p),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Invio non riuscito.");
}
