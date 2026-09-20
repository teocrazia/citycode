import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getMieiEventi, type MioEvento, type StatoProposta } from "./data";
import { FotoUtente } from "@/shared/img/fotoAttesa";

const STATO: Record<StatoProposta, { label: string; icon: string; colore: string }> = {
  in_attesa: { label: "In verifica", icon: "⏳", colore: "#9a6700" },
  pubblicato: { label: "Pubblicato", icon: "✅", colore: "#1a7f37" },
  rifiutato: { label: "Non approvato", icon: "✖️", colore: "#b3261e" },
  limbo: { label: "In verifica", icon: "⏳", colore: "#9a6700" },
};

function quando(iso: string | null): string {
  if (!iso) return "data da definire";
  const d = new Date(iso);
  const data = d.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
  const ora = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  return ora === "00:00" ? data : `${data} · ${ora}`;
}

/** Gli eventi proposti dall'utente con lo stato di moderazione (mostrato nell'area Account). */
export function MieiEventiProposti({ user }: { user: User }) {
  const [items, setItems] = useState<MioEvento[] | null>(null);

  useEffect(() => {
    let vivo = true;
    getMieiEventi(user.id)
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setItems([]));
    return () => { vivo = false; };
  }, [user.id]);

  // Niente da mostrare a chi non ha mai proposto un evento: sezione nascosta.
  if (!items || items.length === 0) return null;

  return (
    <>
      <h2 className="rif-sub">I miei eventi proposti</h2>
      {items.map((e) => {
        const st = STATO[e.stato] ?? STATO.in_attesa;
        return (
          <article key={e.id} className="card segn-card">
            {e.image_url && <img className="segn-foto" src={e.image_url} alt={`Locandina: ${e.titolo}`} loading="lazy" />}
            {!e.image_url && e.image_attesa && (
              <FotoUtente className="segn-foto" bucket="eventi" path={e.image_attesa} inAttesa alt={`Locandina: ${e.titolo}`} />
            )}
            <div className="segn-head">
              <span className="segn-cat">🎉 {e.titolo}</span>
            </div>
            <span className="segn-badge" style={{ color: st.colore, borderColor: st.colore }}>
              {st.icon} {st.label}
            </span>
            <p className="segn-desc">
              🗓️ {quando(e.inizio)}{e.luogo ? ` — ${e.luogo}` : ""}
            </p>
          </article>
        );
      })}
    </>
  );
}
