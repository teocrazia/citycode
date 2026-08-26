// DATI D'ESEMPIO — sostituisci con i numeri/enti della tua città.
// I numeri NAZIONALI (112, 116117, 1522) sono veri e uguali per tutta Italia: puoi tenerli.
import { useD } from "@/shared/i18n/lingua";

export interface Numero {
  label: string;
  num: string;
}

const EMERGENZE: Numero[] = [
  { label: "Numero unico emergenze (NUE)", num: "112" },
  { label: "Continuità assistenziale (ex guardia medica)", num: "116117" },
  { label: "Antiviolenza e stalking — gratuito, attivo 24h", num: "1522" },
];

const COMUNE: Numero[] = [
  { label: "Centralino Comune", num: "0000 000000" },
  { label: "Polizia Locale", num: "0000 000001" },
  { label: "Sportelli al cittadino", num: "0000 000002" },
  { label: "Rifiuti — gestore locale (n. verde)", num: "800 000000" },
];

const OSPEDALE_TAXI: Numero[] = [
  { label: "Centralino Ospedale di Esempiopoli", num: "0000 000003" },
  { label: "Taxi — posteggio stazione FS", num: "0000 000004" },
];

/** Indice per la ricerca globale in Home. */
export const NUMERI_RICERCA: Numero[] = [...EMERGENZE, ...COMUNE, ...OSPEDALE_TAXI];

function Righe({ items }: { items: Numero[] }) {
  const td = useD();
  return (
    <>
      {items.map((n) => (
        <a key={n.label} className="num-row" href={`tel:${n.num.replace(/\s/g, "")}`}>
          <span className="num-label">{td(n.label, n.label)}</span>
          <span className="num-tel">📞 {n.num}</span>
        </a>
      ))}
    </>
  );
}

export function NumeriUtili() {
  const td = useD();
  return (
    <section className="home-block">
      <h2 className="home-block-title">{td("Numeri utili", "Numeri utili")}</h2>
      <div className="card num-card">
        <p className="num-group">{td("Emergenze", "Emergenze")}</p>
        <Righe items={EMERGENZE} />
        <p className="num-group">{td("Comune di Esempiopoli", "Comune di Esempiopoli")}</p>
        <Righe items={COMUNE} />
        <p className="num-group">{td("Ospedale e taxi", "Ospedale e taxi")}</p>
        <Righe items={OSPEDALE_TAXI} />
        <p className="num-group">{td("Segnala al Comune", "Segnala al Comune")}</p>
        <a
          className="num-link"
          href="https://segnalazioni.example.com/"
          target="_blank"
          rel="noreferrer"
        >
          🔗 {td("Portale segnalazioni del Comune", "Portale segnalazioni del Comune")}
        </a>
        <a
          className="num-link"
          href="https://www.example.com/servizi-online/segnalazioni"
          target="_blank"
          rel="noreferrer"
        >
          🔗 {td("Segnalazioni — servizi online", "Segnalazioni — servizi online")}
        </a>
        <p className="rif-nota" style={{ marginTop: 12 }}>
          {td("Fonte: numeri ufficiali (Comune di Esempiopoli, enti sanitari e di emergenza).", "Fonte: numeri ufficiali (Comune di Esempiopoli, enti sanitari e di emergenza).")}
        </p>
      </div>
    </section>
  );
}
