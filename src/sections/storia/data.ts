import { supabase } from "@/shared/supabase/client";

export interface Articolo {
  id: string;
  titolo: string;
  contenuto: string;
  image_url: string | null;
  images: string[] | null;
  autore: string | null;
  created_at: string;
}

/** Articoli di storia pubblicati, dal più recente. */
export async function getStoria(): Promise<Articolo[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("storia_articoli")
    .select("id,titolo,contenuto,image_url,images,autore,created_at")
    .eq("stato", "pubblicato")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as Articolo[];
}
