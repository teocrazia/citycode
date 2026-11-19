# Adattare l'app alla propria città

Questa è la mappa di ogni sezione dell'app in tre livelli, in base a quanto lavoro serve per
portarla nella tua città: **Tier 1** (funziona subito, solo config), **Tier 2** (stesso
meccanismo/UI, ma la fonte dati va sostituita) e **Tier 3** (ecosistema E015, replicabile solo nei
comuni della Lombardia). In fondo, la checklist pratica dei punti da toccare.

Nel codice, i punti da personalizzare sono marcati con i commenti `PERSONALIZZA` e
`DATI D'ESEMPIO` (la città fittizia si chiama "Esempiopoli"): cercali con
`grep -rn "PERSONALIZZA\|DATI D'ESEMPIO" src supabase`.

## Tier 1 — Trasversali (nessuna fonte da riscrivere)

Meccanismo generico (tabella Supabase + bot Telegram di moderazione) o API pubblica disponibile
ovunque. Bastano la propria chiave e i dati di configurazione della propria città (coordinate,
bounding box, nome).

| Sezione | Meccanismo | Cosa serve per usarla altrove |
|---|---|---|
| 📍 Segnalazioni | Form cittadino → tabella Supabase → moderazione via bot Telegram → bacheca pubblica | Nessuna fonte esterna. Solo il proprio bot Telegram (token) e le categorie/testi |
| 🐾 Animali (adozione/smarriti) | Stesso meccanismo di Segnalazioni | Come sopra |
| 🏀 Sport | Elenco società/impianti curato + proposte cittadine moderate | Dati iniziali da scrivere (una tantum), poi il meccanismo di proposta è generico |
| 🤝 Comunità (scuole, volontariato, culto) | Dati curati statici + stesso meccanismo di proposta | Dati iniziali da scrivere, meccanismo generico |
| 🚦 Traffico | TomTom Traffic API (flow + incidenti), funziona ovunque nel mondo | Propria chiave TomTom + coordinate delle proprie strade da monitorare (righe nella tabella `traffico_segmenti`, non codice). ⚠️ Il free tier incidenti è **mensile e per prodotto** (2.500 letture/mese): la cadenza adattiva già implementata serve a starci dentro |
| 🔌 Mobilità — colonnine EV | Open Charge Map, copertura mondiale | Solo bounding box della propria zona |
| ⛽ Mobilità — carburanti | MIMIT (prezzi carburante, dataset nazionale italiano) | Funziona per qualunque comune italiano, solo bounding box |
| 🌦️ Meteo | Open-Meteo, gratuita e mondiale | Solo le proprie coordinate |
| 🗺️ Mappa — layer OSM (parchi, cimiteri, aree cani, supermercati) | Overpass API / OpenStreetMap, mondiale | Solo bounding box; la qualità dipende dalla copertura OSM locale |
| ☎️ Numeri utili | Dati statici | I numeri nazionali (112, 1522…) restano; quelli locali vanno riscritti |

## Tier 2 — Fonte dati da sostituire

Stesso meccanismo e stessa UI, ma la fonte è specifica di Vigevano/provincia di Pavia e va
sostituita con l'equivalente locale. È qui che si concentra la maggior parte del lavoro di un fork.

| Sezione | Fonte nell'app originale | Cosa aspettarsi di fare | Sforzo |
|---|---|---|---|
| 🍽️ Bar e ristoranti | **OpenStreetMap** (Overpass, `amenity` restaurant/bar/cafe/pub/ice_cream/fast_food) **+ un elenco curato a mano** (Excel/CSV) geolocalizzato e unito ai dati OSM | Bounding box della città, più il proprio elenco dei locali. Vedi «Bar e ristoranti: perché non Google Places» più sotto | Medio (elenco a mano) |
| 🗑️ Rifiuti | Calendario del gestore locale, trascritto a mano dai PDF ufficiali (nessuna API) | Procurarsi calendario/regolamento del proprio gestore e caricarlo nelle tabelle (zone, vie, giorni, festività). Il "Rifiutologo" (dove lo butto?) incluso è in gran parte riusabile | Alto (manuale, ma una tantum) |
| 💊 Farmacie di turno | API JSON Federfarma Pavia | Ogni provincia ha un sistema diverso (spesso Federfarma locale, a volte solo PDF/sito): va trovata e integrata la fonte equivalente | Medio-alto |
| 🚌 Autobus | Orari trascritti a mano dai PDF del gestore (nessun GTFS pubblico per Vigevano) | Se il tuo bacino ha un GTFS pubblico l'integrazione è quasi automatica; altrimenti trascrizione manuale | Basso se c'è GTFS, alto se no |
| 🏛️ Guida turistica (POI) | Testi scritti a mano da fonti reali, mai generati/inventati | Non è un'integrazione: è contenuto editoriale. Va scritto ex novo per la propria città — è il lavoro più "umano" del fork | Alto |
| 📰 News | Aggregatore RSS multi-fonte + dedup automatico (meccanismo generico) | Cambiare solo la lista dei feed RSS locali | Basso-medio |
| 🎉 Eventi | Proposta/moderazione generica + aggregazione da RSS locali + Eventbrite | Eventbrite si riusa subito; i feed locali vanno sostituiti | Basso-medio |
| 🎬 Cinema | Scraping della programmazione del multisala locale | Trovare la fonte del proprio cinema (spesso una pagina HTML da leggere) | Medio |
| 📜 Storia | Bot Telegram che riceve contenuti da un partner editoriale locale | Serve un partner/fonte di contenuti storici equivalente, oppure la sezione va rimossa | Alto (dipende da un partner) |

## Tier 3 — Ecosistema E015 (solo Lombardia)

[E015](https://www.e015.regione.lombardia.it) è il gateway di interoperabilità di Regione
Lombardia: un comune lombardo può riusare queste integrazioni cambiando i propri parametri di zona
(previa **richiesta di fruizione al TMB E015**, che valuta e valida l'app). Fuori Lombardia questo
blocco va ignorato o rimosso.

**Guida completa per i comuni lombardi: [E015-LOMBARDIA.md](E015-LOMBARDIA.md)** — come si chiede
l'accesso, cosa cambiare in ogni integrazione, gli obblighi che il TMB controlla e gli errori dei manuali.

| Sezione | Nota |
|---|---|
| 🛰️ Allerte di Protezione Civile | Zone omogenee per rischio (idro-meteo, neve, incendi) — concetto specifico lombardo |
| 🚆 Treni (Trenord) | Va comunque riconfigurata sulla propria tratta/stazioni, non solo "attivata". Le policy Trenord (no storicizzazione, logo, disclaimer) si concordano col TMB |
| 🌫️ Qualità dell'aria (REM/ARPA, InfoAria) | Sensori e limitazioni antismog regionali |
| 🔌 RicaricaEV | Alternativa regionale a Open Charge Map con dati in tempo reale (mTLS) |
| 🚇 Milano (stato metro) | Legge la home di atm.it: utile solo a chi gravita su Milano |

Due cose imparate sul campo, valide per chiunque passi da E015: serve una **componente di caching**
(le API non si chiamano a ogni azione dell'utente: cron → tabella `e015_cache` → l'app legge la
tabella, già implementato in `_shared/e015-cache.ts`) e **i manuali possono mentire** — fidati del
protocollo annotato nei commenti delle Edge Functions, che riflette il comportamento reale.

## Bar e ristoranti: perché non Google Places

Fino a novembre 2026 la sezione prendeva i locali da **Google Places API** (`ristoranti-fetch`,
`ristoranti-dettaglio`, migration `0029`/`0030`). Un cittadino ci ha fatto notare che così si
violano i termini di Google Maps Platform, e ha ragione:

- si possono conservare **solo i `place_id`**; le coordinate al massimo **30 giorni**, poi vanno
  cancellate. Nomi, indirizzi, voti, recensioni, telefoni e orari **non si possono salvare** nel
  proprio database (clausola «No Scraping»: «copy and save business names, addresses, or user
  reviews» è vietato);
- i contenuti Places **non si possono mostrare su una mappa che non sia Google**: le mappe di
  questa app usano OpenStreetMap (`src/shared/mappa/sfondo.ts`), quindi la combinazione è vietata
  in partenza, anche senza salvare niente;
- non si può nemmeno «riempire i buchi» copiando dati da Google, né nella propria tabella né su
  OpenStreetMap.

**Non usate le due Edge Function Google del template**: restano nel repo solo come riferimento
finché la nuova sezione non le sostituisce. Se le avete già attive, fermate il cron e svuotate
`ristoranti` e `ristoranti_dettagli`.

### Come si fa adesso: OSM + elenco a mano

1. **OpenStreetMap come base.** Una query Overpass sul bounding box della città
   (`nwr["amenity"~"^(restaurant|bar|cafe|pub|ice_cream|fast_food)$"]`) dà nome, posizione e,
   quando ci sono, `opening_hours`, `phone`/`contact:phone`, `website`, `cuisine`. Licenza ODbL:
   si possono salvare senza limiti di tempo, con l'attribuzione «© OpenStreetMap contributors».
   Interrogate Overpass con un bounding box, non con `area[name=…]`: la query per area va spesso
   in timeout sui server pubblici.
2. **Un elenco curato a mano (Excel o CSV)** con almeno nome e indirizzo (tipo, telefono, sito e
   orari se li avete). Le fonti buone: compilato da voi girando per la città, dal Comune, dalla
   Camera di Commercio, dalle associazioni di commercianti, dai gestori stessi. **Mai** un elenco
   estratto da Google Maps, nemmeno se l'ha fatto qualcun altro con uno strumento di scraping.
3. **Geolocalizzazione degli indirizzi** con Photon (`photon.komoot.io`, basato su OSM; Nominatim
   pubblico risponde spesso 403 alle chiamate dai server). Gli indirizzi non trovati o fuori dal
   bounding box finiscono in una lista da sistemare a mano.
4. **Unione con OSM**: due locali con nome simile entro ~50 m sono lo stesso locale; si tengono
   i campi più completi e i casi dubbi si controllano a mano.
5. **Tabella propria** che la sezione legge e mostra sulla mappa OSM. Si aggiorna ricaricando
   l'elenco o con un modulo «aggiungi/aggiorna il tuo locale» moderato via Telegram, come le
   segnalazioni: i gestori hanno interesse a tenere aggiornati orari e contatti.
6. Il pulsante **«Apri su Google Maps»** può restare: è un semplice link, consentito.

Quanto copre OSM da solo: a Vigevano (novembre 2026) 64 locali contro i 236 che restituiva Google,
e solo 10 con gli orari. Senza l'elenco a mano la sezione resta povera; con una mattinata di
rilievo in centro e l'elenco del Comune si torna sopra i 120–150 locali.

## Infrastruttura (non contenuto)

`account`, `legal`, `feedback`, `home`, i18n, notifiche push — generiche: cambiano solo testi e
branding (nome app, colori, policy, contatti), nessuna integrazione da riscrivere.

## Novità di ottobre 2026

### Nuova Home e icone

- **Testata** (`src/sections/home/Testata.tsx`): fascia blu con un colonnato in basso e la barra dei
  comandi in vetro (logo, lingua, posta, account). Il colonnato è una maschera SVG ripetuta in
  `.ht-portici` dentro `src/app/styles.css`: cambia il tracciato `path` per disegnare il profilo
  della tua piazza (archi, portici, tetti), oppure togli il blocco per una fascia liscia. La barra in
  vetro è usata solo qui e nella barra in basso: il resto dell'app resta su fondi pieni, per la
  leggibilità.
- **Scheda «Oggi»** (`SchedaOggi.tsx`): rifiuti della via salvata, farmacia di turno, aria,
  traffico, ognuno con il dato e non solo il link. Le righe senza dati si nascondono da sole.
- **«Per te»** (`CosaFareOggi.tsx`): quattro scorciatoie.
- **Icone** (`src/app/icone.tsx`): un set unico disegnato dentro l'app al posto delle emoji, uguale
  su iPhone e Android. I tracciati vengono da [Tabler Icons](https://tabler.io/icons) (licenza
  MIT): per aggiungerne una copi il `path` nella mappa `TRACCIATI` e la usi con `ic` in `apps.tsx`.
- **Ordine dei servizi**: lo decide l'ordine dell'array `APPS` in `src/app/apps.tsx`. In testa
  quello che si usa ogni giorno, in coda le sezioni temporanee.

### La mia posta e i messaggi ai cittadini

`/posta`: ogni cittadino ritrova tutto quello che ha inviato (segnalazioni, annunci, eventi,
luoghi, comunicati, suggerimenti), diviso per tipo, con lo stato e le risposte della redazione.
Il pulsante nella testata mostra un pallino con il numero delle novità.

Dal pannello admin si può scrivere a una persona («✉️ Scrivi» sulle schede e nella scheda Utenti):
il messaggio arriva nella sua posta con una notifica push. È un avviso, non una chat.

Migration: `0086_mia_posta.sql`, `0087_messaggi_utente.sql`, `0088_admin_contenuti_autore.sql`.
Va ridistribuita la Edge Function `segnalazioni-moderazione` (azione `scrivi`).

### Guida E015 per i comuni lombardi

**[E015-LOMBARDIA.md](E015-LOMBARDIA.md)**: come si chiede l'accesso, cosa cambiare in ogni
integrazione, gli obblighi che il TMB controlla e gli errori dei manuali incontrati sul campo.

## Novità di questa versione (settembre 2026)

Tre blocchi nuovi, tutti opzionali ma già cablati.

### Pannello amministratore nell'app

`/admin`: coda dei contenuti da moderare, ricerca, azioni (pubblica, rifiuti, rispondi, sospendi
un account) senza passare da Telegram. Chi è amministratore sta nella tabella `amministratori`:
nella migration `0077_admin_app.sql` c'è una riga con `tua.email@example.com` da sostituire con
la tua, **dopo** il primo accesso all'app (l'utente deve esistere in `auth.users`).

### Traffico in città

`/traffico-citta`: incidenti, chiusure e lavori dentro il confine comunale, su mappa. **Non costa
nessuna chiamata TomTom in più**: usa la stessa lettura degli incidenti delle tratte extraurbane.
Da personalizzare: il poligono del confine, in due posti che devono coincidere —
`supabase/functions/traffico/citta.ts` (`CONFINE_COMUNE`) e `src/sections/traffico-citta/data.ts`.
Si ricava da OpenStreetMap (cerca il comune, apri la relation, esporta il poligono) e si
semplifica a 50-80 vertici con mapshaper.org.

Sul consumo TomTom: il piano gratuito è **mensile e per prodotto** (2.500 letture incidenti,
20.000 di flusso). La funzione `traffico` legge gli incidenti a cadenza adattiva e il flusso con
un moltiplicatore per fascia oraria (niente di notte, fitto nelle ore di punta): con 25 punti si
resta sotto i limiti. Non aprire più account per avere più crediti: è contro i termini d'uso.

### Foto e video degli utenti

Fino a 3 foto e 1 video (30 secondi) per segnalazione e per annuncio animali, **privati fino
all'approvazione**: il browser carica nei bucket `*-attesa`, il server li sposta nel pubblico solo
quando il contenuto diventa visibile e li cancella sul rifiuto. Il video viene compresso sul
telefono prima dell'invio (720p, circa 1,5 Mbps, libreria `mediabunny`).

I video approvati **non restano su Supabase**: 20 MB serviti a ogni riproduzione bruciano la banda
del piano gratuito. Vanno sull'hosting del sito, in una cartella FUORI da quella dell'app (il
deploy FTP sincronizza e cancellerebbe tutto il resto). Servono tre cose:

1. **`public/api/video.php`** (già nel repo) pubblicato con l'app: riceve i video e li scrive in
   `/video/<tabella>/<id>.<ext>`. Richiede PHP 7.2+ con l'estensione sodium.
2. **Una coppia di chiavi Ed25519**: la privata nel secret `VIDEO_FIRMA_SEGRETA` della Edge
   Function, la pubblica dentro `video.php` (non è un segreto). Si generano così:

   ```bash
   node -e 'const c=require("crypto");const{privateKey}=c.generateKeyPairSync("ed25519");const j=privateKey.export({format:"jwk"});const s=Buffer.from(j.d,"base64url"),p=Buffer.from(j.x,"base64url");console.log("PUBBLICA :",p.toString("base64"));console.log("SEGRETA  :",Buffer.concat([s,p]).toString("base64"))'
   ```

3. **I secret `VIDEO_ENDPOINT` e `VIDEO_BASE`** (indirizzo dello script PHP e cartella pubblica).

Lo script accetta solo richieste firmate, valide 5 minuti, controlla che il file sia davvero un
video e genera un `.htaccess` che impedisce l'elenco dei file e l'esecuzione di script.

### Sicurezza e privacy (migration 0079-0084)

Limiti di invio per account, quote di caricamento, permessi per colonna, cancellazione completa
dell'account (`account-delete`), «Elimina i miei dati» (`elimina-miei-dati`), Content Security
Policy in sola osservazione con raccolta delle violazioni (`csp-report` + tabella
`csp_violazioni`). Nel file `public/.htaccess` ci sono gli indirizzi da personalizzare: progetto
Supabase, statistiche, iframe esterni.

### Notizie che scadono

Gli avvisi con una data (una riunione, un festival, un bando) spariscono dall'elenco il giorno
dopo: `news.scade_il`, riempito da Gemini insieme al riassunto e, se la quota gratuita è finita,
da un riconoscitore di date scritto a mano. La cronaca non scade. Per l'arretrato:
`GET /news-fetch?scadenze=250`.

## Checklist pratica del fork

1. **Branding**: `index.html` (title, description, OG), `vite.config.ts` (manifest PWA), icone in
   `public/` (favicon, pwa-*.png), colori del tema in `src/styles.css`.
2. **Dati d'esempio → dati veri**: tutti i file marcati `DATI D'ESEMPIO`
   (`grep -rln "DATI D'ESEMPIO" src`): POI guida, scuole/volontariato, sport, numeri utili,
   autobus, mappa, eventi curati.
3. **Legale**: `src/sections/legal/` — titolare del trattamento, email privacy
   (`privacy@example.com` → la tua), hosting dichiarato.
3-bis. **Confini e chiavi**: poligono del comune (traffico in città), email del primo
   amministratore, chiavi del video hosting, indirizzi nel `public/.htaccess`.
4. **Backend**: progetto Supabase + migration + Edge Functions + cron + secret
   (vedi [SETUP.md](SETUP.md)).
5. **Fonti Tier 2**: una alla volta, partendo da ciò che serve di più alla tua città. L'app regge
   benissimo sezioni vuote o disattivate: parti con poco.
6. **i18n**: le stringhe nuove in italiano funzionano subito (fallback); i dizionari delle altre
   lingue si rigenerano con calma (le voci mancanti mostrano l'italiano, non rompono nulla).
7. **Rimuovi ciò che non ti serve**: ogni sezione è una rotta lazy in `src/app/router.tsx` +
   una tile in `src/sections/home/apps.tsx` — togliere una sezione è togliere due righe.

## L'ordine che ha funzionato a Vigevano

Rifiuti → Segnalazioni → Animali → News → Eventi → il resto. Il calendario rifiuti è la sezione
che da sola giustifica l'installazione dell'app; le segnalazioni sono quella che crea il rapporto
con i cittadini. Tutto il resto è cresciuto dopo, una sezione alla volta.
