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
   ├─ karakterler.json          sabit kişi kartları (bkz. "Karakter kartları")
   ├─ telaffuz.json             seslendirme telaffuz sözlüğü (bkz. "Telaffuz sözlüğü")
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

### Elle üretilmiş görselleri içe aktarma (2026-11-06)

Operatör bazı kareleri kendisi ürettiyse (Flow'da elle, başka yerde) pipeline onları yeniden üretmez:
1. Görselleri iş klasöründe `ice-aktar/` alt klasörüne koy. Dosya adının BAŞINDAKİ sayı kare
   numarasıdır: `001.jpg`, `7.png`, `12 - sahne.webp` (jpg/png/webp, en çok 25 MB, kanalın en-boyunda).
2. `duzenle.json`: `{ "gorsel_ice_aktar": "1-60" }` (virgülle birden çok aralık: `"1-60,72"`) ya da
   adla `{ "gorsel_ice_aktar": { "12": "benim-karem.jpg" } }`. Aynı dosyada `gorsel_promptlar` tam
   listesi de verilebilir; numaralar o yeni listeye göredir.
- Yalnız **prompt onayı, Flow üretimi ya da görsel onayı** sırasında. Flow x2 açıksa reddedilir.
- Önce bütün dosyalar okunup doğrulanır (açılabiliyor mu, en-boy doğru mu); biri bile tutmazsa
  hiçbiri yazılmaz. Kare "üretildi" sayılır, kredi harcanmaz.
- Flow üretimi içe aktarılmış kareleri atlar ve kaldığı yerden devam eder. O karenin promptu
  sonradan değişirse kare bayatlar ve yeniden üretilir.
- MCP `duzenle` aracıyla yapılmaz (dosyalar diskten okunur); yalnız duzenle.json.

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
- Montaj motoru **CapCut** (tek motor; FFmpeg render yolu 2026-10-15'te kaldırıldı). Export'a bir insanın basması gerekir; Claude orada durup haber verir.
- Bilgisayar uyumamalı ve Claude Code oturumu açık kalmalı (video saatler sürebilir).

Kalite raporunda Claude senaryoyu sağlayıcıya baştan yazdırmaz: raporu kanalın analiz dersleriyle
birlikte okuyup `duzenle` ile hedefli değişiklik yapar, sonra devam eder. Görsel onayında kareleri
`isler/<iş>/gorseller/` altına yazdırıp (`gorselleri_kaydet`) tek tek inceler, sorunluları sesten
önce yeniletir. Ses kapısında GenAIPro kredisi senaryoya yetmiyorsa onaylamaz, durup haber verir.

Bitiş ekranı çıkışı (2026-10-15, yalnız CapCut draft'ında): `ayarlar.json` → `format.cikisSure` (varsayılan 20,
0 = kapalı; dashboard "Kanal & format" → Çıkış). Senaryonun son paragrafı (kapanış CTA'sı, ~50 kelime) kelime
zamanlarında bulunur; çıkış oradan başlar (en geç ses sonundan 20 sn önce). Görüntü 1 sn'de bulanık ve %40
karartılmış son kareye geçer, yazı yok, altyazı susar; `referans/cikis.png` (jpg/webp) varsa o kullanılır.
Anlatım 20 sn'den kısa kalırsa kalan süre `referans/cikis-muzik.mp3` (m4a/wav) ile, o da yoksa düşük seviyeli
ses kuyruğuyla dolar (sessizlik yok). Müzik varsa çıkış boyunca −16 dB fade ile çalar. Çıkış sesi ikinci ses
izindedir; akış kaydında "çıkış 1792–1812 sn (son paragraf, kuyruk 8 sn, ses: muzik)" görünür.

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
Eski draft'lar için: Claude `draft_zamanlama` ile karelerin çapa cümlesine
göre kaymasını ölçer, 2,5 sn'den fazla kayanları çapaya çeker (proje CapCut'ta kapalıyken), sonra
Export'u sana bırakır. Elle: `node ffmpeg-helper/capcut/zamanlama.js <draft klasörü> <iş klasörü> [--uygula]`.

CapCut güncellenirse: kurulu sürüm şablonla tutmayınca iş **HATA ile durur** ("sürüm uyumsuz",
çözüm adımları hata metninde: `sablon` projesini CapCut'ta açıp kaydet → `node ffmpeg-helper/capcut/sablon-cikar.js`
→ `yeniden_dene`). Hata metni masaüstü kısayolu eski bir sürüm klasörünü gösteriyorsa onu da söyler.
FFmpeg yedek yolu yok; ffmpeg/ffprobe yardımcıda yalnız ses ölçümü ve parçalı ses birleştirme için kullanılır.

Konu bulmada YouTube sayfa taraması düşerse (çerez duvarı, arayüz değişikliği) uzantı kanalın RSS
beslemesinden son 15 videoyu alıp önbellekle birleştirir; akış kaydında "RSS yedeği" yazar. RSS kanal
kimliği ister: ayardaki adres `@tanıtıcı` ise kimlik bir kez kanal sayfasından okunur; okunamazsa
adresi `https://www.youtube.com/channel/UC…` biçiminde gir.

İş listesini takip ederken `isler` aracına `sadece_aktif: true` ver; bitmiş işler gelmez. Flow bir kareyi reddederse iş HATA'da durur ve `isler`/`is_detay` çıktısında `flow_red: {kare, sebep}` görünür;
`duzenle` ile o promptu yumuşatıp `yeniden_dene` (önceki kareler korunur). Görsel promptlarına üretimden sonra
otomatik ekler girer (lib/prompt-zenginlestir.js): (E) tek şerit kuralı, (G) yalnız tarif edilen öğeler, yazı riskli
nesnelerde "faint unreadable lines", "photograph/photo" → "small framed portrait". GenAIPro çağrıları artık doğrudan
API ile (sekme gerekmez; ağ hatasında sekme yoluna düşer). Yeni iş açılırken kanal profili diskten tazelenir.
Kapaklar:
görsel onayı geçildikten sonra Flow boşken `kapak_uret` üç kapağı üretip `isler/<iş>/gorseller/kapak-A-1.jpg`
(B, C) olarak yazar; Claude inceler, kötüyse `zorla: true` ile yeni set ister. Konu seçilince geçici
`<tarih>_is` klasörü sabit iş klasörüne taşınır (yetim klasör kalmaz). Açıklama
üretildikten sonra içindeki sayılar ve bölüm:ayet başvuruları senaryoyla karşılaştırılır; çelişki
varsa akış kaydına uyarı düşer ve `is_detay` içinde `aciklama_uyarisi` görünür (`duzenle` ile düzelt).

Claude'un yapamadıkları (operatörde kalır): iş/geçmiş silme, ayar ve kanal profili yazma, konu
geçmişini sıfırlama. Claude'un yaptığı her şey dashboard düğmeleriyle aynı kurallardan geçer ve akış
kaydına düşer.

## Karakter kartları (`karakterler.json`)

Görsel promptlarında kişinin yaşı/saçı her karede yazılmıyor; tarifsiz karede Flow kendi
varsayılanına kayıyor (Musa koyu sakallı, İsa kır saçlı). Uzantı kişi adının geçtiği her kişi
sahnesine (A, B, C, E, F) "`<Ad> is <kart>.`" cümlesini ekler. Kart bu dosyadan gelir; dosyada
olmayan kişinin kartı işin kendi promptlarından çıkarılır.

```json
{
  "kisiler": {
    "Moses": {
      "kart": "an old man of about eighty with long white hair and a long white beard, never dark-haired",
      "ipuclari": ["Horeb", "Sinai", "Exodus"],
      "sahneler": [
        { "ipuclari": ["Kadesh", "Nebo", "Deuteronomy"],
          "kart": "a very old man of about one hundred twenty with snow-white hair and a snow-white beard" }
      ]
    }
  },
  "yerler": ["Zin"]
}
```

- **Ad** promptta geçtiği gibi, İngilizce (`Moses`, `Jesus`). **kart** "X is …" cümlesinin devamı:
  yaş + saç/sakal RENGİ açıkça ("never dark-haired", "no grey"); yaş tek başına Flow'u yenemiyor.
- **sahneler**: aynı kişinin başka dönemi. Kart, karenin kendisinde ya da önceki 5 karede geçen
  ilk ipucundan seçilir (anlatı sıralı: Kadeş bölümündeki her kare "Kadesh" demiyor). Kişi
  düzeyindeki `ipuclari` varsayılan kartı geri getirir (Horeb'e dönünce seksen yaş).
  Kart metninde başka bir sahnenin ipucu kelimesi geçmesin.
- **eslesme** (isteğe bağlı): aynı kişinin öteki anılışları (`"Moses": { "eslesme": ["the prophet"] }`).
  Ad adsız bir rol de olabilir ("the blind man"); küçük harfle başlayan adlar büyük/küçük harf
  duyarsız eşleşir ve kart cümlesi karede geçen anılışla kurulur ("The beggar is …").
- **Videoya özel kişi** (kör adam, Müsrif Oğul, Naaman) bu dosyaya değil MCP `kisi_karti` ile işe
  yazılır; aynı biçim, yalnız o videoda geçerli.
- **yerler**: kişi adı sanılmaması gereken ek yer adları (yerleşik liste Kadesh, Horeb, Jericho,
  Siloam, Anathoth, Bethsaida… içerir).
- Kart eklenmez: kişinin olmadığını söyleyen kare ("Jesus nowhere among them", "not knowing what
  Jesus looks like"), genç hâli anlatan kare ("baby Moses", "the boy Jesus, a child of twelve"),
  nesne/mekân/şema kareleri (D, G, H, I, J). Ayrıca (2026-10-26):
  - ad yalnız akrabalık iyeliğiyle geçiyorsa ("Noah's sons", "a woman of Noah's family"); "Noah's
    hands" kişiyi gösterir, kart girer;
  - kişi uzak/küçük figürse ("Ezekiel tiny below", "a tiny figure of Moses");
  - kare kişiye kartınkinden FARKLI bir yaş yazıyorsa ("David, a bearded man of about thirty" ↔ kart
    "about seventeen"): karenin tarifi kazanır. Yaş aynıysa kart yine girer (saç tarifini kart taşır);
  - rol adı (küçük harfli eslesme: "the shepherd") yalnız sahne BAŞLIĞINDA geçiyorsa ("Following the
    shepherd (A) …"). Özel ad başlıkta da geçerli ("Elisha listens (B) …").
- Dosya yalnız okunur; uzantı yazmaz. Değişiklik yeni işlerde ve kanal "Yükle"den sonra geçerli;
  süren bir işin promptlarına uygulamak için MCP `profil_yenile`, sonra görsel promptlarını yeniden yazdır.

## Telaffuz sözlüğü (`telaffuz.json`)

Seslendirme (GenAIPro / ElevenLabs) İbranice-Grekçe kelimeleri yanlış okuyabiliyor. Sözlükteki
kelimeler YALNIZ seslendirmeye giden metinde okunuş yazımıyla değiştirilir; senaryo, açıklama ve
altyazı değişmez (dönen altyazıda ve kelime zamanlarında asıl kelime geri konur).

```json
{ "kelimeler": { "pa'amayim": "pah-ah-MAH-yim", "tsur": "TSOOR", "sela": "SEH-lah" } }
```

- Tam kelime eşleşir, büyük/küçük harf duyarsız; cümle başındaki büyük harf korunur.
- Okunuş yazımı TEK kelime olmalı (boşluk yerine tire): kelime zamanları kelime kelime döner.
- GenAIPro'nun TTS isteği telaffuz sözlüğü (pronunciation dictionary) almıyor; bu yüzden metin
  düzeyinde. Uygulanan eşleme işe yazılır (`telaffuz_uygulanan`), akış kaydında görünür.
- Geçerli olduğu an: seslendirme BAŞLAMADAN önce (sonradan değişiklik başlamış sesi etkilemez).
