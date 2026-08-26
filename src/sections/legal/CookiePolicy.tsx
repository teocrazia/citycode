/** Cookie Policy dell'app. */
export function CookiePolicy() {
  return (
    <div className="page legal">
      <h1>Cookie Policy</h1>
      <p className="legal-meta">Ultimo aggiornamento: 4 luglio 2026</p>

      <p>
        Questa App <strong>non utilizza cookie di profilazione né pubblicità</strong>.
        L'App usa esclusivamente memorie tecniche necessarie al funzionamento, esenti dal
        consenso ai sensi dell'art. 122 del D.Lgs. 196/2003 e delle Linee Guida del
        Garante, e uno strumento di <strong>statistiche privacy-first senza cookie</strong>
        {" "}(GoatCounter, vedi §2).
      </p>

      <h2>1. Memorie tecniche utilizzate</h2>
      <table className="legal-table">
        <thead>
          <tr><th>Nome</th><th>Tipo</th><th>Finalità</th><th>Durata</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>esempiopoli.casa / esempiopoli.utenza</td>
            <td>localStorage</td>
            <td>Ricordare la via e il tipo di utenza scelti</td>
            <td>Permanente (finché non cancelli i dati del browser)</td>
          </tr>
          <tr>
            <td>esempiopoli.rifiuti.cache</td>
            <td>localStorage</td>
            <td>Funzionamento offline del calendario</td>
            <td>Permanente</td>
          </tr>
          <tr>
            <td>Token di sessione (Supabase)</td>
            <td>localStorage</td>
            <td>Mantenere l'accesso dopo il login (segnalazioni)</td>
            <td>Fino al logout / scadenza sessione</td>
          </tr>
          <tr>
            <td>Cache del Service Worker</td>
            <td>Cache API</td>
            <td>Funzionamento offline dell'app (PWA)</td>
            <td>Fino all'aggiornamento dell'app</td>
          </tr>
        </tbody>
      </table>

      <h2>2. Servizi di terze parti</h2>
      <p>
        <strong>Statistiche (GoatCounter).</strong> Per capire quante persone usano l'App e
        quali sezioni vengono visitate usiamo GoatCounter, uno strumento di statistiche
        {" "}<strong>senza cookie e senza identificatori persistenti</strong>: non traccia i
        singoli utenti, non fa profilazione e conserva solo conteggi aggregati (pagina
        visitata). Come ogni servizio web, riceve tecnicamente l'indirizzo IP per erogare la
        richiesta, senza usarlo per identificarti.
      </p>
      <p>
        Le <strong>mappe</strong> (OpenStreetMap / CARTO) vengono caricate solo quando apri
        una schermata con mappa e, per funzionare, ricevono il tuo indirizzo IP. I caratteri
        tipografici sono invece ospitati direttamente dall'App (nessuna richiesta esterna).
        Per i dettagli, vedi l'Informativa sulla Privacy.
      </p>

      <h2>3. Come gestire le memorie locali</h2>
      <p>
        Puoi cancellare in qualsiasi momento i dati salvati svuotando i dati del sito dalle
        impostazioni del browser. La disattivazione delle memorie tecniche può però
        impedire il corretto funzionamento dell'App.
      </p>
    </div>
  );
}
