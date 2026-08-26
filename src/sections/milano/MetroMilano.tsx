import { useEffect, useState } from "react";
import { COLORE_METRO, getMetroMilano, metroInDifficolta } from "./data";
import type { LineaMetro } from "./data";
import { useD } from "@/shared/i18n/lingua";

/** "aggiornato alle 14:35" — un dato di servizio va sempre con l'ora in cui è stato letto. */
function alle(iso: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Stato delle cinque linee della metropolitana di Milano.
 *
 * Se non c'è nessun dato — prima lettura non ancora riuscita, o database irraggiungibile — il
 * blocco non compare proprio: meglio niente che una tabella vuota, che sembrerebbe dire «tutto
 * regolare» proprio quando non sappiamo nulla.
 */
export function MetroMilano() {
  const td = useD();
  const [linee, setLinee] = useState<LineaMetro[] | null>(null);

  useEffect(() => {
    let vivo = true;
    getMetroMilano()
      .then((d) => vivo && setLinee(d))
      .catch(() => vivo && setLinee([]));
    return () => { vivo = false; };
  }, []);

  if (!linee?.length) return null;

  const problemi = linee.filter((l) => metroInDifficolta(l.stato));

  return (
    <section className="metro">
      <h2 className="metro-tit">{td("Stato delle linee", "Stato delle linee")}</h2>

      <div className="card metro-card">
        <ul className="metro-linee">
          {linee.map((l) => {
            const ko = metroInDifficolta(l.stato);
            return (
              <li key={l.linea} className={"metro-linea" + (ko ? " is-ko" : "")}>
                <span className="metro-sigla" style={{ background: COLORE_METRO[l.linea] ?? "#6b7088" }}>
                  {l.linea}
                </span>
                <span className="metro-stato">{l.stato}</span>
              </li>
            );
          })}
        </ul>

        {problemi.map((l) => l.messaggio && (
          <p key={l.linea} className="metro-msg">
            <strong style={{ color: COLORE_METRO[l.linea] }}>{l.linea}</strong> — {l.messaggio}
          </p>
        ))}

        <p className="metro-fonte">
          🕒 {td("Aggiornato alle", "Aggiornato alle")} <strong>{alle(linee[0].aggiornato_at)}</strong>
          {" · "}{td("Fonte", "Fonte")}: <strong>ATM</strong> (atm.it)
        </p>
      </div>
    </section>
  );
}
