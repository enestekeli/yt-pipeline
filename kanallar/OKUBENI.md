# Kanallar

Her kanalın kimliği, prompt override'ları ve iş arşivi burada — **diskte**, görünür halde.

Bu klasörün içeriği **Git'e gitmez.** Repo boru hattıdır, kanal anlık görüntüsü değil: Git'ten
başka bir makineye kurulum yapıldığında eski kanalın adı, nişi, görsel dili ve metinleri
oraya sızmaz. `.gitignore` yalnızca iskeleti (`.gitkeep` + bu dosya) commit eder.

## Yapı

```
kanallar/
└─ <kanal-adi>/
   ├─ ayarlar.json              kanal kimliği ve format ayarları
   ├─ promptlar/                yalnızca ÖZELLEŞTİRİLMİŞ promptlar
   │  ├─ konu.txt
   │  └─ senaryo.txt
   ├─ referans/                 stil referans görselleri
   └─ isler/
      └─ 2026-09-08_bir-video/
         ├─ 01-konu.json        seçilen fikir + elenen 14 öneri
         ├─ 02-senaryo.txt
         ├─ 03-basliklar.json   20 öneri + seçilen A/B/C
         ├─ 04-gorsel-promptlar.txt
         └─ meta.json           tarih, model, süre
```

Klasör adı: küçük harf, rakam, `.` `-` `_`. Türkçe harf ve boşluk kullanma — iki farklı
dosya sisteminde aynı kanal iki klasöre bölünür.

## Neden promptlar ayrı .txt dosyalarında

`ayarlar.json` içine kaçış dizileriyle sıkıştırılmış 60 satırlık bir prompt elle
düzenlenemez — bu özelliğin var olma sebebi ise tam olarak elle düzenlenebilmesi.
Okunurken tekrar `ayarlar.promptlar` altında birleştirilir, uzantı tarafındaki sözleşme
değişmez.

`promptlar/` içinde **yalnızca özelleştirdiğin promptlar** durur. Bir dosyayı silmek =
o promptu koddaki varsayılana döndürmek. Boş bırakmak da aynı şeyi yapar (helper dosyayı
siler), böylece klasörde hangisinin gerçekten değiştirildiği tek bakışta görünür.

## Asıl kaynak disk

Uzantı açılışta kanal profilini helper üzerinden buradan okur. Klasörü elle düzenlemek
doğrudan etki eder; kanal değiştirmek klasör değiştirmektir.

Helper kapalıysa uzantı **son başarılı okumanın önbelleğiyle** çalışmaya devam eder ve
uyarı gösterir — ayarsız kalmaz. O turda iş arşivine kayıt düşmez.

## Yeni kanal açmak

Klasörü elle oluşturup `ayarlar.json` yazabilirsin, ya da uzantıdan "Kanal ekle" dersin.
En az şu alanlar dolu olmalı:

```json
{
  "format": {
    "dil": "Almanca",
    "persona": "",
    "personaAktif": false,
    "kanalStil": "",
    "gorselStil": ""
  }
}
```

Boş bırakılan her alan `yt-extension/lib/format.js` içindeki varsayılana düşer.

## Claude ile düzenleme (iş içeriğini diskten değiştirmek)

İşin asıl verisi uzantının deposunda; `isler/<iş>/` klasöründeki dosyalar onun **kopyası**.
Kopyayı düzenlemek işi DEĞİŞTİRMEZ. Değişiklik için iş klasörüne **`duzenle.json`** bırakılır:
uzantı ~10 saniyede bir bakar, dashboard'daki elle düzenlemeyle **aynı kurallardan** geçirip
uygular, sonra dosyayı `duzenle.uygulandi-<tarih>.json` (ya da `duzenle.reddedildi-…`) olarak
saklar ve yanına `.sonuc.txt` yazar. Sonuç akış kaydına da düşer. Uygulanınca arşiv
dosyaları (04-gorsel-promptlar.txt vb.) kendiliğinden güncellenir.

```json
{
  "not": "neden değiştirildi (isteğe bağlı)",
  "gorsel_promptlar": { "12": "yeni prompt", "40": "yeni prompt" },
  "gorsel_capalar":   { "12": "senaryodan birebir kısa alıntı" },
  "degistir": [
    { "alan": "senaryo", "eski": "metinde TAM BİR KEZ geçen parça", "yeni": "yerine gelecek" }
  ],
  "baslik": "tam alan değeri", "aciklama": "…", "kaynakca": "…", "bolumler": "…"
}
```

- **Numaralar** `04-gorsel-promptlar.txt` dosyasındaki numaralardır (1'den başlar). Flow x2
  açıksa her sahne iki satırdır (ör. 11 ve 12 aynı sahne); ikisini de değiştir.
- **`degistir`** uzun metni baştan yazmadan düzeltmek içindir. `eski` parça bulunamazsa ya da
  birden fazla geçerse dosyanın TAMAMI reddedilir (metin bu arada değişmiş olabilir).
- Tanınmayan alan, aralık dışı numara ya da boş metin → dosyanın tamamı reddedilir; yarım
  uygulama yapılmaz.
- Üretim başladıktan sonra **sahne sayısı değiştirilemez**; metin düzeltmesi serbest.
- Prompt metni değişen kare varsayılan olarak **bayat** işaretlenir (yeniden üretilmesi beklenir;
  render o kareyle durur). Kareyi eski hâliyle tutacaksan dosyaya `"bayat_isaretleme": false`
  ekle: kare yeni promptun ürünü sayılır. (MCP'de aynı anahtar `duzenle`'ye verilir; bayat
  kalmışsa `artifact_kurtar`.)
- Değişen promptun görseli **bayat** işaretlenir; yeniden üretim (Flow kredisi) dashboard'dan
  operatörün onayıyla olur. Düzenleme kendiliğinden kredi harcamaz.
- Akış o an montaj yapıyorsa dosya diskte bekler ve akış boşalınca uygulanır.
- İzinli alanlar: `yt-extension/lib/sozlesme.js` → `JOB_PATCH_ALANLARI`.

## Claude Code ile tam otomatik video (MCP köprüsü)

Repo kökündeki `.mcp.json`, Claude Code'a `yt-pipeline` MCP sunucusunu tanıtır
(`ffmpeg-helper/mcp/sunucu.js`). Claude Code'a "yeni video oluştur" demek yeterli: iş açar,
konuyu ve 3 başlığı kendisi seçer, kalite raporuna karar verir, görsel promptlarını kontrol edip
gerekirse düzeltir, onay kapılarını (Flow ve ses kredisi dahil) geçer, hatada yeniden dener.

Gerekenler:
- Kanalın yardımcısı açık (`start.bat`). Yardımcı açılınca `.mcp/helper-<port>.json` anahtarını
  yazar; MCP sunucusu yardımcıyı bununla bulur. İki kanal açıksa Claude hangisi olduğunu sorar ya da
  `kanal` parametresiyle seçer.
- Chrome'da uzantı açık. Dashboard açık olmak zorunda değil; uzantı uyuyorsa komut ~1 dk içinde ulaşır.
- Montaj motoru **FFmpeg**. CapCut'ta Export'a bir insanın basması gerekir; Claude orada durup haber verir.
- Bilgisayar uyumamalı ve Claude Code oturumu açık kalmalı (video saatler sürebilir).

Kalite raporunda Claude senaryoyu sağlayıcıya baştan yazdırmaz: raporu kanalın analiz dersleriyle
birlikte okuyup `duzenle` ile hedefli değişiklik yapar, sonra devam eder. Görsel onayında kareleri
`isler/<iş>/gorseller/` altına yazdırıp (`gorselleri_kaydet`) tek tek inceler, sorunluları sesten
önce yeniletir. Ses kapısında GenAIPro kredisi senaryoya yetmiyorsa onaylamaz, durup haber verir.

Seslendirme görsel üretimiyle PARALEL (2026-10-15): kalite kararı "devam" dedikten sonra, görsel
promptları ve Flow sürerken ses arka planda hazırlanır; ses bitince başlık seçilmiş ve SRT varsa açıklama
da erken yazılır. Görsel onayından sonra SESLENDIRME/ACIKLAMA adımları hazır çıktıyı görüp atlar (video
başına ~11 dk). Senaryo ses başladıktan sonra `duzenle` ile değişirse iş "ses bayat" işaretlenir
(`isler`/`is_detay` → `ses: "bayat"`), erken yol yeniden başlamaz; görsel onayından sonra senaryo
kesinleşince bir kez daha seslendirilir (kredi). Bu yüzden senaryo düzeltmelerini kalite kararından
ÖNCE bitir. Kapatmak: dashboard Ayarlar → "Sesi görsellerle paralel başlat". Test işleri kapsam dışı.

Ses hızı kanal bazlı: `ayarlar.json` → `format.sesHizi` (0.7–1.2, varsayılan 1.15; 1.0 ≈ 147 kelime/dk,
referans kanallar ≈ 185). Dashboard "Kanal & format" → Ses hızı. GenAIPro ayar kaydı artık `speed/stability/
similarity/style` gibi arayüzde alanı olmayan değerleri ezmez.

eleven_v4 hazırlığı (varsayılan KAPALI): v4'te istek başına 10.000 karakter sınırı var. Dashboard GenAIPro
→ "Uzun metni parçala (v4 denemesi)" açıkken 9.000 karakteri aşan metin paragraf sınırından parçalanır,
her parça ayrı task olur (her task_id hemen kaydedilir, yarıda kalırsa kalanlar sonraki tikte başlar),
sesler yardımcıda ffmpeg ile birleştirilir ve altyazı/kelime zamanları ffprobe ile ölçülen parça
süreleriyle kaydırılır. Önce v4'ün Labs'ta uzun metni kendi bölüp bölmediği test edilmeli; bölüyorsa
bu kutu hiç açılmaz.

Altyazı: kanal altyazıyı videoya yakmıyorsa (SRT YouTube'a ayrı yüklenir) `ayarlar.json` →
`format.altyaziVarsayilan: {"kapali": true}`. Stil seçilmemiş her video onayında bu uygulanır;
montaj onayına dönüp stili değiştirmek CapCut projesini yeni turda yeniden kurar.

CapCut draft zamanlaması: çapası olan işlerde kareler artık çapa cümlesinin SÖYLENDİĞİ SANİYEDE
başlar (sahne planı v2; satır başına yapışma ve 4,5 sn alt sınır yok, kareler arası en az 1 sn).
Bu, FFmpeg ve CapCut'ta aynı. Eski draft'lar için: Claude `draft_zamanlama` ile karelerin çapa cümlesine
göre kaymasını ölçer, 2,5 sn'den fazla kayanları çapaya çeker (proje CapCut'ta kapalıyken), sonra
Export'u sana bırakır. Elle: `node ffmpeg-helper/capcut/zamanlama.js <draft klasörü> <iş klasörü> [--uygula]`.

CapCut güncellenirse: kurulu sürüm şablonla tutmayınca iş **HATA ile durur** ("sürüm uyumsuz",
çözüm adımları hata metninde: `sablon` projesini CapCut'ta açıp kaydet → `node ffmpeg-helper/capcut/sablon-cikar.js`
→ `yeniden_dene`). Hata metni masaüstü kısayolu eski bir sürüm klasörünü gösteriyorsa onu da söyler.
Eskisi gibi sessizce FFmpeg'e düşmesi isteniyorsa dashboard Ayarlar → "CapCut uyumsuzsa FFmpeg ile bitir".

Konu bulmada YouTube sayfa taraması düşerse (çerez duvarı, arayüz değişikliği) uzantı kanalın RSS
beslemesinden son 15 videoyu alıp önbellekle birleştirir; akış kaydında "RSS yedeği" yazar. RSS kanal
kimliği ister: ayardaki adres `@tanıtıcı` ise kimlik bir kez kanal sayfasından okunur; okunamazsa
adresi `https://www.youtube.com/channel/UC…` biçiminde gir.

İş listesini takip ederken `isler` aracına `sadece_aktif: true` ver; bitmiş işler gelmez. Kapaklar:
görsel onayı geçildikten sonra Flow boşken `kapak_uret` üç kapağı üretip `isler/<iş>/gorseller/kapak-A-1.jpg`
(B, C) olarak yazar; Claude inceler, kötüyse `zorla: true` ile yeni set ister. Konu seçilince geçici
`<tarih>_is` klasörü sabit iş klasörüne taşınır (yetim klasör kalmaz). Açıklama
üretildikten sonra içindeki sayılar ve bölüm:ayet başvuruları senaryoyla karşılaştırılır; çelişki
varsa akış kaydına uyarı düşer ve `is_detay` içinde `aciklama_uyarisi` görünür (`duzenle` ile düzelt).

Claude'un yapamadıkları (operatörde kalır): iş/geçmiş silme, ayar ve kanal profili yazma, konu
geçmişini sıfırlama. Claude'un yaptığı her şey dashboard düğmeleriyle aynı kurallardan geçer ve akış
kaydına düşer.
