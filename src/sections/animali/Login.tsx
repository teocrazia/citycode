import { LoginPanel } from "@/shared/auth/LoginPanel";
import { useD } from "@/shared/i18n/lingua";

export function Login() {
  const td = useD();
  return (
    <LoginPanel
      titolo={td("Accedi per pubblicare", "Accedi per pubblicare")}
      sottotitolo={td("Gli annunci sono riservati agli utenti registrati.", "Gli annunci sono riservati agli utenti registrati.")}
      dest="animali"
    />
  );
}
