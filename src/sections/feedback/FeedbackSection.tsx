import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { Link } from "react-router-dom";
import { useAuth } from "@/shared/auth/useAuth";
import { Login } from "@/sections/segnalazioni/Login";
import { NotificheOptIn } from "@/sections/segnalazioni/NotificheOptIn";
import {
  postFeedback,
  getMieiFeedback,
  FB_STATO_INFO,
  type FeedbackTipo,
  type MioFeedback,
} from "./data";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";

const TIPI: { id: FeedbackTipo; label: string; icon: string }[] = [
  { id: "errore", label: "Errore", icon: "🐞" },
  { id: "suggerimento", label: "Suggerimento", icon: "💡" },
];

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
}

function MieiSuggerimenti() {
  const [items, setItems] = useState<MioFeedback[] | null>(null);
  useEffect(() => { getMieiFeedback().then(setItems).catch(() => setItems([])); }, []);

  if (items === null) return <SkeletonLista n={3} />;
  if (items.length === 0) {
    return (
      <div className="page">
        <p className="rif-nota" style={{ marginTop: 8 }}>
          Qui vedrai i tuoi suggerimenti e le risposte. Non ne hai ancora inviati.
        </p>
      </div>
    );
  }
  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>I miei suggerimenti</h2>
      {items.map((f) => {
        const st = FB_STATO_INFO[f.stato];
        return (
          <article key={f.id} className="card" style={{ marginTop: 10 }}>
            <div className="segn-head">
              <span className="segn-cat">{f.tipo === "errore" ? "🐞 Errore" : "💡 Suggerimento"}</span>
              <span className="segn-data">{quando(f.created_at)}</span>
            </div>
            <span className="segn-badge" style={{ color: st.colore, borderColor: st.colore }}>
              {st.icon} {st.label}
            </span>
            <p className="segn-desc">{f.messaggio}</p>
            {f.risposta && (
              <p className="segn-desc" style={{ background: "#eef1f8", borderRadius: 8, padding: "8px 10px", marginTop: 6 }}>
                <strong>Risposta:</strong> {f.risposta}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function FeedbackSection() {
  const { user, loading } = useAuth();
  const [vista, setVista] = useState<"scrivi" | "miei">("scrivi");
  const [tipo, setTipo] = useState<FeedbackTipo>("errore");
  const [messaggio, setMessaggio] = useState("");
  const [contatto, setContatto] = useState("");
  const [stato, setStato] = useState<"idle" | "invio" | "ok" | "errore">("idle");
  const [errMsg, setErrMsg] = useState("");
  const [msgMancante, setMsgMancante] = useState(false);
  const reg = useFlagRegolamento();

  async function invia() {
    if (messaggio.trim().length < 4) {
      setMsgMancante(true);
      setErrMsg("Scrivi qualche parola per continuare (almeno 4 caratteri).");
      setStato("errore");
      vaiAlCampo("fb-msg");
      return;
    }
    setMsgMancante(false);
    const erroreReg = await reg.primaDiInviare();
    if (erroreReg) { setErrMsg(erroreReg); setStato("errore"); return; }
    setStato("invio");
    try {
      await postFeedback({ tipo, messaggio: messaggio.trim(), contatto: contatto.trim() });
      setStato("ok");
    } catch (e) {
      reg.dopoErrore(e instanceof Error ? e.message : null);
      setErrMsg(e instanceof Error ? e.message : "Invio non riuscito.");
      setStato("errore");
    }
  }

  if (loading) return <SkeletonLista n={3} />;

  return (
    <div className="rif-wrap">
      <nav className="rif-subnav" aria-label="Feedback">
        <button className={"rif-tab" + (vista === "scrivi" ? " is-active" : "")} onClick={() => setVista("scrivi")}>
          <span aria-hidden>✍️</span> Scrivi
        </button>
        {user && (
          <button className={"rif-tab" + (vista === "miei" ? " is-active" : "")} onClick={() => setVista("miei")}>
            <span aria-hidden>📨</span> I miei
          </button>
        )}
      </nav>

      {vista === "miei" ? (
        user ? <MieiSuggerimenti /> : <Login />
      ) : !user ? (
        <div className="page">
          <h1 className="onb-title" style={{ marginTop: 4 }}>Aiutaci a migliorare l'app</h1>
          <p className="onb-sub">
            Accedi per inviare un errore o un'idea: così posso risponderti e ti avviso quando la tua
            proposta viene presa in carico o realizzata.
          </p>
          <Login />
        </div>
      ) : stato === "ok" ? (
        <div className="page">
          <h1 className="onb-title" style={{ marginTop: 4 }}>Grazie! 🙏</h1>
          <p className="onb-sub">
            La tua {tipo === "errore" ? "segnalazione" : "idea"} è arrivata. La leggo personalmente e ti
            aggiorno: la troverai in <strong>“I miei”</strong> con la mia risposta.
          </p>
          <NotificheOptIn />
          <button
            className="btn-secondario"
            style={{ marginTop: 14 }}
            onClick={() => { setMessaggio(""); setContatto(""); setStato("idle"); setMsgMancante(false); setVista("miei"); }}
          >
            Vedi i miei suggerimenti
          </button>
          <button
            className="btn-secondario"
            style={{ marginTop: 10 }}
            onClick={() => { setMessaggio(""); setContatto(""); setStato("idle"); setMsgMancante(false); }}
          >
            Inviane un altro
          </button>
        </div>
      ) : (
        <div className="page">
          <h1 className="onb-title" style={{ marginTop: 4 }}>Aiutaci a migliorare l'app</h1>
          <p className="onb-sub">
            Hai trovato un errore nell'app o hai un'idea? Scrivici qui. Per problemi in città (buche,
            rifiuti, cose pericolanti…) usa invece le <Link to="/segnalazioni">Segnalazioni</Link>.
          </p>

          <p className="onb-hint" style={{ marginTop: -4 }}>
            I campi con <span className="campo-req">*</span> sono obbligatori.
          </p>

          <label className="campo-label">Di cosa si tratta?</label>
          <div className="map-chips" style={{ marginBottom: 16 }}>
            {TIPI.map((t) => (
              <button
                key={t.id}
                type="button"
                className={"map-chip" + (tipo === t.id ? " is-on" : "")}
                onClick={() => setTipo(t.id)}
                aria-pressed={tipo === t.id}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          <label className="campo-label" htmlFor="fb-msg">
            {tipo === "errore" ? "Cosa non funziona?" : "La tua idea"} <span className="campo-req">*</span>
          </label>
          <textarea
            id="fb-msg"
            className={"onb-input" + (msgMancante ? " campo-invalido" : "")}
            rows={5}
            maxLength={2000}
            placeholder={tipo === "errore"
              ? "Descrivi il problema: cosa stavi facendo, in quale sezione, cosa è successo…"
              : "Raccontami la tua idea per migliorare l'app…"}
            value={messaggio}
            onChange={(e) => {
              setMessaggio(e.target.value);
              if (msgMancante && e.target.value.trim().length >= 4) setMsgMancante(false);
            }}
          />

          <label className="campo-label" htmlFor="fb-contatto">Contatto (facoltativo)</label>
          <input
            id="fb-contatto"
            className="onb-input"
            type="text"
            maxLength={200}
            placeholder="Email o telefono, se vuoi anche una risposta diretta"
            value={contatto}
            onChange={(e) => setContatto(e.target.value)}
          />

          {reg.elemento}

          {stato === "errore" && <p className="onb-error">{errMsg}</p>}

          <button className="btn-primario" style={{ width: "100%", justifyContent: "center", marginTop: 16 }} onClick={invia} disabled={stato === "invio"}>
            {stato === "invio" ? "Invio…" : "📨 Invia"}
          </button>
        </div>
      )}
    </div>
  );
}
