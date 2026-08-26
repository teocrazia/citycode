-- 0042 — Contatti social pubblici (Facebook/Instagram) per le segnalazioni.
-- Speculare alla 0040 (animali). I contatti social sono PUBBLICI; il recapito resta privato.

alter table public.segnalazioni add column if not exists facebook text;
alter table public.segnalazioni add column if not exists instagram text;

-- Grant a livello colonna (dopo la 0022 le select sono per-colonna):
-- facebook/instagram sono pubblici, recapito NO.
grant select (facebook, instagram) on public.segnalazioni to anon, authenticated;
