-- Feedback-Formular (US-24, v3.0-a1b): Tabelle + eine Funktion zum Senden.
-- Nur hinein, nie heraus: mit dem öffentlichen Schlüssel lässt sich nichts lesen. Marcel liest im
-- Supabase-Dashboard (Table Editor → feedback). Ohne Konten gibt es keinen Herkunftsnachweis, deshalb
-- dieselben Bremsen wie bei fl_create: 30 neue pro Stunde (alle zusammen) → „rate“, 1000 insgesamt → „full“.
-- Beim Senden wird gelöscht, was älter als 12 Monate ist (so steht es in der Datenschutzerklärung).

create table public.feedback (
  id uuid primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  contact text check (char_length(contact) <= 120),
  app text check (char_length(app) <= 120),
  device text check (char_length(device) <= 120)
);
create index feedback_created_idx on public.feedback(created_at);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- p_id erzeugt die App. Kam die Antwort nicht an und es wird erneut gesendet, ersetzt der zweite
-- Aufruf den ersten, statt doppelt zu speichern.
create or replace function public.fb_send(p_id uuid, p_kind text, p_message text,
  p_contact text default null, p_app text default null, p_device text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_message text := left(trim(coalesce(p_message, '')), 2000);
begin
  if p_id is null then raise exception 'bad_id'; end if;
  if p_kind is null or p_kind not in ('bug', 'idea', 'other') then raise exception 'bad_kind'; end if;
  if v_message = '' then raise exception 'empty'; end if;
  delete from public.feedback where created_at < now() - interval '12 months';
  if not exists (select 1 from public.feedback where id = p_id) then
    if (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= 30 then raise exception 'rate'; end if;
    if (select count(*) from public.feedback) >= 1000 then raise exception 'full'; end if;
  end if;
  insert into public.feedback(id, kind, message, contact, app, device)
  values (p_id, p_kind, v_message, nullif(left(trim(p_contact), 120), ''), left(p_app, 120), left(p_device, 120))
  on conflict (id) do update set kind = excluded.kind, message = excluded.message, contact = excluded.contact,
    app = excluded.app, device = excluded.device;
end $$;

revoke all on function public.fb_send(uuid, text, text, text, text, text) from public;
grant execute on function public.fb_send(uuid, text, text, text, text, text) to anon, authenticated;
