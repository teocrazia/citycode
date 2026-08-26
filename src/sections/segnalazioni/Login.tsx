import { LoginPanel } from "@/shared/auth/LoginPanel";
import { useD } from "@/shared/i18n/lingua";

export function Login() {
  const td = useD();
  return (
    <LoginPanel
      titolo={td("Accedi per segnalare", "Accedi per segnalare")}
      sottotitolo={td("Le segnalazioni sono riservate agli utenti registrati.", "Le segnalazioni sono riservate agli utenti registrati.")}
      dest="segnalazioni"
    />
  );
}
