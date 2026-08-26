import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Lingua dell'app. Due livelli di traduzione:
 * 1) IT/EN "storico": i componenti già migrati usano `useT()` e `t("italiano", "english")` —
 *    qualunque lingua diversa da "en" mostra l'italiano (fallback naturale, nessuna rottura).
 * 2) Dizionario multilingua: le sezioni tradotte per intero (Rifiuti, Segnala, Animali,
 *    Farmacie, Numeri utili) usano `useD()` e `td("chiave", "Testo italiano")`, con dizionari
 *    caricati pigramente per EN + le lingue aggiuntive. Le altre sezioni restano in italiano
 *    per queste lingue: sono "parziali" (vedi LINGUE sotto), l'utente viene avvisato al cambio.
 * Persistita in localStorage.
 */
export type Lingua = "it" | "en" | "ar" | "zh" | "es" | "ro" | "sq" | "uk";

export interface LinguaInfo {
  code: Lingua;
  bandiera: string;
  /** Nome della lingua scritto nella lingua stessa. */
  nome: string;
  /** Nome della lingua in italiano (per chi sceglie senza riconoscere lo script). */
  nomeIt: string;
  /** true = solo alcune sezioni sono tradotte, il resto resta in italiano. */
  parziale: boolean;
  rtl?: boolean;
}

export const LINGUE: LinguaInfo[] = [
  { code: "it", bandiera: "🇮🇹", nome: "Italiano", nomeIt: "Italiano", parziale: false },
  { code: "en", bandiera: "🇬🇧", nome: "English", nomeIt: "Inglese", parziale: false },
  { code: "ar", bandiera: "🇸🇦", nome: "العربية", nomeIt: "Arabo", parziale: true, rtl: true },
  { code: "zh", bandiera: "🇨🇳", nome: "中文", nomeIt: "Cinese", parziale: true },
  { code: "es", bandiera: "🇪🇸", nome: "Español", nomeIt: "Spagnolo", parziale: true },
  { code: "ro", bandiera: "🇷🇴", nome: "Română", nomeIt: "Romeno", parziale: true },
  { code: "sq", bandiera: "🇦🇱", nome: "Shqip", nomeIt: "Albanese", parziale: true },
  { code: "uk", bandiera: "🇺🇦", nome: "Українська", nomeIt: "Ucraino", parziale: true },
];
const CODICI: readonly string[] = LINGUE.map((l) => l.code);

export function linguaInfo(lingua: Lingua): LinguaInfo {
  return LINGUE.find((l) => l.code === lingua) ?? LINGUE[0];
}

const KEY = "esempiopoli.lingua";

const Ctx = createContext<{ lingua: Lingua; setLingua: (l: Lingua) => void }>({
  lingua: "it",
  setLingua: () => {},
});

export function LinguaProvider({ children }: { children: ReactNode }) {
  const [lingua, set] = useState<Lingua>(() => {
    try {
      const salvata = localStorage.getItem(KEY);
      return salvata && CODICI.includes(salvata) ? (salvata as Lingua) : "it";
    } catch { return "it"; }
  });
  const setLingua = (l: Lingua) => {
    set(l);
    try { localStorage.setItem(KEY, l); } catch { /* storage pieno/negato */ }
  };
  useEffect(() => {
    document.documentElement.lang = lingua;
    document.documentElement.dir = linguaInfo(lingua).rtl ? "rtl" : "ltr";
  }, [lingua]);
  return <Ctx.Provider value={{ lingua, setLingua }}>{children}</Ctx.Provider>;
}

export function useLingua() {
  return useContext(Ctx);
}

/** t("testo italiano", "english text") → il testo nella lingua attiva.
 * Gestisce solo IT/EN: le altre lingue mostrano l'italiano (coperte invece da `useD` nelle
 * sezioni col dizionario completo). */
export function useT() {
  const { lingua } = useContext(Ctx);
  return (it: string, en: string) => (lingua === "en" ? en : it);
}

// ---- Dizionario multilingua per le sezioni tradotte per intero ----
type Dizionario = Record<string, string>;
const CARICATORI: Partial<Record<Lingua, () => Promise<{ default: Dizionario }>>> = {
  en: () => import("./dizionari/en"),
  ar: () => import("./dizionari/ar"),
  zh: () => import("./dizionari/zh"),
  es: () => import("./dizionari/es"),
  ro: () => import("./dizionari/ro"),
  sq: () => import("./dizionari/sq"),
  uk: () => import("./dizionari/uk"),
};
const cacheDizionari = new Map<Lingua, Dizionario>();

/** td("chiave", "Testo italiano di fallback") → traduzione dal dizionario della lingua attiva
 * (EN o una delle lingue aggiuntive), o l'italiano se la lingua è "it" o se la chiave non è
 * (ancora) tradotta. Usare SOLO in Rifiuti/Segnala/Animali/Farmacie/Numeri utili. */
export function useD() {
  const { lingua } = useContext(Ctx);
  const [dizionario, setDizionario] = useState<Dizionario | null>(() => cacheDizionari.get(lingua) ?? null);
  useEffect(() => {
    if (lingua === "it") { setDizionario(null); return; }
    const cached = cacheDizionari.get(lingua);
    if (cached) { setDizionario(cached); return; }
    setDizionario(null);
    const carica = CARICATORI[lingua];
    if (!carica) return;
    let vivo = true;
    carica().then((mod) => {
      cacheDizionari.set(lingua, mod.default);
      if (vivo) setDizionario(mod.default);
    });
    return () => { vivo = false; };
  }, [lingua]);
  return (chiave: string, itFallback: string) =>
    lingua === "it" ? itFallback : (dizionario?.[chiave] ?? itFallback);
}
