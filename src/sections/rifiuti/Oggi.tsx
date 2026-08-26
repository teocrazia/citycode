import { useEffect, useState } from "react";
import { useD } from "@/shared/i18n/lingua";
import { getEsposizione, getRaccolte, getTipiRifiuto } from "./data";
import { addDays, etichettaData, localISO } from "./dates";
import { ICONA_TIPO, UTENZE } from "./types";
import type { Casa, Esposizione, TipoRifiuto, Utenza } from "./types";

interface Props {
  casa: Casa;
  utenza: Utenza;
  onUtenza: (u: Utenza) => void;
  onCambiaCasa: () => void;
}

const SERE_AVANTI = 7;

export function Oggi({ casa, utenza, onUtenza, onCambiaCasa }: Props) {
  const td = useD();
  const [tipi, setTipi] = useState<Record<string, TipoRifiuto>>({});
  const [espo, setEspo] = useState<Esposizione | null>(null);
  const [raccolte, setRaccolte] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  // In città si espone la SERA PRIMA del ritiro → anticipo di 1 giorno.
  // In centro (e misto) si espone la sera stessa → anticipo 0.
  const anticipo = casa.zona === "citta" ? 1 : 0;

  useEffect(() => {
    let vivo = true;
    setLoading(true);
    setErrore(null);
    const oggi = new Date();
    const from = localISO(oggi);
    const to = localISO(addDays(oggi, SERE_AVANTI + anticipo));
    Promise.all([
      getTipiRifiuto(),
      getEsposizione(casa.zona),
      getRaccolte(casa.zona, utenza, from, to),
    ])
      .then(([t, e, r]) => {
        if (!vivo) return;
        setTipi(t);
        setEspo(e);
        setRaccolte(r);
      })
      .catch(() => vivo && setErrore(td("Impossibile caricare il calendario.", "Impossibile caricare il calendario.")))
      .finally(() => vivo && setLoading(false));
    return () => {
      vivo = false;
    };
  }, [casa.zona, utenza, anticipo]);

  const oggi = new Date();
  const zonaLabel =
    casa.zona === "citta"
      ? td("Città", "Città")
      : casa.zona === "misto"
        ? td("Misto", "Misto")
        : td("Centro", "Centro");

  /** cosa esporre la sera di `sera` = ritiro di (sera + anticipo) */
  function codiciPerSera(sera: Date): string[] {
    return raccolte.get(localISO(addDays(sera, anticipo))) ?? [];
  }

  return (
    <div className="page rifiuti">
      <header className="rif-header">
        <button className="casa-chip" onClick={onCambiaCasa}>
          <span className="casa-nome">🏠 {casa.viaNome}</span>
          <span className={`zona-chip zona-${casa.zona}`}>{zonaLabel}</span>
        </button>
        <div className="utenza-switch" role="tablist" aria-label={td("Tipo di utenza", "Tipo di utenza")}>
          {UTENZE.map((u) => (
            <button
              key={u.id}
              role="tab"
              aria-selected={u.id === utenza}
              className={"utenza-btn" + (u.id === utenza ? " is-active" : "")}
              onClick={() => onUtenza(u.id)}
            >
              {td(u.label, u.label)}
            </button>
          ))}
        </div>
      </header>

      {casa.zona === "misto" && (
        <div className="avviso">
          ⚠️ {td(
            "La tua via è a cavallo tra centro e città: la zona dipende dal numero civico. Verifica col gestore rifiuti se hai dubbi.",
            "La tua via è a cavallo tra centro e città: la zona dipende dal numero civico. Verifica col gestore rifiuti se hai dubbi.",
          )}
        </div>
      )}

      {loading && <div className="card">{td("Carico il calendario…", "Carico il calendario…")}</div>}
      {errore && <div className="card avviso">{errore}</div>}

      {!loading && !errore && (
        <>
          <CardSera
            titolo={td("Stasera esponi", "Stasera esponi")}
            sera={oggi}
            anticipo={anticipo}
            codici={codiciPerSera(oggi)}
            tipi={tipi}
            espo={espo}
            evidenza
            td={td}
          />
          <CardSera
            titolo={td("Domani sera", "Domani sera")}
            sera={addDays(oggi, 1)}
            anticipo={anticipo}
            codici={codiciPerSera(addDays(oggi, 1))}
            tipi={tipi}
            espo={espo}
            td={td}
          />

          <h2 className="rif-sub">{td("Prossime sere", "Prossime sere")}</h2>
          <ul className="prossimi">
            {Array.from({ length: SERE_AVANTI }, (_, i) => addDays(oggi, i + 2)).map(
              (sera) => {
                const codici = codiciPerSera(sera);
                return (
                  <li key={localISO(sera)} className="prossimo">
                    <span className="prossimo-data">{etichettaData(sera)}</span>
                    <span className="prossimo-tipi">
                      {codici.length === 0 ? (
                        <span className="muted">—</span>
                      ) : (
                        codici.map((c) => (
                          <BadgeTipo key={c} codice={c} tipo={tipi[c]} small />
                        ))
                      )}
                    </span>
                  </li>
                );
              },
            )}
          </ul>

          <p className="rif-nota">
            {anticipo === 1
              ? td(
                  "In città si espone la sera prima del giorno di ritiro.",
                  "In città si espone la sera prima del giorno di ritiro.",
                )
              : td(
                  "In centro si espone la sera stessa del ritiro (18.30–20.30).",
                  "In centro si espone la sera stessa del ritiro (18.30–20.30).",
                )}
          </p>
        </>
      )}
    </div>
  );
}

function CardSera({
  titolo,
  sera,
  anticipo,
  codici,
  tipi,
  espo,
  evidenza,
  td,
}: {
  titolo: string;
  sera: Date;
  anticipo: number;
  codici: string[];
  tipi: Record<string, TipoRifiuto>;
  espo: Esposizione | null;
  evidenza?: boolean;
  td: (chiave: string, itFallback: string) => string;
}) {
  const haVetro = codici.includes("vetro_lattine");
  const ritiro = addDays(sera, anticipo);
  return (
    <section className={"giorno-card" + (evidenza ? " evidenza" : "")}>
      <div className="giorno-titolo">{titolo}</div>
      {codici.length === 0 ? (
        <div className="niente">{td("Niente da esporre", "Niente da esporre")}</div>
      ) : (
        <>
          <div className="badge-row">
            {codici.map((c) => (
              <BadgeTipo key={c} codice={c} tipo={tipi[c]} />
            ))}
          </div>
          {espo && (
            <p className="orario">
              {espo.testo_generale}
              {haVetro && <> · {espo.testo_vetro}</>}
            </p>
          )}
          {anticipo > 0 && (
            <p className="ritiro">{td("Ritiro", "Ritiro")}: {etichettaData(ritiro)}</p>
          )}
        </>
      )}
    </section>
  );
}

function BadgeTipo({
  codice,
  tipo,
  small,
}: {
  codice: string;
  tipo?: TipoRifiuto;
  small?: boolean;
}) {
  const nome = tipo?.nome ?? codice;
  const colore = tipo?.colore ?? "#888";
  return (
    <span
      className={"tipo-badge" + (small ? " small" : "")}
      style={{ ["--c" as string]: colore }}
    >
      <span className="tipo-ic" aria-hidden>
        {ICONA_TIPO[codice] ?? "♻️"}
      </span>
      {nome}
    </span>
  );
}
