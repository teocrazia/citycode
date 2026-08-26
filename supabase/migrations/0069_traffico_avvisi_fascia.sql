-- Traffico: le notifiche seguono l'ISCRITTO, non più l'istante in cui l'evento compare.
--
-- IL BUCO. La notifica partiva solo alla transizione (`eventoCritico && !incidente`), e il filtro
-- sulle fasce orarie stava DENTRO quel blocco: chi in quel momento era fuori dalla propria fascia
-- veniva saltato con un `continue`, e siccome il blocco non veniva più eseguito per quell'evento,
-- non lo riceveva mai più.
--
-- Caso reale: una strada chiude alle 5:30. Chi ha scelto la sola fascia 7-10 (il pendolare, cioè
-- proprio chi quella fascia l'ha scelta per sapere com'è la strada quando esce di casa) viene
-- saltato perché alle 5:30 siamo in fascia "notte". Alle 7:00 l'evento non è più "nuovo", quindi
-- nessuno lo riconsidera: alle 7:30 trova la strada chiusa senza essere stato avvisato.
-- Non è un caso limite: cantieri e chiusure programmate iniziano tipicamente di notte o all'alba,
-- e la fascia "notte" da sola copre undici ore.
--
-- LA CORREZIONE. Due date. Sulla tratta, da quando è in corso l'evento attuale; sull'iscrizione,
-- quando quella persona è stata avvisata l'ultima volta. A ogni giro si avvisa chi è in fascia
-- ADESSO e non è ancora stato avvisato per QUELL'evento. Chi era fuori fascia lo riceve appena la
-- sua fascia si apre; chi l'ha già ricevuto non lo riceve due volte; un evento nuovo riapre il
-- giro per tutti.
--
-- ⚠️ Non tocca `livello`/`descrizione`/`stato_segmenti`: i tre colori dell'intensità in app
-- restano esattamente come sono. Qui si ragiona solo di notifiche.

alter table public.traffico
  add column if not exists evento_dal timestamptz;

comment on column public.traffico.evento_dal is
  'Da quando è in corso l''evento critico attuale (null se la tratta è libera). Serve a capire chi è già stato avvisato di questo evento.';

alter table public.traffico_iscrizioni
  add column if not exists avvisato_at timestamptz;

comment on column public.traffico_iscrizioni.avvisato_at is
  'Ultimo avviso mandato a questa iscrizione. Confrontato con traffico.evento_dal per non ripetere lo stesso evento.';

-- Le tratte già in evento quando questa migration viene eseguita: si assume che l'evento sia
-- cominciato ora, così nessuno riceve una raffica di notifiche arretrate al primo giro.
update public.traffico set evento_dal = now() where incidente and evento_dal is null;

-- verifica:
-- select id, incidente, evento_dal from public.traffico order by id;
