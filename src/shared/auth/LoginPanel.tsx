import { useState } from "react";
import { Link } from "react-router-dom";
import { useD } from "@/shared/i18n/lingua";
import { loginGoogle } from "./useAuth";

interface Props {
  /** Titolo del pannello (es. "Accedi per segnalare"). */
  titolo?: string;
  /** Sottotitolo opzionale. */
  sottotitolo?: string;
  /** Sezione su cui tornare dopo il login (default: segnalazioni). */
  dest?: string;
}

/** Pannello di login riutilizzabile: accesso con Google. */
export function LoginPanel({ titolo, sottotitolo, dest }: Props) {
  const td = useD();
  const [msg, setMsg] = useState<string | null>(null);

  async function google() {
    const err = await loginGoogle(dest);
    if (err) setMsg(err);
  }

  return (
    <div className="page">
      <h1 className="onb-title">{titolo ?? td("Accedi", "Accedi")}</h1>
      {sottotitolo && <p className="onb-sub">{sottotitolo}</p>}

      <button className="btn-google" onClick={google}>
        <span className="g-logo" aria-hidden>G</span> {td("Continua con Google", "Continua con Google")}
      </button>

      {msg && <p className="onb-error">{msg}</p>}
      <p className="legal-consenso">
        {td("Procedendo accetti la", "Procedendo accetti la")} <Link to="/privacy">Privacy Policy</Link>{" "}
        {td("e la", "e la")} <Link to="/cookie">Cookie Policy</Link>.
      </p>
    </div>
  );
}
