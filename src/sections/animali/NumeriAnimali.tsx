// DATI D'ESEMPIO — sostituisci con i numeri/enti della tua città.
// Numeri utili per gli animali. Verifica sempre i recapiti su fonti ufficiali (canile,
// Polizia Locale); per anagrafe canina / servizio veterinario meglio un link sempre aggiornato.
import { useD } from "@/shared/i18n/lingua";

export function NumeriAnimali() {
  const td = useD();
  return (
    <section className="card num-card num-animali">
      <p className="num-group">{td("Cane o gatto smarrito / randagio · adozioni", "Cane o gatto smarrito / randagio · adozioni")}</p>
      <a className="num-row" href="tel:0000000005">
        <span className="num-label">{td("Canile di Esempiopoli — Rifugio “Quattro Zampe”", "Canile di Esempiopoli — Rifugio “Quattro Zampe”")}</span>
        <span className="num-tel">📞 0000 000005</span>
      </a>
      <a className="num-link" href="mailto:canile@example.com">✉️ canile@example.com</a>

      <p className="num-group">{td("Animale ferito o in pericolo", "Animale ferito o in pericolo")}</p>
      <a className="num-row" href="tel:0000000001">
        <span className="num-label">{td("Polizia Locale di Esempiopoli", "Polizia Locale di Esempiopoli")}</span>
        <span className="num-tel">📞 0000 000001</span>
      </a>
      <a className="num-row" href="tel:112">
        <span className="num-label">{td("Emergenze (NUE)", "Emergenze (NUE)")}</span>
        <span className="num-tel">📞 112</span>
      </a>

      <p className="num-group">{td("Anagrafe canina e Servizio veterinario", "Anagrafe canina e Servizio veterinario")}</p>
      <a
        className="num-link"
        href="https://www.example.com/anagrafe-animali-daffezione"
        target="_blank"
        rel="noreferrer"
      >
        🔗 {td("Anagrafe animali d’affezione — ATS di zona", "Anagrafe animali d’affezione — ATS di zona")}
      </a>
    </section>
  );
}
