import { useEffect, useState } from "react";
import { getMeteo, meteoIcona, type MeteoOggi } from "@/sections/meteo/meteo";
import { getAria, ariaQualita, type Aria } from "@/sections/mappa/layers";

/** Riga in alto nella home: meteo + qualità dell'aria della città, compatti. */
export function MeteoAriaHome() {
  const [m, setM] = useState<MeteoOggi | null>(null);
  const [a, setA] = useState<Aria | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([getMeteo(), getAria()]).then(([dm, da]) => {
      if (!vivo) return;
      setM(dm); setA(da); setPronto(true);
    });
    return () => { vivo = false; };
  }, []);

  if (!pronto) return null;

  const ic = m ? meteoIcona(m.code) : null;
  const q = a ? ariaQualita(a.pm10) : null;

  return (
    <div className="ma-row">
      <div className="ma-card">
        {m && ic ? (
          <>
            <span className="ma-icona" aria-hidden>{ic.icona}</span>
            <span className="ma-main">{m.tempNow}°</span>
            <span className="ma-sub">
              <span className="ma-testo">{ic.testo}</span>
              <span className="ma-minmax">min {m.tMin}° · max {m.tMax}°</span>
            </span>
          </>
        ) : (
          <span className="ma-na">Meteo non disponibile</span>
        )}
      </div>

      <div className="ma-card">
        {a && q ? (
          <>
            <span className="ma-icona" aria-hidden>🌫️</span>
            <span className="ma-main" style={{ color: q.colore }}>{a.pm10}</span>
            <span className="ma-sub">
              <span className="ma-testo">Aria · {q.testo}</span>
              <span className="ma-minmax">PM10 µg/m³</span>
            </span>
          </>
        ) : (
          <span className="ma-na">Aria non disponibile</span>
        )}
      </div>
    </div>
  );
}
