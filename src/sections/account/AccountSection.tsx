import { useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { Link } from "react-router-dom";
import { isSupabaseConfigured, supabase } from "@/shared/supabase/client";
import { useAuth, logout } from "@/shared/auth/useAuth";
import { LoginPanel } from "@/shared/auth/LoginPanel";
import { MieiEventiProposti } from "@/sections/eventi/MieiEventiProposti";
import { useSonoAdmin } from "@/sections/admin/data";

/**
 * Cancellazione account in-app (requisito store): chiama la EF account-delete con il token
 * di sessione; la EF rimuove foto e account (le tabelle si puliscono via FK), poi logout locale.
 */
function EliminaAccount() {
  const [fase, setFase] = useState<"idle" | "conferma" | "invio" | "errore">("idle");

  async function elimina() {
    setFase("invio");
    try {
      const { data: sess } = await supabase!.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error("no session");
      const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/account-delete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error ?? "errore");
      await logout(); // l'account non esiste più: chiudi la sessione locale
      alert("Il tuo account e i tuoi dati sono stati eliminati.");
    } catch {
      setFase("errore");
    }
  }

  if (fase === "conferma" || fase === "invio" || fase === "errore") {
    return (
      <div className="segn-risposta" style={{ margin: 0, borderLeftColor: "#b3261e" }}>
        <span className="segn-risposta-tit" style={{ color: "#b3261e" }}>⚠️ Azione definitiva</span>
        <p>
          Verranno eliminati per sempre il tuo accesso, le tue segnalazioni e annunci con le
          relative foto, i tuoi suggerimenti, le proposte e i comunicati non ancora pubblicati, le
          preferenze e le iscrizioni alle notifiche. Eventi, luoghi e comunicati già pubblicati
          restano visibili, ma senza il tuo nome, i tuoi recapiti e il collegamento a te.
        </p>
        {fase === "errore" && <p style={{ color: "#b3261e" }}>Non ci sono riuscito, riprova tra poco.</p>}
        <div className="servizio-azioni" style={{ marginTop: 10 }}>
          <button
            className="btn-secondario"
            style={{ borderColor: "#b3261e", color: "#b3261e" }}
            disabled={fase === "invio"}
            onClick={() => void elimina()}
          >
            {fase === "invio" ? "Elimino…" : "Sì, elimina tutto"}
          </button>
          <button className="btn-secondario" disabled={fase === "invio"} onClick={() => setFase("idle")}>
            Annulla
          </button>
        </div>
      </div>
    );
  }

  return (
    <button className="btn-secondario" style={{ color: "#b3261e" }} onClick={() => setFase("conferma")}>
      🗑️ Elimina il mio account
    </button>
  );
}

/**
 * Account & Impostazioni dell'app (accessibile dall'icona ⚙️ in Home).
 * Sloggato → pannello di login. Loggato → profilo, uscita e gestione dati.
 */
export function AccountSection() {
  const { user, loading } = useAuth();
  const admin = useSonoAdmin();

  if (!isSupabaseConfigured) {
    return (
      <div className="page">
        <div className="card avviso">Accesso non disponibile (manca Supabase).</div>
      </div>
    );
  }

  if (loading) {
    return <SkeletonLista n={2} />;
  }

  if (!user) {
    return (
      <LoginPanel
        titolo="Accedi a Esempiopoli.city"
        sottotitolo="Accedi per inviare segnalazioni, proporre eventi e gestire le tue notifiche."
        dest="account"
      />
    );
  }

  return (
    <div className="page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Account</h1>

      <section className="card servizio">
        <p className="servizio-ind">
          Sei connesso come <strong>{user.email}</strong>
        </p>
        <button className="btn-secondario" onClick={() => void logout()}>Esci</button>
      </section>

      {admin && (
        <section className="card servizio">
          <p className="servizio-ind">Sei <strong>amministratore</strong>: moderazione, ricerca e account dall'app.</p>
          <Link className="btn-primario" to="/admin">🛠️ Pannello admin</Link>
        </section>
      )}

      <h2 className="rif-sub">Le tue cose</h2>
      <section className="card servizio">
        <div className="servizio-azioni">
          <Link className="btn-secondario" to="/posta">📬 La mia posta</Link>
          <Link className="btn-secondario" to="/segnalazioni?vista=mie">📨 Le mie segnalazioni</Link>
          <Link className="btn-secondario" to="/rifiuti">🔔 Promemoria rifiuti</Link>
          <Link className="btn-secondario" to="/traffico">🚦 Avvisi traffico</Link>
          <Link className="btn-secondario" to="/feedback">💬 Segnala o suggerisci</Link>
        </div>
      </section>

      <MieiEventiProposti user={user} />

      <h2 className="rif-sub">Privacy e dati</h2>
      <section className="card servizio">
        <p className="servizio-ind">
          Puoi eliminare le tue segnalazioni e le relative foto dalla sezione{" "}
          <Link to="/segnalazioni">Segnalazioni → Account</Link>, oppure eliminare
          qui l'intero account con tutti i tuoi dati.
        </p>
        <EliminaAccount />
        <p className="servizio-note" style={{ marginTop: 12 }}>
          In alternativa puoi chiedere la cancellazione scrivendo a privacy@example.com.
        </p>
        <p className="home-footer-links">
          <Link to="/privacy">Privacy</Link> · <Link to="/cookie">Cookie</Link> · <Link to="/regolamento">Regolamento</Link>
        </p>
      </section>
    </div>
  );
}
