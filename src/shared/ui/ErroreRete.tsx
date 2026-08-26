import { useD } from "@/shared/i18n/lingua";

/**
 * Banner di errore di caricamento con bottone "Riprova".
 * Da usare al posto dei catch silenziosi (che mostravano "nessun dato" anche
 * quando era la rete a fallire, senza dare modo di riprovare).
 */
export function ErroreRete({ onRiprova }: { onRiprova: () => void }) {
  const td = useD();
  return (
    <div className="card errore-rete" role="alert">
      <p className="errore-rete-testo">
        <span aria-hidden>📡</span> {td(
          "Non riesco a caricare i dati. Controlla la connessione e riprova.",
          "Non riesco a caricare i dati. Controlla la connessione e riprova.",
        )}
      </p>
      <button className="btn-secondario" onClick={onRiprova}>
        🔄 {td("Riprova", "Riprova")}
      </button>
    </div>
  );
}
