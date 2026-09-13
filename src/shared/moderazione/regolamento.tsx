/**
 * Regolamento di Esempiopoli.city — codice di comportamento per chi invia contenuti.
 *
 * PERSONALIZZA: il testo è un punto di partenza, non un parere legale. Adattalo alla tua città
 * (nome dell'app, chi modera, riferimenti alla privacy) e fallo rileggere prima di pubblicarlo.
 *
 * ⚠️ Se cambi le REGOLE (non un refuso), alza anche regolamento_versione() nel database
 * (migration 0076): così a tutti viene chiesto di riaccettarlo al prossimo invio.
 */

export const REGOLAMENTO_AGGIORNATO = "13 settembre 2026";

/** Sintesi mostrata accanto alla casella di accettazione, dentro ogni form. */
export const PUNTI_CHIAVE = [
  "Niente insulti, bestemmie, volgarità o linguaggio d'odio.",
  "Niente attacchi a persone, né dati personali altrui: nomi in accuse, targhe, volti riconoscibili.",
  "Niente segnalazioni inventate, spam o pubblicità.",
  "L'app non è il posto per polemiche con persone, pagine o testate.",
  "Chi viola il regolamento può essere sospeso: non potrà più inviare nulla.",
];

export function RegolamentoTesto() {
  return (
    <div className="regolamento-testo">
      <h2>1. A cosa serve</h2>
      <p>
        Esempiopoli.city è un servizio per chi vive la città: segnalazioni di problemi, annunci di animali,
        eventi, luoghi e comunicati di enti e associazioni. Tutto quello che invii è pensato per essere
        utile agli altri cittadini.
      </p>

      <h2>2. Cosa non è ammesso</h2>
      <ul>
        <li><strong>Insulti, bestemmie e volgarità</strong>, rivolti a chiunque: cittadini, amministratori, forze dell'ordine, redazione.</li>
        <li><strong>Contenuti discriminatori</strong> o che incitano all'odio o alla violenza, per origine, religione, genere, orientamento, disabilità o qualsiasi altra ragione.</li>
        <li><strong>Attacchi personali</strong> e contenuti usati per polemizzare con persone, pagine o testate.</li>
        <li><strong>Dati personali di altre persone</strong>: nomi e cognomi associati ad accuse, targhe, indirizzi privati, foto in cui qualcuno è riconoscibile.</li>
        <li><strong>Segnalazioni false o inventate</strong>, e contenuti che possono creare allarme ingiustificato.</li>
        <li><strong>Spam e pubblicità</strong> non pertinente, anche nascosta dentro una segnalazione o un evento.</li>
      </ul>
      <p>
        La critica è sempre legittima, anche quando è dura: al Comune, ai servizi, all'app stessa.
        Quello che conta è come la si esprime.
      </p>

      <h2>3. Come funziona la moderazione</h2>
      <p>
        Ogni contenuto viene verificato prima di essere pubblicato, anche con l'aiuto di controlli
        automatici. La decisione finale spetta all'amministratore del servizio, che può non pubblicare
        o rimuovere in qualsiasi momento un contenuto contrario a queste regole.
      </p>

      <h2>4. Sanzioni</h2>
      <ul>
        <li>Un contenuto che viola il regolamento <strong>non viene pubblicato</strong>, o viene rimosso.</li>
        <li>In caso di violazioni gravi o ripetute <strong>l'account viene sospeso</strong>: non potrà più inviare segnalazioni, annunci, proposte o comunicati.</li>
        <li>Nei casi più gravi possono essere rimossi <strong>tutti i contenuti</strong> pubblicati dall'account.</li>
        <li>Contenuti che costituiscono reato possono essere segnalati alle autorità competenti.</li>
      </ul>

      <h2>5. Responsabilità</h2>
      <p>
        Chi invia un contenuto ne è responsabile e dichiara che quanto scrive è vero e che ha il diritto
        di pubblicare le foto che allega.
      </p>

      <h2>6. Modifiche</h2>
      <p>
        Il regolamento può essere aggiornato. Quando cambiano le regole ti verrà chiesto di rileggerlo
        e accettarlo di nuovo al primo invio successivo.
      </p>

      <p className="onb-hint">Ultimo aggiornamento: {REGOLAMENTO_AGGIORNATO}.</p>
    </div>
  );
}
