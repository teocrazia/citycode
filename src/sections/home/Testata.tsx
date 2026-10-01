import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "@/shared/auth/useAuth";
import { LINGUE, linguaInfo, useD, useLingua, type Lingua } from "@/shared/i18n/lingua";
import { useSonoAdmin } from "@/sections/admin/data";
import { getMeteo, meteoIcona, type MeteoOggi } from "@/sections/meteo/meteo";
import { Icona } from "@/app/icone";
import { conteggioNovita, getPosta, ultimaLettura } from "@/sections/posta/data";

/**
 * Testata della Home (proposta G1, settembre 2026): una fascia blu chiusa in basso dal colonnato
 * della piazza principale (sostituiscilo con il profilo della tua città), con la barra dei comandi in vetro che ci galleggia sopra.
 *
 * Il vetro sta SOLO qui e sulla barra di navigazione: sono i due livelli che stanno sopra il
 * contenuto. Sulle schede non va, altrimenti si perde la gerarchia (linee guida Apple, Materials).
 * Sotto il colonnato comincia la pagina, con il saluto, la data e il tempo di adesso.
 */

function saluto(ora: number): string {
  if (ora < 13) return "Buongiorno";
  if (ora < 18) return "Buon pomeriggio";
  return "Buonasera";
}

/** Barra in vetro: lingua, amministratore (se lo sei) e account. */
/** Pallino con il numero di novità sulla posta: risposte e cambi di stato dall'ultima apertura. */
function Posta() {
  const td = useD();
  const { user } = useAuth();
  const [novita, setNovita] = useState(0);
  useEffect(() => {
    if (!user) { setNovita(0); return; }
    let vivo = true;
    getPosta()
      .then((v) => { if (vivo) setNovita(conteggioNovita(v, ultimaLettura())); })
      .catch(() => { /* la posta si apre lo stesso */ });
    return () => { vivo = false; };
  }, [user]);
  if (!user) return null;
  return (
    <Link
      to="/posta"
      className="ht-tondo ht-posta"
      aria-label={novita ? td(`La mia posta, ${novita} novità`, `La mia posta, ${novita} novità`) : td("La mia posta", "La mia posta")}
      viewTransition
    >
      <Icona nome="posta" size={19} />
      {novita > 0 && <span className="ht-pallino" aria-hidden>{novita > 9 ? "9+" : novita}</span>}
    </Link>
  );
}

function Comandi() {
  const { user, loading } = useAuth();
  const admin = useSonoAdmin();
  const { lingua, setLingua } = useLingua();
  const td = useD();
  return (
    <div className="ht-barra">
      <span className="ht-marchio">
        <img src={`${import.meta.env.BASE_URL}pwa-512x512.png`} alt="" width={24} height={24} />
        Esempiopoli.city
      </span>
      <select
        className="ht-tondo ht-lingua"
        value={lingua}
        onChange={(e) => setLingua(e.target.value as Lingua)}
        aria-label="Lingua / Language"
      >
        {LINGUE.map((l) => (
          <option key={l.code} value={l.code} title={l.nome}>
            {l.bandiera} {l.code.toUpperCase()}
          </option>
        ))}
      </select>
      <Posta />
      {admin && (
        <Link to="/admin" className="ht-tondo" aria-label="Pannello amministratore" viewTransition>
          <span aria-hidden>🛠️</span>
        </Link>
      )}
      {!loading && (
        <Link
          to="/account"
          className={"ht-tondo" + (user ? "" : " ht-accedi")}
          aria-label={user ? td("Account e impostazioni", "Account e impostazioni") : td("Accedi", "Accedi")}
          viewTransition
        >
          <span aria-hidden>{user ? "⚙️" : "👤"}</span>
          {!user && <span className="ht-accedi-txt">{td("Accedi", "Accedi")}</span>}
        </Link>
      )}
    </div>
  );
}

export function Testata() {
  const td = useD();
  const { lingua } = useLingua();
  const [meteo, setMeteo] = useState<MeteoOggi | null>(null);

  useEffect(() => {
    let vivo = true;
    getMeteo().then((m) => { if (vivo) setMeteo(m); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const adesso = new Date();
  const ora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(adesso));
  const giorno = new Intl.DateTimeFormat(linguaInfo(lingua).rtl ? "it-IT" : lingua === "en" ? "en-GB" : "it-IT", {
    timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long",
  }).format(adesso);
  const ic = meteo ? meteoIcona(meteo.code) : null;

  return (
    <header className="ht">
      <div className="ht-cielo" aria-hidden />
      <div className="ht-portici" aria-hidden />
      <Comandi />
      <h1 className="ht-saluto">{td(saluto(ora), saluto(ora))}</h1>
      <p className="ht-sotto">
        <span className="ht-giorno">{giorno.charAt(0).toUpperCase() + giorno.slice(1)}</span>
        {meteo && ic && <> · {meteo.tempNow}° {ic.testo.toLowerCase()}</>}
      </p>
    </header>
  );
}
