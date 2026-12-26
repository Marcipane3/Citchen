-- 20_feedback.sql — Tests für das Feedback-Formular. Nutzt tests.ok / tests.expect_error aus 10_friend_inbox.sql.

/* ---------- 1. anon kann senden, aber nichts lesen oder direkt schreiben ---------- */
set role anon;
select public.fb_send('00000000-0000-0000-0000-000000000001', 'bug', '  Timer piept nicht  ', ' anna@example.com ', 'build · citchen.de', 'Android 16');
select tests.expect_error('select * from public.feedback', 'permission denied%');
select tests.expect_error($q$insert into public.feedback(id, kind, message) values (gen_random_uuid(), 'bug', 'x')$q$, 'permission denied%');
select tests.expect_error('delete from public.feedback', 'permission denied%');
select tests.expect_error($q$select public.fb_send(gen_random_uuid(), 'bug', '   ')$q$, 'empty');
select tests.expect_error($q$select public.fb_send(gen_random_uuid(), 'spam', 'x')$q$, 'bad_kind');
select tests.expect_error($q$select public.fb_send(null, 'bug', 'x')$q$, 'bad_id');
reset role;
select tests.ok((select (message, contact, app) = ('Timer piept nicht', 'anna@example.com', 'build · citchen.de') from public.feedback), 'getrimmt gespeichert');

/* ---------- 2. Erneut senden ersetzt; zu lange Texte werden gekürzt ---------- */
set role anon;
select public.fb_send('00000000-0000-0000-0000-000000000001', 'idea', repeat('x', 5000), '');
reset role;
select tests.ok((select count(*) = 1 and min(kind) = 'idea' and min(char_length(message)) = 2000 and min(contact) is null from public.feedback), 'eine Zeile, neuer Stand');

/* ---------- 3. Bremse: 30 pro Stunde; ein erneutes Senden geht trotzdem ---------- */
insert into public.feedback(id, kind, message) select gen_random_uuid(), 'bug', 'x' from generate_series(1, 29);
set role anon;
select tests.expect_error($q$select public.fb_send(gen_random_uuid(), 'bug', 'x')$q$, 'rate');
select public.fb_send('00000000-0000-0000-0000-000000000001', 'bug', 'noch einmal');
reset role;

/* ---------- 4. Höchstens 1000; älter als 12 Monate wird beim Senden gelöscht ---------- */
delete from public.feedback;
insert into public.feedback(id, kind, message, created_at) select gen_random_uuid(), 'bug', 'x', now() - interval '2 days' from generate_series(1, 1000);
set role anon;
select tests.expect_error($q$select public.fb_send(gen_random_uuid(), 'bug', 'x')$q$, 'full');
reset role;
update public.feedback set created_at = now() - interval '13 months';
set role anon;
select public.fb_send(gen_random_uuid(), 'bug', 'neu');
reset role;
select tests.ok((select count(*) = 1 and min(message) = 'neu' from public.feedback), 'altes Feedback ist weg');
delete from public.feedback;
