-- The web server's role on hosted deployments (Supabase), so the setup is in code rather than only in the hosted
-- database (it was first created by hand; this migration reproduces that setup and is a no-op there).
--   - sg_app is NOT the table owner and has no BYPASSRLS, so row-level security (migration 003) applies to it.
--   - Every table gets one explicit policy for sg_app; the public REST roles (anon/authenticated) get none, so they
--     still see no rows.
--   - No TRUNCATE (it bypasses RLS); schema_migrations is read-only (the health check counts it).
--   - Locally the role is created without LOGIN: the worker and the local app connect as the owner. On a hosted
--     database, give it LOGIN and a password out of band (never in git), as `docs/deployment.md` describes.
do $$
declare t record;
begin
  if not exists (select 1 from pg_roles where rolname = 'sg_app') then
    create role sg_app nologin nosuperuser nocreatedb nocreaterole noinherit;
  end if;
  execute 'grant usage on schema public to sg_app';
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke truncate on public.%I from sg_app', t.tablename);
    execute format('drop policy if exists sg_app_all on public.%I', t.tablename);
    if t.tablename = 'schema_migrations' then
      execute format('revoke insert, update, delete on public.%I from sg_app', t.tablename);
      execute format('grant select on public.%I to sg_app', t.tablename);
      execute format('create policy sg_app_all on public.%I for select to sg_app using (true)', t.tablename);
    else
      execute format('grant select, insert, update, delete on public.%I to sg_app', t.tablename);
      execute format(
        'create policy sg_app_all on public.%I for all to sg_app using (true) with check (true)', t.tablename);
    end if;
  end loop;
  execute 'grant usage, select on all sequences in schema public to sg_app';
  execute 'grant select on v_files, v_people, v_file_people, v_file_links, v_flags to sg_app';
end $$;
