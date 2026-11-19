# Setup — dal clone alla tua città online

Guida per mettere in piedi l'infrastruttura. Prerequisiti: un account [Supabase](https://supabase.com)
(piano gratuito), Node 20+, un account Telegram, un hosting qualsiasi con FTP (o l'alternativa che
preferisci per servire file statici).

## 1. Frontend in locale

```bash
npm install
cp .env.example .env.local    # compila con i valori del passo 2
npm run dev
```

## 2. Progetto Supabase

1. Crea un progetto su supabase.com e annota **Project URL** e **publishable (anon) key**
   (Settings → API): vanno in `.env.local` e nei secret della CI.
2. **Schema del database** — due strade equivalenti, scegline una:
   - **A (consigliata)**: esegui nell'SQL Editor `supabase/schema.sql` (tutto lo schema in un
     colpo solo) e poi `supabase/storage.sql` (bucket e policy Storage). Prima sostituisci i
     placeholder `<PROJECT_REF>`, `<PUBLISHABLE_KEY>` e `<MOD_SECRET>` indicati in testa al file.
     Lo schema consolidato arriva alla migration 0075: dopo, esegui in ordine i file di
     `supabase/migrations/` dalla `0076` in poi.
   - **B**: esegui i file di `supabase/migrations/` **in ordine** (o con la CLI:
     `npx supabase link` + `npx supabase db push`) — è la storia reale del progetto, stesso
     risultato. Anche qui, nei file `0004` e `0007` sostituisci `<PROJECT_REF>` e
     `<PUBLISHABLE_KEY>`.
3. **Auth**: abilita il provider Google (Authentication → Providers) con un OAuth client ID tuo.
4. **Edge Functions**: deploya quelle che ti servono, una alla volta:
   `npx supabase functions deploy <nome> --no-verify-jwt`. Parti dal minimo (es.
   `segnalazioni-moderazione`, `feedback`, `push-iscrivi`) e aggiungi il resto quando attivi le
   sezioni corrispondenti.
5. **Cron**: gli scheduler sono in `supabase/cron/*.sql` — si eseguono nell'SQL Editor dopo aver
   deployato la function corrispondente. Sostituisci `<PROJECT_REF>` e imposta il `MOD_SECRET`
   come descritto nei commenti di ciascun file.

## 3. Bot Telegram (moderazione)

Ogni contenuto proposto dai cittadini arriva su un bot Telegram con bottoni Approva/Rifiuta.

1. Crea un bot con [@BotFather](https://t.me/BotFather) → token in `TELEGRAM_BOT_TOKEN`.
2. Scrivi al tuo bot e recupera il tuo chat id (es. via `getUpdates`) → `TELEGRAM_ADMIN_CHAT_ID`.
   ⚠️ Il bot esegue i comandi **solo** da questo id: è la barriera che impedisce a chiunque di
   comandare l'app scrivendo al bot.
3. Registra il webhook del bot verso la function `segnalazioni-moderazione`, passando un
   `secret_token` (diventa il controllo dell'header `x-telegram-bot-api-secret-token`).
4. Facoltativi: un secondo bot per il traffico (`TRAFFICO_BOT_TOKEN`) e uno per la storia
   (`STORIA_BOT_TOKEN`).
5. Manda `/menu` al bot. Oltre alla moderazione trovi:
   - **`/utenti`** — cerca un account per email o nome, elenca gli ultimi iscritti e i sospesi.
     Su ogni scheda: 🚫 Sospendi, 🚫 Sospendi e nascondi contenuti, ✅ Riattiva. Un account sospeso
     non può più inviare nulla né caricare foto (lo blocca il database, migration `0076`) e
     nell'app vede la schermata di sospensione;
   - **`/comunicati`** — i comunicati stampa in attesa (Pubblica/Rifiuta) e gli ultimi pubblicati
     (Rimuovi). Richiede il deploy della function `comunicati-invia`.

### Regolamento

Prima del primo invio ogni utente deve spuntare «Ho letto e accetto il regolamento». Il testo sta
in `src/shared/moderazione/regolamento.tsx` (**PERSONALIZZA**: è un punto di partenza, non un
parere legale) e la pagina completa è `/regolamento`. Se cambi le regole alza
`regolamento_versione()` nel database: a tutti verrà chiesto di riaccettarlo al prossimo invio.
La schermata di sospensione può reindirizzare a un indirizzo a tua scelta
(`DESTINAZIONE` in `src/shared/moderazione/SchermataSospeso.tsx`).

## 4. Secret delle Edge Functions

Si impostano con `npx supabase secrets set NOME=valore` (o dal dashboard). `SUPABASE_URL` e
`SUPABASE_SERVICE_ROLE_KEY` esistono già di default. Elenco completo per gruppo — **servono solo
quelli delle sezioni che attivi**:

| Gruppo | Secret | Note |
|---|---|---|
| Core | `MOD_SECRET` | stringa inventata da te: protegge gli endpoint richiamati dai cron |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` | moderazione (passo 3) |
| Push | `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT` | genera la coppia con `npx web-push generate-vapid-keys`; subject = `mailto:tua@email` |
| Traffico | `TOMTOM_KEY`, `TRAFFICO_BOT_TOKEN`, `TRAFFICO_SECRET`, `TOMTOM_QUOTA_MESE_INCIDENTI`, `TOMTOM_QUOTA_MESE_FLOW`, `TOMTOM_QUOTA_GIORNO` | chiave su developer.tomtom.com; occhio alle quote **mensili** del free tier |
| News/Eventi | `GEMINI_API_KEY` (o `GEMINI_API_KEYS`), `EVENTI_COMUNI`, `EVENTBRITE_URL` | Gemini per il dedup automatico dei doppioni |
| Pubblicazione social (OPZIONALE) | `MAKE_WEBHOOK_URL`, `IFTTT_KEY` | **l'app funziona al 100% senza**: servono solo se vuoi che il bot pubblichi anche su una pagina Facebook (avvisi traffico, promemoria eventi, rassegne). Senza, i pulsanti "Posta su Facebook" non fanno nulla (il codice controlla il secret prima di chiamare il webhook). Le tre function che esistono SOLO per questo (`eventi-domani-fb`, `eventi-rassegna`, `news-rassegna`) puoi proprio non deployarle |
| Bar e ristoranti | nessuna | OpenStreetMap + elenco curato a mano (vedi `docs/ADATTARE.md`). **Non** usare `GOOGLE_PLACES_KEY` con le function `ristoranti-*` del template: violano i termini di Google Maps Platform |
| Farmacie | `FARMACIE_COMUNI`, `FARMACIE_GIORNI` | dipende dalla fonte della tua provincia |
| Mobilità | `OPENCHARGEMAP_KEY`, `EVWAY_API_KEY`, `EVWAY_APIKEY_HEADER`, `CARBURANTI_RAGGIO_KM` | tutte opzionali |
| Storia | `STORIA_BOT_TOKEN`, `STORIA_SECRET` | solo con un partner editoriale |
| Analytics | `GOATCOUNTER_CODE`, `GOATCOUNTER_TOKEN` | opzionale, statistiche senza cookie |
| E015 (solo Lombardia) | `E015_CLIENT_CERT`, `E015_CLIENT_KEY`, `E015_CA_CERT`, `E015_ALLERTE_CK`, `E015_ALLERTE_CS`, `INFOARIA_CONSUMER_KEY`, `INFOARIA_CONSUMER_SECRET`, `REM_USER`, `REM_PASSWORD`, `TRENORD_CLIENT_ID`, `TRENORD_KID`, `TRENORD_PRIVATE_KEY` | arrivano dal TMB E015 dopo la richiesta di fruizione |

## 5. Deploy (CI)

La workflow `.github/workflows/deploy.yml` builda e carica via FTPS a ogni push su `main`. I
secret e le variabili da impostare su GitHub sono elencati nei commenti in testa al file. Se non
usi FTP, sostituisci l'ultimo step con il deploy che preferisci: `dist/` è un sito statico.

## 6. Verifica

- `npm run build` pulito, app che si apre e si installa come PWA.
- Una segnalazione di prova: arriva sul bot → Approva → compare in bacheca.
- Una push di prova dal promemoria rifiuti.

## Lezioni imparate a Vigevano (leggile, costano care)

- **Mai un interruttore di collaudo che possa raggiungere i cittadini**: le soglie di test devono
  essere separate dalle notifiche reali (a Vigevano un test ha spedito 20 push vere).
- Il bot **deve** controllare il mittente (`TELEGRAM_ADMIN_CHAT_ID`), non solo il secret del
  webhook: quel secret arriva su OGNI update, anche dai messaggi di estranei.
- Se una Edge Function va chiamata col token utente, il CORS deve includere `authorization` negli
  allow-headers, o il browser mostrerà solo un opaco "Failed to fetch".
- Le foto caricate dai cittadini vanno **ricompresse lato client** (EXIF/GPS via) con una
  decodifica di riserva: è già tutto in `src/shared/img/comprimi.ts`, non toccarlo a cuor leggero.
- Le API "gratuite" hanno quote vere: contale tu (come fa `traffico_consumo`) e fatti avvisare dal
  bot prima di scoprirlo dai cittadini.
- **I controlli di moderazione vanno nel database, non nell'app**: regolamento e sospensioni sono
  verificati da un trigger su ogni insert. L'app si limita a mostrarli, e se non riesce a leggere
  lo stato dell'account resta permissiva invece di bloccarsi — è il database a dire l'ultima parola.
- Anche le tile "gratuite" cambiano condizioni: a settembre 2026 CARTO ha iniziato a stampare
  «API KEY REQUIRED» dentro le mappe. Lo sfondo cartografico sta in un solo file
  (`src/shared/mappa/sfondo.ts`): se il fornitore cambia di nuovo, si tocca solo quello.
