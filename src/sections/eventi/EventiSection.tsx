import { useEffect, useState } from "react";
import { SkeletonLista, SkeletonCard } from "@/shared/ui/Skeleton";
import { useAuth } from "@/shared/auth/useAuth";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { Login } from "@/sections/segnalazioni/Login";
import { getEventi, getEventiPassati, MOCK_EVENTI } from "./data";
import { FONTE_CASTELLO } from "./estateInCastello";
import { ProponiEvento } from "./ProponiEvento";
import type { Evento } from "./types";

const TZ = "Europe/Rome";

function giornoLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", {
    weekday: "long", day: "numeric", month: "long", timeZone: TZ,
  });
}
function giornoKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(iso));
}
function oraLabel(iso: string): string {
  const t = new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return t === "00:00" ? "" : t;
}

function useDemo(): boolean {
  return (
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("demoEventi")
  );
}

/** Etichetta del giorno a partire dalla chiave YYYY-MM-DD (mezzogiorno: nessuno slittamento di fuso). */
function giornoLabelDaKey(key: string): string {
  return giornoLabel(`${key}T12:00:00`);
}

/** Lista eventi raggruppati per giorno (riusata sia per "in arrivo" sia per l'archivio).
 * Con `riordinaInCorso` (tab "In arrivo") gli eventi multi-giorno GIÀ INIZIATI ma non finiti
 * (mostre, rassegne) vengono spostati sotto OGGI con l'etichetta "In corso", dopo gli eventi
 * puntuali del giorno: altrimenti dominano la cima della lista con date di settimane fa. */
function ListaEventi({ items, riordinaInCorso }: { items: Evento[]; riordinaInCorso?: boolean }) {
  const now = Date.now();
  const oggiKey = giornoKey(new Date().toISOString());
  type Voce = { e: Evento; inCorso: boolean; multiGiorno: boolean };
  const gruppi: { key: string; voci: Voce[] }[] = [];
  for (const e of items) {
    if (!e.inizio) continue;
    let key = giornoKey(e.inizio);
    let inCorso = false;
    const multiGiorno = !!e.fine && giornoKey(e.fine) !== key;
    if (riordinaInCorso && key < oggiKey && e.fine && new Date(e.fine).getTime() >= now) {
      key = oggiKey;
      inCorso = true;
    }
    let g = gruppi.find((x) => x.key === key);
    if (!g) { g = { key, voci: [] }; gruppi.push(g); }
    g.voci.push({ e, inCorso, multiGiorno });
  }
  if (riordinaInCorso) {
    // lo spostamento sotto oggi può disordinare i gruppi → riordina per data; dentro il giorno,
    // prima gli eventi puntuali (già in ordine d'orario), poi quelli "in corso".
    gruppi.sort((a, b) => a.key.localeCompare(b.key));
    for (const g of gruppi) g.voci.sort((a, b) => Number(a.inCorso) - Number(b.inCorso));
  }
  return (
    <>
      {gruppi.map((g) => (
        <section key={g.key} className="eventi-giorno">
          <h2 className="eventi-data">{giornoLabelDaKey(g.key)}</h2>
          {g.voci.map(({ e, inCorso, multiGiorno }) => (
            <article key={e.id} className="card eventi-card">
              {e.image_url && <img className="segn-foto" src={e.image_url} alt={`Locandina: ${e.titolo}`} loading="lazy" />}
              <div className="eventi-body">
                <div className="eventi-head">
                  {inCorso
                    ? <span className="eventi-ora">In corso</span>
                    : oraLabel(e.inizio as string) && <span className="eventi-ora">{oraLabel(e.inizio as string)}</span>}
                  <h3 className="eventi-titolo">{e.titolo}</h3>
                </div>
                {multiGiorno && e.fine && (
                  <p className="eventi-range">🗓️ Fino a {giornoLabel(e.fine)}</p>
                )}
                {e.luogo && <p className="eventi-luogo">📍 {e.luogo}</p>}
                {e.descrizione && <p className="eventi-descr">{e.descrizione}</p>}
                {e.fonte === FONTE_CASTELLO ? (
                  <div className="eventi-azioni">
                    <span className="eventi-tag">🏰 {FONTE_CASTELLO}</span>
                    {e.url && (
                      <a className="eventi-biglietti" href={e.url} target="_blank" rel="noreferrer">
                        🎟️ Biglietti
                      </a>
                    )}
                  </div>
                ) : e.fonte === "Segnalato dai cittadini" ? (
                  <p className="news-fonte" style={{ opacity: 0.8 }}>Segnalato dai cittadini</p>
                ) : e.fonte !== "Esempiopoli Network" && e.url ? (
                  <a className="news-fonte" href={e.url} target="_blank" rel="noreferrer">
                    Fonte: {e.fonte} →
                  </a>
                ) : null}
              </div>
            </article>
          ))}
        </section>
      ))}
    </>
  );
}

export function EventiSection() {
  const demo = useDemo();
  const { user } = useAuth();
  const [items, setItems] = useState<Evento[]>([]);
  const [passati, setPassati] = useState<Evento[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [vista, setVista] = useState<"arrivo" | "passati">("arrivo");
  const [proponi, setProponi] = useState(false);

  useEffect(() => {
    if (demo) { setItems(MOCK_EVENTI); setPassati([]); setLoading(false); return; }
    let vivo = true;
    setLoading(true);
    setErrore(false);
    getEventi()
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setErrore(true))
      .finally(() => vivo && setLoading(false));
    return () => { vivo = false; };
  }, [demo, tick]);

  // L'archivio si carica solo alla prima apertura del tab "Passati".
  useEffect(() => {
    if (vista !== "passati" || passati !== null || demo) return;
    let vivo = true;
    getEventiPassati()
      .then((d) => vivo && setPassati(d))
      .catch(() => vivo && setPassati([]));
    return () => { vivo = false; };
  }, [vista, passati, demo]);

  if (proponi) {
    return user
      ? <ProponiEvento user={user} onChiudi={() => setProponi(false)} />
      : (
        <div className="page">
          <button className="smartpark-btn" onClick={() => setProponi(false)} style={{ marginBottom: 14 }}>
            ← Torna agli eventi
          </button>
          <p className="rif-nota" style={{ marginTop: 0 }}>
            Per proporre un evento accedi con Google: così sappiamo chi lo invia (niente invii anonimi).
          </p>
          <Login />
        </div>
      );
  }

  if (loading) return <SkeletonLista n={4} foto />;

  if (errore) {
    return <div className="page"><ErroreRete onRiprova={() => setTick((t) => t + 1)} /></div>;
  }

  function vuoto(icona: string, titolo: string, testo: string) {
    return (
      <div className="page-center" style={{ minHeight: "36vh" }}>
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>{icona}</div>
          <h1>{titolo}</h1>
          <p>{testo}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <button className="smartpark-btn" onClick={() => setProponi(true)} style={{ marginBottom: 14 }}>
        ➕ Proponi un evento
      </button>

      <div className="segn-toggle" role="tablist">
        <button
          role="tab"
          aria-selected={vista === "arrivo"}
          className={"segn-toggle-btn" + (vista === "arrivo" ? " is-active" : "")}
          onClick={() => setVista("arrivo")}
        >
          🎉 In arrivo
        </button>
        <button
          role="tab"
          aria-selected={vista === "passati"}
          className={"segn-toggle-btn" + (vista === "passati" ? " is-active" : "")}
          onClick={() => setVista("passati")}
        >
          🕘 Passati
        </button>
      </div>

      {vista === "arrivo" ? (
        items.length > 0
          ? <ListaEventi items={items} riordinaInCorso />
          : vuoto("🎉", "Ancora nessun evento", "Gli eventi a Esempiopoli compariranno qui. Conosci un evento? Proponilo!")
      ) : passati === null ? (
        <SkeletonCard />
      ) : passati.length > 0 ? (
        <ListaEventi items={passati} />
      ) : (
        vuoto("🗂", "Archivio vuoto", "Qui finiranno gli eventi già passati da più di 48 ore.")
      )}

      <div className="eventi-attrib">
        <img src={`${import.meta.env.BASE_URL}logo-e015.png`} alt="E015 Digital Ecosystem" style={{ height: 18 }} />
        {/* ⬅️ se attingi eventi da un portale locale, accreditalo qui (link + logo). */}
        <a href="https://example.com" target="_blank" rel="noreferrer">
          Parte degli eventi dal portale eventi locale
        </a>
      </div>
    </div>
  );
}
