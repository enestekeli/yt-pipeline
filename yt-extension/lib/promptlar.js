// Merkezi prompt şablonları. Tüm adımların promptları burada; {yerTutucu}'lar çalışma anında
// doldurulur. Kullanıcı bunları tarayıcı editöründen (promptlar.html) override edebilir;
// override'lar ayarlar.promptlar altında saklanır. Boşsa aşağıdaki VARSAYILAN kullanılır.

import * as state from "./state.js";
import * as format from "./format.js";

// Her şablon: { ad, aciklama, yerTutucular:[...], metin }. Sıra editör sayfasındaki sıradır.
export const VARSAYILAN = {
  konu: {
    ad: "Konu bulma (15 fikir · 3 kategori)",
    sira: "1",
    nezaman: "En başta çalışır. Konu kutusu boşsa Claude projeyi/kanalı analiz edip 15 fikir üretir (5 benzer + 5 farklı + 5 viral) → operatör birini seçer.",
    aciklama: "Kanalı analiz edip 15 video fikri önerir: 5 kanala benzer, 5 sınırın biraz dışında, 5 viral/FOMO. {yasak} = zaten yapılmış videoların 'tekrarlama' listesi (otomatik eklenir). {kanalStilBloku} = kanal niş/stil açıklaması (ayarlardan gelir, boşsa hiçbir şey eklenmez).",
    yerTutucular: ["{yasak}", "{kanalStilBloku}"],
    metin:
`{kanalStilBloku}Merhaba! YouTube kanalım için video içerikleri hazırlıyorum. youtube videosu metni yazacaksın. Bu projedeki tüm video başlık ve metinlerimi detaylı şekilde analiz et. Baştan sona çok detaylı analiz et. zamanımız bol. Şunlara dikkat et: - Hangi konuları işliyorum - Hedef kitlem kimler olabilir - Ton ve üslubum nasıl - Hikaye anlatım tarzım ne - İçeriklerimde öne çıkan temalar neler

Bu analizden sonra TOPLAM 15 video fikri öner — üç ayrı kategoride, her kategoride TAM OLARAK 5 tane:

KATEGORI 1 — BENZER (5 fikir): Mevcut tarzıma ve konularıma birebir uygun, kanalın bilinen çizgisinde. Güvenli oyun.
KATEGORI 2 — FARKLI (5 fikir): Kanalın çizgisinin biraz DIŞINA çıkan, ama hedef kitlemi kaybetmeyecek komşu konular. Kanalı büyütecek yeni açılar.
KATEGORI 3 — VIRAL (5 fikir): Viral potansiyeli çok yüksek. FOMO (kaçırma korkusu) ve curiosity gap (merak boşluğu) yaratan, tıklanmadan durulamayacak fikirler. Başlık okunduğunda cevabı öğrenmeden geçilemesin. Yine de clickbait tuzağına düşme: içerik başlığın vaadini karşılayabilmeli.

Her öneri için: - Video başlığı - Kısa açıklama (ne anlatacağım) - Neden bu konunun kanalıma uyduğunu açıkla. Hazır mısın?{yasak}

Ek olarak, önerdiğin 15 fikri EN SONDA tam olarak şu biçimde de tekrarla (arayüzde seçim yapabilmem için, her fikir için ayrı blok, 15 kez):
###FIKIR###
KATEGORI: (yalnızca şu üç kelimeden biri: BENZER / FARKLI / VIRAL)
BASLIK: (video başlığı — kanal dili olan {dil})
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  konuTest: {
    ad: "Konu önerisi — TEST (tek fikir)",
    sira: "1t",
    nezaman: "Yalnızca TEST işlerinde çalışır. Yayın işlerinde 15 fikirlik normal 'konu' promptu kullanılır.",
    aciklama: "Deneme videosu için tek fikir. Normal konu promptu projeyi baştan sona analiz ettirip 15 fikir + 3 kategori istiyor; deneme turunda bunun tamamı boşa gidiyor. Yasak listesi de gönderilmiyor: aynı konunun ikinci kez çıkması testte zarar değil.",
    yerTutucular: ["{kanalStilBloku}"],
    metin:
`{kanalStilBloku}Bu kanal için TEK bir video fikri ver. Bu bir DENEME videosu, yayınlanmayacak — uzun analiz yazma, doğrudan fikri ver.

Fikir kanalın çizgisinde olsun ve ÇİZİLEBİLİR somut bir çapası olsun — belirli bir olay, nesne, yer ya da tek bir kelime. Genel/soyut tema seçme: çizilecek bir şeyi olmayan konu görsel üretimini zayıflatıyor.

Metin {dil} olacak.

Yalnızca şu biçimde yaz, başka hiçbir şey yazma:
###FIKIR###
BASLIK: (video başlığı)
ACIKLAMA: (tek cümle — ne anlatılacak)
NEDEN: (tek cümle — neden kanala uyuyor)
KATEGORI: BENZER
###BITIS###`
  },

  konuYenile: {
    ad: "Farklı fikirler (yenile)",
    sira: "1↻",
    nezaman: "Opsiyonel. Operatör 15 fikri beğenmeyip '↻ Farklı fikirler'e basınca çalışır; öncekilerden farklı 15 fikir üretir.",
    aciklama: "'↻ Farklı fikirler'e basınca çalışır. {liste} = şimdiye dek gösterilen + mevcut kanal videoları (dışlanır).",
    yerTutucular: ["{liste}"],
    metin:
`Bu önerdiğin fikirleri beğenmedim. Şimdi bana TAMAMEN FARKLI 15 yeni video fikri öner. Aşağıdaki başlıklarla aynı ya da onlara benzer OLMASIN, yeni açılar bul:
{liste}

Yine aynı üç kategoride, her kategoride TAM OLARAK 5 tane:
KATEGORI 1 — BENZER (5): kanalın bilinen çizgisinde.
KATEGORI 2 — FARKLI (5): çizginin biraz dışında, komşu konular.
KATEGORI 3 — VIRAL (5): FOMO ve curiosity gap yaratan, yüksek tıklanma potansiyelli.

Her fikir için Video başlığı, Kısa açıklama ve neden kanalıma uyduğu. Ayrıca 15 fikri EN SONDA yine şu biçimde blok blok tekrarla:
###FIKIR###
KATEGORI: (yalnızca şu üç kelimeden biri: BENZER / FARKLI / VIRAL)
BASLIK: (video başlığı — kanal dili olan {dil})
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  senaryo: {
    ad: "Senaryo yazımı",
    sira: "2",
    nezaman: "Konu seçildikten sonra çalışır; Claude seçiliyse aynı sohbette devam eder. Seslendirilecek tam metni üretir.",
    aciklama: "Seçilen konu için tam metin (müşterinin birebir promptu). {konuBasi} = seçilen başlık+açıklama. {dil}, {kelimeMin}, {personaBloku} ve {kanalStilBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}", "{personaBloku}", "{kanalStilBloku}"],
    metin:
`{kanalStilBloku}VIDEO LANGUAGE: {dil}. The entire script must be written in {dil} — no exceptions, no mixed language.

{konuBasi}

Write MINIMUM {kelimeMin} words — this is a hard lower limit, do not finish before reaching it. Write the full script NOW. The first 30 seconds are critical: hook the viewer so they stay until the end. Use psychological retention techniques throughout. The content must be substantive and dense — not filler, not repetition.

{personaBloku}

REHOOK (section-by-section re-engagement): Structure the script in logical sections. At the end of each section, leave a hook that pulls the viewer into the next — an unanswered question, a cliffhanger, the promise of a reveal. But never force it: if a natural hook does not exist for a section, end it cleanly. Forced or clichéd hooks ("coming up next", "we'll get to that soon" repeated back to back) are worse than no hook. Each hook must use a different technique.

NO SECTION TITLES IN THE TEXT. The section structure exists only in your head — never write it out. No headings, no subheadings, no numbering, no labels, no "Section 1" or "Summary and Close" lines. This script goes directly to text-to-speech: everything you write will be spoken aloud. Transition between sections with a sentence, not a title.

MINIMUM {kelimeMin} words — hard lower limit. Do not finish before reaching it; deepen sections if needed. No spelling errors. No grammar errors. No special characters, dashes used as decoration, or symbols — this goes straight to a voice synthesizer. No references to children or child-based examples. Write numbers as numerals (not spelled out). Do not use words or claims that violate YouTube policies.

(Write the script EXACTLY between the two markers below — nothing outside them; plain spoken text only.)
###METIN###
(full script)
###BITIS###`
  },

  baslik: {
    ad: "Başlık üretimi (20 öneri)",
    sira: "4",
    nezaman: "Gemini kontrolünden sonra, senaryonun yazıldığı AYNI Claude sohbetinde çalışır. 20 başlık önerisi üretir (10 proje analizinden + 10 özgün), her biri İngilizce karşılığı ve 2 kapak yazısıyla; operatör 3 tanesini A/B/C seçer.",
    aciklama: "Claude'a giden başlık üretimi: 10 tanesi projedeki başlıkların analizinden, 10 tanesi özgün. Proje analizi ancak claude.ai PROJESİNDE çalışır — geçmiş başlıklar orada ekli. Metin aynı sohbette olduğu için {senaryo} göndermek gerekmez. Kapak yazısı kalıbı AYARLARDAN gelir (Kanal & format → kapak formülü). {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{geminiNotu}", "{kapakFormuluBloku}"],
    metin:
`Şimdi bu projedeki tüm video başlıklarını baştan sona çok detaylı analiz et (bunlar model aldığım referans kanalların başlıkları olabilir — kalıbı onlardan çıkar). ne anlatılmış neye yer vermiş anla. Nasıl bir cümle yapısı var, nasıl kelimeler kullanılmış ne sıklıkla kullanılmış bunların hepsini analiz et.

Ardından YUKARIDA yazdığın video metni için başlık önerileri ver.

Bu analizden sonra bu video için TOPLAM 20 başlık önerisi ver — iki grupta, her grupta TAM OLARAK 10 tane:

GRUP 1 — PROJE (10 başlık): Projedeki mevcut başlıkları analiz ederek, onların cümle yapısını, kelime seçimini ve kalıbını izleyen başlıklar. Kanalın bilinen sesini koru.
GRUP 2 — OZGUN (10 başlık): Projedeki kalıplara bağlı kalmayan, tamamen özgün başlıklar. Yeni bir açı, yeni bir kurgu dene.

Her başlık için kurallar:
- Maksimum 100 karakter.
- {dil} yaz. Kanal dili İngilizce DEĞİLSE hemen ardından İngilizce karşılığını da ver; kanal dili zaten İngilizceyse _EN satırlarını BOŞ bırak (aynı metni iki kez yazma).
- Metinle alakasız OLMASIN. Yoksa insanlar videodan çıkar.
- Her başlık için kapak yazısının İKİ BLOĞUNU da yaz (aşağıdaki kurallara göre); kanal dili İngilizce değilse İngilizce karşılıklarıyla birlikte.

{kapakFormuluBloku}Kapak için değişmez kurallar:
- Her blok en fazla 4 kelime, BÜYÜK HARF, uzaktan okunabilir.
- Başlığı kelime kelime TEKRAR ETME. Başlığı tamamla ve güçlendir.
- İKİSİ ARDIŞIK OKUNDUĞUNDA anlamlı bir bütün çıkmalı. Yazdıktan sonra üst ve alt bloğu peş peşe oku; olmuyorsa yeniden yaz.{geminiNotu}

(Arayüz için: 20 öneriyi tam olarak aşağıdaki biçimde yaz, başka hiçbir şey yazma. ###ONERI_1### ile ###ONERI_20### arası numaralandır; 1-10 arası GRUP 1, 11-20 arası GRUP 2 olsun.)
###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ({dil} başlık, maks 100 karakter)
BASLIK_EN: (İngilizce karşılığı)
KAPAK1_KANAL: (ÜST blok — {dil}, BÜYÜK HARF, maks 4 kelime)
KAPAK1_EN: (İngilizce karşılığı)
KAPAK2_KANAL: (ALT blok — {dil}, BÜYÜK HARF, maks 4 kelime; üstle birlikte tek cümle olmalı)
KAPAK2_EN: (İngilizce karşılığı)
###ONERI_2###
KAYNAK: PROJE
BASLIK_KANAL: ...
(… bu biçimde 20 öneriye kadar devam et; 11'den itibaren KAYNAK: OZGUN yaz …)
###BITIS###`
  },

  aciklama: {
    ad: "Video açıklaması (+ bölümler)",
    sira: "8b",
    nezaman: "Seslendirme bitip altyazı (SRT) hazır olduktan sonra çalışır. Tek bir YouTube açıklaması üretir; bölüm (kapitel) zaman damgaları SRT'den çıkarılır.",
    aciklama: "Tek video açıklaması + SRT'den türetilmiş bölümlendirme. {baslik} = seçilen A başlığı, {senaryo} = metin, {zamanCizelgesi} = SRT'den üretilen zaman damgalı özet, {geminiNotu} = editör notu.",
    yerTutucular: ["{baslik}", "{senaryo}", "{zamanCizelgesi}", "{geminiNotu}"],
    metin:
`Bu video için TEK bir YouTube açıklaması yaz — {dil}. Kapsayıcı ve kaliteli olsun, geçiştirme.

ACIKLAMA KURALLARI:
- İlk 2 cümle merak uyandırsın (arama sonucunda ve "daha fazla göster" öncesinde görünen kısım burası).
- Sonra videonun içeriğini gerçekten anlatan 6-8 cümlelik doyurucu bir özet. Videoda ne işlendiğini, izleyicinin ne öğreneceğini somut şekilde yaz. Boş, genel geçer cümle kurma.
- Sonunda izleyiciyi yoruma ve abone olmaya davet et.
- Emoji kullanma. Tire ve uzun çizgi kullanma.

BÖLÜMLER (Kapitel) KURALLARI:
- Aşağıdaki ZAMAN ÇİZELGESİ videonun altyazısından üretildi: her satır "dakika:saniye — o anda söylenen söz" biçiminde.
- Bu çizelgeyi okuyup videonun konu değiştirdiği gerçek anları bul ve bölümleri O ANLARA göre yerleştir. Zaman damgalarını uydurma, çizelgedeki gerçek zamanları kullan.
- İlk bölüm MUTLAKA 00:00 olacak.
- En az 5, en fazla 12 bölüm.
- Her bölüm en az 30 saniye sürsün; birbirine çok yakın iki bölüm açma.
- Bölüm adları {dil}, kısa (2-5 kelime) ve o bölümde gerçekten ne anlatıldığını söylesin.
- Biçim: "MM:SS Bölüm adı" (saat gerekiyorsa "H:MM:SS").{geminiNotu}

Video başlığı: {baslik}

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma.)
###ACIKLAMA###
({dil} video açıklaması)
###BOLUMLER###
00:00 (ilk bölüm adı)
(MM:SS bölüm adı — her satırda bir bölüm)
###BITIS###

---
ZAMAN ÇİZELGESİ (altyazıdan):
{zamanCizelgesi}

---
Video senaryosu:
{senaryo}`
  },

  gorsel: {
    ad: "Görsel promptları",
    sira: "6",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır (bu adım Claude'a KİLİTLİ — stil referansı orada). Kalite raporu {geminiNotu} olarak eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    // Bu şablon artık yalnızca MEKANİĞİ tutuyor: çapa sistemi, sıralama, metne orantılı
    // dağıtım, kapsama ve parse biçimi. Hepsi ölçülmüş hatalardan çıktı ve kanaldan
    // kanala değişmez. Kanalın görünüşü ({gorselStilBloku}) ayarlardan geliyor; sahne
    // harf sistemi açıksa ({sahneTipleriBloku}) ayrıca ekleniyor — kanal değiştirmek için bu promptu
    // ellemek gerekmiyor, ki elleyince yukarıdaki kazanımlar sessizce kayboluyordu.
    aciklama: "Sahne sahne görsel promptları. Görselin dünyası AYARLARDAN gelir (Kanal & format → görsel stil). Sahne harf sistemi açıksa A/B/C gibi kare tipleri de ayarlardan eklenir; kapalıysa model doğal çeşitlilik kurar. Ekran metni açıksa her karede o an seslendirilen kısa ifade görselin içine yazdırılır (görünümü ayardan, konum rotasyonu bu şablondan). Bu şablon zamanlama çapasını, sıralamayı ve çıktı biçimini tutar. Doku/ışık ayrıca STİL REFERANS GÖRSELİNDEN gelir. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}", "{kanalStilBloku}", "{gorselStilBloku}", "{sahneTipleriBloku}", "{sahneTipiEtiketBloku}", "{sahneTipiKuralBloku}", "{ekranMetniBloku}", "{ekranMetniAlani}"],
    metin:
`{kanalStilBloku}Analyze the visual style document in the project (and the style reference image if present). You write WHAT each scene shows; texture and lighting are carried by the Flow-side style reference image. If a VISUAL STYLE section exists below, every frame must live in that world; otherwise derive the style from the project document and style reference image and keep it CONSISTENT throughout.

Write scene-by-scene image generation prompts for the video script above — EXACTLY {adet} prompts.

IMPORTANT: Write every prompt in English. Image generation models perform significantly better with English-language prompts regardless of the channel's spoken language.

{gorselStilBloku}{sahneTipleriBloku}DO NOT LOCK INTO ONE TEMPLATE: all {adet} frames in the same composition makes the video unwatchable. If scene types are defined above, rotate through them; if not, build your own variety (wide establishing, tight close-up, single object, comparison, diagram, location) and never use the same composition twice in a row.

EACH FRAME SHOWS A RELATIONSHIP OR A MOMENT: a generic topic illustration with the narration written across it as a headline is FORBIDDEN — the DRAWING ITSELF must show what the script is saying AT THAT EXACT MOMENT. Written text on a frame never substitutes for the imagery.

TEXT LANGUAGE: if a frame includes written text, that text must be in {dil}. (Exception: if a scene type definition calls for a specific alphabet, that stays.)

{ekranMetniBloku}FORMAT FOR EACH PROMPT — SINGLE LINE (no line breaks; a broken prompt loses the frame):
"N. [short English label] {sahneTipiEtiketBloku}{kadraj}. {the scene itself: who/what is present, what is happening, which color where}. {ekranMetniAlani}. {STYLE ANCHOR} ‖ {SYNC ANCHOR}"

{STYLE ANCHOR} — a single English sentence summarizing the environment, palette, and lighting; derive it from the VISUAL STYLE section if present, otherwise from the project document. Write it yourself, then use THE EXACT SAME SENTENCE on every line — if it drifts frame to frame, the frames will look like they come from different videos. Do not copy the full style description into every line; a summary sentence is enough.

SYNC ANCHOR — REQUIRED ON EVERY LINE, after "‖" at the very end of the line:
- {SYNC ANCHOR} = a 5-8 word quote COPIED VERBATIM from the script at the moment this frame covers. Do not paraphrase, summarize, or translate — copy it exactly as it appears in the script.
- This quote determines WHEN the frame appears on screen: the system searches for the quote in the voice-over subtitle track and places the frame exactly there. A wrong quote = a frame appearing at the wrong moment.
- Use a quote from the BEGINNING of the section the frame covers (the first sentence of that topic), not the middle.
- Quotes must advance forward through the script as you go line by line. A quote that goes backward means the frame is in the wrong position — move the frame to the correct place.
- The sync anchor is not sent to Flow; it is used only for timing. Do not mix it into the visual description.

RULES:
- "N." is required (for parsing). "[short English label]" is 2-4 words.{sahneTipiKuralBloku}
- {kadraj} VARIETY IS MANDATORY: do not write the same framing on consecutive lines. Wide establishing shot, tight close-up on a single face, single object centered, small side-by-side panels, bird's-eye view, sparse layout with breathing room — choose what fits the scene type.
- Any text drawn on the frame must be in {dil} (not English unless {dil} is English), inside quotes. Length and format come from the on-screen text rules above, or from the scene type definition.

CONTENT RULES:
- Frames must follow the video script from START TO FINISH in order. CRITICAL: the scene plan cannot reorder frames, only shift boundaries — if the order is wrong here it cannot be fixed downstream.
- Before writing each frame, identify which sentence in the script it corresponds to; arrange frames in that sentence order. If a frame's label comes from a sentence later in the script, the frame must be positioned later too. Two measured errors: the opening frame and second frame were swapped, and a frame covering content narrated at 1:57 was placed 4th and appeared on screen at 0:59.
- DISTRIBUTE FRAMES PROPORTIONALLY ACROSS THE SCRIPT — this rule comes from a measured failure. Divide the script into {adet} roughly equal WORD segments, one frame per segment. In one real production, 5 of 15 frames covered the first 11% of the script; the rest of the script had no visuals and fell 87 seconds behind the narration by the end. Strengthen the hook with SCENE TYPE, not frame count.
- Allocate at most {adet}/6 frames to the hook; strengthen the hook with scene variety, not quantity. If the SCENE TYPES section gives a rule for the opening, follow it.
- LAST-QUARTER FLOOR: at least one quarter of all frames must fall in the LAST QUARTER of the script. Measured: in a 30-minute video, only 16 of 60 frames fell in the final third, and five frames stayed on screen for over 60 seconds, the longest for 71 seconds. The end of the script does not have fewer scenes — you run out of steam while writing.
- FULL COVERAGE REQUIRED: frame 1 must align with the FIRST sentence of the script, the last frame with the LAST sentence. No section of the script may go without a frame — especially the closing and call-to-action, which get dropped simply because they come at the end.
- Every item in a numbered list in the script gets at least one frame.
- You may meaningfully echo a motif (e.g., the same object first whole, then broken) — this is narrative craft, not repetition; it does not count against the variety rule.
- DO NOT DRAW CHILDREN. No child, infant, or young figure in any frame — if the script mentions one, show the scene through an adult's reaction, an object, or a location instead.
- No blood, torture, corpses, or explicit violence — show the moment through the face of a witness, or the immediate before/after. YouTube policy requires this.
- If the CHANNEL NICHE AND STYLE block has a FORBIDDEN section, every item there applies here as well.

Output only the numbered prompts, nothing else.{geminiNotu}`
  },

  geminiKontrol: {
    ad: "Kalite kontrolü",
    sira: "3",
    nezaman: "Senaryo yazıldıktan HEMEN sonra çalışır. Dönen kalite raporu, ilerideki 'Görsel promptları' adımına {geminiNotu} (editör notu) olarak eklenir.",
    aciklama: "Senaryoyu yayına hazır mı diye denetler; çıktı görsel adımına 'editör notu' olur. {senaryo} = kontrol edilecek metin.",
    yerTutucular: ["{senaryo}"],
    metin:
`Aşağıda {dil} bir YouTube uzun-form anlatı videosunun seslendirme metni var. Yayına hazır mı diye denetle. Her maddeyi şu formatla yaz: [OK] / [UYARI] / [KRİTİK] etiketi, sonra kısa açıklama. Sorun yoksa sadece [OK] yaz.

1. YAZIM VE DİLBİLGİSİ: {dil} yazım hatası, dilbilgisi hatası, bozuk cümle var mı? Varsa hatalı ifadeyi ve doğrusunu yaz.
2. DİL SAFLIĞI: Metin baştan sona {dil} mı? Araya karışmış Türkçe, İngilizce ya da başka dilde kelime veya ifade var mı? Varsa tam olarak hangisi?
3. SESLENDİRME UYGUNLUĞU: Tire, uzun çizgi, yıldız, madde imi, tırnak işareti, emoji, sahne etiketi ya da köşeli parantez kalmış mı?
4. YOUTUBE POLİTİKASI: Politika ihlali riski taşıyan kelime, ifade ya da iddia var mı? Çocuktan söz ediliyor mu?
5. HİTAP TUTARLILIĞI: Metin baştan sona izleyiciye aynı biçimde mi sesleniyor? {dil} dilinde resmî ve samimi hitap ayrımı varsa (örn. Almancada du/Sie, Fransızcada tu/vous) ikisi karışmış mı? Tekil/çoğul hitap ya da anlatıcı kişisi (ben/biz) ortada değişiyor mu?
6. TEKRAR: Aynı cümle, fikir ya da anlatım gereksizce tekrar ediyor mu? Hangi bölümler?
7. MANTIK: Kendi içinde çelişen, tutarsız ya da saçma bir yer var mı?
8. AÇILIŞ GÜCÜ: İlk paragraf izleyiciyi tutacak kadar somut ve merak uyandırıcı mı?
9. GÖRSEL POTANSİYELİ: Görselleştirilmesi en güçlü 3 sahne hangileri?

Metni yeniden yazma, sadece rapor ver. Raporun EN SONUNA şunu ekle — başka hiçbir şey yazma:
###KARAR: DEVAM### (eğer KRİTİK madde yoksa)
###KARAR: DÜZELT### (eğer en az bir KRİTİK madde varsa)

{senaryo}`
  }
};

// Etkin şablon metni: storage override varsa onu, yoksa varsayılanı döndür.
// KANAL DÜZEYİ yer tutucular MERKEZDEN dolduruluyor. Dil kanalın kimliği; her prompt'ta
// tekrar yazmak ve her çağrı yerinde tek tek geçirmek, başka bir kanala geçerken 13 ayrı
// yeri hatırlamak demekti. Ayarlardaki dil değişince tüm promptlar kendiliğinden uyuyor.
//
// hepsi() bunu YAPMIYOR: editörde ham şablon görünmeli ki operatör {dil} yer tutucusunu
// görsün ve isterse kendi override'ında sabit bir dil yazsın.
async function kanalDegerleri() {
  // Varsayılanlar format.js'ten okunuyor, burada TEKRARLANMIYOR: o dosya tam olarak
  // "iki adapter ayrı varsayılan tutunca biri eskide kalıyor" sorunu için yazılmıştı.
  const f = await format.formatOku();
  const personaBloku = f.personaAktif && String(f.persona || "").trim()
    ? `\n\nANLATICI KİMLİĞİ (SABİT — her videoda AYNI): Metinde kendini tanıtırken YALNIZCA "${f.persona}" adını kullan. Projede referans olarak duran başka kanalların metinlerinde geçen başka persona isimleri varsa onları ASLA kullanma — onlar başka kanallara ait kimliklerdir. Uzmanlık alanı ve deneyim yılı konuya göre değişebilir, ama isim hep "${f.persona}" kalır.`
    : "";
  // Kanala özgü metinler ayarlardan gelir; her biri kendi başlığıyla sarılır. Boş alan
  // prompta HİÇBİR ŞEY eklemez — yarım kalmış bir başlık modele boş bölüm doldurtuyordu.
  const blok = (metin, baslik) =>
    metin && metin.trim() ? `${baslik}:\n${metin.trim()}\n\n` : "";

  return {
    dil: f.dil,
    kelimeMin: f.kelimeMin,
    kelimeMax: f.kelimeMax,
    gorselAdet: f.gorselAdet,
    persona: f.persona,
    personaBloku,
    kanalStilBloku: blok(f.kanalStil, "KANAL NİŞİ VE STİL"),
    gorselStilBloku: blok(f.gorselStil, "GÖRSEL STİL (her karede geçerli)"),
    sahneTipleriBloku: f.sahneTipleriAktif ? blok(f.sahneTipleri, "SAHNE TİPLERİ VE SEÇİMİ") : "",
    sahneTipiEtiketBloku: f.sahneTipleriAktif ? "(TİP) " : "",
    sahneTipiKuralBloku: f.sahneTipleriAktif
      ? " (TİP) tek harf: sahne tipleri bölümünde tanımlı A/B/C... harflerinden biri."
      : " Sahne harfi yazma; prompt doğal etiket + kadrajla başlasın.",
    kapakFormuluBloku: blok(f.kapakFormulu, "KAPAK YAZISI KURALLARI"),
    // Ekran metni MEKANİĞİ burada, GÖRÜNÜŞÜ ayarda: konum rotasyonu ve "birebir kısa
    // alıntı" kuralı kanaldan kanala değişmez, yazının nereye/nasıl çizildiği değişir.
    ekranMetniBloku: f.ekranMetniAktif
      ? blok(f.ekranMetni, "EKRAN METNİ GÖRÜNÜMÜ") +
`ON-SCREEN TEXT — REQUIRED ON EVERY FRAME:
- Every frame carries the sentence being narrated at that moment, written INSIDE the image, drawn the way the EKRAN METNİ GÖRÜNÜMÜ section describes.
- LENGTH: 8-20 words, the sentence itself in ${f.dil} — not a summary, not an invented headline. Break it across 2-5 short lines set as a vertical column, the way someone writes on a board.
- POSITION: the text column sits on ONE SIDE of the frame, usually the RIGHT, occupying roughly a third of the width; the drawing fills the rest. Move it to the left when the drawing reads better on the right. Do NOT place it as a banner across the top, and do NOT centre it over the artwork.
- KEEP THE BOTTOM STRIP EMPTY: the burned-in subtitle track sits bottom-centre at render time. Text written low collides with it and both become unreadable.
- EMPHASIS: the sentence is written in the primary chalk colour, with the ONE word that carries the point in the secondary colour — and optionally underlined. Emphasise one word per frame, never a whole line.
- The text column must never overlap a face or the focal object.
- Small caption labels naming drawn parts (an arrow with two or three words) are a separate, additional element and are always welcome.
- This is a SEPARATE thing from the sync anchor: the on-screen sentence is part of the image and goes to the image generator; the anchor after "‖" never does.

`
      : "",
    ekranMetniAlani: f.ekranMetniAktif
      ? `lettering reads "{ON-SCREEN TEXT}" placed {POSITION}`
      : `{if visual text is needed: lettering reads "{TEXT TO WRITE}"}`
  };
}

export async function al(anahtar) {
  const a = await state.ayarlar();
  const ov = (a.promptlar || {})[anahtar];
  const ham = (typeof ov === "string" && ov.trim()) ? ov : ((VARSAYILAN[anahtar] || {}).metin || "");
  return doldur(ham, await kanalDegerleri());
}

// {token} yer tutucularını değerlerle doldur (regex değil, düz metin değişimi — güvenli).
export function doldur(sablon, degerler) {
  let s = String(sablon || "");
  for (const k in (degerler || {})) {
    s = s.split("{" + k + "}").join(degerler[k] == null ? "" : String(degerler[k]));
  }
  return s;
}

// Editör sayfası için: her şablonun ad/açıklama/varsayılan + geçerli (override ya da varsayılan) metni.
export async function hepsi() {
  const a = await state.ayarlar();
  const ov = a.promptlar || {};
  const out = {};
  for (const k in VARSAYILAN) {
    const v = VARSAYILAN[k];
    out[k] = {
      ad: v.ad, aciklama: v.aciklama, yerTutucular: v.yerTutucular,
      sira: v.sira || "", hedef: v.hedef || "", nezaman: v.nezaman || "",
      varsayilan: v.metin,
      metin: (typeof ov[k] === "string" && ov[k].trim()) ? ov[k] : v.metin,
      ozel: typeof ov[k] === "string" && ov[k].trim() && ov[k] !== v.metin
    };
  }
  return out;
}
