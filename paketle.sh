#!/bin/bash
# Uzantıyı yüklenebilir bir .zip olarak paketler.
#
# Chrome'a kurulum: chrome://extensions → "Geliştirici modu" açık → "Paketlenmemiş öğe yükle"
# ile doğrudan yt-extension/ klasörü seçilebilir. Bu betik arşivlemek/paylaşmak içindir:
# manifest sürümünü okur, testleri koşar ve dist/ altına sürümlü bir zip bırakır.
set -euo pipefail
cd "$(dirname "$0")"

SURUM=$(python3 -c 'import json;print(json.load(open("yt-extension/manifest.json"))["version"])')
CIKTI="dist/yt-pipeline-$SURUM.zip"

echo "YT Pipeline paketleniyor — sürüm $SURUM"
echo

echo "1) Testler"
npm test >/dev/null || { echo "   ✗ testler başarısız — paketleme durduruldu"; exit 1; }
echo "   ✓ tüm testler geçti"

echo "2) Sözdizimi kontrolü"
while IFS= read -r f; do
  node --check "$f" || { echo "   ✗ sözdizimi hatası: $f"; exit 1; }
done < <(find yt-extension -name "*.js")
node --check ffmpeg-helper/server.js
python3 -c 'import json;json.load(open("yt-extension/manifest.json"))'
echo "   ✓ tüm dosyalar geçerli"

echo "3) Manifest bütünlüğü"
python3 - <<'PY'
import json, os, sys
m = json.load(open("yt-extension/manifest.json"))
eksik = []
for boy, yol in list(m.get("icons", {}).items()) + list(m.get("action", {}).get("default_icon", {}).items()):
    if not os.path.exists(os.path.join("yt-extension", yol)):
        eksik.append(yol)
sw = m.get("background", {}).get("service_worker")
if sw and not os.path.exists(os.path.join("yt-extension", sw)):
    eksik.append(sw)
if eksik:
    print("   ✗ manifest var olmayan dosyalara işaret ediyor: " + ", ".join(eksik)); sys.exit(1)
print("   ✓ manifest referansları yerinde")
PY

echo "4) Arşiv"
mkdir -p dist
rm -f "$CIKTI"
# Referans görselleri ve editör artıkları uzantıya girmez; yalnız çalışma zamanı dosyaları.
(cd yt-extension && zip -q -r "../$CIKTI" . \
  -x "*.DS_Store" -x "*/.DS_Store" -x "ornek-metin.md" -x "referans foto/*")
echo "   ✓ $CIKTI ($(du -h "$CIKTI" | cut -f1))"

echo
echo "Kurulum: chrome://extensions → Geliştirici modu → 'Paketlenmemiş öğe yükle' → yt-extension/"
echo "Montaj servisi:  cd ffmpeg-helper && start.bat (Windows) ya da node server.js"
