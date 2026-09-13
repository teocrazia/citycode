import { RegolamentoTesto } from "@/shared/moderazione/regolamento";

/** Regolamento: codice di comportamento che si accetta prima del primo invio. */
export function Regolamento() {
  return (
    <div className="page legal">
      <h1>Regolamento di Esempiopoli.city</h1>
      <p>
        Queste regole valgono per tutto quello che invii tramite l'app: segnalazioni, annunci di animali,
        eventi e luoghi proposti, suggerimenti e comunicati stampa.
      </p>
      <RegolamentoTesto />
    </div>
  );
}
