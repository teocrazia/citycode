import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { proponiEvento } from "./data";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";

type Stato = "form" | "invio" | "fatto" | "errore";
type Ingresso = "" | "gratuito" | "pagamento";

/** Nome leggibile dell'utente loggato (Google fornisce full_name/name; fallback all'email). */
function nomeUtente(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.full_name as string) || (m.name as string) || user.email || "Utente";
}

/** Form per proporre un evento (richiede login). Va in moderazione, poi sezione + rassegna. */
export function ProponiEvento({ user, onChiudi }: { user: User; onChiudi: () => void }) {
  const [titolo, setTitolo] = useState("");
  const [luogo, setLuogo] = useState("");
  const [inizio, setInizio] = useState("");
  const [ingresso, setIngresso] = useState<Ingresso>("");
  const [descrizione, setDescrizione] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [stato, setStato] = useState<Stato>("form");
  const [msg, setMsg] = useState<string | null>(null);
  const [ingressoMancante, setIngressoMancante] = useState(false);
  const nome = nomeUtente(user);
  const reg = useFlagRegolamento();

  async function invia(e: React.FormEvent) {
    e.preventDefault();
    if (!ingresso) {
      setIngressoMancante(true);
      setMsg("Indica se l'ingresso è gratuito o a pagamento.");
      setStato("errore");
      vaiAlCampo("campo-ingresso");
      return;
    }
    setIngressoMancante(false);
    const erroreReg = await reg.primaDiInviare();
    if (erroreReg) { setMsg(erroreReg); setStato("errore"); return; }
    setStato("invio"); setMsg(null);
    try {
      await proponiEvento(user.id, {
        titolo, luogo, inizio, ingresso,
        descrizione: descrizione || undefined, proposto_da: nome, foto,
      });
      setStato("fatto");
    } catch (err) {
      reg.dopoErrore(err instanceof Error ? err.message : null);
      setStato("errore");
      setMsg(err instanceof Error ? err.message : "Invio non riuscito.");
    }
  }

  if (stato === "fatto") {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>✅</div>
          <h1>Evento inviato</h1>
          <p>Grazie! Verrà pubblicato dopo una rapida verifica.</p>
          <button className="btn-secondario" onClick={onChiudi}>Torna agli eventi</button>
        </div>
      </div>
    );
  }

  const invio = stato === "invio";

  return (
    <form className="page" onSubmit={invia}>
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Proponi un evento</h2>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        Hai un evento a Esempiopoli? Invialo: dopo una verifica comparirà tra gli eventi e nella rassegna.
      </p>
      <p className="onb-hint" style={{ marginTop: -6 }}>
        I campi con <span className="campo-req">*</span> sono obbligatori.
      </p>

      <label className="campo-label">Nome dell'evento *</label>
      <input className="onb-input" value={titolo} onChange={(e) => setTitolo(e.target.value)}
        maxLength={140} required placeholder="Es. Concerto in Piazza Ducale" />

      <label className="campo-label">Quando * (data e ora)</label>
      <input className="onb-input" type="datetime-local" value={inizio}
        onChange={(e) => setInizio(e.target.value)} required />

      <label className="campo-label">Luogo *</label>
      <input className="onb-input" value={luogo} onChange={(e) => setLuogo(e.target.value)}
        maxLength={160} required placeholder="Es. Castello Sforzesco" />

      <label className="campo-label">Ingresso *</label>
      <div
        id="campo-ingresso"
        className={"utenza-switch" + (ingressoMancante ? " campo-invalido-anello" : "")}
        role="radiogroup"
        style={{ marginBottom: 12 }}
      >
        <button type="button" role="radio" aria-checked={ingresso === "gratuito"}
          className={"utenza-btn" + (ingresso === "gratuito" ? " is-active" : "")}
          onClick={() => { setIngresso("gratuito"); setIngressoMancante(false); }}>🎟️ Gratuito</button>
        <button type="button" role="radio" aria-checked={ingresso === "pagamento"}
          className={"utenza-btn" + (ingresso === "pagamento" ? " is-active" : "")}
          onClick={() => { setIngresso("pagamento"); setIngressoMancante(false); }}>💶 A pagamento</button>
      </div>

      <label className="campo-label">Locandina (facoltativa)</label>
      <input className="onb-input" type="file" accept="image/*"
        onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
      {foto && <p className="onb-hint">📎 {foto.name}</p>}

      <label className="campo-label">Descrizione</label>
      <textarea className="onb-input" value={descrizione} onChange={(e) => setDescrizione(e.target.value)}
        maxLength={1200} rows={4} placeholder="Cosa, per chi, dettagli…" />

      <p className="rif-nota" style={{ margin: "10px 0 0" }}>Invii come <strong>{nome}</strong>.</p>

      {reg.elemento}

      {stato === "errore" && <p className="onb-error">{msg}</p>}

      <div className="servizio-azioni" style={{ marginTop: 8 }}>
        <button className="btn-primario" type="submit" disabled={invio}>
          {invio ? "Invio…" : "Invia evento"}
        </button>
        <button className="btn-secondario" type="button" onClick={onChiudi} disabled={invio}>
          Annulla
        </button>
      </div>
    </form>
  );
}
