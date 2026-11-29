#!/usr/bin/env bash
# Exports the baseline condition for the user study: all parsed files' metadata as one CSV.
set -euo pipefail
psql "${DATABASE_URL:-postgres://shadowgraph:shadowgraph@localhost:54329/shadowgraph}" -c "\copy (select file_name, file_type, title, author, last_modified_by, company, software, camera_make, camera_model, page_count, created_at, modified_at, size_bytes, sha256 from files where extract_ok order by file_name) to 'data/study/metadata.csv' with csv header"
