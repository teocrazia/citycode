import { Link } from "react-router-dom";

/** Informativa Privacy dell'app. */
export function PrivacyPolicy() {
  return (
    <div className="page legal">
      <h1>Informativa sulla Privacy</h1>
      <p className="legal-meta">Ultimo aggiornamento: 17 settembre 2026</p>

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
          <strong>Posizione (GPS)</strong>: usata sul dispositivo per suggerire la via più
          vicina; non viene memorizzata sui nostri server, salvo la posizione che scegli di
          allegare a una segnalazione o a un annuncio.
        </li>
        <li>
          <strong>Indirizzi e punti sulla mappa</strong>: quando scrivi un indirizzo per
          indicare il luogo di una segnalazione o di un annuncio, oppure tocchi un punto sulla
          mappa, l'indirizzo scritto o le coordinate del punto vengono inviati al servizio di
          ricerca di OpenStreetMap (Nominatim) per trovare la posizione o il nome della via.
        </li>
        <li>
          <strong>Dati dell'account</strong>: se accedi con Google per inviare contenuti
          (segnalazioni, annunci, proposte di eventi e luoghi, suggerimenti, comunicati
          stampa), riceviamo l'indirizzo email e il nome associati al tuo account Google,
          usati per identificarti e per la moderazione.
        </li>
        <li>
          <strong>Contenuti che invii</strong>: categoria, testi, eventuali foto (fino a 3) e video, posizione
          geografica, nome e contatti social che scegli di indicare, eventuale recapito,
          data/ora e identificativo dell'utente. Per i comunicati stampa: ente, titolo, testo,
          link e un recapito per la redazione, che non viene pubblicato.
        </li>
        <li>
          <strong>Accettazione del regolamento</strong>: la versione del regolamento che hai
          accettato e la data e ora dell'accettazione.
        </li>
        <li>
          <strong>Dati di moderazione</strong>: l'eventuale sospensione dell'account (data e
          motivo) e, per i contenuti trattenuti dai controlli automatici, la parola o
          espressione che ne ha causato il blocco.
        </li>
        <li>
          <strong>Notifiche push</strong>: se le attivi, l'indirizzo tecnico fornito dal
          browser per recapitarle e le preferenze che scegli (ad esempio tipi di avviso e
          fasce orarie).
        </li>
        <li>
          <strong>Dati tecnici</strong>: indirizzo IP e log generati automaticamente dai
          fornitori di hosting e dai servizi di mappa per il funzionamento e la sicurezza.
        </li>
      </ul>

      <h2>3. Finalità e basi giuridiche</h2>
      <ul>
        <li>Erogare il servizio di consultazione del calendario rifiuti — base: esecuzione del servizio e legittimo interesse (art. 6.1.b/f).</li>
        <li>Gestire la registrazione, l'invio e la pubblicazione dei contenuti — base: esecuzione del servizio richiesto dall'utente (art. 6.1.b).</li>
        <li>Moderare i contenuti, far rispettare il regolamento e sospendere gli account che lo violano — base: esecuzione delle condizioni accettate (art. 6.1.b) e legittimo interesse alla sicurezza del servizio e alla tutela degli altri utenti (art. 6.1.f).</li>
        <li>Dare diffusione sulla pagina Facebook del servizio a segnalazioni, annunci e comunicati stampa già approvati — base: legittimo interesse (art. 6.1.f). Puoi opporti in qualsiasi momento scrivendo al Titolare.</li>
        <li>Inviarti le notifiche push che hai attivato — base: consenso (art. 6.1.a), revocabile disattivandole dall'App.</li>
        <li>Garantire sicurezza, prevenzione abusi e corretto funzionamento — base: legittimo interesse (art. 6.1.f).</li>
        <li>Adempiere a obblighi di legge, ove applicabili — base: obbligo legale (art. 6.1.c).</li>
      </ul>

      <h2>4. Contenuti pubblicati</h2>
      <p>
        Caricando foto o video, ti impegni a non includere dati personali di terzi non
        necessari (volti, targhe, documenti). I contenuti sono sottoposti a verifica prima
        della pubblicazione.
      </p>
      <p>
        Una volta approvati, i contenuti sono visibili pubblicamente nell'App insieme al nome
        e agli eventuali contatti social che hai scelto di indicare; il recapito non viene mai
        pubblicato.
      </p>
      <p>
        Alcune segnalazioni e annunci approvati possono essere pubblicati anche sulla pagina
        Facebook del servizio: in quel caso compaiono il testo, l'indirizzo, le eventuali foto e il video,
        il solo nome di battesimo e gli eventuali contatti social indicati; mai il recapito.
      </p>
      <p>
        I comunicati stampa sono pubblicati così come ricevuti da chi li firma e possono comparire
        anche sulla pagina Facebook del servizio, con ente, titolo, testo ed eventuale link; mai il
        recapito per la redazione. Se l'account
        che li ha inviati viene cancellato, il comunicato pubblicato resta visibile ma non è
        più collegato all'account.
      </p>

      <h2>5. Moderazione, controlli automatici e sospensione</h2>
      <ul>
        <li>
          Tutti i contenuti sono verificati dal gestore prima della pubblicazione, secondo il{" "}
          <Link to="/regolamento">Regolamento</Link> dell'App.
        </li>
        <li>
          I testi passano da un controllo automatico che cerca bestemmie, volgarità e
          riferimenti non ammessi. Se ne trova, il contenuto non viene pubblicato né inoltrato
          e resta in attesa di un esame del gestore, che può pubblicarlo o scartarlo.
        </li>
        <li>
          Il controllo automatico non decide da solo: nessuna decisione che ti riguarda si basa
          unicamente su un trattamento automatizzato ai sensi dell'art. 22 del GDPR.
        </li>
        <li>
          In caso di violazioni gravi o ripetute il gestore può sospendere l'account, che non
          potrà più inviare contenuti, e nei casi più gravi rimuoverne i contenuti pubblicati.
          La sospensione è decisa da una persona e puoi chiederne il riesame scrivendo al
          Titolare.
        </li>
        <li>
          Per svolgere la moderazione il gestore può cercare un account per email o nome in uno
          strumento interno.
        </li>
      </ul>

      <h2>6. Destinatari e responsabili del trattamento</h2>
      <ul>
        <li><strong>Supabase</strong> — database, autenticazione, archiviazione foto e video in attesa di approvazione (server in UE).</li>
        <li><strong>Il tuo hosting</strong> — sito e archiviazione dei video pubblicati (indica qui il fornitore).</li>
        <li><strong>OpenStreetMap Foundation</strong> — mappe e ricerca degli indirizzi (Nominatim): riceve l'indirizzo IP e, per la ricerca, l'indirizzo scritto o le coordinate del punto scelto.</li>
        <li><strong>GoatCounter</strong> — statistiche aggregate di utilizzo, senza cookie né identificatori persistenti (vedi Cookie Policy).</li>
        <li><strong>Telegram</strong> — strumento interno di moderazione usato dal gestore: riceve i contenuti inviati insieme all'email e al nome dell'account che li invia.</li>
        <li><strong>Meta Platforms</strong> (pagina Facebook) e <strong>Make</strong>, la piattaforma di automazione usata per pubblicarvi — solo per i contenuti approvati che il gestore sceglie di pubblicare sulla pagina.</li>
        <li><strong>Servizi di notifica dei browser</strong> (ad esempio Google, Apple, Mozilla) — recapitano le notifiche push a chi le ha attivate.</li>
      </ul>
      <p>
        I caratteri tipografici sono ospitati direttamente dall'App (self-hosted): non
        vengono effettuate richieste a Google Fonts né condiviso l'IP con Google.
      </p>

      <h2>7. Conservazione</h2>
      <p>
        Account e contenuti inviati sono conservati finché l'account è attivo o fino a
        richiesta di cancellazione. I log tecnici sono conservati per il periodo necessario
        alla sicurezza, secondo le policy dei fornitori.
      </p>
      <p>
        L'accettazione del regolamento e l'eventuale sospensione sono conservate finché esiste
        l'account e vengono cancellate insieme a esso. I contenuti trattenuti dai controlli
        automatici restano non pubblicati finché il gestore non li esamina e sono comunque
        cancellati con l'account. Le preferenze delle notifiche push vengono cancellate quando
        le disattivi.
      </p>
      <p>
        Quando elimini l'account dall'App vengono cancellati: segnalazioni e annunci con le foto,
        suggerimenti e segnalazioni di errori, proposte di eventi e luoghi e comunicati non ancora
        pubblicati, preferenze e iscrizioni alle notifiche. Eventi, luoghi e comunicati già
        pubblicati restano visibili perché informano la città, ma senza il nome di chi li ha proposti,
        le note private e il recapito. Non possono essere ritirati dall'App i post già pubblicati
        sulla pagina Facebook: per quelli puoi scrivere al Titolare.
      </p>

      <h2>8. Trasferimenti extra-UE</h2>
      <p>
        Database, autenticazione, archiviazione foto e hosting sono in UE. Gli strumenti di
        moderazione interna (Telegram), la pubblicazione sulla pagina Facebook (Meta) e i
        servizi di notifica dei browser possono comportare il trattamento di dati al di fuori
        dell'UE; in tal caso il trasferimento avviene con garanzie adeguate ai sensi degli
        artt. 44 e ss. del GDPR. OpenStreetMap Foundation ha sede nel Regno Unito, oggetto di
        una decisione di adeguatezza della Commissione europea.
      </p>

      <h2>9. I tuoi diritti</h2>
      <p>
        Hai diritto di accesso, rettifica, cancellazione, limitazione, opposizione e
        portabilità dei dati (artt. 15-22 GDPR). Puoi esercitarli scrivendo a
        <strong> privacy@example.com</strong>. Hai inoltre diritto di proporre
        reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).
      </p>
      <p>
        Allo stesso indirizzo puoi chiedere il riesame di una decisione di moderazione,
        compresa la sospensione del tuo account, e opporti alla pubblicazione dei tuoi
        contenuti sulla pagina Facebook.
      </p>

      <h2>10. Minori</h2>
      <p>
        Il servizio non è destinato a minori di 14 anni. Non raccogliamo
        consapevolmente dati di minori senza il consenso di chi esercita la responsabilità
        genitoriale.
      </p>

      <h2>11. Modifiche</h2>
      <p>
        Questa informativa può essere aggiornata: le modifiche saranno pubblicate in questa
        pagina con la nuova data di aggiornamento.
      </p>
    </div>
  );
}
