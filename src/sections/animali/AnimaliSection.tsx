import { useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { isSupabaseConfigured } from "@/shared/supabase/client";
import { useAuth } from "@/shared/auth/useAuth";
import { useD } from "@/shared/i18n/lingua";
import { Login } from "./Login";
import { NuovoAnnuncio } from "./NuovoAnnuncio";
import { Bacheca } from "./Bacheca";
import { MieiAnnunci } from "./MieiAnnunci";
import { Account } from "./Account";
import { NumeriAnimali } from "./NumeriAnimali";

type Vista = "bacheca" | "pubblica" | "inviato" | "mie" | "account";

export function AnimaliSection() {
  const td = useD();
  const { user, loading } = useAuth();
  const [vista, setVista] = useState<Vista>("bacheca");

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
      <nav className="rif-subnav" aria-label={td("Animali", "Animali")}>
        <button
          className={"rif-tab" + (vista === "bacheca" ? " is-active" : "")}
          onClick={() => setVista("bacheca")}
        >
          <span aria-hidden>📋</span> {td("Bacheca", "Bacheca")}
        </button>
        <button
          className={"rif-tab" + (vista === "pubblica" || vista === "inviato" ? " is-active" : "")}
          onClick={() => setVista("pubblica")}
        >
          <span aria-hidden>➕</span> {td("Pubblica", "Pubblica")}
        </button>
        {user && (
          <button
            className={"rif-tab" + (vista === "mie" ? " is-active" : "")}
            onClick={() => setVista("mie")}
            style={{ marginLeft: "auto" }}
          >
            <span aria-hidden>📨</span> {td("I miei", "I miei")}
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
          <NumeriAnimali />
          <Bacheca />
          <p className="rif-nota" style={{ marginTop: 12 }}>
            {td("Fonte: segnalazioni dei cittadini, moderate prima della pubblicazione.", "Fonte: segnalazioni dei cittadini, moderate prima della pubblicazione.")}
          </p>
        </>
      )}

      {vista === "mie" && (user ? <MieiAnnunci user={user} /> : <Login />)}

      {vista === "account" && (user ? <Account user={user} /> : <Login />)}

      {(vista === "pubblica" || vista === "inviato") &&
        (!user ? (
          <Login />
        ) : vista === "inviato" ? (
          <div className="page page-center">
            <div className="coming-soon">
              <div className="coming-soon-icon" aria-hidden>✅</div>
              <h1>{td("Annuncio inviato", "Annuncio inviato")}</h1>
              <p>{td("Grazie! Verrà pubblicato dopo la verifica.", "Grazie! Verrà pubblicato dopo la verifica.")}</p>
              <button className="btn-secondario" onClick={() => setVista("bacheca")}>
                {td("Vai alla bacheca", "Vai alla bacheca")}
              </button>
            </div>
          </div>
        ) : (
          <NuovoAnnuncio user={user} onInviato={() => setVista("inviato")} />
        ))}
    </div>
  );
}
