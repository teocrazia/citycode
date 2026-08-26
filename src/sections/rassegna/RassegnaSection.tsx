import { useT } from "@/shared/i18n/lingua";
import { RASSEGNA as R, type Ospite } from "./data";

function CardOspite({ o, onore }: { o: Ospite; onore?: boolean }) {
  return (
    <article className={"rass-guest" + (onore ? " is-onore" : "")}>
      {o.foto && (
        <img className="rass-guest-foto" src={o.foto} alt={o.nome} loading="lazy" />
      )}
      <div className="rass-guest-body">
        <span className="rass-guest-ruolo">{o.ruolo}</span>
        <h3 className="rass-guest-nome">{o.nome}</h3>
        <p className="rass-guest-descr">{o.descrizione}</p>
      </div>
    </article>
  );
}

export function RassegnaSection() {
  const t = useT();

  return (
    <div className="page">
      {/* Hero */}
      <header className="rass-hero">
        <span className="rass-hero-ed">{R.edizione}</span>
        <h1 className="rass-hero-title">{R.titolo}</h1>
        <p className="rass-hero-city">{R.citta}</p>
        <div className="rass-hero-tema" aria-hidden>“{R.tema}”</div>
        <p className="rass-hero-date">📅 {R.dateLabel}</p>
      </header>

      <p className="rass-tema-testo">{R.temaTesto}</p>

      {/* Ospite d'onore */}
      <h2 className="onb-title rass-h2">{t("Ospite d'onore", "Guest of honour")}</h2>
      <CardOspite o={R.onore} onore />

      {/* Primi nomi confermati */}
      <h2 className="onb-title rass-h2">{t("Primi nomi confermati", "First confirmed names")}</h2>
      <p className="onb-sub" style={{ marginTop: -2 }}>
        {t("Il programma completo sarà annunciato nelle prossime settimane.",
          "The full programme will be announced in the coming weeks.")}
      </p>
      <div className="rass-guests">
        {R.ospiti.map((o) => <CardOspite key={o.nome} o={o} />)}
      </div>

      {/* Info pratiche */}
      <h2 className="onb-title rass-h2">{t("Come funziona", "Good to know")}</h2>
      <div className="card rass-info">
        {R.info.map((i) => (
          <p key={i.testo} className="rass-info-riga">
            <span aria-hidden>{i.icona}</span> {i.testo}
          </p>
        ))}
      </div>

      {/* Prenotazione / link */}
      <div className="rass-cta">
        <a className="btn-primario" href={R.link.eventbrite} target="_blank" rel="noreferrer">
          🎟️ {t("Prenota su Eventbrite", "Book on Eventbrite")}
        </a>
        <a className="btn-secondario" href={R.link.sito} target="_blank" rel="noreferrer">
          🌐 {t("Sito ufficiale", "Official website")}
        </a>
        <div className="rass-social">
          <a className="btn-secondario" href={R.link.facebook} target="_blank" rel="noreferrer">📘 Facebook</a>
          <a className="btn-secondario" href={R.link.instagram} target="_blank" rel="noreferrer">📸 Instagram</a>
        </div>
      </div>

      {/* Sezioni della rassegna */}
      <h2 className="onb-title rass-h2">{t("Sezioni e premi", "Sections & awards")}</h2>
      <div className="rass-chips">
        {R.sezioni.map((s) => <span key={s} className="rass-chip">{s}</span>)}
      </div>

      {/* Partner */}
      <h2 className="onb-title rass-h2">{t("Con il sostegno di", "Supported by")}</h2>
      <ul className="rass-partner">
        {R.partner.map((p) => <li key={p}>{p}</li>)}
      </ul>

      <p className="rif-nota" style={{ marginTop: 18 }}>
        {t("Info", "Info")}:{" "}
        <a href={`mailto:${R.link.email}`}>{R.link.email}</a>. {t(
          "Fonte: comunicato ufficiale della Rassegna Letteraria Città di Esempiopoli.",
          "Source: official press release of the Rassegna Letteraria Città di Esempiopoli.")}
      </p>
    </div>
  );
}
