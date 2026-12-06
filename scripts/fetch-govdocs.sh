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
# Portable on Linux and macOS: wc -c instead of GNU stat -c, shasum when sha256sum is missing.
size() { wc -c < "$1" | tr -d ' '; }
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
for n in $(seq "$FIRST" "$LAST"); do
  t=$(printf "%03d" "$n"); f="$DEST/$t.zip"; url="$BASE/$t.zip"
  expected=$(curl -sfI "$url" | awk 'tolower($1)=="content-length:"{print $2}' | tr -d '\r')
  if [[ -f "$f" && $(size "$f") == "$expected" ]]; then echo "skip $t (already complete)"; continue; fi
  for attempt in 1 2 3 4; do
    echo "download $t (attempt $attempt, $expected bytes)"
    if curl -sfL --retry 3 -C - -o "$f" "$url" && [[ $(size "$f") == "$expected" ]]; then break; fi
    sleep $((attempt * 5))
  done
  [[ -f "$f" && $(size "$f") == "$expected" ]] || { echo "FAILED $t" >&2; exit 1; }
  echo "$(sha256 "$f")  $t.zip" >> "$DEST/SHA256SUMS"
done
echo "done: threads $FIRST..$LAST in $DEST"
