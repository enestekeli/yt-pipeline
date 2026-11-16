# 建物の深層 — kanal incelemesi ve Bina Sırları profiliyle karşılaştırma (2026-11-11)

Kaynak: yt-dlp ile 11 videonun meta verisi (tarih, izlenme, beğeni, açıklama, bölümler, etiketler, en beğenilen 40 yorum), kapaklar, video kareleri. Senaryo mekaniği ayrı dosyada: `SENARYO-ANALIZI.md`.

## 1. Kanal

- **Çok yeni ve çok hızlı.** İlk video 21 Ekim 2026'da çıkmış. 18 günde 11 video yayınlanmış (ortalama 1,6 günde bir). Bugün 41,1 B abone, toplam ~6,3 Mn izlenme. Shorts yok.
- Kategori: Science & Technology. Dil: Japonca; YouTube başlıkları İngilizceye otomatik çeviriyor.
- Süre 14:53–28:38, ortalama 20:37. Beğeni/izlenme oranı ~%0,6–1,1.

| tarih | video | izlenme | süre |
|---|---|---|---|
| 21 Eki | 木造3階 (3 kat) — "実は強度が理由ではない" | 93 B | 25:13 |
| 23 Eki | 空き家 (boş ev) | **1,1 Mn** | 20:28 |
| 24 Eki | 柱 (direk) — "今の家には一本もない" | 86 B | 28:37 |
| 26 Eki | 遮音 (duvardan ses) | 209 B | 21:44 |
| 28 Eki | 窓 (pencere küçüldü) | **785 B** | 19:00 |
| 30 Eki | 洗面所の段差 — "実は水を止めるためではない" | 77 B | 20:11 |
| 31 Eki | 軒 (saçak kayboldu) | **2,2 Mn** | 21:18 |
| 2 Kas | 給水タンク (su deposu kayboldu) | **819 B** | 20:23 |
| 3 Kas | 延焼 (komşu yanarsa) | 31 B | 20:54 |
| 6 Kas | 映画館 (sinema en üstte) | 444 B | 17:49 |
| 7 Kas | カラオケ (konteyner) | 32 B | 14:53 |

## 2. Ne kazandırıyor (11 videoda)

1. **Kapak: önce→sonra, kırmızı daire.** En çok izlenen dördün dördü (saçak, boş ev, su deposu, pencere) eski/yeni yan yana ve değişen ayrıntıda kırmızı daire ya da ok kullanıyor. İnsan merkezli sahne kapakları (yangın, karaoke, banyo, ses) 31–209 B'de kaldı.
2. **Kapak yazısı:** üstte siyah bant, beyaz soru; özne sarı, değişim kelimesi kırmızı. Kalıp "なぜ[ÖZNE]は[DEĞİŞİM]?"; kapak başlığın kısa hâli.
3. **Başlık:** 11'in 10'u "なぜ…のか". "消えた" (kayboldu) çerçevesi 4 videoda; ikisi Mn'yi geçti, biri 819 B aldı, biri (direk) 86 B.
   - "実は…ではない" (aslında X değil) ekli üç başlığın hiçbiri büyümedi: 93 B, 77 B, 86 B. Örneklem küçük, ama ters köşeyi başlıkta açmak işe yaramıyor gibi.
4. **Konu:** sokakta herkesin gördüğü bir fark ya da ev sahibinin doğrudan riski. Nostalji (karaoke) ve korku (yangın) çerçeveleri en altta.
5. **Yorumlar:** en çok beğenilen yorumlar meslek sahiplerinin hikâyeleri (inşaatçı 545, ev sahibi 466, boyacı 1,3 B) ve "kendi evimde yaptım" deneyimleri. Açıklamadaki davet ("建築・設備のお仕事をされている方も、現場の話を") bunu açıkça istiyor.

## 3. Açıklama şablonu (11 videonun 11'inde aynı)

1. 3 hashtag
2. Açılış sahnesi + başlık sorusu (2–3 cümle)
3. "Bu sefer … sorusunu, [ipucu ayrıntısı]ndan yola çıkarak izliyoruz" (ekim cümlesi)
4. Cevabı vermeyen 3 merak rakamı (kurum, yıl, sayı)
5. İmza cümlesi ("…の深層へ、潜っていきます")
6. Yorum daveti: iki örnek cümleyle "kendi evinizin hikâyesi" + "inşaat/tesisat çalışanları da sahadan anlatsın"
7. ▼目次 (bölümler)
8. ▼参考文献: 5–10 kaynak, **her biri bağlantılı.** Çoğu resmî kaynak: kanun metni, bakanlık tebliği, meclis tutanağı, üniversite yayını, itfaiye raporu.
- **Etiketler:** ~19 tane; kanal adı, 建築/住宅/家/建物, 8–12 konu terimi ve sonda なぜ/仕組み/解説.
- **Bölümler:** 7–9 tane, ad olarak isim tamlaması (soru değil). İlki açılış sahnesi, sonuncusu "まとめ: [açılış görüntüsü]".

## 4. Video içi

- Yakılmış altyazı: alt ortada serif, tek satır. Sağ üstte bölüm etiketi ("PROLOGUE", "CHAPTER 01" + ad).
- Sahneler beyaz ve krem kil maketler, tek vurgu rengi. Bizim kitle aynı aile; kimlik farkı ise çizim seti.

## 5. Bizim profil (`kanallar/bina-sirlari`) — durum ve eksikler

| konu | durum | ne yapılmalı |
|---|---|---|
| Senaryo mekaniği (`kanalStil`, `senaryoRegister`, `script-style.md`) | **iyi**, analizle uyumlu | — |
| Uzunluk (`kelimeMin` 2600 / `kelimeMax` 3200) | iyi: 140 k/dk'da 18,5–23 dk; model ort. 20:37 | — |
| Kanıt kuralları (`evidence-standard.md`) | iyi ama yalnız metin | Aşağıdaki araştırma adımı olmadan modelin hafızasına kalıyor |
| **workflow.json** | **yok**; uzantı bu kanalı çalıştıramaz | topic → **research** → script → quality → package → description; görsel/ses kitte |
| **evidencePolicy** (canlı kaynak edinimi + doğrulama) | **yok** | `autoAcquire: true`. Modelin her videosu 5–10 bağlantılı resmî kaynak veriyor; bizde rakam uydurma riski en büyük risk |
| **Başlık kuralları** (`baslikKurallari` / `promptlar/baslik.txt`) | yok; varsayılan prompt kanalın geçmiş başlıklarına bakıyor, ama geçmiş yok | Kalıp: "Why Did [eski ayrıntı] Disappear from [American/British Houses]?" ve "Why Are [X] [tuhaflık]?". "It's actually not…" eki yok |
| **Kapak formülü** (`kapakFormulu`, kapak kelime sınırı) | yok | Üstte siyah bant + 2 renk vurgulu soru; altta önce→sonra ve kırmızı daire |
| **Açıklama** (`promptlar/aciklama` ya da format) | varsayılan | §3 şablonu İngilizce: ekim cümlesi, 3 merak rakamı, iki örnekli yorum daveti, "builders, plumbers and inspectors", bölümler, bağlantılı kaynaklar |
| Bölüm adları | yok | İsim tamlaması; son bölüm "To sum up: [açılış görüntüsü]" |
| Etiket / kategori | yok | Science & Technology; kanal adı + house/home/architecture + konu terimleri + why/explained |
| Konu bağlamı (`claude` bloğu / Project dosyaları) | yok | Varsayılan konu promptu bağlamı Claude Project'ten bekliyor; topicCapsule ya da proje dosyası lazım |
| `youtube` bloğu (kanal kimliği) | yok | Kanal açılınca UC kimliği |
| Telaffuz / kişi kartları | boş (doğru) | — |
| Altyazı varsayılanı (açık) | doğru, model de yakıyor | — |

## 6. Dikkat

- **"Why" çelişkisi:** Kullanıcı Bible kanallarında başlık ve kapakta "Why" sevmiyor. Bu formatın çekirdeği ise "なぜ" (11'in 10'u). Bu kanal için "Why" serbest bırakılmalı mı, karar kullanıcıda.
- **YPP dersi (EN, 5 Kas):** "tekrar eden içerik" reddi. Model kanalın kalıp cümleleri, kapak düzeni ve konuları birebir alınmamalı. Her videoda konuya özel set, ABD/İngiltere kaynağı ve farklı bir ters köşe şart (`script-style.md` kopyalama yasağı zaten var).
- **Kapak tekniği:** Modelin kapakları AI çizimi. Bizim kimlik kodla render; kapağı kitten üretmek kimliği tutarlı yapar. ChatGPT ile yapılacaksa "clay model, cream ground" tarifi şart.
- **Ritim:** Model 1,6 günde bir yayınlıyor ve 2. videosu ilk haftada Mn'yi geçti. Açılışta 4–6 video hazır olmalı.
