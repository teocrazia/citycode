import { supabase } from "@/shared/supabase/client";

/** Preferenze Home dell'utente (account-based). I valori sono path delle tile (es. "/rifiuti"). */
export interface HomePrefs {
  preferiti: string[]; // fissate in alto, in ordine
  nascoste: string[];  // nascoste dalla griglia
  ordine: string[];    // ordine delle tile non-preferite
}

export const PREFS_VUOTE: HomePrefs = { preferiti: [], nascoste: [], ordine: [] };

/** Carica le preferenze dell'utente loggato (null se non disponibile). RLS → solo la propria riga. */
export async function caricaPrefs(): Promise<HomePrefs> {
  if (!supabase) return PREFS_VUOTE;
  const { data } = await supabase
    .from("home_prefs")
    .select("preferiti,nascoste,ordine")
    .maybeSingle();
  if (!data) return PREFS_VUOTE;
  return {
    preferiti: (data.preferiti as string[]) ?? [],
    nascoste: (data.nascoste as string[]) ?? [],
    ordine: (data.ordine as string[]) ?? [],
  };
}

/** Salva (upsert) le preferenze dell'utente loggato. */
export async function salvaPrefs(p: HomePrefs): Promise<void> {
  if (!supabase) return;
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) return;
  await supabase
    .from("home_prefs")
    .upsert({ user_id: uid, ...p, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
}
