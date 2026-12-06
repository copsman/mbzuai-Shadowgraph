-- Least privilege for the web server's role sg_app. Migration 006 granted it SELECT, INSERT, UPDATE and DELETE on
-- every table with a `for all ... using (true) with check (true)` policy, so neither the grants nor row-level
-- security limited what the web app could change. The web app reads every table but writes only:
--   - INSERT: ask_log, search_log, llm_calls (the model call log), cases, identity_feedback, study_events,
--     sus_responses;
--   - UPDATE of the columns its upserts and updates set: identity_feedback (verdict, user_ref, note, created_at),
--     study_events (started_at, finished_at, answer, condition), sus_responses (answers, score), and edges
--     (explanation, explanation_source: the cached link explanation);
--   - no DELETE and no TRUNCATE anywhere. The graph tables are written by the worker, as the owner.
-- So this migration revokes everything sg_app holds on the public tables, views and sequences, then grants back
-- SELECT on every table and the five query views, exactly the writes above, and USAGE on the sequences of the tables
-- it inserts into. Each table keeps one sg_app policy: `for all` where the web app writes, `for select` elsewhere, so
-- RLS also refuses a write that a later grant allows by mistake. packages/db/test/rls.int.test.ts runs every web
-- write function as sg_app, so a missing grant fails there rather than in production.
-- Idempotent. It does not change LOGIN or the password, which are set out of band on the hosted database (006).
revoke all on all tables in schema public from sg_app; -- tables and views; also clears column grants
revoke all on all sequences in schema public from sg_app;
grant usage on schema public to sg_app;

do $$
declare
  t record;
  writes constant text[] := array['ask_log', 'search_log', 'llm_calls', 'cases', 'identity_feedback',
                                  'study_events', 'sus_responses', 'edges'];
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('grant select on public.%I to sg_app', t.tablename);
    execute format('drop policy if exists sg_app_all on public.%I', t.tablename);
    if t.tablename = any(writes) then
      execute format(
        'create policy sg_app_all on public.%I for all to sg_app using (true) with check (true)', t.tablename);
    else
      execute format('create policy sg_app_all on public.%I for select to sg_app using (true)', t.tablename);
    end if;
  end loop;
end $$;

grant insert on ask_log, search_log, llm_calls, cases, identity_feedback, study_events, sus_responses to sg_app;
grant usage on sequence ask_log_id_seq, search_log_id_seq, llm_calls_id_seq, cases_id_seq, identity_feedback_id_seq,
  study_events_id_seq, sus_responses_id_seq to sg_app;
grant update (verdict, user_ref, note, created_at) on identity_feedback to sg_app;
grant update (started_at, finished_at, answer, condition) on study_events to sg_app;
grant update (answers, score) on sus_responses to sg_app;
grant update (explanation, explanation_source) on edges to sg_app;
grant select on v_files, v_people, v_file_people, v_file_links, v_flags to sg_app;
