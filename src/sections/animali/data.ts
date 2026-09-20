import { supabase } from "@/shared/supabase/client";
import { caricaMedia } from "@/shared/media/media";
import type { Categoria, Specie, Animale } from "./types";

const BUCKET = "animali";
const TABLE = "animali";
const COLS = "id,categoria,specie,descrizione,foto_path,foto_extra,video_path,lat,lon,via,nome,facebook,instagram,stato,created_at";

export interface NuovoAnnuncio {
  categoria: Categoria;
  specie?: Specie | null;
  descrizione: string;
  lat: number;
  lon: number;
  via?: string | null;
  nome?: string | null;
  recapito?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  foto?: File[];
  video?: File | null;
}

/** Reverse-geocoding via Nominatim (OSM): da coordinate → "Via X 12". */
export async function indirizzoDaCoord(lat: number, lon: number): Promise<string | null> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lon}`,
      { headers: { Accept: "application/json" } },
    );
    const d = await r.json();
    const a = d.address ?? {};
    const strada = a.road || a.pedestrian || a.footway || a.residential || a.suburb || "";
    const civico = a.house_number ? ` ${a.house_number}` : "";
    if (strada) return `${strada}${civico}`;
    return (d.display_name ?? "").split(",")[0] || null;
  } catch {
    return null;
  }
}

/** Carica foto e video (se presenti) e crea l'annuncio (stato in_attesa). */
export async function inviaAnnuncio(userId: string, a: NuovoAnnuncio): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");

  // Fino a 3 foto e un video, nei bucket PRIVATI: pubblici solo all'approvazione (migration 0084).
  const media = await caricaMedia(BUCKET, userId, a.foto ?? [], a.video ?? null);

  const { error } = await supabase.from(TABLE).insert({
    user_id: userId,
    categoria: a.categoria,
    specie: a.specie ?? null,
    descrizione: a.descrizione.trim() || null,
    lat: a.lat,
    lon: a.lon,
    via: a.via ?? null,
    nome: a.nome?.trim() || null,
    recapito: a.recapito?.trim() || null,
    facebook: a.facebook?.trim() || null,
    instagram: a.instagram?.trim() || null,
    foto_path: media.foto_path,
    foto_extra: media.foto_extra,
    video_path: media.video_path,
    stato: "in_attesa",
  });
  if (error) throw error;
}

/** Annunci pubblicati (niente scadenza: restano finché non sono risolti). */
export async function getPubblicati(): Promise<Animale[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from(TABLE)
    .select(COLS)
    .eq("stato", "pubblicata")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as Animale[];
}

/** Gli annunci dell'utente loggato, in qualsiasi stato (RLS: vede solo i propri). */
export async function getMie(userId: string): Promise<Animale[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from(TABLE)
    .select(`${COLS},foto_in_attesa`) // colonna leggibile solo dall'autore (migration 0081)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as Animale[];
}

/** L'autore chiude (segna come risolto) un proprio annuncio, senza passare dal bot admin. */
export async function chiudiAnnuncio(id: string): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chiudi-annuncio`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ tipo: "animali", id }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Chiusura non riuscita.");
}

/**
 * «Elimina i miei dati»: cancella tutti i contenuti di questa sezione e le loro foto, passando dal
 * server (Edge Function elimina-miei-dati). Una delete diretta dal browser veniva rifiutata in
 * silenzio dalle policy e l'app diceva «eliminati» senza cancellare nulla.
 */
export async function eliminaMieiDati(_userId: string): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/elimina-miei-dati`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ tipo: "animali" }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Cancellazione non riuscita, riprova.");
}

export function fotoUrl(path: string | null): string | null {
  if (!supabase || !path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
