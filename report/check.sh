#!/usr/bin/env bash
# Builds the final report, converts it to PDF with LibreOffice and checks the brief's hard limits
# (A4, at most 4 pages before Appendix A, sections in order, repository URL and exact commit, no secrets).
# LibreOffice uses Liberation Serif, which has the same metrics as Times New Roman, so page breaks match Word.
#
#   pnpm report:check                                # the committed version (no credentials)
#   pnpm report:check --commit v1.2.1 --submission   # the submission copy (never commit it)
set -euo pipefail
cd "$(dirname "$0")/.."

for tool in soffice pdftotext pdfinfo; do
  command -v "$tool" >/dev/null || { echo "report:check needs $tool (LibreOffice and poppler-utils)" >&2; exit 2; }
done

name=Shadowgraph_Final_Report
[[ " $* " == *" --submission "* ]] && name+=_submission

pnpm -s exec tsx report/build-report.ts "$@"
soffice --headless --convert-to pdf --outdir report/out "report/out/$name.docx" >/dev/null 2>&1
pnpm -s exec tsx report/check-pdf.ts "report/out/$name.pdf" "$@"
