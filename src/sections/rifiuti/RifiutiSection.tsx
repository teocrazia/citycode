import { useState } from "react";
import { isSupabaseConfigured } from "@/shared/supabase/client";
import { useD } from "@/shared/i18n/lingua";
import { useCasa } from "./useCasa";
import { Onboarding } from "./Onboarding";
import { Oggi } from "./Oggi";
import { Mappa } from "./Mappa";
import { Servizi } from "./Servizi";
import { Impostazioni } from "./Impostazioni";
import { DoveLoButto } from "./DoveLoButto";

type Vista = "oggi" | "butto" | "mappaservizi" | "impostazioni";

/**
 * Sezione Rifiuti (M2). Se non c'è una "casa" salvata → onboarding;
 * altrimenti sotto-navigazione tra Oggi / Mappa / Servizi / Impostazioni.
 */
export function RifiutiSection() {
  const td = useD();
  const { casa, setCasa, utenza, setUtenza } = useCasa();
  const [vista, setVista] = useState<Vista>("oggi");
  const [cambiando, setCambiando] = useState(false);

  const TABS: { id: Vista; label: string; icon: string }[] = [
    { id: "oggi", label: td("Oggi", "Oggi"), icon: "📅" },
    { id: "butto", label: td("Butto?", "Butto?"), icon: "🔎" },
    { id: "mappaservizi", label: td("Mappa e servizi", "Mappa e servizi"), icon: "🗺️" },
  ];

  if (!isSupabaseConfigured) {
    return (
      <div className="page">
        <div className="card avviso">
          {td(
            "Dati non collegati: manca la configurazione Supabase (.env.local).",
            "Dati non collegati: manca la configurazione Supabase (.env.local).",
          )}
        </div>
      </div>
    );
  }

  if (!casa || cambiando) {
    return (
      <Onboarding
        onSalva={(c) => {
          setCasa(c);
          setCambiando(false);
          setVista("oggi");
        }}
      />
    );
  }

  return (
    <div className="rif-wrap">
      <nav className="rif-subnav" aria-label={td("Sezione rifiuti", "Sezione rifiuti")}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={"rif-tab" + (t.id === vista ? " is-active" : "")}
            onClick={() => setVista(t.id)}
          >
            <span aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
        <button
          className={"rif-tab rif-tab-gear" + (vista === "impostazioni" ? " is-active" : "")}
          onClick={() => setVista("impostazioni")}
          aria-label={td("Impostazioni", "Impostazioni")}
          title={td("Impostazioni", "Impostazioni")}
        >
          <span aria-hidden>⚙️</span>
        </button>
      </nav>

      {vista === "oggi" && (
        <>
          <Oggi
            casa={casa}
            utenza={utenza}
            onUtenza={setUtenza}
            onCambiaCasa={() => setVista("impostazioni")}
          />
          <p className="rif-nota" style={{ marginTop: 12 }}>
            {td("Fonte: calendario ufficiale di raccolta del gestore rifiuti locale.", "Fonte: calendario ufficiale di raccolta del gestore rifiuti locale.")}
          </p>
        </>
      )}
      {vista === "butto" && <DoveLoButto />}
      {vista === "mappaservizi" && (
        <>
          <Mappa
            casa={casa}
            onSetCasa={(c) => {
              setCasa(c);
              setVista("oggi");
            }}
          />
          <Servizi />
        </>
      )}
      {vista === "impostazioni" && (
        <Impostazioni
          casa={casa}
          utenza={utenza}
          onUtenza={setUtenza}
          onCambiaVia={() => setCambiando(true)}
        />
      )}
    </div>
  );
}
