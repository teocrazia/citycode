import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { isSupabaseConfigured } from "@/shared/supabase/client";
import { useAuth } from "@/shared/auth/useAuth";
import { useD } from "@/shared/i18n/lingua";
import { Login } from "./Login";
import { NuovaSegnalazione } from "./NuovaSegnalazione";
import { Bacheca } from "./Bacheca";
import { MieSegnalazioni } from "./MieSegnalazioni";
import { Account } from "./Account";
import { NotificheOptIn } from "./NotificheOptIn";

type Vista = "bacheca" | "invia" | "inviata" | "mie" | "account";

export function SegnalazioniSection() {
  const td = useD();
  const { user, loading } = useAuth();
  // La scheda si può aprire da un link: «/segnalazioni?vista=mie» arriva da Account e dalla posta.
  const [param] = useSearchParams();
  const richiesta = param.get("vista");
  const [vista, setVista] = useState<Vista>(
    richiesta === "mie" || richiesta === "invia" || richiesta === "account" ? richiesta : "bacheca",
  );

  if (!isSupabaseConfigured) {
    return (
      <div className="page">
        <div className="card avviso">{td("Dati non collegati (manca Supabase).", "Dati non collegati (manca Supabase).")}</div>
      </div>
    );
  }

  if (loading) {
    return <SkeletonLista n={2} />;
  }

  return (
    <div className="rif-wrap">
      <nav className="rif-subnav" aria-label={td("Segnalazioni", "Segnalazioni")}>
        <button
          className={"rif-tab" + (vista === "bacheca" ? " is-active" : "")}
          onClick={() => setVista("bacheca")}
        >
          <span aria-hidden>📋</span> {td("Bacheca", "Bacheca")}
        </button>
        <button
          className={"rif-tab" + (vista === "invia" || vista === "inviata" ? " is-active" : "")}
          onClick={() => setVista("invia")}
        >
          <span aria-hidden>➕</span> {td("Segnala", "Segnala")}
        </button>
        {user && (
          <button
            className={"rif-tab" + (vista === "mie" ? " is-active" : "")}
            onClick={() => setVista("mie")}
            style={{ marginLeft: "auto" }}
          >
            <span aria-hidden>📨</span> {td("Le mie", "Le mie")}
          </button>
        )}
        {user && (
          <button
            className={"rif-tab" + (vista === "account" ? " is-active" : "")}
            onClick={() => setVista("account")}
          >
            <span aria-hidden>👤</span> {td("Account", "Account")}
          </button>
        )}
      </nav>

      {vista === "bacheca" && (
        <>
          <Bacheca />
          <p className="rif-nota" style={{ marginTop: 12 }}>
            {td("Fonte: segnalazioni dei cittadini, moderate prima della pubblicazione.", "Fonte: segnalazioni dei cittadini, moderate prima della pubblicazione.")}
          </p>
        </>
      )}

      {vista === "mie" && (user ? <MieSegnalazioni user={user} /> : <Login />)}

      {vista === "account" && (user ? <Account user={user} /> : <Login />)}

      {(vista === "invia" || vista === "inviata") &&
        (!user ? (
          <Login />
        ) : vista === "inviata" ? (
          <div className="page page-center">
            <div className="coming-soon">
              <div className="coming-soon-icon" aria-hidden>✅</div>
              <h1>{td("Segnalazione inviata", "Segnalazione inviata")}</h1>
              <p>{td("Grazie! Verrà pubblicata dopo la verifica.", "Grazie! Verrà pubblicata dopo la verifica.")}</p>
              <NotificheOptIn />
              <button className="btn-secondario" style={{ marginTop: 14 }} onClick={() => setVista("bacheca")}>
                {td("Vai alla bacheca", "Vai alla bacheca")}
              </button>
            </div>
          </div>
        ) : (
          <NuovaSegnalazione user={user} onInviata={() => setVista("inviata")} />
        ))}
    </div>
  );
}
