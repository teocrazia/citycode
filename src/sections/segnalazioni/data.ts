import { supabase } from "@/shared/supabase/client";
import { comprimiImmagine, UPLOAD_OPTS_CACHE } from "@/shared/img/comprimi";
import { STATI_BACHECA } from "./types";
import type { Categoria, Segnalazione } from "./types";

const BUCKET = "segnalazioni";

export interface NuovaSegnalazione {
  categoria: Categoria;
  descrizione: string;
  lat: number;
  lon: number;
  via?: string | null;
  nome?: string | null;
  recapito?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  foto?: File | null;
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

/** Carica la foto (se presente) e crea la segnalazione (stato in_attesa). */
export async function inviaSegnalazione(
  userId: string,
  s: NuovaSegnalazione,
): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");

  let foto_path: string | null = null;
  if (s.foto) {
    const foto = await comprimiImmagine(s.foto);
    const ext = foto.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, foto, { upsert: false, contentType: foto.type, ...UPLOAD_OPTS_CACHE });
    if (upErr) throw upErr;
    foto_path = path;
  }

  const { error } = await supabase.from("segnalazioni").insert({
    user_id: userId,
    categoria: s.categoria,
    descrizione: s.descrizione.trim() || null,
    lat: s.lat,
    lon: s.lon,
    via: s.via ?? null,
    nome: s.nome?.trim() || null,
    recapito: s.recapito?.trim() || null,
    facebook: s.facebook?.trim() || null,
    instagram: s.instagram?.trim() || null,
    foto_path,
    stato: "in_attesa",
  });
  if (error) throw error;
}

/** Colonne leggibili pubblicamente (senza `risposta`, che è una nota privata per l'autore). */
const COLS_PUBB =
  "id,categoria,descrizione,foto_path,lat,lon,via,nome,facebook,instagram,stato,moderato_at,created_at";

export async function getPubblicate(): Promise<Segnalazione[]> {
  if (!supabase) return [];
  // La bacheca mostra anche le prese in carico e le risolte: sono la parte che dimostra che
  // segnalare serve. Il taglio preciso lo fa la RLS (7 giorni per aperte e in carico, 30 per le
  // risolte); qui basta non chiedere roba più vecchia della finestra più lunga.
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("segnalazioni")
    .select(COLS_PUBB)
    .in("stato", [...STATI_BACHECA])
    .gt("moderato_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as Segnalazione[];
}

/**
 * Una singola segnalazione per id (per il link diretto /segnalazioni/:id). La RLS decide la
 * visibilità: il proprietario la vede sempre; gli altri se è in bacheca — aperta o presa in
 * carico entro 7 giorni, risolta entro 30. Ritorna null se non esiste o non è visibile.
 */
export async function getSegnalazione(id: string): Promise<Segnalazione | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("segnalazioni")
    .select(COLS_PUBB)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as Segnalazione) ?? null;
}

/** URL assoluto per aprire/condividere una segnalazione (rispetta il base path /app/). */
export function linkSegnalazione(id: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}segnalazioni/${id}`;
}

/**
 * Le segnalazioni dell'utente loggato, in qualsiasi stato, con la nota del moderatore.
 * Passa da una funzione SQL (`mie_segnalazioni`, migration 0074) e non da una select sulla
 * tabella: `risposta` non è più leggibile per colonna, perché un grant di colonna vale per tutte
 * le righe visibili al ruolo — cioè anche per le note indirizzate ad altri cittadini. La funzione
 * filtra su `auth.uid()`, quindi il token della sessione è l'unica cosa che decide cosa torna.
 */
export async function getMie(): Promise<Segnalazione[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("mie_segnalazioni");
  if (error) throw error;
  return (data ?? []) as Segnalazione[];
}

/** L'autore chiude (segna come risolta) una propria segnalazione, senza passare dal bot admin. */
export async function chiudiSegnalazione(id: string): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chiudi-annuncio`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ tipo: "segnalazioni", id }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Chiusura non riuscita.");
}

/** Diritto all'oblio (parziale): cancella tutte le segnalazioni e foto dell'utente. */
export async function eliminaMieiDati(userId: string): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase
    .from("segnalazioni")
    .select("foto_path")
    .eq("user_id", userId);
  const paths = (data ?? [])
    .map((r) => (r as { foto_path: string | null }).foto_path)
    .filter((p): p is string => Boolean(p));
  if (paths.length) await supabase.storage.from("segnalazioni").remove(paths);
  const { error } = await supabase.from("segnalazioni").delete().eq("user_id", userId);
  if (error) throw error;
}

export function fotoUrl(path: string | null): string | null {
  if (!supabase || !path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
