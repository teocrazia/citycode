import { useCallback, useEffect, useState } from "react";
import type { Casa, Utenza } from "./types";

const KEY_CASA = "esempiopoli.casa";
const KEY_UTENZA = "esempiopoli.utenza";

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Stato locale persistente: casa (via salvata) + utenza predefinita. */
export function useCasa() {
  const [casa, setCasaState] = useState<Casa | null>(() => read<Casa>(KEY_CASA));
  const [utenza, setUtenzaState] = useState<Utenza>(
    () => read<Utenza>(KEY_UTENZA) ?? "domestica",
  );
  useEffect(() => {
    if (casa) localStorage.setItem(KEY_CASA, JSON.stringify(casa));
  }, [casa]);

  useEffect(() => {
    localStorage.setItem(KEY_UTENZA, JSON.stringify(utenza));
  }, [utenza]);

  const setCasa = useCallback((c: Casa) => setCasaState(c), []);
  const setUtenza = useCallback((u: Utenza) => setUtenzaState(u), []);
  const reset = useCallback(() => {
    localStorage.removeItem(KEY_CASA);
    setCasaState(null);
  }, []);

  return { casa, setCasa, utenza, setUtenza, reset };
}
