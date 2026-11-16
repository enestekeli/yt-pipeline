# Kodla / Bedava Animasyon Araştırması — 29 Eki 2026

Soru: Çizgi film / animasyon tarzı videolar nasıl yapılıyor, örnek üç video repo mu uygulama mı kullanıyor, bedava ne var, kaç dakika üretebiliriz?
Bizim donanım: RTX 3060 Laptop **6 GB**, i7-11800H, 16 GB RAM, Node 24, FFmpeg kurulu. Mevcut hat: Flow görsel + GenAIPro ses + CapCut/FFmpeg montaj.

---

## 1. Üç video: kim ne yapıyor

### 1a. Mark Ai Guy — "How to Create Stickman Animation with AI 100% FREE"
441 B izlenme, 15:52. **Repo değil, uygulama zinciri.** Anlattığı akış:

1. **ChatGPT'ye (Claude/Gemini da olur) tek bir "master prompt" yapıştır.** Prompt etkileşimli soru soruyor:
   niş (finans, tarih, belgesel, mizah…) → karakter (3 hazır stickman: turuncu kapüşonlu, "sınıf ikilisi", turuncu kâşif ya da kendi referansın) → format (9:16 / 16:9 / 1:1) → süre (30 sn … 10 dk) → "10 fikir üret" → seçilen fikrin **seslendirme metni**.
2. "next" → her sahne için **görsel promptları** (30 sn = 8 sahne).
3. **Google Flow → Agent modu**, oran 9:16, video modeli **Omni Flash 1.1**. Promptların hepsi tek mesajla yapıştırılıyor → 8 görsel tek seferde.
4. ChatGPT'de "next" → **animasyon promptları** (her sahne 4 sn). Flow Agent'a yapıştır → 8 görseli birden canlandırıyor. Onay ekranı: **~56 kredi**.
5. Klipleri sırayla indir → **ElevenLabs** ile ses → **CapCut**: sırala, ses daha uzunsa kliplerin hızını düşür, "compound clip" → otomatik altyazı → şablon → export.

Notlar:
- "%100 bedava" = Flow'un günlük **50 bedava kredisi**. Bu, günde **~30 sn'lik bir video** demek (kendi söylediği: "bir video için yeter").
- Prompt "yoruma *Mark AI* yaz" ile dağıtılıyor (takipçi toplama). Açıklamadaki asıl yönlendirme **Vsub** (ücretli stickman SaaS, affiliate linki).
- Kendi iddiası: kendi stickman kanalı ilk ayda 900 $ ve 95 B abone (doğrulanmadı).

### 1b. Senin Devrin — "Eğer 1950'lerde İstanbul'da Gecekondu Yapsaydın?"
712 B izlenme, 10:09, 7 Eki. Kanal: 8 video, 16,5 B abone, ~1 aylık, haftada ~2 video, ortalama 9,5 dk.
Vitrin: Almanya'ya işçi 1,2 M; Gecekondu 712 B; sonrakiler 6–42 B (iki vuruştan sonra düşmüş).

- **Görünüm:** beyaz yuvarlak kafalı, beyaz eldivenli tek "sen" karakteri + resimsi, detaylı arka planlar; nesnelerde Türkçe yazı ("YAKACAK").
- **Ölçtüm (kareleri karşılaştırarak):** 3:00–4:00 arasında dakikada ~18 kesme → çekim başına **~3–3,5 sn**; çekim içinde kare değişiyor → durağan görsel değil, **görselden üretilmiş kısa AI video klipleri** (Flow/Veo/Omni tipi image-to-video).
- 10 dk'lık videoda **~170–200 klip** var. Hangi aracı kullandıkları kesin bilinemez; yöntem: tutarlı karakter referansı → sahne görseli → 4 sn'lik canlandırma → anlatıcı ses → montaj.
- **Bedava kotaya sığmaz:** Omni Flash 720p 4 sn = 7 kredi → video başına ~1.200–1.400 kredi. Bedava 50/gün ile tek video ~4 hafta sürer. Bu kanal büyük ihtimalle ücretli plan ya da çok hesap kullanıyor.

### 1c. Nie drüber nachgedacht — "Elektrische Zahnbürste: Der Fehler, den fast jeder macht"
200 B izlenme, 8:49, 13 Eki (vidIQ "outlier >100x"). Kanal: 28 video, 3,3 B abone; son videolar 139 B, 233 B, 200 B.

- **Görünüm:** krem kâğıt üstüne siyah mürekkep çizgi, basit stickman + teknik kesit çizimleri (motor bobini, devre kartı, banyo).
- **Ölçtüm:** dakikada ~9 kesme → çekim başına **~6–7 sn**; çekim içinde çok az değişim → çoğu **durağan görsel + yavaş zoom/kaydırma**, arada küçük hareket.
- 9 dk ≈ **70–90 görsel**. Bu tarz **tamamen bedava** yapılabilir: Flow'da görsel kredi yemiyor + hareketi kodla veririz + ses. **Bizim mevcut hatta en yakın olan bu.**

**Kısa cevap:** Üçü de **uygulama zinciri** (sohbet botu + Google Flow + ses aracı + CapCut). Repo kullanan yok. Aynı işi kodla otomatikleştirmek mümkün; yt-pipeline bunun büyük kısmını zaten yapıyor. Eksik olan tek şey "hareket katmanı".

---

## 2. Bedava araç haritası

### A. Kodla animasyon motorları — kredi yok, süre sınırı yok
| Araç | Ne yapar | Ücret / lisans | Bizim için |
|---|---|---|---|
| **Remotion** | React bileşenlerinden MP4. JSON gir, video çık. | Bireye ve ≤3 kişilik şirkete **bedava**; 4+ kişi ücretli | **1. tercih.** Stickman SVG iskeleti, altyazı, zoom, çizerek belirme, ağız oynatma. Node 24 hazır. |
| **Motion Canvas** | TypeScript, canvas, editörlü elle animasyon | MIT, bedava | İnce el işi açıklama animasyonu; render editörden basılıyor |
| **Revideo** | Motion Canvas'ın kolu; editörsüz (headless) render, API | MIT, bedava | Otomasyona Motion Canvas'tan daha uygun |
| **Manim (Community)** | Python ile diyagram/matematik animasyonu | MIT, bedava | Alman kanalındaki teknik kesitleri canlandırmak; LLM'ler Manim kodu yazabiliyor |
| **FFmpeg** | zoompan (Ken Burns), geçiş, altyazı yakma | Bedava, kurulu | En basit hareket katmanı; hemen kullanılabilir |
| **MoviePy** | FFmpeg'in Python sarmalayıcısı | MIT | Python ile montaj |
| **GSAP** | SVG/DOM animasyonu (DrawSVG ile çizgi çizme, MorphSVG) | 2025'ten beri eklentileri dahil bedava | Remotion içinde çizgi çizme efekti |
| **Lottie** (lottie-web) | Hazır vektör animasyon dosyaları (LottieFiles) | MIT; dosyaların lisansı tek tek | Hazır stickman/ikon animasyonları; Remotion'da `@remotion/lottie` |
| **handanim** | Python ile whiteboard tarzı elle çizim animasyonu | Açık kaynak | Çizerek anlatma |

### B. Karakter canlandırma / iskelet (rig) — bedava
| Araç | Ne yapar | Not |
|---|---|---|
| **Meta AnimatedDrawings** | **Tek çizimden** iskelet çıkarır, BVH hareket dosyasıyla yürütür/zıplatır/el sallatır | Çizgi ve stickman karakterler için birebir. Poz bulma için Docker (TorchServe) istiyor. Web demosu: sketch.metademolab.com |
| **Rhubarb Lip Sync** | Ses dosyasından ağız şekli zaman çizelgesi (A–F + G, H, X; Hanna-Barbera seti) | Karakter için 6–9 ağız çiz → kodla değiştir → konuşan karakter. TR/DE için `--recognizer phonetic` |
| **vtracer / potrace** | Mürekkep çizimini vektöre (SVG) çevirir | SVG çizgileri sırayla "kalemle çiziliyor" gibi gösterilir → **Alman kanal stilinin en etkileyici bedava efekti** |
| **Depth Anything V2** (küçük model) | Görselden derinlik haritası | 2.5D parallax: kamera kayarken ön plan arka plandan hızlı akar; 6 GB'ta çalışır |
| **Blender Grease Pencil** | 3B içinde 2B çizim animasyonu, Python API | Tam otomatik yapılabilir; öğrenme eğrisi dik |
| **Synfig Studio** | Vektör + kemikli 2B animasyon | Dosyası XML (.sif) → kodla üretilebilir |
| **OpenToonz** | Profesyonel 2B (Ghibli'nin kullandığı) | Elle çalışma; otomasyona uygun değil |
| **Pivot Animator** | Klasik Windows stickman programı | Elle, kare kare; bedava |
| **Pencil2D / Krita** | Kare kare çizim animasyonu | Elle |

### C. Bulutta AI canlandırma — günlük bedava kota
| Servis | Bedava kota | Günde ne çıkar | Not |
|---|---|---|---|
| **Google Flow** | **50 kredi/gün** (devretmez; yenileme ilk üretimden 1 gün sonra) | Omni Flash 720p: 4 sn = 7 kr → **7 klip ≈ 28 sn**; 8 sn = 12 kr → 4 klip ≈ 32 sn. Omni 360p: 4 sn = 4 kr → 12 klip ≈ 48 sn. Veo 3.1 Fast (20 kr): 2 klip | **Görsel üretimi kredi yemiyor** (varsayılan görsel modeli). 1080p upscale yok. TR saatiyle ~17:00–20:00 (14–17 UTC) bedava kullanıcıya video kapanabiliyor. Ücretli Pro ≈ 1.000 kr/ay |
| **Kling** | 66 kredi/gün, 720p | Std 5 sn ≈ 10 kr → **~6 klip ≈ 30 sn** | **Filigranlı** |
| **Dreamina / Seedance** (ByteDance) | Günlük kredi | Kaynaklar 4 sn sınırı ve günde ~100 kredi diyor | Koşullar sık değişiyor |
| Hailuo, Pika, Grok Imagine, Meta AI | Belirsiz / değişken | — | Güncel bedava koşullarını doğrulayamadım |

**Toplam gerçekçi bedava hareketli klip:** hesap başına günde ~1 dk civarı (Flow + Kling), Kling'inki filigranlı.

### D. Kendi bilgisayarımızda AI canlandırma (RTX 3060 6 GB)
| Model | 6 GB'ta | Not |
|---|---|---|
| **FramePack** (lllyasviel) | Çalışır; video uzadıkça VRAM artmıyor | Görsel → video; yavaş ama sınırsız ve bedava |
| **Wan 2.2** (GGUF + Lightx2v LoRA, ComfyUI) | CPU'ya taşıma (offload) ile çalışır | Bir kaynak: 6 GB 3050'de 1 sn video < 5 dk |
| **LTX-2 / 2.3** | Ağır; ancak kalite düşürerek | Önermem |

**Kaba hesap:** gece 8 saat çalıştırırsak ~1,5–2 dk hareketli klip. Kendi kartımızda ölçülmeden kesin değil. Dizüstünde uzun süre tam yük ısınma demek.

### E. Hazır açık kaynak "video fabrikası" repoları
| Repo | Ne yapar | Bedava mı | Bizim için |
|---|---|---|---|
| **MoneyPrinterTurbo** (harry0703, ~115 B yıldız) | Konu → senaryo → stok video (Pexels) + TTS + altyazı → kısa video | Evet (LLM/TTS anahtarı kendinden) | Stok görüntü kullanıyor, animasyon yok; iskelet fikri için bakılabilir |
| **ViMax** (HKUDS, MIT, Haz 2026) | Fikir / senaryo / roman → tutarlı karakterli, çok sahneli video; yönetmen, senarist ve yapımcı ajanları | Kod bedava, video üretimi **API ile (Veo vb.) → ücretli** | Karakter tutarlılığı mantığı incelenebilir |
| **TheoremExplainAgent / Code2Video** | LLM → Manim kodu → eğitici animasyon | Evet (LLM maliyeti hariç) | Teknik / diyagramlı anlatım |
| **whiteboard-animator**, **handanim** | Görselden "elle çiziliyor" videosu | Evet | Alman kanal tipi |
| short-video-maker (gyoridavid) | Remotion + Kokoro + Whisper ile kısa video, MCP sunucusu | Evet | Doğrulamadım; Remotion + MCP örneği olarak bakılabilir |

### F. Ses — bedava seçenekler
| Araç | TR | DE | Not |
|---|---|---|---|
| **Chatterbox Multilingual** (Resemble AI) | ✔ | ✔ | MIT, 23 dil, ses klonlama; çıktıda görünmez PerTh filigranı; 6 GB'ta denenmeli |
| **Kokoro-82M** | ✘ | belirsiz | Apache, çok hızlı (CPU'da bile); EN/ES iyi |
| **Piper** | ✔ (tr_TR dfki) | ✔ (de_DE thorsten) | CPU'da çalışır, bedava; sesi daha robotik |
| **edge-tts** | ✔ (Ahmet/Emel) | ✔ (Conrad/Katja) | Bedava ama resmî olmayan uç; ticari kullanımı gri alan |
| **Gemini TTS** (ücretsiz katman) | ✔ | ✔ | Günlük istek limiti düşük ve sık değişiyor |
| **ElevenLabs bedava** | ✔ | ✔ | Ayda 10.000 karakter ≈ 10–12 dk; **bedava planda ticari kullanım yok** → para kazanan kanala uymaz |

Mevcut GenAIPro (ElevenLabs v4) kalitede hâlâ en iyisi. Bedava alternatif gerekirse önce Chatterbox denenmeli.

### G. Görsel — bedava
- **Flow görselleri** (zaten kullanıyoruz): varsayılan görsel modeli kredi yemiyor.
- Yerelde **SDXL + çizgi/stickman LoRA'ları** (Civitai) 6 GB'ta rahat çalışır; Flux schnell GGUF de olur.

---

## 3. Kaç dakika üretiriz? (10 dk'lık video üzerinden)

| Yöntem | Kredi | Hız | Kalite / his |
|---|---|---|---|
| **1. Tam kod animasyon** (SVG stickman iskeleti + Remotion + Rhubarb ağız) | 0 | Sınır yok; 10 dk'lık render bu makinede tahminen 10–30 dk | Temiz vektör, "gerçek çizgi film" hissi; stil sade |
| **2. Hibrit: Flow'dan bedava görsel + kodla hareket** (zoom, parallax, çizerek belirme, göz kırpma / ağız) | 0 | **Günde 1–2 video** (bugünkü hızımız) | Alman kanalı seviyesi; bedava yolların en iyisi |
| **3. Hibrit + seçili AI klipler** (Flow 7×4 sn + Kling 6×5 sn / gün) | 0 | Günde 1 video; içinde ~1 dk gerçek AI hareketi | Açılış ve kilit sahneler canlı, gerisi kodla |
| **4. Tamamı AI klip** (Senin Devrin tipi, ~180 klip) | ~1.200–1.400 kredi | Bedavayla **~2 hafta/video** (Flow + Kling) | En "canlı" görünen; bedavayla gerçekçi değil |
| **5. Mark AI Guy kısası** (8×4 sn) | ~56 kredi | **Hesap başına günde 1 short** (~30 sn) | Shorts için uygun |
| **6. Yerel AI** (FramePack / Wan GGUF, gece) | 0 | Gecede ~1,5–2 dk klip → 10 dk tam AI ≈ 1 hafta | Ölçülmedi; ısınma riski |

---

## 4. Örnek komutlar

**FFmpeg — 5 sn'lik yavaş yakınlaşma (Ken Burns):**
```bash
ffmpeg -loop 1 -i sahne.png -vf "scale=3840:-1,zoompan=z='min(zoom+0.0008,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=150:s=1920x1080:fps=30" -t 5 -c:v libx264 -pix_fmt yuv420p sahne.mp4
```

**Remotion — kol sallayan stickman (iskelet mantığı):**
```tsx
import {useCurrentFrame} from 'remotion';
export const Cubuk = () => {
  const f = useCurrentFrame();
  const kol = Math.sin(f / 6) * 35;          // kol sallama açısı
  const kafa = Math.sin(f / 20) * 3;         // hafif kafa sallanması
  return (
    <svg viewBox="0 0 200 300" style={{width: 600}}>
      <g stroke="#111" strokeWidth={6} fill="none" strokeLinecap="round">
        <circle cx={100} cy={50} r={30} transform={`rotate(${kafa} 100 80)`} />
        <line x1={100} y1={80} x2={100} y2={190} />
        <line x1={100} y1={100} x2={160} y2={150} transform={`rotate(${kol} 100 100)`} />
        <line x1={100} y1={100} x2={40} y2={150} transform={`rotate(${-kol} 100 100)`} />
        <line x1={100} y1={190} x2={70} y2={280} />
        <line x1={100} y1={190} x2={130} y2={280} />
      </g>
    </svg>
  );
};
```
Kurulum: `npx create-video@latest`, çıktı: `npx remotion render`.

**Rhubarb — sesten ağız zaman çizelgesi:**
```bash
rhubarb --recognizer phonetic -f json -o agiz.json ses.wav
```
Çıktı: `{"start":0.12,"end":0.27,"value":"B"}` gibi satırlar → her harfe bir ağız çizimi.

**vtracer — mürekkep çizimini SVG'ye çevir (çizerek belirme efekti için):**
```bash
vtracer --input cizim.png --output cizim.svg --colormode bw
```

**AnimatedDrawings — tek çizimi canlandır (Docker'da TorchServe açıkken):**
```bash
python image_to_animation.py karakter.png cikti_klasoru
```

**Bedava ses (edge-tts / Piper):**
```bash
edge-tts --voice tr-TR-AhmetNeural --text "1950'ler. Elinde bir bavul..." --write-media ses.mp3
echo "Merhaba" | piper --model tr_TR-dfki-medium --output_file ses.wav
```

---

## 5. Değerlendirme
1. **Örneklerin hiçbiri kod kullanmıyor.** Hepsi Flow + sohbet botu + ses + CapCut. Fark stilde ve kaç saniyenin gerçekten canlandırıldığında.
2. **Bedava ve sınırsız olan tek yol kod.** Görseli Flow'dan (bedava) al, hareketi Remotion/FFmpeg ile ver. Alman kanalının stili tam bu yolla çıkar.
3. **Senin Devrin'deki "her 3 sn yeni canlı klip" bedavayla yapılamaz.** Video başına ~1.300 kredi. Yapılacaksa ücretli Flow ya da yerel GPU gerekir.
4. **Shorts için** Mark AI Guy yöntemi (Flow Agent toplu üretim) bedava kotayla günde 1 adet çalışır.
5. **Risk:** YouTube 2025'te "tekrarlayan içerik" kuralını "özgün olmayan içerik" (inauthentic content) olarak genişletti. Şablonla seri üretilen, aynı kalıptaki videolar para kazanmadan çıkarılabilir. Her videoda gerçek anlatı ve özgün senaryo şart.

**Önerilen deneme:** 30 sn'lik bir pilot. Flow'dan 4–5 mürekkep çizimi + Remotion ile çizerek belirme, zoom ve konuşan stickman + bedava ya da mevcut ses. Kredi: 0.

---

## Kaynaklar
- Google Flow kredi tablosu: https://support.google.com/flow/answer/16526234?hl=en
- Flow bedava katman özeti (17 Eki 2026): https://saascrmreview.com/?p=15180
- Remotion lisansı: https://www.remotion.dev/docs/license/faq · https://github.com/remotion-dev/remotion/blob/main/LICENSE.md
- Remotion / Motion Canvas / Revideo karşılaştırma: https://www.remotion.dev/docs/compare/motion-canvas · https://www.pkgpulse.com/guides/remotion-vs-motion-canvas-vs-revideo-programmatic-video-2026
- Bedava AI video kotaları: https://www.krea.ai/blog/best-free-ai-video-generators-in-2026 · https://diyai.io/ai-tools/video-generation/best-free-ai-video-generators/ · https://www.atlascloud.ai/nl/blog/guides/kling-ai-free
- 6 GB'ta yerel video: https://insiderllm.com/guides/local-ai-video-generation/ · https://www.runflow.io/blog/comfyui-wan-2-2-image-to-video
- MoneyPrinterTurbo: https://www.star-history.com/harry0703/moneyprinterturbo · https://ai-tldr.dev/releases/moneyprinterturbo-1-3-5/
- ViMax: https://arxiv.org/abs/2606.07649
- TheoremExplainAgent / Code2Video: https://arxiv.org/pdf/2502.19400 · https://opencv.org/code2video/
- AnimatedDrawings: https://github.com/facebookresearch/animateddrawings
- Rhubarb Lip Sync: https://www.sourcepulse.org/projects/1841021
- Whiteboard araçları: https://tomevault.io/tome/subroy13/handanim · https://hellogithub.com/en/repository/geeklee/srt-whiteboard-animation
- Chatterbox Multilingual: https://huggingface.co/ResembleAI/chatterbox/blob/refs%2Fpr%2F48/README.md · https://localaimaster.com/blog/chatterbox-multilingual-v3
- Kokoro dilleri: https://pykokoro.readthedocs.io/
- Gemini ücretsiz katman: https://yingtu.ai/en/blog/google-gemini-api-free-tier-limits-2026
