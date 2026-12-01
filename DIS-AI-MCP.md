# Dış AI / Manuel / MCP üretim modu

Claude web aboneliği gerektirmeyen alternatif üretim yolu. İş açılırken mod sabitlenir; normal Claude işleri aynı kalır. Harici AI isteği geldiğinde üretim durumu korunur, diğer işler devam eder. Cevap geldiğinde aynı adım mevcut parser, kalite ve onay kapıları üzerinden tekrar çalışır. API anahtarları ve helper kimlik doğrulama değerleri görev paketine eklenmez.

## Manuel kullanım

Chrome kontrol masasında **Manuel AI / MCP** bölümünü aç. İsteğe bağlı konuyu yaz ve **Yeni dış AI işi** de. Mevcut boşta olan bir işi de dış AI moduna alabilirsin. Bekleyen görevi yenile ve promptu/bağlamı kopyala ya da **AI görev dosyasını indir**. JSON dosyasını ChatGPT'ye yükle; AI'dan belirtilen cevap biçimini dosya olarak iste. **AI cevap paketini içe aktar** ile yükle. Tek cevap için TXT/MD/JSON yükleme veya metni yapıştırma da var.

Dosya şeması: `{"version":1,"answers":[{"key":"externalAi.request.ytp_...","answer":"Ham AI cevabı"}]}`. Anahtarlar değişmemeli. Bir pakette birden fazla bekleyen iş yanıtlanabilir. Senaryo isteği beklerken indirilen toplu üretim dosyası kalite kontrolü, başlık/kapak paketleri ve Flow görsellerinin şablonlarını da taşır. AI aynı JSON dosyasına `futureAnswers: [{scriptKey,task,answer}]` ekleyebilir (`task`: `quality`, `titles`, `visual`). Bu cevaplar yalnızca nihai senaryo, kalite raporu ve kanal revizyonu eşleştiğinde kullanılır; senaryo değişirse yeni görev istenir. Operatör onayları korunur. Açıklama ve bölüm zamanları gerçek ses/SRT sonrasında ayrıca üretilir; gerçek araştırma ve konu seçimi gibi bağımlı adımlar önceden uydurulmaz.

## Codex (yerel MCP)

Kanalın start.bat dosyasını çalıştır ve Chrome uzantısını yeni sürümle yeniden yükle. PowerShell'de repo kökünden:

```powershell
$server = Join-Path (Get-Location) "ffmpeg-helper\mcp\sunucu.js"
codex mcp add yt-pipeline -- node "$server"
codex mcp list
```

Codex oturumunu yeniden aç. Önce `rehber`, `kanallar`, `saglik_kontrol(external_ai:true)` çağır. Sonra `yeni_video(external_ai:true, konu:"...")`. `bekle` veya `isler` kararı `ai_cevap` olduğunda `ai_istekleri(is_id)` ile gerçek görevi oku, cevabı üret, `ai_cevap(key,answer)` ile teslim et. Önceden açılmış bir iş için `ai_modu(is_id,enabled:true)` kullanılabilir. Dosya paketini MCP ile `ai_paket` üzerinden de teslim edebilirsin. Onaylar, Flow, ses ve montaj mevcut araçlarla devam eder; ücretli işlemler mevcut onay kapılarından geçer. CapCut Export düğmesi operatörde kalır.

Konu yenileme, çapa yenileme ve Shorts gibi sonradan başlatılan işlemlerde AI cevabı teslim edildikten sonra aynı komut yeniden çağrılır. Uzun video için ana akış otomatik devam eder.

## ChatGPT (uzaktan, özel bağlantı)

Mevcut stdio MCP sunucusu OpenAI Secure MCP Tunnel üzerinden bağlanabilir. Yerel yardımcının portunu internete açma. ChatGPT özel MCP erişimi ve Platform tunnel izinleri gerekir. Kurulum: https://developers.openai.com/api/docs/guides/secure-mcp-tunnels . Tunnel istemcisine yukarıdaki Node komutunun mutlak yolunu ver. Platform runtime anahtarını yerelde gir; sohbet ve git geçmişine koyma. ChatGPT Plugins > Add custom MCP server > Tunnel ile ilişkilendir. Bağlantıyı önce kanallar/isler araçlarıyla doğrula. Tunnel çağrılarının süre sınırı olduğundan uzun beklemelerde kısa sorgular ve uygun işlemlerde bekle:false kullan. Bu repo güncellemesi hesabında tunnel oluşturmamış ve canlı ChatGPT bağlantısını kurmamıştır.

## Kabul testi

1. İki farklı dış AI işi başlat, bekleyen görevlerin farklı iş kimlikleri olduğunu doğrula.
2. Birinin cevabını gönder; diğer işin cevabı ve durumu değişmemeli.
3. İşçinin yeniden yüklenmesinden sonra görev kimliğinin değişmediğini doğrula.
4. Hatalı veya kısa senaryo/görsel cevabının mevcut doğrulamadan geçmediğini kontrol et.
5. Manuel JSON ve MCP cevaplarının aynı kuyruğu beslediğini kontrol et.
6. Normal Claude işinin eski şekilde çalıştığını ve Flow/TTS onaylarının korunmuş olduğunu kontrol et.
