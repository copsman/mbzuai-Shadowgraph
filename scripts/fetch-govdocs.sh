#!/usr/bin/env bash
# Download Govdocs1 zip "threads" (1,000 files each) from the public Digital Corpora S3 mirror.
# Usage: scripts/fetch-govdocs.sh [FIRST] [LAST] [DEST]
#   FIRST/LAST: thread numbers (default 0..19 = the 20,000-file sample used in the report)
#   DEST:       download directory (default ./.data/zips; git-ignored)
# Idempotent: a zip that already exists with the expected size is skipped. Each zip's SHA-256 is
# appended to DEST/SHA256SUMS so the exact inputs can be compared with data/govdocs1-SHA256SUMS.
set -euo pipefail
FIRST=${1:-0}; LAST=${2:-19}; DEST=${3:-./.data/zips}
BASE="https://digitalcorpora.s3.amazonaws.com/corpora/files/govdocs1/zipfiles"
mkdir -p "$DEST"
for n in $(seq "$FIRST" "$LAST"); do
  t=$(printf "%03d" "$n"); f="$DEST/$t.zip"; url="$BASE/$t.zip"
  expected=$(curl -sfI "$url" | awk 'tolower($1)=="content-length:"{print $2}' | tr -d '\r')
  if [[ -f "$f" && $(stat -c %s "$f") == "$expected" ]]; then echo "skip $t (already complete)"; continue; fi
  for attempt in 1 2 3 4; do
    echo "download $t (attempt $attempt, $expected bytes)"
    if curl -sfL --retry 3 -C - -o "$f" "$url" && [[ $(stat -c %s "$f") == "$expected" ]]; then break; fi
    sleep $((attempt * 5))
  done
  [[ $(stat -c %s "$f") == "$expected" ]] || { echo "FAILED $t" >&2; exit 1; }
  echo "$(sha256sum "$f" | cut -d' ' -f1)  $t.zip" >> "$DEST/SHA256SUMS"
done
echo "done: threads $FIRST..$LAST in $DEST"
