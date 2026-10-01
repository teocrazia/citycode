import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { APPS, AppGlyph, appShort } from "@/app/apps";
import { Icona } from "@/app/icone";
import { tracciaPagina } from "@/shared/analytics/analytics";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { useLingua, useT } from "@/shared/i18n/lingua";

/** Banner "sei offline": i dati mostrati potrebbero venire dalla cache del service worker. */
function BannerOffline() {
  const t = useT();
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  if (!offline) return null;
  return (
    <div className="offline-banner" role="status">
      <span aria-hidden>📡</span>{" "}
      {t(
        "Sei offline — alcuni contenuti potrebbero non essere aggiornati.",
        "You're offline — some content may be out of date.",
      )}
    </div>
  );
}

/**
 * Shell dell'app: contenuto + barra di navigazione in basso (mobile-first).
 * La barra elenca Home + tutte le APPS (stessa fonte della griglia Home) ed è
 * scorrevole orizzontalmente, così i due menu restano sempre allineati.
 */
/** Le sezioni sempre visibili nella barra (i top task); il resto vive nel pannello Altro. */
const NAV_FISSE = ["/rifiuti", "/segnalazioni", "/eventi", "/farmacie"];

export function Shell() {
  const { pathname } = useLocation();
  const { lingua } = useLingua();
  const t = useT();
  const [altro, setAltro] = useState(false);
  useEffect(() => { tracciaPagina(pathname); }, [pathname]);

  // Il pannello si chiude quando si naviga e con Escape.
  useEffect(() => { setAltro(false); }, [pathname]);
  useEffect(() => {
    if (!altro) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAltro(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [altro]);

  const fisse = NAV_FISSE.map((p) => APPS.find((a) => a.to === p)!).filter(Boolean);
  // "Altro" risulta attivo quando la sezione corrente non è tra le voci fisse (né la Home).
  const attivaInAltro =
    pathname !== "/" && !NAV_FISSE.some((p) => pathname.startsWith(p));

  return (
    <div className="app-shell">
      <BannerOffline />
      <main className="app-content">
        {/* Fallback per le rotte lazy: skeleton mentre arriva il chunk della sezione. */}
        <Suspense fallback={<SkeletonLista n={3} foto />}>
          <Outlet />
        </Suspense>
      </main>

      {/* Variante C3: 5 voci fisse (i top task) + "Altro" che apre il pannello con tutte
          le sezioni. Niente più scroll orizzontale della barra. */}
      <nav className="app-nav app-nav-fissa" aria-label="Sezioni">
        <NavLink to="/" end className="nav-item" viewTransition onClick={() => setAltro(false)}>
          <span className="nav-icon" aria-hidden><Icona nome="home" size="1em" /></span>
          <span className="nav-label">Home</span>
        </NavLink>
        {fisse.map((a) => (
          <NavLink
            key={a.to}
            to={a.to}
            viewTransition
            onClick={() => setAltro(false)}
            className={({ isActive }) => "nav-item" + (isActive && !altro ? " is-active" : "")}
          >
            <span className="nav-icon" aria-hidden>
              <AppGlyph app={a} crossColor={a.color} />
            </span>
            <span className="nav-label">{appShort(a, lingua)}</span>
          </NavLink>
        ))}
        <button
          className={"nav-item nav-altro" + (altro || attivaInAltro ? " is-active" : "")}
          onClick={() => setAltro((v) => !v)}
          aria-expanded={altro}
          aria-controls="altro-sheet"
        >
          <span className="nav-icon" aria-hidden><Icona nome="servizi" size="1em" /></span>
          <span className="nav-label">{t("Altro", "More")}</span>
        </button>
      </nav>

      {altro && (
        <>
          <div className="altro-backdrop" onClick={() => setAltro(false)} aria-hidden />
          <div className="altro-sheet" id="altro-sheet" role="dialog" aria-label={t("Tutte le sezioni", "All sections")}>
            <p className="altro-titolo">{t("Tutte le sezioni", "All sections")}</p>
            <div className="app-grid altro-grid">
              {APPS.map((a) => (
                <NavLink
                  key={a.to}
                  to={a.to}
                  viewTransition
                  onClick={() => setAltro(false)}
                  className={({ isActive }) =>
                    "app-tile" + (isActive ? " is-attiva" : "") + (a.soon ? " is-soon" : "")
                  }
                >
                  <span className="app-ic" style={{ background: a.color }} aria-hidden>
                    <AppGlyph app={a} crossColor="#fff" />
                  </span>
                  <span className="app-name">{appShort(a, lingua)}</span>
                  {a.soon && <span className="app-soon">{t("In arrivo", "Coming soon")}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
