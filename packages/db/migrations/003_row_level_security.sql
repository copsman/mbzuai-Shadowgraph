-- Defense in depth for hosted (Supabase) deployments.
-- 1) Enable RLS on every table with NO policies for the public REST roles (anon/authenticated),
--    so they cannot read or write any row. On the hosted database the web server connects as
--    sg_app, which is not the owner, is subject to RLS and has one policy per table (migration 006).
--    The worker, and the web server in a local setup, connect as the table owner, which RLS does
--    not restrict.
-- 2) The query views keep the default (owner-rights) behaviour so sg_readonly can read them
--    without any table privileges; their SELECT grant is revoked from the REST roles.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on v_files, v_people, v_file_people, v_file_links, v_flags from anon, authenticated';
  end if;
end $$;
