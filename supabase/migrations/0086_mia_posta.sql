-- 0086 — «La mia posta»: tutto quello che un cittadino ha inviato, in un elenco solo (26/09/2026).
--
-- Finora per rivedere i propri invii bisognava girare fra le sezioni: segnalazioni in una scheda,
-- annunci animali in un'altra, eventi proposti altrove, suggerimenti da nessuna parte. E le
-- risposte della moderazione si vedevano solo entrando nel punto giusto.
--
-- Questa funzione mette insieme i sei tipi di invio per l'utente collegato. È SECURITY DEFINER e
-- filtra su auth.uid(): il token della sessione è l'unica cosa che decide cosa torna. Serve anche
-- perché `risposta` non è leggibile per colonna (un grant di colonna varrebbe per tutte le righe
-- visibili, quindi anche per le note indirizzate ad altri).
--
-- `novita_at` è il momento dell'ultima cosa successa su quell'invio (risposta o moderazione): il
-- pallino sull'icona della posta conta gli invii con `novita_at` più recente dell'ultima apertura.

create or replace function public.mia_posta()
returns table (
  tipo        text,
  id          uuid,
  titolo      text,
  dettaglio   text,
  stato       text,
  risposta    text,
  risposta_at timestamptz,
  created_at  timestamptz,
  novita_at   timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  with tutto as (
    select 'segnalazioni'::text as tipo, s.id,
           coalesce(nullif(s.categoria, ''), 'Segnalazione') as titolo,
           left(s.descrizione, 140) as dettaglio,
           s.stato, s.risposta, s.risposta_at, s.created_at,
           greatest(s.created_at, coalesce(s.risposta_at, s.created_at), coalesce(s.moderato_at, s.created_at)) as novita_at
      from public.segnalazioni s where s.user_id = auth.uid()
    union all
    select 'animali', a.id,
           coalesce(nullif(a.specie, ''), 'Annuncio'),
           left(a.descrizione, 140),
           a.stato, a.risposta, a.risposta_at, a.created_at,
           greatest(a.created_at, coalesce(a.risposta_at, a.created_at), coalesce(a.moderato_at, a.created_at))
      from public.animali a where a.user_id = auth.uid()
    union all
    select 'eventi', e.id, e.titolo, left(coalesce(e.descrizione, ''), 140),
           e.stato, null, null, e.created_at,
           greatest(e.created_at, coalesce(e.moderato_at, e.created_at))
      from public.eventi e where e.user_id = auth.uid()
    union all
    select 'luoghi', l.id, l.nome, left(coalesce(l.descrizione, ''), 140),
           l.stato, null, null, l.created_at,
           greatest(l.created_at, coalesce(l.moderato_at, l.created_at))
      from public.luoghi_proposti l where l.user_id = auth.uid()
    union all
    select 'comunicati', c.id, c.titolo, left(coalesce(c.testo, ''), 140),
           c.stato, null, null, c.created_at,
           greatest(c.created_at, coalesce(c.moderato_at, c.created_at))
      from public.comunicati c where c.user_id = auth.uid()
    union all
    select 'feedback', f.id,
           case f.tipo when 'bug' then 'Errore segnalato' when 'idea' then 'Suggerimento' else coalesce(f.tipo, 'Messaggio') end,
           left(f.messaggio, 140),
           f.stato, f.risposta, f.risposta_at, f.created_at,
           greatest(f.created_at, coalesce(f.risposta_at, f.created_at))
      from public.feedback f where f.user_id = auth.uid()
  )
  select * from tutto order by novita_at desc limit 300;
$$;

revoke all on function public.mia_posta() from public, anon;
grant execute on function public.mia_posta() to authenticated;
