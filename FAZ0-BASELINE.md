# Faz 0 — Engine baseline

Amaç: mevcut üretim kalitesini ve davranışını değiştirmeden darboğazları ölçmek. Bu PR recovery, retry, model, prompt, GPU kilidi veya scheduler davranışını değiştirmez.

## Windows'ta kullanım

Her helper'ı normal başlatma komutundan önce PowerShell'de:

```powershell
$env:YTP_BASELINE = "1"
# Mevcut kanal başlatma betiğini AYNI terminalden çalıştır (port/kanal ayarları değişmesin).
```

CMD için: `set YTP_BASELINE=1`. Ayarı kaldırmak için PowerShell: `Remove-Item Env:YTP_BASELINE`. Helper yeniden başlatılmadan değişiklik uygulanmaz. Uzantıyı yeniden yüklemek gerekmez; bu faz helper tarafındadır. Helper başlarken [baseline] ile dosya yolunu yazar. Her port ve süreç ayrı dosya kullanır. Loglar gitignore kapsamındaki .mcp/baseline altında; süreç başına 10 MiB sınırı, 256 bekleyen yazı sınırı vardır. Disk hatasında ölçüm durur, üretim durmaz; logu silmek/arsivlemek operatöre aittir.

## Ölçüm planı

1. Normal üretim: en az üç uzun video, mümkünse iki dil/kanal. Aynı model, ses, prompt ve kalite ayarları korunur.
2. MCP: normal komutlar, boşta bekleme ve helper/Chrome restart gözlemleri. Aktif ücretli işleri zorla kesme; kontrollü kesinti yalnız test işinde.
3. TTS: ses ve Whisper süreleri, GPU kilidi bekleme yoklamaları, eşleşme oranı. Task Manager'dan CPU, GPU, VRAM ve Python süreç RAM değerlerini ayrıca kaydet. GPU/VRAM ve Python CPU otomatik ölçülmez; helper CPU tek başına tüm motor CPU'su değildir.
4. `node tools/baseline-ozet.cjs` ile p50/p95/max, eksik sonuç ve hata sayıları çıkar. p95 küçük örnekte anlamlı olmayabilir. Uzun HTTP isteği süresi kuyruk + işlem + cevap gönderimi içerebilir. TTS GPU wait sayısı iş sayısı değil yoklama sayısıdır. Açık sonuçlar halen çalışıyor olabilir; log sınırı ve süreç restartı da eksik kayıt üretebilir.
5. Faz 1 öncesi tablo: MCP queue ve execution p95, TTS/Whisper p50/p95, ses süresi, eşleşme, GPU wait sayısı, helper RSS, event loop p95, restart öncesi/sonrası iş durumu. Kalite karşılaştırması için aynı metinler ve manuel ses kontrolü.

Loglarda senaryo, prompt, ses dosyası yolu, komut içeriği, hata metni veya token bulunmaz. Runtime id'leri yalnızca ölçüm korelasyonu içindir; MCP id ve yerel TTS id farklıdır. Bir job'ın tüm adımlarını henüz birleştirmez. Uzantının var olan telemetrisi bu PR'da değişmez. Gerçek sistem ölçümleri yerel makinede alınmalıdır.
