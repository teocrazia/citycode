import { supabase } from "@/shared/supabase/client";
import type { News } from "./types";

const COLS = "id,titolo,riassunto,categoria,fonte,url,image_url,pubblicato_il,created_at";

export async function getNews(): Promise<News[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("news")
    .select(COLS)
    .eq("stato", "pubblicata")
    .order("pubblicato_il", { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as News[];
}
