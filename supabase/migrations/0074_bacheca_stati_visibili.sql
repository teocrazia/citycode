-- 0074 — la bacheca smette di nascondere le segnalazioni che vanno a buon fine.
--
-- IL PROBLEMA (emerso dalla ricerca comparativa del 14/08). La policy pubblica filtra
-- `stato = 'pubblicata'`: nel momento in cui il moderatore segna una segnalazione come «presa in
-- carico» o «risolta», quella SPARISCE dalla bacheca. I due stati che dimostrano che il servizio
-- funziona sono esattamente quelli che lo rendono invisibile, e al cittadino resta una vetrina di
-- soli problemi irrisolti. Su FixMyStreet (399.364 segnalazioni) chi vede risolta la propria prima
-- segnalazione ha il 54% di probabilità in più di tornare a segnalare; a Kampala il solo
-- riscontro di presa in carico ha dato +79% di partecipazione.
--
-- LA CORREZIONE. La bacheca mostra tre stati invece di uno:
--   · `pubblicata` e `in_carico` → 7 giorni dalla moderazione, come oggi;
--   · `risolta`                  → 30 giorni: è la prova che il servizio funziona, ed è anche la
--     meno delicata da tenere online, perché il problema non c'è più (scelta editoriale).
-- `moderato_at` viene riscritto a ogni cambio di stato, quindi la finestra riparte dal momento in
-- cui la segnalazione è stata presa in carico o chiusa, non dalla pubblicazione.
--
-- Attenzione al vocabolario del bot, che resta invariato: «risolta» (bottone ✔️) significa
-- RISOLTA e ora resta visibile; per togliere dalla bacheca un record già pubblicato c'è l'azione
-- «rimuovi», che lo riporta a `rifiutata` e cancella la foto. Le due cose non si confondono.

drop policy if exists "segn public read" on public.segnalazioni;
create policy "segn public read" on public.segnalazioni
  for select using (
    moderato_at is not null
    and (
      (stato in ('pubblicata', 'in_carico') and moderato_at > now() - interval '7 days')
      or (stato = 'risolta' and moderato_at > now() - interval '30 days')
    )
  );

-- ────────────────────────────────────────────────────────────────────────────────────────────
-- La nota del moderatore resta PRIVATA (e da oggi lo è davvero).
--
-- La 0051 concede `select (risposta, risposta_at)` al ruolo `authenticated` perché il proprietario
-- possa leggere la propria nota in «Le mie». Ma un grant di colonna vale per TUTTE le righe che
-- quel ruolo può leggere: già oggi un qualunque utente loggato può chiedere le note indirizzate ad
-- altri cittadini sulle segnalazioni in bacheca, e con la policy qui sopra il problema si
-- allargherebbe alle prese in carico e alle risolte — cioè proprio quelle che una nota ce l'hanno.
--
-- Quindi: niente più grant di colonna, e al proprietario le sue righe arrivano da una funzione che
-- filtra per `auth.uid()`. Su `animali` la revoca è secca: la colonna esiste ma nessuna schermata
-- la legge (gli annunci non mostrano note).

revoke select (risposta, risposta_at) on public.segnalazioni from authenticated;
revoke select (risposta, risposta_at) on public.animali      from authenticated;

create or replace function public.mie_segnalazioni()
returns table (
  id           uuid,
  categoria    text,
  descrizione  text,
  foto_path    text,
  lat          double precision,
  lon          double precision,
  via          text,
  nome         text,
  facebook     text,
  instagram    text,
  stato        text,
  risposta     text,
  risposta_at  timestamptz,
  moderato_at  timestamptz,
  created_at   timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select s.id, s.categoria, s.descrizione, s.foto_path, s.lat, s.lon, s.via, s.nome,
         s.facebook, s.instagram, s.stato, s.risposta, s.risposta_at, s.moderato_at, s.created_at
  from public.segnalazioni s
  where s.user_id = auth.uid()          -- senza sessione è null → nessuna riga
  order by s.created_at desc
  limit 100;
$$;

revoke all on function public.mie_segnalazioni() from public, anon;
grant execute on function public.mie_segnalazioni() to authenticated;

-- ────────────────────────────────────────────────────────────────────────────────────────────
-- VERIFICHE dopo l'esecuzione (chiave PUBBLICA):
--
--   -- la bacheca deve restituire anche gli stati in_carico e risolta:
--   curl '<url>/rest/v1/segnalazioni?select=id,stato,moderato_at&order=moderato_at.desc' -H 'apikey: <anon>'
--
--   -- e questa deve essere negata (prima, da loggati, rispondeva):
--   curl '<url>/rest/v1/segnalazioni?select=risposta' -H 'apikey: <anon>'
--
-- Per provare dal vivo il cambio di stato: dal bot, «📥 Presa in carico» su una segnalazione in
-- bacheca — prima spariva, ora deve restare con l'etichetta.
