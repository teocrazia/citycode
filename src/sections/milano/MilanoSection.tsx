import { Link } from "react-router-dom";
import { MetroMilano } from "./MetroMilano";
import { useD } from "@/shared/i18n/lingua";

// ⚠️ Sezione specifica dell'area milanese (metro ATM): utile solo alle città che gravitano
// su Milano; altrimenti rimuovila.
/**
 * Sezione «Milano»: quello che serve a chi da Esempiopoli a Milano ci va.
 *
 * Per ora c'è lo stato della metropolitana, letto dalla home di atm.it. L'API E015 di ATM
 * («Stato Linee Metropolitane») è stata respinta, e i posti liberi nei parcheggi di corrispondenza
 * — che erano l'altra metà di questa sezione — oggi non sono pubblicati da nessuna parte: né su
 * atm.it, né negli open data del Comune o della Regione, né più sul portale Muoversi in Lombardia,
 * che quella funzione l'ha disattivata. Se un giorno tornassero, il posto è questo.
 */
export function MilanoSection() {
  const td = useD();

  return (
    <div className="page">
      <h1 className="rif-title">🚇 {td("Milano", "Milano")}</h1>
      <p className="rif-sub">
        {td(
          "Per chi da Esempiopoli si sposta a Milano: com'è messa la metropolitana prima di partire.",
          "Per chi da Esempiopoli si sposta a Milano: com'è messa la metropolitana prima di partire.",
        )}
      </p>

      <MetroMilano />

      <p className="rif-nota" style={{ marginTop: 16 }}>
        🚆 {td("Gli orari e i ritardi dei treni per Milano sono nella sezione", "Gli orari e i ritardi dei treni per Milano sono nella sezione")}{" "}
        <Link to="/treni">{td("Treni", "Treni")}</Link>.
      </p>
    </div>
  );
}
