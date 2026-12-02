-- Saved investigations (US-24): a scenario's inputs, a snapshot of its results, the summary and the analyst's notes.
create table if not exists cases (
  id          bigserial primary key,
  scenario    text not null check (scenario in ('leak', 'author', 'footprint', 'tampering')),
  title       text not null check (length(title) between 1 and 200),
  inputs      jsonb not null default '{}',
  results     jsonb not null default '{}',
  summary     text,
  notes       text,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists cases_created_idx on cases (created_at desc);

alter table cases enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'sg_app') then
    grant select, insert, update, delete on cases to sg_app;
    grant usage, select on sequence cases_id_seq to sg_app;
    drop policy if exists sg_app_all on cases;
    create policy sg_app_all on cases for all to sg_app using (true) with check (true);
  end if;
end $$;
