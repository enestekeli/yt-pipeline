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
