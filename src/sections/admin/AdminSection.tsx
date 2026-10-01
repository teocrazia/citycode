import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/shared/auth/useAuth";
import { LoginPanel } from "@/shared/auth/LoginPanel";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { FotoUtente } from "@/shared/img/fotoAttesa";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { scriviAUtente } from "./data";
import {
  bucketDi, cercaContenuti, cercaUtenti, eseguiAzione, impostaSospensione, TIPI, useSonoAdmin,
  type Azione, type Contenuto, type Filtro, type Tabella, type UtenteAdmin,
} from "./data";

const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

const FILTRI: { id: Filtro; label: string }[] = [
  { id: "coda", label: "📥 Da moderare" },
  { id: "pubblicati", label: "✅ Pubblicati" },
  { id: "chiusi", label: "🏁 Chiusi" },
  { id: "limbo", label: "🔒 Limbo" },
  { id: "tutti", label: "Tutti" },
];

const STATI: Record<string, { label: string; tono: string }> = {
  in_attesa: { label: "In attesa", tono: "ambra" },
  in_carico: { label: "In carico", tono: "blu" },
  pubblicata: { label: "Pubblicata", tono: "verde" },
  pubblicato: { label: "Pubblicato", tono: "verde" },
  risolta: { label: "Risolta", tono: "petrolio" },
  rifiutata: { label: "Rifiutata", tono: "rosso" },
  rifiutato: { label: "Rifiutato", tono: "rosso" },
  limbo: { label: "Limbo", tono: "ambra" },
};

/** Pannello amministratore: moderazione e ricerca dei contenuti, gestione account. */
export function AdminSection() {
  const { user, loading } = useAuth();
  const admin = useSonoAdmin();
  const [vista, setVista] = useState<"contenuti" | "utenti">("contenuti");

  if (loading || (user && admin === null)) return <SkeletonLista n={3} />;
  if (!user) {
    return (
      <div className="page">
        <LoginPanel titolo="Area amministratore" sottotitolo="Accedi con l'account amministratore." dest="admin" />
      </div>
    );
  }
  if (!admin) {
    return (
      <div className="page">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>🔒</div>
          <h1>Area riservata</h1>
          <p>Questa pagina è solo per gli amministratori del servizio.</p>
          <Link className="btn-secondario" to="/" style={{ marginTop: 12 }}>Torna alla Home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rif-wrap">
      <nav className="rif-subnav" aria-label="Pannello admin">
        <button className={"rif-tab" + (vista === "contenuti" ? " is-active" : "")} onClick={() => setVista("contenuti")}>
          <span aria-hidden>🛠️</span> Contenuti
        </button>
        <button className={"rif-tab" + (vista === "utenti" ? " is-active" : "")} onClick={() => setVista("utenti")}>
          <span aria-hidden>👥</span> Utenti
        </button>
      </nav>
      {vista === "contenuti" ? <Contenuti /> : <Utenti />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Contenuti
// ---------------------------------------------------------------------------------------------

function Contenuti() {
  const [filtro, setFiltro] = useState<Filtro>("coda");
  const [tabella, setTabella] = useState<Tabella | null>(null);
  const [q, setQ] = useState("");
  const [cercato, setCercato] = useState("");
  const [items, setItems] = useState<Contenuto[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const giro = useRef(0);

  const carica = useCallback(() => {
    const mio = ++giro.current;
    setErrore(null);
    cercaContenuti(cercato, filtro, tabella)
      .then((r) => { if (mio === giro.current) setItems(r); })
      .catch((e: Error) => { if (mio === giro.current) { setItems([]); setErrore(e.message); } });
  }, [cercato, filtro, tabella]);

  useEffect(() => { setItems(null); carica(); }, [carica]);

  // la ricerca parte da sola mentre scrivi, con una piccola pausa
  useEffect(() => {
    const t = setTimeout(() => setCercato(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="page">
      <input
        className="adm-cerca"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔎 Cerca testo, via, titolo, nome o email…"
        aria-label="Cerca nei contenuti"
      />
      <div className="adm-chips" role="group" aria-label="Stato">
        {FILTRI.map((f) => (
          <button key={f.id} className={"adm-chip" + (filtro === f.id ? " is-active" : "")} onClick={() => setFiltro(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="adm-chips" role="group" aria-label="Tipo">
        <button className={"adm-chip" + (tabella === null ? " is-active" : "")} onClick={() => setTabella(null)}>Tutti i tipi</button>
        {(Object.keys(TIPI) as Tabella[]).map((t) => (
          <button key={t} className={"adm-chip" + (tabella === t ? " is-active" : "")} onClick={() => setTabella(t)}>
            {TIPI[t].icon} {TIPI[t].label}
          </button>
        ))}
      </div>

      {errore && <div className="card avviso">⚠️ {errore}</div>}
      {items === null ? (
        <SkeletonLista n={3} />
      ) : items.length === 0 ? (
        <p className="rif-nota">{filtro === "coda" && !cercato ? "✨ Niente da moderare." : "Nessun risultato."}</p>
      ) : (
        <>
          <p className="rif-nota" style={{ marginTop: 4 }}>{items.length === 100 ? "Primi 100 risultati" : `${items.length} risultati`}</p>
          {/* lo stato nella key: dopo un'azione la scheda si rimonta pulita, coi bottoni del nuovo stato */}
          {items.map((c) => <SchedaContenuto key={`${c.tabella}-${c.id}-${c.stato}`} c={c} onFatto={carica} />)}
        </>
      )}
    </div>
  );
}

function SchedaContenuto({ c, onFatto }: { c: Contenuto; onFatto: () => void }) {
  const tipo = TIPI[c.tabella];
  const stato = STATI[c.stato] ?? { label: c.stato, tono: "blu" };
  const [modo, setModo] = useState<"vedi" | "modifica" | "aggiorna" | "scrivi">("vedi");
  const [lavoro, setLavoro] = useState(false);
  const [esito, setEsito] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [aperto, setAperto] = useState(false);
  const [titolo, setTitolo] = useState(c.titolo ?? "");
  const [testo, setTesto] = useState(c.testo ?? "");
  const [aggiornamento, setAggiornamento] = useState("");
  const [messaggio, setMessaggio] = useState("");

  const inCoda = c.stato === "in_attesa" || c.stato === "in_carico" || c.stato === "limbo";
  const pubblicato = c.stato === "pubblicata" || c.stato === "pubblicato";
  const lungo = (c.testo ?? "").length > 280;

  async function fai(azione: Azione, extra: { testo?: string; risposta?: string } = {}, conferma?: string) {
    if (conferma && !window.confirm(conferma)) return;
    setLavoro(true);
    setErrore(null);
    try {
      setEsito(await eseguiAzione(c, azione, extra));
      setModo("vedi");
      setTimeout(onFatto, 900);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Azione non riuscita.");
    } finally {
      setLavoro(false);
    }
  }

  /** Messaggio libero all'autore: finisce nella sua posta in app, non dentro il contenuto. */
  async function inviaMessaggio() {
    if (!c.user_id) return;
    setLavoro(true);
    setErrore(null);
    try {
      setEsito(await scriviAUtente(c.user_id, messaggio.trim(), { tabella: c.tabella, id: c.id }));
      setMessaggio("");
      setModo("vedi");
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Invio non riuscito.");
    } finally {
      setLavoro(false);
    }
  }

  const testoModificato = () => (tipo.conTitolo ? `${titolo.trim()}\n${testo.trim()}` : testo.trim());

  return (
    <article className="card adm-card" data-tono={stato.tono}>
      <header className="adm-testa">
        <span className="adm-tipo">{tipo.icon} {tipo.label}{c.categoria ? ` · ${c.categoria}` : ""}</span>
        <span className="adm-stato">{stato.label}</span>
      </header>

      {c.image_url
        ? <img className="adm-foto" src={c.image_url} alt="" loading="lazy" />
        : c.tabella === "eventi"
          ? <FotoUtente className="adm-foto" bucket={bucketDi(c)} path={c.foto_path} inAttesa={c.foto_in_attesa} alt="" />
          : <GalleriaMedia bucket={bucketDi(c)} id={c.id} fotoPath={c.foto_path} fotoExtra={c.foto_extra} videoPath={c.video_path} inAttesa={c.foto_in_attesa} alt="" />}
      {c.foto_in_attesa && c.foto_path && <p className="adm-nota-foto">🔒 Foto privata: diventa pubblica con l'approvazione.</p>}

      {modo === "modifica" ? (
        <div className="adm-editor">
          {tipo.conTitolo && (
            <input value={titolo} onChange={(e) => setTitolo(e.target.value)} aria-label="Titolo" placeholder="Titolo" />
          )}
          <textarea value={testo} onChange={(e) => setTesto(e.target.value)} rows={6} aria-label="Testo" placeholder="Testo" />
          <div className="servizio-azioni">
            <button className="btn-primario" disabled={lavoro} onClick={() => void fai("ok", { testo: testoModificato() })}>
              💾 Salva e {c.tabella === "comunicati" ? "pubblica" : "approva"}
            </button>
            {tipo.fb && (
              <button
                className="btn-secondario"
                disabled={lavoro}
                onClick={() => void fai("fb", { testo: testoModificato() }, "Salvo, approvo e pubblico anche sulla pagina Facebook?")}
              >
                💾 Salva + 📘 FB
              </button>
            )}
            <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("vedi")}>Annulla</button>
          </div>
        </div>
      ) : (
        <>
          {c.titolo && tipo.conTitolo && <h3 className="adm-titolo">{c.titolo}</h3>}
          {c.testo && (
            <p className="adm-testo">
              {aperto || !lungo ? c.testo : `${c.testo.slice(0, 280)}…`}
              {lungo && (
                <button className="adm-link" onClick={() => setAperto(!aperto)}>{aperto ? " meno" : " tutto"}</button>
              )}
            </p>
          )}
        </>
      )}

      <dl className="adm-dati">
        {c.luogo && c.tabella === "comunicati" && (
          <><dt>Link</dt><dd><a href={c.luogo} target="_blank" rel="noreferrer">{c.luogo}</a></dd></>
        )}
        {c.luogo && c.tabella !== "comunicati" && <><dt>Dove</dt><dd>{c.luogo}</dd></>}
        {c.inizio && <><dt>Quando</dt><dd>{quando(c.inizio)}</dd></>}
        {(c.nome || c.email) && <><dt>Da</dt><dd>{[c.nome, c.email].filter(Boolean).join(" · ")}</dd></>}
        {c.recapito && <><dt>Recapito</dt><dd>{c.recapito}</dd></>}
        {c.limbo_motivo && <><dt>Filtro</dt><dd>«{c.limbo_motivo}»</dd></>}
        <dt>Inviato</dt><dd>{quando(c.created_at)}</dd>
        {c.lat != null && c.lon != null && (
          <><dt>Mappa</dt><dd><a href={`https://maps.google.com/?q=${c.lat},${c.lon}`} target="_blank" rel="noreferrer">apri 📍</a></dd></>
        )}
      </dl>

      {modo === "scrivi" && (
        <div className="adm-editor">
          <textarea
            value={messaggio}
            onChange={(e) => setMessaggio(e.target.value)}
            rows={3}
            placeholder="Due righe per l'autore: arrivano nella sua posta in app e come notifica"
            aria-label="Messaggio per l'autore"
          />
          <div className="servizio-azioni">
            <button
              className="btn-primario"
              disabled={lavoro || !messaggio.trim() || !c.user_id}
              onClick={() => void inviaMessaggio()}
            >
              ✉️ Invia messaggio
            </button>
            <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("vedi")}>Annulla</button>
          </div>
          {!c.user_id && <p className="adm-errore">⚠️ Questo contenuto non ha un account collegato: non si può scrivere.</p>}
        </div>
      )}

      {modo === "aggiorna" && (
        <div className="adm-editor">
          <textarea
            value={aggiornamento}
            onChange={(e) => setAggiornamento(e.target.value)}
            rows={3}
            placeholder="Es. «Ci stanno lavorando»: arriva come notifica all'autore"
            aria-label="Aggiornamento per l'autore"
          />
          <div className="servizio-azioni">
            <button className="btn-primario" disabled={lavoro || !aggiornamento.trim()} onClick={() => void fai("risp", { risposta: aggiornamento })}>
              ✍️ Invia aggiornamento
            </button>
            <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("vedi")}>Annulla</button>
          </div>
        </div>
      )}

      {esito && <p className="adm-esito">{esito}</p>}
      {errore && <p className="adm-errore">⚠️ {errore}</p>}

      {modo === "vedi" && !esito && (
        <div className="servizio-azioni adm-azioni">
          {inCoda && (
            <>
              <button className="btn-primario" disabled={lavoro} onClick={() => void fai("ok")}>
                ✅ {c.tabella === "comunicati" ? "Pubblica" : "Approva"}
              </button>
              {tipo.fb && (
                <button className="btn-secondario" disabled={lavoro} onClick={() => void fai("fb", {}, "Approvo e pubblico anche sulla pagina Facebook?")}>
                  📘 {c.tabella === "comunicati" ? "Pubblica" : "Approva"} + FB
                </button>
              )}
              <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("modifica")}>✏️ Modifica</button>
              {tipo.presa && c.stato === "in_attesa" && (
                <button className="btn-secondario" disabled={lavoro} onClick={() => void fai("presa")}>📥 Presa in carico</button>
              )}
            </>
          )}
          {pubblicato && tipo.risolvibile && (
            <button className="btn-primario" disabled={lavoro} onClick={() => void fai("done")}>✔️ Risolta</button>
          )}
          {pubblicato && tipo.presa && (
            <button className="btn-secondario" disabled={lavoro} onClick={() => void fai("presa")}>📥 Presa in carico</button>
          )}
          {tipo.presa && (inCoda || pubblicato) && c.stato !== "limbo" && (
            <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("aggiorna")}>✍️ Aggiornamento</button>
          )}
          {c.user_id && (
            <button className="btn-secondario" disabled={lavoro} onClick={() => setModo("scrivi")}>✉️ Scrivi all'autore</button>
          )}
          {/* Niente ripubblica di una segnalazione/annuncio rifiutato con foto: la foto è stata cancellata al rifiuto. */}
          {!inCoda && !pubblicato && !(c.foto_path && c.stato === "rifiutata") && (
            <button className="btn-secondario" disabled={lavoro} onClick={() => void fai("ok", {}, "Ripubblico questo contenuto?")}>
              🔁 Ripubblica
            </button>
          )}
          {inCoda && (
            <button className="btn-secondario adm-rosso" disabled={lavoro} onClick={() => void fai("no", {}, "Rifiuto questo contenuto?")}>
              🚫 Rifiuta
            </button>
          )}
          {pubblicato && (
            <button className="btn-secondario adm-rosso" disabled={lavoro} onClick={() => void fai("rim", {}, "Lo tolgo dall'app?")}>
              🗑️ Rimuovi
            </button>
          )}
        </div>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------------------------
// Utenti
// ---------------------------------------------------------------------------------------------

function Utenti() {
  const [q, setQ] = useState("");
  // Messaggio libero a un utente, senza passare da un suo contenuto.
  const [scriveA, setScriveA] = useState<string | null>(null);
  const [messaggio, setMessaggio] = useState("");
  const [inviando, setInviando] = useState(false);
  const [esito, setEsito] = useState<string | null>(null);
  const [soloSospesi, setSoloSospesi] = useState(false);
  const [items, setItems] = useState<UtenteAdmin[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [giro, setGiro] = useState(0);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      cercaUtenti(q, soloSospesi)
        .then((r) => { if (vivo) { setItems(r); setErrore(null); } })
        .catch((e: Error) => { if (vivo) { setItems([]); setErrore(e.message); } });
    }, 350);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, soloSospesi, giro]);

  async function sospendi(u: UtenteAdmin, nascondi: boolean) {
    const motivo = window.prompt(
      nascondi
        ? `Sospendo ${u.email} e nascondo TUTTI i suoi contenuti (non si annulla riattivando). Motivo:`
        : `Sospendo ${u.email}. Motivo:`,
      "Violazione del regolamento",
    );
    if (motivo === null) return;
    try {
      const n = await impostaSospensione(u.user_id, true, motivo.trim() || null, nascondi);
      if (nascondi) window.alert(`Account sospeso. Contenuti nascosti: ${n}.`);
      setGiro((g) => g + 1);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Non riuscito.");
    }
  }

  async function invia(u: UtenteAdmin) {
    setInviando(true);
    try {
      await scriviAUtente(u.user_id, messaggio.trim());
      setEsito(`✉️ Messaggio inviato a ${u.email ?? "l'utente"}.`);
      setMessaggio("");
      setScriveA(null);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Invio non riuscito.");
    } finally {
      setInviando(false);
    }
  }

  async function riattiva(u: UtenteAdmin) {
    if (!window.confirm(`Riattivo ${u.email}?`)) return;
    try {
      await impostaSospensione(u.user_id, false, null);
      setGiro((g) => g + 1);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Non riuscito.");
    }
  }

  return (
    <div className="page">
      <input
        className="adm-cerca"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔎 Email o nome…"
        aria-label="Cerca utenti"
      />
      <div className="adm-chips">
        <button className={"adm-chip" + (!soloSospesi ? " is-active" : "")} onClick={() => setSoloSospesi(false)}>Tutti</button>
        <button className={"adm-chip" + (soloSospesi ? " is-active" : "")} onClick={() => setSoloSospesi(true)}>🚫 Sospesi</button>
      </div>
      {errore && <div className="card avviso">⚠️ {errore}</div>}
      {esito && <p className="adm-esito">{esito}</p>}
      {items === null ? <SkeletonLista n={3} /> : items.length === 0 ? <p className="rif-nota">Nessun utente.</p> : items.map((u) => (
        <article key={u.user_id} className="card adm-card" data-tono={u.bannato_at ? "rosso" : "verde"}>
          <header className="adm-testa">
            <span className="adm-tipo">👤 {u.email ?? "—"}</span>
            <span className="adm-stato">{u.bannato_at ? "Sospeso" : "Attivo"}</span>
          </header>
          <dl className="adm-dati">
            {u.nome && <><dt>Nome</dt><dd>{u.nome}</dd></>}
            <dt>Iscritto</dt><dd>{quando(u.iscritto_at)}</dd>
            <dt>Ultimo accesso</dt><dd>{quando(u.ultimo_accesso)}</dd>
            <dt>Invii</dt><dd>{u.invii}{u.in_limbo ? ` · ${u.in_limbo} nel limbo` : ""}</dd>
            {u.bannato_at && <><dt>Sospeso</dt><dd>{quando(u.bannato_at)}{u.ban_motivo ? ` · ${u.ban_motivo}` : ""}</dd></>}
          </dl>
          {scriveA === u.user_id && (
            <div className="adm-editor">
              <textarea
                value={messaggio}
                onChange={(e) => setMessaggio(e.target.value)}
                rows={3}
                placeholder="Il messaggio arriva nella posta in app di questa persona, e come notifica"
                aria-label={`Messaggio per ${u.email ?? "l'utente"}`}
              />
              <div className="servizio-azioni">
                <button className="btn-primario" disabled={inviando || !messaggio.trim()} onClick={() => void invia(u)}>
                  ✉️ Invia messaggio
                </button>
                <button className="btn-secondario" disabled={inviando} onClick={() => { setScriveA(null); setMessaggio(""); }}>
                  Annulla
                </button>
              </div>
            </div>
          )}
          <div className="servizio-azioni adm-azioni">
            <button className="btn-secondario" onClick={() => { setEsito(null); setScriveA(scriveA === u.user_id ? null : u.user_id); }}>
              ✉️ Scrivi
            </button>
            {u.bannato_at ? (
              <button className="btn-primario" onClick={() => void riattiva(u)}>✅ Riattiva</button>
            ) : (
              <>
                <button className="btn-secondario adm-rosso" onClick={() => void sospendi(u, false)}>🚫 Sospendi</button>
                <button className="btn-secondario adm-rosso" onClick={() => void sospendi(u, true)}>🚫 Sospendi e nascondi</button>
              </>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
