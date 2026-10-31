# Content Tracker — Dr. Ernest Clyde

Kaynak: `kanalmd/Konu ve Teaser Takibi.md` (2.044 satır). Bu dosya o belgenin MODELE GİDEN
talimat özeti — tam envanter, teaser ledger'ı ve kayıt şablonları orada kalır.

## Tracker'ın ana sorusu

Yeni bir başlık çok farklı görünebilir. Soru şudur:

> İzleyici bu videoyu izlediğinde gerçekten daha önce öğrenmediği hangi görünmez
> bağlantıyı öğrenecek?

Cevap net değilse video hazır değildir.

## Mekanizma tekrarı — başlık yeniliği yeterli değil

Farklı başlık + **aynı hero mechanism** + **aynı payoff** = yeni DEĞİL. Başlık, örnek,
semptom, ortam, nesne, thumbnail ya da günün saati değişmiş olması fikri
yenilemez. Aynı keşif zinciri yeni bir başlıkla paketlenemez.

Ardışık videolarda mümkün olduğunca farklı sistemler arasında dolaşılır:
cardiovascular · sleep · urinary · bowel · airway · nutrition · vision · skin ·
mobility · metabolic · neurological. Mutlak rotasyon kuralı değildir, ama kanalın
sürekli "hormon → sıvı → dolaşım" gibi aynı biyolojik hikâyeye dönmesini önler.

## Vaka ledger'ı — isim tekrarı yasak

Mekanizma ledger'ı **neyin** anlatıldığını takip eder; vaka ledger'ı **kimin üzerinden**
anlatıldığını. İkisi farklı tekrar riskidir.

**Emekliye ayrılmış isimler** — yeni bir kişi için KULLANILMAZ:
Margaret · Gerald · Walter · Evelyn · Arthur · Helen · Bernard · Dorothy · Raymond ·
Patricia · Ellen

Ölçülmüş hata: "Margaret" referans korpusta **dört ayrı profille** kullanılmış (74 yaş
emekli öğretmen / nocturia / 72 yaş banyo / 67 yaş sabah telefonu). Aynı seyirci iki
video izlediğinde bu tüm vaka anlatısını geriye dönük geçersiz kılar.

Üç kural:
1. Bir kez kullanılmış isim başka bir kişi için kullanılamaz. Aynı kişi bilinçli geri
   getiriliyorsa aynı yaş + aynı bağlam + açık geri referans zorunludur.
2. Yalnız isim değil, **yaş + meslek/yaşam bağlamı + belirti** üçlüsü de tekrar etmemeli.
3. Vaka zorunlu değildir. Anlatıya değer katmıyorsa `N/A — bu video vaka gerektirmiyor`.

## Teaser borcu bilime üstün değildir

Bir video gelecekte bir şey vaat ettiyse o vaat kaydedilir ve ya kapatılır ya da açıkça
emekliye ayrılır — unutulmaz. Ama eski bir clickbait borcunu ödemek için yeni clickbait
üretilmez. Vaat edilen iddia kanıtla desteklenemiyorsa teaser yeniden çerçevelenir
(REFRAME) ya da emekliye ayrılır (RETIRE).

## Referans ≠ yayınlanmış geçmiş

Referans korpus (13 metin) bu kanalın yayınladığı videolar DEĞİLDİR; model alınan
kanallardan derlenmiş örneklerdir. Bir referans videosu kanalın kendi geçmişi gibi
sunulamaz. Ve referansta bir şeyin sık geçmesi performans kanıtı değildir — gerçek
analytics verisi her zaman daha yüksek önceliklidir.

## Retention ledger'ı — ilk kayıtlar (2026-09-13)

6 video: 3.980 gösterim · CTR %2,09 · ortalama izlenme 2:56 (%13) · 0 abone. En çok izlenen
videonun kitle tutması: 0:30 %54 (tipik) → ~4:00 ~%12 → 5. dakikadan sonra düz. Trafik
%89 öneri yüzeylerinden, yani dağıtım engeli yok.

**Ana darboğaz 0:30–4:00 arasındaki kurulum; ikincil darboğaz CTR.** Açılış yapısı buna
göre değişti (script-style: ilk cevap ilk 250 kelimede, tanıtım tek cümle ve cevaptan
sonra). Yeni videolarda karşılaştırma noktası: 0:30'da %54 düşmemeli, ~4:00'te ~%12.

Videolar arası CTR farkları 1–40 tıklamaya dayanıyor — gürültü; başlık ya da otorite
etiketi kıyası bu veriyle yapılmaz. Tek eğriden eşik çıkarılmaz.

**Başlık varyantları:** YouTube Test & Compare çalışıyor; kalıp kodu varyant başına tutulur.
`A1` varyantı V1–V4'te var (dört video). Düzeltme = Test & Compare'dan `A1` varyantlarını
çıkarmak.

## Başlık otoritesi ledger'ı (§7.3)

Mekanizma ve vaka tekrarının yanında **üçüncü** bir tekrar riski var: başlık kalıbı.
İki video tamamen farklı mekanizma ve farklı vaka kullanıp ikisi de `Doctor Explains:`
diye başlayabilir; abone akışında yan yana görüldüğünde kanal şablonla çalışıyor gibi
görünür.

Kalıp kodları: `A1` tekil uzmanlık unvanı (**YASAK**) · `A2` tekil `Doctor` (izinli,
üst sınırlı) · `B` çoğul/üçüncü şahıs (izinli, kanıt katmanına bağlı) · `-` çerçeve yok.

`A2` seçilecekse iki kontrol: önceki video `A2` miydi (evetse kullanılmaz) · son dört
videonun biri veya fazlası `A2` miydi (evetse kullanılmaz). Bunlar dışında `A2` serbest.

Ledger'da **8 kayıt** var (kanalın yayınlanmış videoları, 2026-09-14 itibarıyla).
Referans korpus ve rakip kanal başlıkları buraya girmez. Başlık adımı güncel durumu
yayın geçmişinden ayrıca hesaplayıp prompta verir; o blok bu satırdan günceldir.

**Bugünkü durum — sıradaki videoda (`V9`) `A2` KULLANILMAZ.** Önceki video `V8` çerçevesiz
(`-`), ama son dört pencerede (`V8`–`V5`) üç `A2` var. Sıradaki başlık `-` (otorite
çerçevesi yok) ya da `B` olmalı; `B` kullanılırsa atıf metnin içinde gerçekten geçmeli.

**Açık vaat — T13:** `V9` kapanışında "ev tansiyon aletinin doğru ölçüp ölçmediği nasıl
kontrol edilir (muayenehane karşılaştırması + bağımsız test)" sözü veriliyor. Konu seçerken önce
bu teaser'ın kapatılması düşünülür. `T12` (iki kol farkı) `V9`'da üretimde.

**Geçmiş ihlal:** `V1`–`V3` `Cardiologist Warns:` ile yayınlanmış — `A1`, yani
`§5.1 A`'ya göre yasak. Üçü art arda. Yeni videolar kurala uyar ve `QC §17.1` bunu
FAIL yakalar. Geçmiş üç başlık **düzeltilecek** (V1, V2 → ön eksiz `-`; V3 →
`Doctor Warns:`), çünkü başlık promptu kanalın kendi başlıklarını taklit ediyor —
bırakılırsa kalıbı her videoda yeniden öğretirler. Düzeltme Studio'da yapılana kadar
bu üç başlık `A1` olarak sayılır.

## Günlük karar kriteri

Fikir izleyicinin sıradan bir günde zaten verdiği bir kararı değiştiriyor mu — ne sıklıkla,
ne zaman, ne kadar, hangisi, devam mı bırak mı? Evetse karar başlığa ve vaade girer,
hero mechanism videonun içinde motor olarak kalır (çerçevele, yerine koyma).

Rakip verisi (48 olgun video): başlığında günlük davranış geçen videoların medyan izlenmesi
~123 bin, geçmeyenlerin ~24 bin (~5×, korelasyon). Kanalın yanlış hedef → mekanizma yapısı
bilerek anlama konularına itiyor; bu kriter o eğilimi dengeler.

Hedef fikirlerin **yaklaşık yarısı**, kota değil. Karar yoksa `GUNLUK_KARAR: YOK`.
Kurala uydurulmuş karar, hiç karar olmamasından kötüdür.
