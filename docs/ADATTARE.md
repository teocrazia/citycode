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
| 🍽️ Ristoranti e Bar | Google Places API (New), generica | Propria chiave Google Places + nome città per la ricerca |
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

## Infrastruttura (non contenuto)

`account`, `legal`, `feedback`, `home`, i18n, notifiche push — generiche: cambiano solo testi e
branding (nome app, colori, policy, contatti), nessuna integrazione da riscrivere.

## Checklist pratica del fork

1. **Branding**: `index.html` (title, description, OG), `vite.config.ts` (manifest PWA), icone in
   `public/` (favicon, pwa-*.png), colori del tema in `src/styles.css`.
2. **Dati d'esempio → dati veri**: tutti i file marcati `DATI D'ESEMPIO`
   (`grep -rln "DATI D'ESEMPIO" src`): POI guida, scuole/volontariato, sport, numeri utili,
   autobus, mappa, eventi curati.
3. **Legale**: `src/sections/legal/` — titolare del trattamento, email privacy
   (`privacy@example.com` → la tua), hosting dichiarato.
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
