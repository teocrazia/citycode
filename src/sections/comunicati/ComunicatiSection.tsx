import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/shared/auth/useAuth";
import { LoginPanel } from "@/shared/auth/LoginPanel";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";
import { getComunicati, inviaComunicato, type Comunicato } from "./data";

const quando = (iso: string) =>
  new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

/** Comunicati stampa di enti, associazioni e aziende, pubblicati dopo verifica. */
export function ComunicatiSection() {
  const [vista, setVista] = useState<"leggi" | "invia">("leggi");
  return (
    <div className="rif-wrap">
      <nav className="rif-subnav" aria-label="Comunicati stampa">
        <button className={"rif-tab" + (vista === "leggi" ? " is-active" : "")} onClick={() => setVista("leggi")}>
          <span aria-hidden>🗞️</span> Comunicati
        </button>
        <button className={"rif-tab" + (vista === "invia" ? " is-active" : "")} onClick={() => setVista("invia")}>
          <span aria-hidden>📨</span> Invia
        </button>
      </nav>
      {vista === "leggi" ? <Elenco onInvia={() => setVista("invia")} /> : <Invia onFatto={() => setVista("leggi")} />}
    </div>
  );
}

function Elenco({ onInvia }: { onInvia: () => void }) {
  const [items, setItems] = useState<Comunicato[] | null>(null);
  const [aperto, setAperto] = useState<string | null>(null);

  useEffect(() => { getComunicati().then(setItems); }, []);

  if (items === null) return <SkeletonLista n={3} />;
  if (!items.length) {
    return (
      <div className="page">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>🗞️</div>
          <h1>Ancora nessun comunicato</h1>
          <p>Qui compaiono i comunicati stampa di enti, associazioni e aziende della città.</p>
          <button className="btn-primario" style={{ marginTop: 12 }} onClick={onInvia}>📨 Invia un comunicato</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      {items.map((c) => {
        const espanso = aperto === c.id;
        const lungo = c.testo.length > 320;
        return (
          <article key={c.id} className="card segn-card">
            <div className="news-body">
              <span className="news-cat">{c.ente}</span>
              <h3 className="news-titolo">{c.titolo}</h3>
              <p className="news-riassunto" style={{ whiteSpace: "pre-line" }}>
                {espanso || !lungo ? c.testo : `${c.testo.slice(0, 320)}…`}
              </p>
              {lungo && (
                <button className="btn-secondario" style={{ marginTop: 6 }} onClick={() => setAperto(espanso ? null : c.id)}>
                  {espanso ? "Mostra meno" : "Leggi tutto"}
                </button>
              )}
              <p className="news-meta">Comunicato del {quando(c.created_at)}</p>
              {c.link && (
                <a className="news-leggi" href={c.link} target="_blank" rel="noreferrer">🔗 Approfondisci →</a>
              )}
            </div>
          </article>
        );
      })}
      <p className="rif-nota">
        I comunicati sono pubblicati come ricevuti da chi li firma, dopo una verifica di conformità al{" "}
        <Link to="/regolamento">regolamento</Link>. Esempiopoli.city non ne è l'autore.
      </p>
    </div>
  );
}

function Invia({ onFatto }: { onFatto: () => void }) {
  const { user, loading } = useAuth();
  const reg = useFlagRegolamento();
  const [ente, setEnte] = useState("");
  const [titolo, setTitolo] = useState("");
  const [testo, setTesto] = useState("");
  const [link, setLink] = useState("");
  const [contatto, setContatto] = useState("");
  const [stato, setStato] = useState<"form" | "invio" | "ok">("form");
  const [errore, setErrore] = useState<string | null>(null);

  if (loading) return <SkeletonLista n={2} />;
  if (!user) {
    return (
      <div className="page">
        <LoginPanel
          titolo="Accedi per inviare un comunicato"
          sottotitolo="I comunicati stampa sono riservati agli utenti registrati: così sappiamo chi li firma."
          dest="comunicati"
        />
      </div>
    );
  }

  if (stato === "ok") {
    return (
      <div className="page">
        <h1 className="onb-title" style={{ marginTop: 4 }}>Comunicato inviato 📨</h1>
        <p className="onb-sub">Verrà pubblicato nella sezione dopo la verifica.</p>
        <button className="btn-secondario" style={{ marginTop: 14 }} onClick={onFatto}>Torna ai comunicati</button>
      </div>
    );
  }

  async function invia() {
    const mancante = ente.trim().length < 2 ? "com-ente"
      : titolo.trim().length < 5 ? "com-titolo"
      : testo.trim().length < 30 ? "com-testo" : null;
    if (mancante) {
      setErrore(mancante === "com-testo"
        ? "Il testo del comunicato è troppo corto (almeno 30 caratteri)."
        : "Manca qualche informazione: te l'ho evidenziata qui sopra.");
      vaiAlCampo(mancante);
      return;
    }
    const erroreReg = await reg.primaDiInviare();
    if (erroreReg) { setErrore(erroreReg); return; }
    setStato("invio");
    setErrore(null);
    try {
      await inviaComunicato({ ente, titolo, testo, link, contatto });
      setStato("ok");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Invio non riuscito.";
      reg.dopoErrore(msg);
      setErrore(msg);
      setStato("form");
    }
  }

  return (
    <div className="page">
      <p className="onb-sub" style={{ marginTop: 0 }}>
        Sei un ente, un'associazione, un'azienda o un ufficio stampa? Invia il tuo comunicato: dopo la
        verifica compare nella sezione Comunicati.
      </p>

      <label className="campo-label" htmlFor="com-ente">Chi firma il comunicato <span className="campo-req">*</span></label>
      <input id="com-ente" className="onb-input" value={ente} onChange={(e) => setEnte(e.target.value)} maxLength={120}
        placeholder="Es. Pro Loco di Esempiopoli" />

      <label className="campo-label" htmlFor="com-titolo">Titolo <span className="campo-req">*</span></label>
      <input id="com-titolo" className="onb-input" value={titolo} onChange={(e) => setTitolo(e.target.value)} maxLength={160} />

      <label className="campo-label" htmlFor="com-testo">Testo del comunicato <span className="campo-req">*</span></label>
      <textarea id="com-testo" className="onb-input" rows={10} value={testo} onChange={(e) => setTesto(e.target.value)} maxLength={6000} />
      <p className="onb-hint" style={{ marginTop: 2 }}>{testo.length}/6000</p>

      <label className="campo-label" htmlFor="com-link">Link per approfondire (facoltativo)</label>
      <input id="com-link" className="onb-input" value={link} onChange={(e) => setLink(e.target.value)} maxLength={500}
        placeholder="https://…" inputMode="url" />

      <label className="campo-label" htmlFor="com-contatto">Recapito per la redazione (facoltativo)</label>
      <input id="com-contatto" className="onb-input" value={contatto} onChange={(e) => setContatto(e.target.value)} maxLength={160}
        placeholder="Email o telefono" />
      <p className="onb-hint" style={{ marginTop: 2 }}>Non viene pubblicato: serve solo se dobbiamo chiederti un chiarimento.</p>

      {reg.elemento}

      {errore && <p className="onb-error">{errore}</p>}

      <button className="btn-primario" style={{ marginTop: 8, width: "100%", justifyContent: "center" }}
        disabled={stato === "invio"} onClick={invia}>
        {stato === "invio" ? "Invio…" : "Invia comunicato"}
      </button>
    </div>
  );
}
