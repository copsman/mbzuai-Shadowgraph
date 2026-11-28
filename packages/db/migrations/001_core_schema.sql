-- Shadowgraph core schema. Plain PostgreSQL (>=15): runs on local Postgres and on Supabase.
-- Graph model: files connect to hub nodes (person, software, device); file<->file edges only for
-- exact duplicates and same-device/software creation within a short window (see ADR-001).

create table if not exists pipeline_runs (
  id           bigserial primary key,
  stage        text not null,                -- extract | load | link | identities | categorize | flags | explain | eval:*
  git_sha      text,
  config_hash  text,
  params       jsonb not null default '{}',
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null default 'running' check (status in ('running','ok','failed')),
  counts       jsonb not null default '{}',
  errors       jsonb not null default '{}'
);

create table if not exists files (
  id                bigserial primary key,
  source_path       text not null unique,      -- e.g. govdocs1/000/000123.pdf
  file_name         text not null,
  ext               text,
  file_type         text,                      -- ExifTool FileType (PDF, DOC, JPEG, ...)
  mime_type         text,
  size_bytes        bigint,
  sha256            char(64) not null,
  title             text,
  subject           text,
  author            text,
  last_modified_by  text,
  company           text,
  creator_tool      text,
  producer          text,
  software          text,                      -- normalized authoring software label
  camera_make       text,
  camera_model      text,
  page_count        integer,
  revision          integer,
  word_count        integer,
  created_at        timestamptz,               -- embedded metadata, never filesystem time
  modified_at       timestamptz,
  extract_ok        boolean not null,
  extract_error     text,
  raw               jsonb not null default '{}',
  category          text,
  category_confidence real,
  category_source   text,                      -- jev-1.14.0 | gpt-... | rules
  run_id            bigint references pipeline_runs(id)
);
create index if not exists files_sha256_idx on files(sha256);
create index if not exists files_created_idx on files(created_at);
create index if not exists files_category_idx on files(category);
create index if not exists files_type_idx on files(file_type);
create index if not exists files_search_idx on files using gin (
  to_tsvector('simple', coalesce(file_name,'') || ' ' || coalesce(title,'') || ' ' || coalesce(author,'') || ' ' ||
              coalesce(last_modified_by,'') || ' ' || coalesce(company,'') || ' ' || coalesce(software,''))
);

create table if not exists identities (
  id            bigserial primary key,
  display_name  text not null,
  member_count  integer not null default 1,
  file_count    integer not null default 0
);

create table if not exists persons (
  id            bigserial primary key,
  name_norm     text not null unique,          -- normalized form used for matching
  display_name  text not null,                 -- most frequent raw spelling
  variants      text[] not null default '{}',
  is_generic    boolean not null default false,
  generic_reason text,
  file_count    integer not null default 0,
  identity_id   bigint references identities(id) on delete set null
);
create index if not exists persons_identity_idx on persons(identity_id);

create table if not exists software (
  id            bigserial primary key,
  name_norm     text not null unique,
  display_name  text not null,
  is_generic    boolean not null default false,
  file_count    integer not null default 0
);

create table if not exists devices (
  id            bigserial primary key,
  make          text not null,
  model         text not null,
  file_count    integer not null default 0,
  unique (make, model)
);

-- Every edge carries the metadata fields that justify it (ADR-002).
create table if not exists edges (
  id            bigserial primary key,
  src_type      text not null check (src_type in ('file','person','software','device','identity')),
  src_id        bigint not null,
  dst_type      text not null check (dst_type in ('file','person','software','device','identity')),
  dst_id        bigint not null,
  rule          text not null,                 -- authored_by | last_modified_by | created_with | captured_with | duplicate_of | created_near | same_person
  generic       boolean not null default false,-- hidden by default (generic-value filter, ADR-003)
  evidence      jsonb not null,                -- {fields:[{file_id, field, value}], detail:{...}}
  score         real,
  explanation   text,
  explanation_source text,
  unique (src_type, src_id, dst_type, dst_id, rule)
);
create index if not exists edges_src_idx on edges(src_type, src_id);
create index if not exists edges_dst_idx on edges(dst_type, dst_id);
create index if not exists edges_rule_idx on edges(rule);

-- Identity resolution decisions for candidate pairs produced by blocking.
create table if not exists identity_decisions (
  id            bigserial primary key,
  person_a      bigint not null references persons(id) on delete cascade,
  person_b      bigint not null references persons(id) on delete cascade,
  source        text not null,                 -- jev-1.14.0 | gpt-... | baseline-jw
  decision      text not null check (decision in ('same','review','different')),
  p_same        real,
  detail        jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  unique (person_a, person_b, source)
);

create table if not exists flags (
  id            bigserial primary key,
  file_id       bigint not null references files(id) on delete cascade,
  rule          text not null,
  detail        jsonb not null default '{}',
  source        text not null default 'rules',
  unique (file_id, rule)
);

-- Observability: every model call, NL question and search is logged.
create table if not exists llm_calls (
  id            bigserial primary key,
  provider      text not null,                 -- typesafe | openai
  model         text not null,
  task          text not null,
  prompt_version text not null,
  cache_hit     boolean not null default false,
  latency_ms    integer,
  input_tokens  integer,
  output_tokens integer,
  cost_usd      numeric(12,6),
  error         text,
  created_at    timestamptz not null default now()
);
create index if not exists llm_calls_task_idx on llm_calls(task, created_at);

create table if not exists ask_log (
  id            bigserial primary key,
  user_ref      text,
  question      text not null,
  outcome       text not null,                 -- answered | refused | blocked | error
  blocked_layer text,                          -- screen | validator | database | null
  sql           text,
  row_count     integer,
  latency_ms    integer,
  error         text,
  created_at    timestamptz not null default now()
);

create table if not exists search_log (
  id            bigserial primary key,
  user_ref      text,
  query         text,
  filters       jsonb not null default '{}',
  result_count  integer,
  latency_ms    integer,
  created_at    timestamptz not null default now()
);

-- User study (real participants only). Simulated-user runs are stored separately in eval/results.
create table if not exists study_events (
  id               bigserial primary key,
  participant_code text not null,
  condition        text not null check (condition in ('shadowgraph','spreadsheet')),
  task_set         text not null,
  task_id          text not null,
  started_at       timestamptz not null,
  finished_at      timestamptz,
  answer           text,
  created_at       timestamptz not null default now(),
  unique (participant_code, task_id)
);

create table if not exists sus_responses (
  id               bigserial primary key,
  participant_code text not null,
  condition        text not null,
  answers          integer[] not null,
  score            real not null,
  created_at       timestamptz not null default now(),
  unique (participant_code, condition)
);
