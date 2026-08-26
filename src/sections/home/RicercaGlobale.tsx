import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { APPS, appLabel } from "@/app/apps";
import { useLingua, useT } from "@/shared/i18n/lingua";
import type { Numero } from "./NumeriUtili";

/** Ricerca globale in Home: sezioni, luoghi della Guida, numeri utili, "dove lo butto?".
 * Gli indici pesanti (POI, rifiutologo, numeri) si caricano al primo focus, non al load. */

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

interface Indici {
  poi: { id: string; nome: string }[];
  numeri: Numero[];
  cercaRifiuto: (q: string, limit?: number) => { o: string; b: string; d: string }[];
  binLabel: (b: string) => string;
}

export function RicercaGlobale() {
  const { lingua } = useLingua();
  const t = useT();
  const [q, setQ] = useState("");
  const [pronto, setPronto] = useState(false);
  const idx = useRef<Indici | null>(null);

  async function carica() {
    if (idx.current) return;
    const [guida, rif, num] = await Promise.all([
      import("@/sections/guida/poi"),
      import("@/sections/rifiuti/rifiutologo"),
      import("./NumeriUtili"),
    ]);
    idx.current = {
      poi: guida.POI_TURISTICI.map((p) => ({ id: p.id, nome: p.nome })),
      numeri: num.NUMERI_RICERCA,
      cercaRifiuto: rif.cercaRifiuto,
      binLabel: (b) => rif.BIN_META[b]?.label ?? b,
    };
    setPronto(true);
  }

  const ricerca = useMemo(() => {
    const nq = norm(q.trim());
    if (nq.length < 2 || !idx.current) return null;
    const i = idx.current;
    return {
      sezioni: APPS.filter(
        (a) =>
          !a.soon &&
          (norm(a.label).includes(nq) || norm(a.short).includes(nq) ||
            (a.en && (norm(a.en.label).includes(nq) || norm(a.en.short).includes(nq)))),
      ).slice(0, 5),
      luoghi: i.poi.filter((p) => norm(p.nome).includes(nq)).slice(0, 5),
      numeri: i.numeri.filter((n) => norm(n.label).includes(nq)).slice(0, 4),
      rifiuti: i.cercaRifiuto(q, 5),
    };
  }, [q, pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  const vuota =
    ricerca &&
    !ricerca.sezioni.length && !ricerca.luoghi.length && !ricerca.numeri.length && !ricerca.rifiuti.length;

  return (
    <section className="cerca" role="search">
      <input
        className="cerca-input"
        type="search"
        placeholder={t(
          "🔍 Cerca: sezioni, luoghi, numeri, cosa buttare…",
          "🔍 Search: sections, places, numbers, waste sorting…",
        )}
        value={q}
        onFocus={() => void carica()}
        onChange={(e) => setQ(e.target.value)}
        aria-label={t("Cerca in tutta l'app", "Search the whole app")}
      />
      {ricerca && (
        <div className="cerca-risultati card">
          {ricerca.sezioni.length > 0 && (
            <>
              <p className="cerca-gruppo">{t("Sezioni", "Sections")}</p>
              {ricerca.sezioni.map((a) => (
                <Link key={a.to} className="cerca-riga" to={a.to} viewTransition>
                  <span aria-hidden>{a.icon}</span> {appLabel(a, lingua)}
                </Link>
              ))}
            </>
          )}
          {ricerca.rifiuti.length > 0 && (
            <>
              <p className="cerca-gruppo">{t("Dove lo butto?", "Where does it go?")}</p>
              {ricerca.rifiuti.map((v) => (
                <Link key={v.o} className="cerca-riga" to="/rifiuti" viewTransition>
                  <span aria-hidden>🗑️</span> {v.o}
                  <em className="cerca-extra">→ {idx.current!.binLabel(v.b)}</em>
                </Link>
              ))}
            </>
          )}
          {ricerca.luoghi.length > 0 && (
            <>
              <p className="cerca-gruppo">{t("Luoghi da visitare", "Places to visit")}</p>
              {ricerca.luoghi.map((p) => (
                <Link key={p.id} className="cerca-riga" to="/guida" viewTransition>
                  <span aria-hidden>🧭</span> {p.nome}
                </Link>
              ))}
            </>
          )}
          {ricerca.numeri.length > 0 && (
            <>
              <p className="cerca-gruppo">{t("Numeri utili", "Useful numbers")}</p>
              {ricerca.numeri.map((n) => (
                <a key={n.label} className="cerca-riga" href={`tel:${n.num.replace(/\s/g, "")}`}>
                  <span aria-hidden>📞</span> {n.label}
                  <em className="cerca-extra">{n.num}</em>
                </a>
              ))}
            </>
          )}
          {vuota && (
            <p className="cerca-gruppo">
              {t("Nessun risultato per", "No results for")} «{q.trim()}»
            </p>
          )}
        </div>
      )}
    </section>
  );
}
