import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/shared/supabase/client";

/** Stato di autenticazione (Supabase Auth, login Google). */
export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const user: User | null = session?.user ?? null;
  return { session, user, loading };
}

/** URL assoluto di ritorno dopo il login (default: /segnalazioni). `dest` senza slash iniziale. */
function redirectUrl(dest = "segnalazioni"): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}${dest.replace(/^\//, "")}`;
}

/** Login con Google (OAuth). `dest` = sezione su cui tornare (default /segnalazioni). */
export async function loginGoogle(dest?: string): Promise<string | null> {
  if (!supabase) return "Servizio non disponibile.";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectUrl(dest) },
  });
  return error ? error.message : null;
}

export async function logout(): Promise<void> {
  await supabase?.auth.signOut();
}
