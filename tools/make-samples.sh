#!/usr/bin/env bash
# Membuat contoh PDF teks dan PDF "scan" dari fixture teks, untuk tes OCR & tes browser.
# Butuh: node + playwright, pdftoppm (poppler), ImageMagick.  Jalankan: bash tools/make-samples.sh
set -euo pipefail
cd "$(dirname "$0")/.."
F=tests/fixtures
node tools/txt2pdf.cjs $F/01-pengurus-benar.txt $F/01-pengurus-teks.pdf
T=$(mktemp -d)
pdftoppm -r 150 -gray -png $F/01-pengurus-teks.pdf $T/p
i=0
for p in $T/p-*.png; do
  i=$((i+1))
  # efek scan: sedikit miring, noise, kontras turun
  convert "$p" -background white -rotate 0.6 -attenuate 0.25 +noise Gaussian -level 8%,92% -quality 70 $T/s-$i.jpg
done
convert $T/s-*.jpg -compress jpeg -quality 70 $F/01-pengurus-scan.pdf
# foto per halaman; halaman 1 terbalik (180°) untuk tes deteksi orientasi
rm -f $F/01-foto-hal*.jpg
for j in $(seq 1 $i); do
  if [ $j = 1 ]; then convert $T/s-$j.jpg -rotate 180 -quality 70 $F/01-foto-hal$j.jpg; else cp $T/s-$j.jpg $F/01-foto-hal$j.jpg; fi
done
rm -rf $T
ls -la $F/*.pdf $F/*.jpg
node tools/txt2pdf.cjs $F/13-banyak-salah.txt $F/13-banyak-salah.pdf
