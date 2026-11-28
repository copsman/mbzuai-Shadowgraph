-- Curated, read-only surface for natural-language questions (ADR-006).
-- Model-generated SQL may reference ONLY these views and runs as role sg_readonly, which has
-- SELECT on these views and nothing else.

create or replace view v_files as
  select id as file_id, file_name, ext, file_type, size_bytes, sha256, title, author, last_modified_by,
         company, software, producer, camera_make, camera_model, page_count, revision,
         created_at, modified_at, category
  from files where extract_ok;

create or replace view v_people as
  select p.id as person_id, p.display_name as name, p.name_norm as normalized_name, p.is_generic,
         p.file_count, p.identity_id, i.display_name as identity_name
  from persons p left join identities i on i.id = p.identity_id;

create or replace view v_file_people as
  select e.src_id as file_id, e.dst_id as person_id, e.rule as role, e.generic
  from edges e where e.src_type = 'file' and e.dst_type = 'person';

create or replace view v_file_links as
  select e.src_id as file_a, e.dst_id as file_b, e.rule as link_type, e.evidence
  from edges e where e.src_type = 'file' and e.dst_type = 'file';

create or replace view v_flags as
  select file_id, rule as flag, detail from flags;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'sg_readonly') then
    create role sg_readonly login nosuperuser nocreatedb nocreaterole noinherit;
  end if;
end $$;

alter role sg_readonly set default_transaction_read_only = on;
alter role sg_readonly set statement_timeout = '3s';
revoke all on all tables in schema public from sg_readonly;
grant usage on schema public to sg_readonly;
grant select on v_files, v_people, v_file_people, v_file_links, v_flags to sg_readonly;
