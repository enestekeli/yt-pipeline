# Belgesel Tarzı Adaylar — Görsel Ölçüm (2026-11-07)

Bağlam: kullanıcı (7 Kas) "belgesel tarzı stock video gerçek video artı kodla grafik tarzı olan kanalları da yapabiliriz" dedi; nich radar'da `stok_video` tam puana çıktı, yalnız kanalın kendi çekimi elenir. Radar listesinden (96 kanal) bu tarza uyan en güçlü 4 kanalın en çok izlenen videosu Chrome'da incelendi: YouTube'un "Bu içerik nasıl oluşturuldu?" etiketi (`howThisWasMadeSectionViewModel`), açıklama, videonun %15–80'inden 3 kare.

| Kanal | Yaş | Medyan | Video | Görsel | "Yapay içerik" etiketi | Sonuç |
|---|---|---|---|---|---|---|
| [INGENIUM](https://www.youtube.com/channel/UCFeHoMRr-hku0hPZ-zst_JQ) | 31 g | 94 B | China's New 6th Gen Fighter… (1,4 M, 19 dk) | Koyu zeminli **kodla hareketli grafik** (zaman çizelgesi, şema) + uçağın **3D model render'ı** | yok | **Tam uygun** (render + grafik; Remotion/Blender hattı) |
| [Viajes Épicos](https://www.youtube.com/channel/UCQUx4KA7Z4CXVAI0P63nDFQ) | 68 g | 72 B | La Vida en Finlandia (1,1 M, 56 dk) — **ES kanalı** (başlık YouTube çevirisiyle EN görünüyordu) | Gerçek görüntü: Helsinki limanı, ren geyikleri, müze otomatı | var | Görüntü gerçek; etiket büyük ihtimalle AI seslendirmeden. **Uygun** (stok/gezi görüntüsü) |
| [Nature's Tether](https://www.youtube.com/channel/UCpw_I21AoF3N6Dqm3LLY9bw) | 162 g | 145 B | WILD PANTANAL (5,5 M, 30 dk) | Gerçek vahşi yaşam görüntüsü (kuş, yarasa sürüsü, kayman gözü yakın çekim) | var | Görüntü gerçek, AI izi yok. **Uygun** |
| [Hostile Planet](https://www.youtube.com/channel/UCMrvKDTb2p7wH5gafbDiWWg) | 132 g | 45 B | Predator vs Prey (680 B, 61 dk) | Gerçek görüntü: Mara nehir geçişi, yaban köpekleri, örümcek makro (tipik stok) | var; açıklamada "footage" | **Uygun** |

**Not — etiket:** "Sesler veya görseller değiştirildi ya da tamamen yapay şekilde oluşturuldu" etiketi ses için de konuluyor. Bizim hat da ElevenLabs kullandığı için aynı etiketi taşırız; ayırt edici değil.

## Riskler (önermeden önce)

1. **"Tekrar eden / yeniden kullanılan içerik" (YPP):** vahşi yaşam ve ülke belgesellerinde görüntülerin bir kısmı BBC/NatGeo ya da başka yaratıcılardan kesilmiş olabilir. Bizim EN kanal 5 Kas'ta "tekrar eden içerik" gerekçesiyle reddedildi — bu tarzda yalnız **lisanslı stok** (Pexels, Pixabay, Storyblocks, arşiv/kamu malı NASA/NOAA) + kendi anlatım + kendi grafik kullanılmalı; her videoda görüntü kaynağı kaydı tutulmalı.
2. **Araç gereği:** hattımızda stok video bulucu yok. Gereken: anahtar kelimeyle stok video arayıp indiren, lisansını kaydeden, CapCut/FFmpeg zaman çizelgesine yerleştiren bir araç (Pexels API ücretsiz, anahtar gerekir — kullanıcı alır). Kodla grafik için Remotion pilotu var (`pilot-animasyon/`).
3. **AI video yaygınlığı:** bu 4 kanalda AI video görülmedi, ama "Predator vs Prey… orphan" türü vahşi yaşam kanallarının bir kısmı AI video kullanıyor; her yeni aday ayrı ölçülmeli.

## İlk izlenim

- **INGENIUM** (askeri havacılık, kodla grafik + 3D) bizim için en temiz örnek: stok görüntüye bile ihtiyaç yok, tamamen kodla üretilebilir; 31 günde medyan 94 B, ivme ×11. Sıradaki adım: askeri havacılık nişinin rakip taraması (şirket tarihi taramasındaki gibi, `nis-tara.ts`).
- **Viajes Épicos** ES ülke/yaşam belgeseli (53 dk) — ES kanal açıksa güçlü ipucu; Earth Unknown (EN, aynı format) 10 B medyanda sönük.
- Vahşi yaşam (Nature's Tether 145 B, Hostile Planet 45 B) talep büyük ama kalabalık ve yeniden kullanım riski en yüksek kol.
