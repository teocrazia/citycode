import { Link } from "react-router-dom";
import { InstallButton } from "@/app/InstallButton";
import { linguaInfo, useD, useLingua } from "@/shared/i18n/lingua";
import { HomeGriglia } from "./HomeGriglia";
import { CosaFareOggi } from "./CosaFareOggi";
import { RicercaGlobale } from "./RicercaGlobale";
import { EmergenzaHome } from "./EmergenzaHome";
import { LimitazioniAriaHome } from "./LimitazioniAriaHome";
import { WebcamHome } from "./WebcamHome";
import { RipristinaSottopancia, Sottopancia } from "./Sottopancia";
import { BarraIncidenti } from "./BarraIncidenti";
import { Testata } from "./Testata";
import { SchedaOggi } from "./SchedaOggi";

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
      <Testata />

      <AvvisoLinguaParziale />
      <EmergenzaHome />
      <BarraIncidenti />

      <RicercaGlobale />

      <SchedaOggi />

      <CosaFareOggi />

      <Sottopancia />

      <LimitazioniAriaHome />

      <HomeGriglia />

      <WebcamHome />
      <InstallButton />

      <footer className="home-footer">
        <p>
          <strong>Esempiopoli.city</strong>{" "}
          {td(
            "è un servizio gratuito, realizzato da Matteo Ornati per i cittadini di Esempiopoli.",
            "è un servizio gratuito, realizzato da Matteo Ornati per i cittadini di Esempiopoli.",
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
