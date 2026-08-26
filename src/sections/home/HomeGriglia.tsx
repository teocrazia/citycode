import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { APPS, AppGlyph, appLabel } from "@/app/apps";
import { useLingua, useT } from "@/shared/i18n/lingua";
import { useAuth } from "@/shared/auth/useAuth";
import { caricaPrefs, salvaPrefs, PREFS_VUOTE, type HomePrefs } from "./prefs";

const BY_PATH = Object.fromEntries(APPS.map((a) => [a.to, a]));

/** Calcola le liste ordinate (preferiti in alto, resto per `ordine`, nascoste a parte). */
function ordina(prefs: HomePrefs) {
  const nascoste = prefs.nascoste.filter((p) => BY_PATH[p]);
  const preferiti = prefs.preferiti.filter((p) => BY_PATH[p] && !nascoste.includes(p));
  const resto = APPS.filter((a) => !preferiti.includes(a.to) && !nascoste.includes(a.to)).map((a) => a.to);
  resto.sort((a, b) => {
    const ia = prefs.ordine.indexOf(a), ib = prefs.ordine.indexOf(b);
    return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
  });
  return { preferiti, resto, nascoste };
}

export function HomeGriglia() {
  const { user } = useAuth();
  const { lingua } = useLingua();
  const t = useT();
  const [prefs, setPrefs] = useState<HomePrefs>(PREFS_VUOTE);
  const [edit, setEdit] = useState(false);

  useEffect(() => {
    if (!user) { setPrefs(PREFS_VUOTE); setEdit(false); return; }
    caricaPrefs().then(setPrefs).catch(() => {});
  }, [user]);

  const { preferiti, resto, nascoste } = useMemo(() => ordina(prefs), [prefs]);

  function aggiorna(p: HomePrefs) {
    setPrefs(p);
    if (user) salvaPrefs(p).catch(() => {});
  }
  function pin(path: string) {
    aggiorna({
      preferiti: [...preferiti, path],
      nascoste: nascoste.filter((x) => x !== path),
      ordine: resto.filter((x) => x !== path),
    });
  }
  function unpin(path: string) {
    aggiorna({ preferiti: preferiti.filter((x) => x !== path), nascoste, ordine: [...resto, path] });
  }
  function nascondi(path: string) {
    aggiorna({
      preferiti: preferiti.filter((x) => x !== path),
      nascoste: [...nascoste, path],
      ordine: resto.filter((x) => x !== path),
    });
  }
  function ripristina(path: string) {
    aggiorna({ preferiti, nascoste: nascoste.filter((x) => x !== path), ordine: [...resto, path] });
  }
  function sposta(group: "pref" | "resto", path: string, dir: -1 | 1) {
    const arr = group === "pref" ? [...preferiti] : [...resto];
    const i = arr.indexOf(path), j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    aggiorna(group === "pref" ? { preferiti: arr, nascoste, ordine: resto } : { preferiti, nascoste, ordine: arr });
  }

  function Tile({ path, group }: { path: string; group: "pref" | "resto" }) {
    const a = BY_PATH[path];
    if (!a) return null;
    return (
      <div className={"app-cell" + (edit ? " is-edit" : "")}>
        <Link
          to={a.to}
          className={"app-tile" + (a.soon ? " is-soon" : "")}
          viewTransition
          onClick={(e) => { if (edit) e.preventDefault(); }}
        >
          <span className="app-ic" style={{ background: a.color }} aria-hidden>
            <AppGlyph app={a} crossColor="#fff" />
          </span>
          <span className="app-name">{appLabel(a, lingua)}</span>
          {a.soon && <span className="app-soon">{t("In arrivo", "Coming soon")}</span>}
        </Link>
        {edit && (
          <div className="app-edit">
            <button onClick={() => sposta(group, path, -1)} aria-label="Sposta su">↑</button>
            <button onClick={() => sposta(group, path, 1)} aria-label="Sposta giù">↓</button>
            {group === "pref"
              ? <button onClick={() => unpin(path)} aria-label="Togli dai preferiti" title="Togli preferito">★</button>
              : <button onClick={() => pin(path)} aria-label="Aggiungi ai preferiti" title="Preferito">☆</button>}
            <button onClick={() => nascondi(path)} aria-label="Nascondi" title="Nascondi">🚫</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {user && (
        <div className="home-perso">
          <button className="home-perso-btn" onClick={() => setEdit((e) => !e)}>
            {edit ? t("✓ Fine", "✓ Done") : t("⚙️ Personalizza", "⚙️ Customise")}
          </button>
        </div>
      )}

      {preferiti.length > 0 && (
        <>
          {edit && <p className="home-grid-label">⭐ {t("Preferiti", "Favourites")}</p>}
          <div className="app-grid">{preferiti.map((p) => <Tile key={p} path={p} group="pref" />)}</div>
        </>
      )}

      {edit && preferiti.length > 0 && <p className="home-grid-label">{t("Altre sezioni", "Other sections")}</p>}
      <div className="app-grid">{resto.map((p) => <Tile key={p} path={p} group="resto" />)}</div>

      {edit && nascoste.length > 0 && (
        <>
          <p className="home-grid-label">🚫 {t("Nascoste", "Hidden")}</p>
          <div className="home-hidden">
            {nascoste.map((p) => {
              const a = BY_PATH[p];
              return a ? (
                <button key={p} className="home-hidden-item" onClick={() => ripristina(p)}>
                  {appLabel(a, lingua)} · {t("ripristina", "restore")}
                </button>
              ) : null;
            })}
          </div>
        </>
      )}
    </>
  );
}
