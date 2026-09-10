# Eski gömülü referans klasörü

Stil referansı artık extension içine gömülmez. Aktif kanalın görsel referansı şu dosyadan okunur:

```text
kanallar/<kanal-adi>/referans/stil-referansi.png
```

Bu klasör yalnızca geriye dönük not için durur. Yeni kanal kurulumunda referans görselini kanal klasörüne koy. Dosya yoksa Flow üretimi referanssız devam eder ve akış kaydına uyarı düşer.

Ayarlarda `Flow referans ID` alanına `-` yazarsan otomatik kanal referansı kapatılır. Elle Flow media ID girersen kanal dosyası okunmaz.
