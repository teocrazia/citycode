import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Client Supabase condiviso (M0.2).
 *
 * Legge le credenziali dalle env (`.env.local`). Finché non sono configurate,
 * `supabase` è null e l'app funziona in modalità "non collegato" (mock/offline),
 * così lo sviluppo non si blocca in attesa del progetto Supabase.
 */
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, anonKey as string)
  : null;
