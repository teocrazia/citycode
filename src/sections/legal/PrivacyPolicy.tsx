/** Informativa Privacy dell'app. */
export function PrivacyPolicy() {
  return (
    <div className="page legal">
      <h1>Informativa sulla Privacy</h1>
      <p className="legal-meta">Ultimo aggiornamento: 4 luglio 2026</p>

      <p>
        La presente informativa descrive come vengono trattati i dati personali degli
        utenti dell'applicazione <strong>Esempiopoli.city</strong> (di seguito "App"),
        ai sensi del Regolamento (UE) 2016/679 (GDPR) e del D.Lgs. 196/2003.
      </p>

      <h2>1. Titolare del trattamento</h2>
      <p>
        {/* ⬇️ PERSONALIZZA: dati del titolare del trattamento della TUA app */}
        Titolare è <strong>[NOME E COGNOME / ENTE]</strong>, [P.IVA se presente], [indirizzo],
        [città], Italia. Email: <strong>privacy@example.com</strong>.
      </p>

      <h2>2. Quali dati trattiamo</h2>
      <ul>
        <li>
          <strong>Preferenze salvate sul tuo dispositivo</strong> (via di casa, zona,
          tipo di utenza, calendario in cache): restano <em>solo</em> sul tuo dispositivo
          (memoria locale del browser) e non vengono inviate ai nostri server.
        </li>
        <li>
          <strong>Posizione (GPS)</strong>: usata solo sul dispositivo per suggerire la
          via più vicina; non viene memorizzata sui nostri server.
        </li>
        <li>
          <strong>Email</strong>: se accedi con Google per inviare segnalazioni o
          proporre eventi, riceviamo l'indirizzo email associato al tuo account Google,
          usato solo per identificarti.
        </li>
        <li>
          <strong>Segnalazioni</strong>: categoria, descrizione, eventuale foto,
          posizione geografica, data/ora e identificativo dell'utente che le invia.
        </li>
        <li>
          <strong>Dati tecnici</strong>: indirizzo IP e log generati automaticamente dai
          fornitori di hosting e dai servizi di mappa/font per il funzionamento e la
          sicurezza.
        </li>
      </ul>

      <h2>3. Finalità e basi giuridiche</h2>
      <ul>
        <li>Erogare il servizio di consultazione del calendario rifiuti — base: esecuzione del servizio e legittimo interesse (art. 6.1.b/f).</li>
        <li>Gestire la registrazione e l'invio/pubblicazione di segnalazioni — base: esecuzione del servizio richiesto dall'utente (art. 6.1.b).</li>
        <li>Garantire sicurezza, prevenzione abusi e corretto funzionamento — base: legittimo interesse (art. 6.1.f).</li>
        <li>Adempiere a obblighi di legge, ove applicabili — base: obbligo legale (art. 6.1.c).</li>
      </ul>

      <h2>4. Foto nelle segnalazioni</h2>
      <p>
        Caricando una foto, ti impegni a non includere dati personali di terzi non
        necessari (volti, targhe, documenti). Le foto delle segnalazioni pubblicate sono
        visibili pubblicamente. Le segnalazioni sono sottoposte a verifica prima della
        pubblicazione.
      </p>

      <h2>5. Destinatari e responsabili del trattamento</h2>
      <ul>
        <li><strong>Supabase</strong> — database, autenticazione e archiviazione foto (server in UE).</li>
        <li><strong>Aruba S.p.A.</strong> — hosting del sito (Italia/UE).</li>
        <li><strong>OpenStreetMap / CARTO</strong> — fornitura delle mappe (ricezione dell'IP per caricare le tile).</li>
        <li><strong>GoatCounter</strong> — statistiche aggregate di utilizzo, senza cookie né identificatori persistenti (vedi Cookie Policy).</li>
        <li><strong>Telegram</strong> — utilizzato dal gestore per la moderazione interna delle segnalazioni.</li>
      </ul>
      <p>
        I caratteri tipografici sono ospitati direttamente dall'App (self-hosted): non
        vengono effettuate richieste a Google Fonts né condiviso l'IP con Google.
      </p>

      <h2>6. Conservazione</h2>
      <p>
        Account e segnalazioni sono conservati finché l'account è attivo o fino a richiesta
        di cancellazione. I log tecnici sono conservati per il periodo necessario alla
        sicurezza, secondo le policy dei fornitori.
      </p>

      <h2>7. Trasferimenti extra-UE</h2>
      <p>
        Database, autenticazione, archiviazione foto e hosting sono in UE. Lo strumento
        di moderazione interna (Telegram) può comportare il trattamento di dati al di
        fuori dell'UE; in tal caso il trasferimento avviene con garanzie adeguate ai sensi
        degli artt. 44 e ss. del GDPR.
      </p>

      <h2>8. I tuoi diritti</h2>
      <p>
        Hai diritto di accesso, rettifica, cancellazione, limitazione, opposizione e
        portabilità dei dati (artt. 15-22 GDPR). Puoi esercitarli scrivendo a
        <strong> privacy@example.com</strong>. Hai inoltre diritto di proporre reclamo
        al Garante per la protezione dei dati personali (www.garanteprivacy.it).
      </p>

      <h2>9. Minori</h2>
      <p>
        Il servizio non è destinato a minori di 14 anni. Non raccogliamo
        consapevolmente dati di minori senza il consenso di chi esercita la responsabilità
        genitoriale.
      </p>

      <h2>10. Modifiche</h2>
      <p>
        Questa informativa può essere aggiornata: le modifiche saranno pubblicate in questa
        pagina con la nuova data di aggiornamento.
      </p>
    </div>
  );
}
