# E015 per i comuni lombardi

Questa guida è per chi adatta citycode a un comune della **Lombardia**. Il gateway regionale
[E015](https://www.e015.regione.lombardia.it) dà accesso gratuito ai dati di Regione Lombardia,
ARPA, Trenord e di altri enti e aziende: allerte di protezione civile, qualità dell'aria, treni in
tempo reale, stato delle colonnine di ricarica. citycode ha già le integrazioni pronte. Chi le
riusa cambia i parametri del proprio comune e chiede l'accesso: non deve riscrivere niente.

Fuori dalla Lombardia questa parte non serve: le sezioni restano spente se i secret non ci sono.

L'implementazione di riferimento è [Vigevano.city](https://www.vigevano.city/app), **validata dal
Technical Management Board di E015 il 28 luglio 2026** con sei API, a circa sei settimane dal primo
commit.

---

## 1. Come si ottiene l'accesso

1. **Registrazione** nell'area riservata del portale E015.
2. **Scheda dell'app**: descrivi l'applicazione, chi la gestisce e a chi si rivolge. Il TMB la
   legge prima di approvare le richieste e fa domande. A Vigevano ha chiesto conto, per esempio,
   della dicitura «nessuna pubblicità».
3. **Richiesta di fruizione** per ogni API che vuoi usare. Ogni API ha un suo fornitore e un suo
   descrittore (manuale, frequenza di aggiornamento, policy di presentazione).
4. **Credenziali**: arrivano dopo l'approvazione e cambiano da API ad API (vedi la tabella sotto).
   Per quelle in mutua TLS il certificato lo generi tu e mandi la catena (CA e certificato
   foglia); la chiave privata resta tua e non va mai nel repository.
5. **Validazione finale**: a integrazione finita lo notifichi al TMB dall'area riservata. Il TMB
   controlla l'app pubblicata contro le policy di ogni API. Con l'esito positivo l'app entra nelle
   comunicazioni ufficiali di E015.

---

## 2. Le API già integrate in citycode

| Sezione dell'app | API E015 (fornitore) | Accesso | Cosa cambi per il tuo comune | Dove |
|---|---|---|---|---|
| ⚠️ Protezione Civile | Allerte di Protezione Civile (Regione Lombardia) | OAuth2 client credentials, scope `gestcom_wse015` | `ISTAT_COMUNE`: «03» + codice ISTAT a 6 cifre. Le zone omogenee per tipo di rischio arrivano da sole dall'API | `_shared/e015-oauth.ts`, `allerte-fetch`, `allerte-push` |
| 🌫️ Limitazioni antismog | InfoAria PM10 (Regione Lombardia) | OAuth2, scope `e015pm10_infoaria` | `COD_COMUNE`: codice ISTAT a 6 cifre | `infoaria` |
| 🌫️ Qualità dell'aria | REM 2.0 (ARPA Lombardia) | utente e password | `SIGLA_PROV` (es. «MI») e `COMUNE_RE` (nome della stazione di misura) | `rem` |
| 🔌 Colonnine, stato in tempo reale | RicaricaEV (S&H) | mutua TLS con certificato client | `LAT`, `LON`, `RAGGIO_KM` | `colonnine-ricaricaev`, `_shared/e015.ts` |
| 🔌 Colonnine | evway (Route220) | chiave API | `LAT`, `LON`, `RAGGIO_KM` | `colonnine-evway` |
| 🚆 Treni | Trenord GTFS statico e realtime | JWT firmato con la tua chiave | `STAZIONI_CHIAVE` e `STOP_CITTA` (id GTFS delle stazioni della tua linea) | `_shared/trenord.ts`, `treni-static`, `treni-realtime` |

I nomi dei secret sono in [SETUP.md](SETUP.md), gruppo «E015». Tutte le Edge Functions sono in
`supabase/functions/`; i punti da cambiare sono segnati nel codice con ⬅️.

**Non incluse nel template, ma già fatte su Vigevano.city** (chiedi pure il codice):

- **Situazione Pronto Soccorso** (EUOL, scope `ref_euol`): attese e affollamento dei pronto
  soccorso in tempo reale. Va configurata sugli ospedali della tua zona.
- **Eventi del comune**: alcuni comuni pubblicano i propri eventi su E015. Controlla se il tuo
  c'è, altrimenti restano RSS ed Eventbrite (Tier 2 in [ADATTARE.md](ADATTARE.md)).

**Non disponibile**: ATM (metro e parcheggi di Milano) ha negato l'accesso alle sue API via E015.
La sezione Milano legge lo stato della metro dalla home pubblica di atm.it.

---

## 3. Obblighi che il TMB controlla

- **Componente di caching** (Linee guida E015, §3.2.1). Nessuna azione dell'utente deve generare
  una chiamata al fornitore: un cron interroga le API a intervalli regolari, salva il risultato e
  l'app legge solo quello. In citycode c'è già: tabella `e015_cache` (migration 0071), helper
  `_shared/e015-cache.ts`, cron pronti in `supabase/cron/cron-e015-cache.sql`. Ogni funzione E015 ha due modi: con il `MOD_SECRET`
  (il cron) interroga e salva, senza (l'app) legge la cache. **Ogni nuova API E015 deve passare da
  qui.** Le cadenze vanno allineate alla «frequenza di aggiornamento» del descrittore di ogni API.
- **Loghi di E015 e Regione Lombardia** nelle schermate che mostrano i dati (policy §5). citycode
  non contiene loghi di terzi: li aggiungi tu secondo le convenzioni che ricevi.
- **Nessuna pubblicità** nelle pagine che mostrano dati E015.
- **Dati mostrati senza modifiche.** Puoi riassumerli, ma non riscriverli.
- **Allerte di Protezione Civile**, regole di presentazione vincolanti:
  - intestazione esatta «Allerte di Protezione Civile» («Allerta meteo» non è ammesso);
  - nome del rischio come lo manda l'API, con la sigla della zona: «Idro-Meteo Idrogeologico (IM-12)»;
  - legenda dei colori e la frase «Per il rischio temporali, il codice colore di allerta massimo è l'arancione»;
  - se riassumi le 36 ore (oggi/domani) dichiari la finestra e mostri il livello massimo del periodo;
  - data e ora dell'ultima emissione di Regione Lombardia, avvisando che in giornata possono uscire altre previsioni;
  - link al documento di allertamento o ad allertaLOM, e alla guida alla lettura delle allerte;
  - frequenza di chiamata: almeno ogni 15 minuti fra le 13:30 e le 15:00, almeno ogni ora nel resto della giornata.
- **Trenord**: niente storicizzazione dei dati, logo e disclaimer come da accordo.

La sezione Protezione Civile di citycode segue già queste regole: se la modifichi, ricontrollale.

---

## 4. Cosa abbiamo imparato (i manuali non sempre dicono il vero)

Il protocollo reale di ogni API è annotato in testa alla sua Edge Function: fidati di quello più
che del descrittore. Le sorprese incontrate a Vigevano:

- **Allerte**: il manuale descrive chiamate POST con campi form; il gateway risponde 405. Quella
  vera è una **GET con i parametri in query string**. La sandbox non risponde: si lavora con le
  credenziali di produzione.
- **Allerte**: il codice comune è a **8 cifre** («03» + ISTAT). Senza il filtro sul comune l'API
  restituisce circa 54.000 righe, tutti i comuni lombardi.
- **REM**: tre errori nel manuale. Il login vuole `username` (non `utente`), il filtro è piatto
  (`{SiglaProv: "PV"}`, non annidato), le risposte sono array semplici. In più la stessa API scrive
  `IdSensore` nell'anagrafica e `idsensore` nei dati.
- **RicaricaEV**: la risposta è un array semplice, non l'involucro paginato della documentazione.
- **Pronto Soccorso**: la base giusta è la v2.0.0, non la v3.0.0 del descrittore, e le operazioni
  stanno sotto `/v2/`.
- **Mutua TLS dal runtime di Supabase**: funziona senza relay, con
  `Deno.createHttpClient({ cert, key })`. La vecchia sintassi `{ certChain, privateKey }` no.
- **Sicurezza**: le funzioni `rem`, `infoaria` e `colonnine-ricaricaev` hanno un percorso di
  lettura pubblico, perché le chiama l'app. Non aggiungerci diagnostica che riveli qualcosa delle
  credenziali, nemmeno la lunghezza della password.

---

## 5. Checklist

- [ ] Registrazione su E015 e scheda dell'app compilata
- [ ] Richieste di fruizione inviate per le API che ti servono
- [ ] Codice ISTAT del comune in `_shared/e015-oauth.ts` (8 cifre) e in `infoaria` (6 cifre)
- [ ] Provincia e stazione ARPA in `rem`
- [ ] Coordinate e raggio in `colonnine-ricaricaev` e `colonnine-evway`
- [ ] Stazioni Trenord della tua linea in `_shared/trenord.ts`
- [ ] Certificato client generato, catena inviata, secret impostati su Supabase
- [ ] Cron della cache attivi, con cadenze allineate ai descrittori
- [ ] Loghi E015 e Regione Lombardia nelle schermate dei dati
- [ ] Notifica di fine integrazione al TMB e sessione di validazione
