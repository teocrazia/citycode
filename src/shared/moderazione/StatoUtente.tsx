import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/shared/supabase/client";
import { useAuth } from "@/shared/auth/useAuth";
import { SchermataSospeso } from "./SchermataSospeso";

/**
 * Stato dell'account rispetto alla moderazione (migration 0076): sospeso? regolamento accettato?
 *
 * Il controllo VERO è nel database (trigger controlla_invio): qui serve solo a mostrare la casella
 * del regolamento e la schermata di sospensione. Per questo, se la lettura fallisce — rete, oppure
 * database senza la migration — l'app resta PERMISSIVA invece di bloccarsi: nel peggiore dei casi
 * è il database a rifiutare l'invio con un messaggio chiaro.
 */
export interface StatoUtente {
  bannato: boolean;
  regolamentoAccettato: boolean;
  /** Versione del regolamento in vigore, letta dal server. null = non disponibile. */
  versione: number | null;
}

const PERMISSIVO: StatoUtente = { bannato: false, regolamentoAccettato: true, versione: null };

interface Ctx {
  stato: StatoUtente;
  /** Registra l'accettazione del regolamento. Ritorna un messaggio d'errore o null. */
  accetta: () => Promise<string | null>;
  ricarica: () => void;
}

const StatoUtenteCtx = createContext<Ctx>({
  stato: PERMISSIVO,
  accetta: async () => null,
  ricarica: () => {},
});

export function StatoUtenteProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [stato, setStato] = useState<StatoUtente>(PERMISSIVO);
  const [giro, setGiro] = useState(0);

  useEffect(() => {
    if (!user || !supabase) {
      setStato(PERMISSIVO);
      return;
    }
    let vivo = true;
    supabase.rpc("mio_stato").then(({ data, error }) => {
      if (!vivo) return;
      if (error || !data) {
        setStato(PERMISSIVO);
        return;
      }
      const d = data as { bannato: boolean; regolamento_accettato: boolean; regolamento_versione: number };
      setStato({ bannato: d.bannato, regolamentoAccettato: d.regolamento_accettato, versione: d.regolamento_versione });
    });
    return () => { vivo = false; };
  }, [user?.id, giro]);

  const ricarica = useCallback(() => setGiro((g) => g + 1), []);

  const accetta = useCallback(async (): Promise<string | null> => {
    if (!supabase || stato.versione === null) return null;
    const { error } = await supabase.rpc("accetta_regolamento", { p_versione: stato.versione });
    if (error) {
      ricarica();
      return error.message;
    }
    setStato((s) => ({ ...s, regolamentoAccettato: true }));
    return null;
  }, [stato.versione, ricarica]);

  return (
    <StatoUtenteCtx.Provider value={{ stato, accetta, ricarica }}>
      {stato.bannato ? <SchermataSospeso /> : children}
    </StatoUtenteCtx.Provider>
  );
}

export function useStatoUtente(): Ctx {
  return useContext(StatoUtenteCtx);
}
