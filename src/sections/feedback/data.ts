import { supabase } from "@/shared/supabase/client";

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

export type FeedbackTipo = "errore" | "suggerimento";
export type FeedbackStato = "nuovo" | "in_carico" | "implementato" | "ko" | "risolto";

/** Etichetta, icona e colore per lo stato di un suggerimento (area "I miei suggerimenti"). */
export const FB_STATO_INFO: Record<FeedbackStato, { label: string; icon: string; colore: string }> = {
  nuovo: { label: "In attesa", icon: "⏳", colore: "#9a6700" },
  in_carico: { label: "Presa in carico", icon: "📥", colore: "#4867a8" },
  implementato: { label: "Implementato", icon: "✅", colore: "#1a7f37" },
  ko: { label: "Non accolto", icon: "✖️", colore: "#b3261e" },
  risolto: { label: "Risolto", icon: "🏁", colore: "#0e7c7b" },
};

export interface MioFeedback {
  id: string;
  tipo: FeedbackTipo;
  messaggio: string;
  stato: FeedbackStato;
  risposta: string | null;
  created_at: string;
  risposta_at: string | null;
}

/** Invia un ticket (errore/suggerimento). Richiede login: lega il ticket all'account così l'utente
 * riceve la risposta via push e la vede in "I miei suggerimenti". */
export async function postFeedback(p: {
  tipo: FeedbackTipo;
  messaggio: string;
  contatto?: string;
}): Promise<void> {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${SUPA}/functions/v1/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      tipo: p.tipo,
      messaggio: p.messaggio,
      contatto: p.contatto || undefined,
      access_token: token,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Invio non riuscito.");
}

/** I suggerimenti/errori inviati dall'utente, con lo stato e l'eventuale risposta dell'admin. */
export async function getMieiFeedback(): Promise<MioFeedback[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("feedback")
    .select("id,tipo,messaggio,stato,risposta,created_at,risposta_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as MioFeedback[];
}
