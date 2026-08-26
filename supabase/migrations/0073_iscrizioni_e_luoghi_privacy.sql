-- 0073 — le due falle più gravi rimaste dall'audit del 14/08 (sessione 22).
--
-- ────────────────────────────────────────────────────────────────────────────────────────────
-- (1) push_iscrizioni / traffico_iscrizioni — CHIUNQUE POTEVA CANCELLARE LE ISCRIZIONI DI TUTTI.
--
-- Le policy della 0019 sono `for delete using (true)` SENZA clausola di ruolo (quindi PUBLIC) e
-- accompagnate da `grant insert, update, delete to anon, authenticated`. Il `using (true)` non
-- confronta nulla: una sola DELETE senza filtro cancella l'intera tabella, cioè spegne i
-- promemoria rifiuti e la campanella traffico per tutti i cittadini iscritti, in silenzio (nessuno
-- se ne accorgerebbe finché non manca la notifica). Bastano la chiave pubblica del bundle e — se
-- il ruolo della `sb_publishable` non passasse in scrittura — un qualunque login Google dell'app,
-- che dà il ruolo `authenticated`.
--
-- Quelle policy erano state scritte quando il browser scriveva le tabelle da solo. Non è più così
-- dal giorno in cui è nata la Edge Function `push-iscrivi`, che fa upsert/delete con la
-- service_role (la quale ignora sia i grant sia l'RLS): sono rimaste in giro per inerzia, e
-- l'handoff le dava per «innocue». Non lo erano.
--
-- Le tabelle di iscrizione più recenti (allerte 0038, segnalazioni 0035, treni 0063) sono già
-- nate senza policy pubbliche: qui le due vecchie si allineano a quello standard.
-- Verificato prima di toccarle: nel frontend non esiste una sola scrittura diretta su queste due
-- tabelle (`src/shared/push/push.ts` e `src/sections/traffico/data.ts` passano da `push-iscrivi`;
-- in traffico `traffico_iscrizioni` è solo il nome di una chiave di localStorage).

drop policy if exists "push insert" on public.push_iscrizioni;
drop policy if exists "push update" on public.push_iscrizioni;
drop policy if exists "push delete" on public.push_iscrizioni;
revoke insert, update, delete on public.push_iscrizioni from anon, authenticated, public;

drop policy if exists "traffico isc insert" on public.traffico_iscrizioni;
drop policy if exists "traffico isc update" on public.traffico_iscrizioni;
drop policy if exists "traffico isc delete" on public.traffico_iscrizioni;
revoke insert, update, delete on public.traffico_iscrizioni from anon, authenticated, public;

-- La SELECT non era mai stata concessa su queste due (nessuna policy di lettura): resta così.

-- ────────────────────────────────────────────────────────────────────────────────────────────
-- (2) luoghi_proposti — le note «private» e il nome di chi propone sono leggibili da chiunque.
--
-- La policy di lettura pubblica filtra le RIGHE (`stato = 'pubblicato'`) ma non le COLONNE, e su
-- Supabase anon/authenticated hanno il `GRANT SELECT` di tabella: `?select=note,proposto_da`
-- restituisce quindi il testo che il cittadino scrive «per chi modera» e il nome con cui si è
-- firmato, per ogni società o associazione approvata. L'app non li mostra da nessuna parte —
-- nei popup compare solo «Segnalata dai cittadini».
--
-- Stessa correzione della 0022 (recapito di segnalazioni/animali): si revoca il SELECT di TABELLA
-- e lo si ri-concede SOLO sulle colonne pubbliche. Un `revoke select (note) …` NON funzionerebbe:
-- in PostgreSQL un revoke di colonna non sottrae nulla da un grant di tabella (è l'errore della
-- 0015, corretto poi dalla 0022).
--
-- Colonne della tabella (0053 + 0059): id, tipo, nome, categoria, indirizzo, tel, email, sito,
-- facebook, instagram, note, lat, lng, proposto_da, stato, created_at, moderato_at, descrizione,
-- user_id. Escluse dal grant: note, proposto_da, user_id.
-- `user_id` esce perché è l'id dell'account, che è anche il primo pezzo del percorso delle foto
-- su Storage: non serve a nessuna schermata pubblica. La policy «own read» della 0059 continua a
-- valere — l'espressione di una policy è valutata dal motore e non passa dai privilegi di colonna.
-- La moderazione (Edge Function) legge con la service_role, che ha grant propri: invariata.

revoke select on public.luoghi_proposti from anon, authenticated;
grant select (
  id, tipo, nome, categoria, indirizzo, tel, email, sito, facebook, instagram,
  descrizione, lat, lng, stato, created_at, moderato_at
) on public.luoghi_proposti to anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────────────────────
-- (3) un freno per la Edge Function `push-iscrivi`, che è pubblica per forza di cose.
--
-- La difesa principale è nella function stessa (da oggi accetta solo endpoint dei servizi di push
-- realmente esistenti: fcm.googleapis.com, web.push.apple.com, …). Questo è il secondo strato:
-- un contatore per indirizzo IP e minuto. Non sta in memoria perché ogni richiesta può finire su
-- un isolate diverso — misurato: 24 chiamate di fila non incrementavano mai lo stesso contatore.
--
-- L'IP non viene mai scritto in chiaro: la chiave è il suo `md5`. Serve solo a distinguere due
-- chiamanti, non a sapere chi sono, e le righe si cancellano da sole dopo un giorno.

create table if not exists public.push_freno (
  chiave     text primary key,        -- md5 dell'IP, mai l'IP
  finestra   timestamptz not null default now(),
  conteggio  int not null default 0
);

alter table public.push_freno enable row level security;
-- Nessuna policy: la tabella è raggiungibile solo dalla service_role (la Edge Function).

create or replace function public.push_freno_conta(p_ip text, p_secondi int default 60)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare c int;
begin
  insert into public.push_freno as f (chiave, finestra, conteggio)
  values (md5(p_ip), now(), 1)
  on conflict (chiave) do update
    set conteggio = case when f.finestra < now() - make_interval(secs => p_secondi)
                         then 1 else f.conteggio + 1 end,
        finestra  = case when f.finestra < now() - make_interval(secs => p_secondi)
                         then now() else f.finestra end
  returning f.conteggio into c;

  -- pulizia occasionale, per non far crescere la tabella all'infinito
  if random() < 0.01 then
    delete from public.push_freno where finestra < now() - interval '1 day';
  end if;

  return c;
end $$;

revoke all on function public.push_freno_conta(text, int) from public, anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────────────────────
-- VERIFICHE dopo l'esecuzione (con la chiave PUBBLICA del progetto):
--
--   -- deve fallire (401/403), prima cancellava tutto:
--   curl -X DELETE '<url>/rest/v1/push_iscrizioni?endpoint=neq.x' \
--     -H 'apikey: <anon>' -H 'Authorization: Bearer <anon>'
--
--   -- deve fallire (permission denied for column note):
--   curl '<url>/rest/v1/luoghi_proposti?select=note,proposto_da' -H 'apikey: <anon>'
--
--   -- deve continuare a rispondere 200 con i luoghi approvati (Sport e Comunità):
--   curl '<url>/rest/v1/luoghi_proposti?select=nome,categoria,descrizione,lat,lng&tipo=eq.societa&stato=eq.pubblicato' \
--     -H 'apikey: <anon>'
