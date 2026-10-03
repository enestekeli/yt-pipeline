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
- Değişen promptun görseli **bayat** işaretlenir; yeniden üretim (Flow kredisi) dashboard'dan
  operatörün onayıyla olur. Düzenleme kendiliğinden kredi harcamaz.
- Akış o an montaj yapıyorsa dosya diskte bekler ve akış boşalınca uygulanır.
- İzinli alanlar: `yt-extension/lib/sozlesme.js` → `JOB_PATCH_ALANLARI`.
