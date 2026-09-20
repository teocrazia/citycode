import { Link } from "react-router-dom";
import { InstallButton } from "@/app/InstallButton";
import { useAuth } from "@/shared/auth/useAuth";
import { LINGUE, linguaInfo, useD, useLingua, type Lingua } from "@/shared/i18n/lingua";
import { HomeGriglia } from "./HomeGriglia";
import { CosaFareOggi } from "./CosaFareOggi";
import { RicercaGlobale } from "./RicercaGlobale";
import { EmergenzaHome } from "./EmergenzaHome";
import { MeteoAriaHome } from "./MeteoAriaHome";
import { LimitazioniAriaHome } from "./LimitazioniAriaHome";
import { WebcamHome } from "./WebcamHome";
import { useSonoAdmin } from "@/sections/admin/data";
import { RipristinaSottopancia, Sottopancia } from "./Sottopancia";
import { BarraIncidenti } from "./BarraIncidenti";
import { TrafficoCittaHome } from "./TrafficoCittaHome";

/** Pulsante in alto a destra: "Accedi" se sloggato, ⚙️ impostazioni se loggato. */
function AccountButton() {
  const { user, loading } = useAuth();
  const admin = useSonoAdmin();
  const td = useD();
  if (loading) return null;
  return user ? (
    <>
    {admin && (
      <Link to="/admin" className="home-account home-admin" aria-label="Pannello amministratore">
        <span aria-hidden>🛠️</span>
      </Link>
    )}
    <Link to="/account" className="home-account" aria-label={td("Account e impostazioni", "Account e impostazioni")}>
      <span aria-hidden>⚙️</span>
    </Link>
    </>
  ) : (
    <Link to="/account" className="home-account home-account-login" aria-label={td("Accedi", "Accedi")}>
      <span aria-hidden>👤</span> {td("Accedi", "Accedi")}
    </Link>
  );
}

/** Selettore lingua a tendina: italiano, inglese + 6 lingue con traduzione parziale. */
function LinguaSelect() {
  const { lingua, setLingua } = useLingua();
  return (
    <select
      className="home-account home-lingua-select"
      value={lingua}
      onChange={(e) => setLingua(e.target.value as Lingua)}
      aria-label="Lingua / Language"
    >
      {LINGUE.map((l) => (
        <option key={l.code} value={l.code}>
          {l.bandiera} {l.nome}
          {l.code !== "it" ? ` (${l.nomeIt})` : ""}
        </option>
      ))}
    </select>
  );
}

/** Avviso mostrato quando si passa a una lingua con traduzione parziale (solo alcune sezioni). */
function AvvisoLinguaParziale() {
  const { lingua } = useLingua();
  const td = useD();
  const info = linguaInfo(lingua);
  if (!info.parziale) return null;
  return (
    <div className="avviso avviso-lingua" dir={info.rtl ? "rtl" : undefined}>
      {td(
        "avviso.parziale",
        "🌐 Solo alcune parti sono tradotte in questa lingua: Home, installazione, Rifiuti, Segnala, Animali, Farmacie, Numeri utili. Il resto resta in italiano.",
      )}
    </div>
  );
}

export function Home() {
  const td = useD();
  return (
    <div className="page home">
      <header className="home-hero">
        <div className="home-topbar">
          <LinguaSelect />
          <AccountButton />
        </div>
        <div className="brand">
          <img
            className="brand-logo"
            src={`${import.meta.env.BASE_URL}pwa-512x512.png`}
            alt=""
            width={48}
            height={48}
          />
          <h1>Esempiopoli.city</h1>
        </div>
        <p className="home-sub">{td("Servizi al cittadino di Esempiopoli", "Servizi al cittadino di Esempiopoli")}</p>
      </header>

      <AvvisoLinguaParziale />

      <EmergenzaHome />

      <BarraIncidenti />
      <Sottopancia />

      <RicercaGlobale />

      <CosaFareOggi />

      <InstallButton />

      <MeteoAriaHome />
      <LimitazioniAriaHome />
      <TrafficoCittaHome />
      <WebcamHome />

      <HomeGriglia />

      <footer className="home-footer">
        <p>
          <strong>Esempiopoli.city</strong>{" "}
          {td(
            "è un servizio gratuito, realizzato per i cittadini di Esempiopoli.",
            "è un servizio gratuito, realizzato per i cittadini di Esempiopoli.",
          )}
        </p>
        <p className="home-footer-links">
          <Link to="/feedback">💬 {td("Migliora l'app: bug o idee", "Migliora l'app: bug o idee")}</Link>
        </p>
        <RipristinaSottopancia />
        <p className="home-footer-links">
          <Link to="/privacy">Privacy</Link> · <Link to="/cookie">Cookie</Link> · <Link to="/regolamento">Regolamento</Link>
        </p>
      </footer>
    </div>
  );
}
