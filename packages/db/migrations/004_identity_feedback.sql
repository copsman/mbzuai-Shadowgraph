-- Human-in-the-loop identity resolution (US-19): an analyst accepts or rejects an uncertain merge.
-- Pairs are stored by persons.name_norm (stable across graph rebuilds, unlike persons.id); the next
-- `sg identities` run turns "same" into a must-link and "different" into a cannot-link.
create table if not exists identity_feedback (
  id          bigserial primary key,
  name_a      text not null,
  name_b      text not null,
  verdict     text not null check (verdict in ('same', 'different')),
  user_ref    text,
  note        text,
  created_at  timestamptz not null default now(),
  check (name_a < name_b),
  unique (name_a, name_b)
);

alter table identity_feedback enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'sg_app') then
    grant select, insert, update, delete on identity_feedback to sg_app;
    grant usage, select on sequence identity_feedback_id_seq to sg_app;
    drop policy if exists sg_app_all on identity_feedback;
    create policy sg_app_all on identity_feedback for all to sg_app using (true) with check (true);
  end if;
end $$;
