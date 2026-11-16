#!/bin/sh
cd "/c/Users/Tekeli/Desktop/nich radar"
V="/c/Users/Tekeli/Desktop/Youtube Pipeline/kanalanalizleri/veri"
for ad in yukseklik simulasyon istatistik emekli karar marka turistik; do
  echo "== $ad $(date +%H:%M)"
  node node_modules/tsx/dist/cli.mjs packages/innertube/tools/nis-tara.ts "$V/asya-en-$ad-config.json" "$V/asya-en-$ad-2026-11-15.json" 2>&1 | grep -v "^\s*$" | tail -3
done
echo "== hepsi bitti $(date +%H:%M)"
