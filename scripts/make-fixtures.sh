#!/usr/bin/env bash
# Regenerates fixtures/files: small files with KNOWN metadata used by integration tests.
# Requires ImageMagick (convert) and the ExifTool bundled with exiftool-vendored.
set -euo pipefail
cd "$(dirname "$0")/../fixtures/files"
ET=$(ls -d ../../node_modules/.pnpm/exiftool-vendored.pl@*/node_modules/exiftool-vendored.pl/bin/exiftool | head -1)
rm -f ./*
pdf() { # minimal valid one-page PDF (Pillow writes a correct xref table)
  python3 -c "from PIL import Image; Image.new('RGB', (20, 20), 'white').save('$1')"
}
pdf report_a.pdf
"$ET" -q -overwrite_original -PDF:Author="Smith, John" -PDF:Title="Annual Water Quality Report" -PDF:Creator="Microsoft Word - report.doc" -PDF:Producer="Acrobat Distiller 6.0 (Windows)" -PDF:CreateDate="2005:03:01 10:00:00" -PDF:ModifyDate="2005:03:01 10:30:00" report_a.pdf
pdf report_b.pdf
"$ET" -q -overwrite_original -PDF:Author="jsmith" -PDF:Title="Water Quality Appendix" -PDF:Creator="Microsoft Word - appendix.doc" -PDF:Producer="Acrobat Distiller 6.0 (Windows)" -PDF:CreateDate="2005:03:01 10:06:00" -PDF:ModifyDate="2005:03:01 10:07:00" report_b.pdf
cp report_a.pdf report_a_copy.pdf
pdf generic.pdf
"$ET" -q -overwrite_original -PDF:Author="Administrator" -PDF:Producer="Acrobat Distiller 6.0 (Windows)" -PDF:CreateDate="2006:07:01 09:00:00" generic.pdf
pdf bad_dates.pdf
"$ET" -q -overwrite_original -PDF:Author="Mary Jones" -PDF:CreateDate="2004:05:02 12:00:00" -PDF:ModifyDate="2004:05:01 12:00:00" bad_dates.pdf
convert -size 16x16 xc:steelblue photo_1.jpg
convert -size 16x16 xc:tomato photo_2.jpg
"$ET" -q -overwrite_original -Make="Canon" -Model="Canon EOS 10D" -Artist="Mary Jones" -DateTimeOriginal="2004:06:01 14:00:00" -CreateDate="2004:06:01 14:00:00" photo_1.jpg
"$ET" -q -overwrite_original -Make="Canon" -Model="Canon EOS 10D" -Artist="M. Jones" -DateTimeOriginal="2004:06:01 14:04:00" -CreateDate="2004:06:01 14:04:00" photo_2.jpg
head -c 512 /dev/urandom > unknown.bin
printf 'plain text without metadata\n' > notes.txt
ls -la
