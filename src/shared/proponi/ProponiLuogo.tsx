import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { proponiLuogo, type TipoLuogo } from "./api";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";

function nomeIniziale(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.full_name as string) || (m.name as string) || "";
}

/** Form per segnalare una società/impianto sportivo (Sport) o un'associazione (Comunità).
 * La proposta arriva al bot admin per l'approvazione (i dati sono statici → aggiunta manuale).
 * Per società e impianti servono anche indirizzo e un contatto: sono realtà verificabili sul
 * territorio, a differenza di un'associazione che può essere solo informale.
 * Richiede il login (come Eventi/Segnalazioni): serve a poter notificare chi propone quando
 * l'admin approva o rifiuta. */
export function ProponiLuogo({ user, tipo, onChiudi }: { user: User; tipo: TipoLuogo; onChiudi: () => void }) {
  const societa = tipo === "societa";
  const impianto = tipo === "impianto";
  const richiedeContatto = societa || impianto;
  const reg = useFlagRegolamento();
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState("");
  const [indirizzo, setIndirizzo] = useState("");
  const [tel, setTel] = useState("");
  const [email, setEmail] = useState("");
  const [sito, setSito] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [descrizione, setDescrizione] = useState("");
  const [note, setNote] = useState("");
  const [propostoDa, setPropostoDa] = useState(nomeIniziale(user));
  const [stato, setStato] = useState<"form" | "invio" | "ok">("form");
  const [msg, setMsg] = useState<string | null>(null);
  const [contattoMancante, setContattoMancante] = useState(false);

  async function invia(e: React.FormEvent) {
    e.preventDefault();
    if (richiedeContatto && !tel.trim() && !email.trim()) {
      setContattoMancante(true);
      setMsg("Inserisci almeno un contatto: telefono o email.");
      vaiAlCampo("campo-tel");
      return;
    }
    setContattoMancante(false);
    const erroreReg = await reg.primaDiInviare();
    if (erroreReg) { setMsg(erroreReg); return; }
    setStato("invio"); setMsg(null);
    try {
      await proponiLuogo({
        tipo, nome, categoria, indirizzo, tel, email, sito, facebook, instagram, descrizione, note,
        proposto_da: propostoDa,
      });
      setStato("ok");
    } catch (err) {
      reg.dopoErrore(err instanceof Error ? err.message : null);
      setStato("form");
      setMsg(err instanceof Error ? err.message : "Invio non riuscito.");
    }
  }

  if (stato === "ok") {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>✅</div>
          <h1>Grazie!</h1>
          <p>
            La segnalazione è stata inviata: la verifichiamo e, se corretta, la aggiungiamo alla mappa.
            Ti avviseremo con una notifica quando viene approvata o rifiutata.
          </p>
          <button className="btn-secondario" onClick={onChiudi} style={{ marginTop: 12 }}>← Torna indietro</button>
        </div>
      </div>
    );
  }

  const titolo = societa ? "Segnala una società sportiva"
    : impianto ? "Segnala un impianto sportivo"
    : "Segnala un'associazione";
  const catLabel = impianto ? "Tipo" : societa ? "Sport" : "Ambito";
  const catHint = impianto ? "Es. palestra, campo da calcio, piscina…"
    : societa ? "Es. calcio, basket, pallavolo…"
    : "Es. donatori di sangue, disabilità…";
  const nomePlaceholder = impianto ? "Es. Palestra Comunale Carducci"
    : societa ? "Es. Esempiopoli Basket" : "Es. AVIS Esempiopoli";

  return (
    <form className="page" onSubmit={invia}>
      <button type="button" className="smartpark-btn" onClick={onChiudi} style={{ marginBottom: 14 }}>
        ← Annulla
      </button>
      <h1 className="onb-title" style={{ marginTop: 0 }}>{titolo}</h1>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        Manda i dati: dopo una verifica la aggiungiamo alla mappa.{" "}
        {richiedeContatto
          ? `Obbligatori: nome, ${catLabel.toLowerCase()}, indirizzo e almeno un contatto (telefono o email).`
          : "Campo obbligatorio: il nome."}
      </p>

      <label className="campo-label">
        Nome <span className="campo-req">*</span>
      </label>
      <input className="onb-input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={140}
        minLength={2} required placeholder={nomePlaceholder} />

      <label className="campo-label">
        {catLabel} {richiedeContatto && <span className="campo-req">*</span>}
      </label>
      <input className="onb-input" value={categoria} onChange={(e) => setCategoria(e.target.value)}
        maxLength={120} placeholder={catHint} required={richiedeContatto} />

      <label className="campo-label">
        Indirizzo / sede {richiedeContatto && <span className="campo-req">*</span>}
      </label>
      <input className="onb-input" value={indirizzo} onChange={(e) => setIndirizzo(e.target.value)}
        maxLength={200} placeholder="Es. Viale della Libertà 36" required={richiedeContatto} />

      {richiedeContatto && (
        <p className="onb-hint" style={{ marginTop: 12, marginBottom: -6 }}>
          Almeno un contatto <span className="campo-req">*</span>: telefono o email.
        </p>
      )}
      <label className="campo-label">Telefono</label>
      <input
        id="campo-tel"
        className={"onb-input" + (contattoMancante ? " campo-invalido" : "")}
        value={tel}
        onChange={(e) => {
          setTel(e.target.value);
          if (contattoMancante && (e.target.value.trim() || email.trim())) setContattoMancante(false);
        }}
        maxLength={60}
      />

      <label className="campo-label">Email</label>
      <input
        className={"onb-input" + (contattoMancante ? " campo-invalido" : "")}
        type="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          if (contattoMancante && (e.target.value.trim() || tel.trim())) setContattoMancante(false);
        }}
        maxLength={120}
      />

      <label className="campo-label">Sito web</label>
      <input className="onb-input" value={sito} onChange={(e) => setSito(e.target.value)} maxLength={200}
        placeholder="https://…" />

      <label className="campo-label">Facebook</label>
      <input className="onb-input" value={facebook} onChange={(e) => setFacebook(e.target.value)} maxLength={200}
        placeholder="Pagina o link" />

      <label className="campo-label">Instagram</label>
      <input className="onb-input" value={instagram} onChange={(e) => setInstagram(e.target.value)} maxLength={200}
        placeholder="@profilo o link" />

      <label className="campo-label">Descrizione</label>
      <textarea className="onb-input" value={descrizione} onChange={(e) => setDescrizione(e.target.value)}
        maxLength={600} rows={3} placeholder="Attività, storia, orari… (visibile a tutti nel popup)" />

      <label className="campo-label">Note per chi modera (facoltative)</label>
      <textarea className="onb-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} rows={2}
        placeholder="Es. fonte dell'informazione, dettagli da verificare…" />
      <p className="onb-hint" style={{ marginTop: 2 }}>Le note restano private: le vede solo chi verifica, non vengono pubblicate.</p>

      <label className="campo-label">Il tuo nome/contatto (facoltativo)</label>
      <input className="onb-input" value={propostoDa} onChange={(e) => setPropostoDa(e.target.value)} maxLength={100} />

      {reg.elemento}

      {msg && <p className="onb-error">{msg}</p>}

      <button className="btn-primario" type="submit" disabled={stato === "invio"} style={{ marginTop: 12 }}>
        {stato === "invio" ? "Invio…" : "Invia segnalazione"}
      </button>
    </form>
  );
}
