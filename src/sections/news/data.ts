import { supabase } from "@/shared/supabase/client";
import type { News } from "./types";

const COLS = "id,titolo,riassunto,categoria,fonte,url,image_url,pubblicato_il,created_at";

/** Oggi a Roma in formato AAAA-MM-GG: il confronto con `scade_il` è per giorno, non per ora. */
const oggi = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());

export async function getNews(): Promise<News[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("news")
    .select(COLS)
    .eq("stato", "pubblicata")
    // Gli avvisi con una data spariscono il giorno dopo (migration 0086); la cronaca non scade.
    .or(`scade_il.is.null,scade_il.gte.${oggi()}`)
    .order("pubblicato_il", { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as News[];
}
