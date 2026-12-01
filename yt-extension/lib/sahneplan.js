import { bekliyorMu } from "./external-ai.js";
// Sahne planı üretimi — SAĞLAYICIDAN BAĞIMSIZ.
//
// Bu mantık claude.js içinde yaşıyordu, ama aslında Claude'a özgü hiçbir yanı yok:
// her şey (görsel listesi, cue listesi, taslak) isteğin içinde açıkça gönderiliyor,
// sohbet bağlamı gerekmiyor. Faz 1'de aynı adımı Gemini'ye de verebilmek için buraya
// taşındı; sağlayıcı yalnızca `gonderFn` olarak geliyor.
//
// gonderFn(istek, sonuncuOturum, { timeoutMs }) → { metin, oturum }
//   Claude sohbeti sürdürebilsin diye oturum taşınır; Gemini null döndürür, sorun olmaz.
//   timeoutMs: bu çağrıya kalan süre — adapter sayfadaki isteği o sürede iptal eder.

import * as parsers from "./parsers.js";

// Zaman aşımı BURADA, tek sahibi var. Eskiden çağıran (render-step) bütün planlayıcıyı
// Promise.race ile 90 saniyeye bağlıyordu; süre dolunca kaybeden taraf arka planda
// ikinci bir deneme bile yapabiliyor, telemetri ve sohbet turu boşa gidiyordu. Şimdi her
// deneme kalan süreyle sınırlı, süre dolunca döngü durur ve adapter isteği iptal eder.
function zamanSinirli(soz, ms) {
  if (!(ms > 0)) return soz;
  let zamanlayici = null;
  const saat = new Promise((res) => { zamanlayici = setTimeout(() => res({ zamanAsimi: true }), ms); });
  return Promise.race([soz, saat]).finally(() => clearTimeout(zamanlayici));
}

// Prompt kimliği: bu şablon Prompt Merkezi'nde DEĞİL, burada hardcoded. Telemetri
// "hangi prompt sürümü" diyebilsin diye kural metninin kendisi imza olarak dışa açılır —
// kurallar değişince imza da değişir, kimse elle sürüm numarası bakımı yapmaz.
export const PROMPT_IMZASI = [
  "exclusive-cueEnd", "draft-even-split", "min-4.5s", "max-SCENE_MAX_KAT",
  "contiguous", "every-image-one-cue", "retry-with-full-task",
  "no-shift-leash", "uneven-image-density-ok", "desc-200-boilerplate-stripped",
].join("|");

// Görsel promptunun ANLAMLI kısmını çıkarır: sahne planı görseli cue'ya eşleştirmek için
// "ne çizili" bilgisine ihtiyaç duyuyor, tahta dokusuna değil.
//
// Promptlar sabit bir iskelete oturuyor: "Worn dark chalkboard, <kadraj>. <diyagram>. ...
// Three chalk colours only, clean confident linework, ...". Eskiden burada ham prompt 80
// karaktere kırpılıyordu ve o 80 karakterin çoğu TAM DA bu iskeletti — modelin gördüğü şey
// "[etiket] Worn dark chalkboard, full-frame close-up of the board. Cross-sec…" oluyor,
// diyagramın ne anlattığı tam orada kesiliyordu. Eşleştirme etikete kalmıştı.
//
// Ayıklama BEST-EFFORT: promptlar Prompt Merkezi'nden düzenlenebiliyor, kalıp tutmazsa
// hiçbir şey silinmez, yalnızca uzunluk sınırı uygulanır.
const OZET_SINIRI = 200;
export function gorselOzeti(ham) {
  let s = String(ham || "")
    .replace(/^\s*\d+[.)]\s*/, "")                       // parser bırakmış olabilir
    .replace(/\bworn dark chalkboard,?\s*/i, "")          // her promptta aynı
    // Sabit kuyruk. İki sürüm de tanınıyor: eski prompt "Three chalk colours only…" ile,
    // yenisi "White and light-blue chalk…" ile bitiyor. Tanınmazsa yalnızca uzunluk kırpar.
    .replace(/[.,]\s*(three chalk colours only|white and light-blue chalk)[\s\S]*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length > OZET_SINIRI) s = s.slice(0, OZET_SINIRI).trimEnd() + "…";
  return s;
}

// [[bas,son]] çiftlerini helper'ın beklediği sözleşmeye çevirir. TEK yer olmalı: iki
// üretim yolu (çapa ve LLM) aynı biçimi döndürmezse biri sessizce reddedilir.
function capaPlaniBicimle(ciftler) {
  return {
    scenePlanVersion: 1,
    plan: ciftler.map((p, i) => ({ imageIndex: i, cueStart: p[0], cueEnd: p[1] })),
  };
}

export async function scenePlanUret(srtMetni, aktifPromptlar, gonderFn, aktifCapalar, secenekler = {}) {
  const minKlip = Number(secenekler && secenekler.minKlip) > 0 ? Number(secenekler.minKlip) : parsers.SCENE_MIN_KLIP;
  const zamanAsimiMs = Number(secenekler && secenekler.zamanAsimiMs) > 0 ? Number(secenekler.zamanAsimiMs) : 0;
  const sonTarih = zamanAsimiMs ? Date.now() + zamanAsimiMs : 0;
  const kalanMs = () => (zamanAsimiMs ? Math.max(0, sonTarih - Date.now()) : 0);
  const zamanAsimiHatasi = () => `${Math.round(zamanAsimiMs / 1000)} saniyede tamamlanmadı (zaman aşımı)`;
  try {
    const gorselSayisi = aktifPromptlar.length;
    const cueler = parsers.srtCuelerAyistir(srtMetni);
    if (!cueler.length) {
      return { plan: null, onarildi: false, hata: "altyazıdan hiç cue çıkarılamadı (SRT boş ya da bozuk)" };
    }
    if (cueler.length < gorselSayisi) {
      return { plan: null, onarildi: false, hata: `altyazıda ${cueler.length} cue var ama ${gorselSayisi} görsel — her görsele en az bir cue düşmüyor` };
    }
    const toplamSn = cueler[cueler.length - 1].end;
    const idealSure = toplamSn / gorselSayisi;
    if (idealSure < minKlip) {
      return { plan: null, onarildi: false, hata: `ortalama sahne ${idealSure.toFixed(1)}s (${Math.round(toplamSn)}s ses / ${gorselSayisi} görsel) — ${minKlip}s alt sınırın altında, görsel sayısı fazla` };
    }

    // ÇAPA YOLU — varsa LLM'e hiç sorulmuyor.
    //
    // Çapa senaryodan birebir alıntı olduğu için yer tespiti tahmin değil arama. LLM yolu
    // (görsel açıklamalarını cue listesiyle eşleştirme) ölçümde ±10-20 saniye sapma
    // veriyordu; bunun kaynağı modelin yanlış eşleştirmesi değil, eşleştirmenin doğası:
    // 16 kısa açıklamayı 99 cue'ya bakarak hizalamak belirsiz bir iş. Çapa o belirsizliği
    // promptu YAZAN adıma taşıyor — orada metin zaten önünde duruyor.
    if (Array.isArray(aktifCapalar) && aktifCapalar.length === gorselSayisi) {
      const kontrol = parsers.capaSiralamaKontrol(aktifCapalar, cueler);
      // KESİN PLAN (v2): kare, çapa cümlesinin söylendiği SANİYEDE başlar — satır başına
      // yapışmaz, 4,5 sn alt sınırla itilmez. Kurulamazsa aşağıdaki cue tabanlı (v1) yola düşer.
      // Kelime zamanları (GenAIPro mikro-SRT) varsa kare tam o kelimede başlar; yoksa satır oranı.
      const kesin = parsers.capaKesinBaslangiclari(aktifCapalar, cueler, gorselSayisi, Math.min(minKlip, parsers.KESIN_MIN_KLIP),
        (secenekler && secenekler.kelimeZamanlari) || null);
      if (kesin) {
        return {
          plan: { scenePlanVersion: 2, plan: kesin.baslangiclar.map((t, i) => ({ imageIndex: i, startSec: t })) },
          onarildi: false,
          hata: null,
          kaynak: "capa",
          capaZamanKaynagi: kesin.kaynak,
          capaCozulen: kesin.cozulen,
          capaSirasizIndeksler: kontrol.bozuk,
        };
      }
      const capaPlan = parsers.capaPlaniKur(aktifCapalar, cueler, gorselSayisi, minKlip);
      if (capaPlan) {
        return {
          // LLM yoluyla AYNI biçim: helper scenePlanGecerli() içinde scenePlan.plan'ın dizi
          // olmasına ve her kalemde imageIndex bulunmasına bakıyor. Düz [[bas,son]] dizisi
          // döndürmek planı sessizce reddettirip V2a'ya düşürüyordu — çapa doğru hesaplanıp
          // hiç uygulanmıyordu, üstelik hiçbir yerde hata görünmeden.
          plan: capaPlaniBicimle(capaPlan.plan),
          onarildi: capaPlan.onarildi,
          hata: null,
          kaynak: "capa",
          capaCozulen: capaPlan.cozulen,
          // Sıra bozuksa plan yine de kurulur (çapalar monoton hâle sıkıştırılır) ama
          // çağıran bunu operatöre söyleyebilsin: kök sebep görsel prompt sırasıdır ve
          // orada düzeltilmezse her turda geri gelir.
          capaSirasizIndeksler: kontrol.bozuk,
        };
      }
    }

    const capaNeden = parsers.capaTeshis(aktifCapalar, cueler, gorselSayisi);
    const maxKlip = (idealSure * parsers.SCENE_MAX_KAT).toFixed(1);
    const gorselListesi = aktifPromptlar.map((p, i) => `${i}: ${gorselOzeti(p)}`).join("\n");
    const cueListesi = cueler.map((c, i) => `${i}: ${c.start.toFixed(0)}s "${c.metin.slice(0, 30)}"`).join("\n");

    // Eşit dağılım TASLAĞI. Boş sayfa vermek, 85 kalemlik dağıtım aritmetiğini sıfırdan
    // kurdurmak demekti ve dağılıyordu: gerçek vakada 285 cue'nun tamamı ilk 16 görsele
    // yığılıp sınır dışına taştı ("image 16: [284,302] out of bounds").
    // Taslakla iş "sıfırdan kur" değil "sınırları içeriğe göre KAYDIR" oluyor — model
    // hiçbir şey değiştirmese bile çıktı geçerli kalır.
    const taslak = Array.from({ length: gorselSayisi }, (_, i) => [
      Math.round((i * cueler.length) / gorselSayisi),
      Math.round(((i + 1) * cueler.length) / gorselSayisi)
    ]);
    const ortCue = (cueler.length / gorselSayisi).toFixed(1);
    // SAYISAL KAYMA BÜTÇESİ YOK — bilerek.
    //
    // Eskiden "taslaktan birkaç cue uzaklaşma" deniyordu. Gerçek bir üretimde ölçüldü: görsel
    // promptları hook'a orantısız yığılmıştı ve sahne planının bunu düzeltmek için 34 cue
    // kaydırması gerekiyordu. Bütçe 7 idi. Sonuç: her görsel anlatıdan giderek daha geç geldi,
    // sonlara doğru 87 saniye. Yani leash, planlayıcının düzeltebileceği bir hatayı
    // düzeltilemez hâle getiriyordu.
    //
    // Leash'i kaldırmak eski çökmeyi geri getirmiyor: o çökme BOŞ SAYFA verdiğimiz içindi ve
    // taslak hâlâ duruyor. Gerçek koruma sayısal yakınlık değil, DOĞRULAYICILAR:
    // parsers.scenePlanDogrula + helper'daki scenePlanGecerli (min 4.5s, max SCENE_MAX_KAT×,
    // bitişik, eksiksiz, ilk 0'dan başlar, son cue'da biter). Aşırı kayan plan bozuk video
    // üretmez — reddedilir, düzeltme turuna girer, o da tutmazsa V2a'ya düşer. En kötü ihtimal
    // bugünkü davranış; kazanç ise planlayıcının doğru yeri gördüğünde oraya gidebilmesi.

    const anaIstek =
`Assign ${gorselSayisi} images to subtitle cue ranges for a video.

IMAGES (index: visual description):
${gorselListesi}

CUES (index: start→end seconds "narration"):
${cueListesi}

There are ${cueler.length} cues and ${gorselSayisi} images — about ${ortCue} cues per image.

START FROM THIS DRAFT (even split). Your job is to SHIFT the boundaries so each image
covers the narration it actually depicts:
${JSON.stringify(taslak)}

The draft is only a starting point for the arithmetic — it is NOT a constraint. Move any
boundary as far as the content requires, even by many cues. If image 4 depicts what is said
at cue 13, its range starts at cue 13; do not leave it near the draft position out of caution.

The images may be unevenly distributed over the narration — an earlier step sometimes writes
several images for one short passage. When that happens, give those images short ranges and
let later images take the long ones. Every cue must still be covered, and the duration rules
below still apply.

Rules:
- Output a JSON array of [cueStart,cueEnd] pairs, one per image (EXCLUSIVE end: cueEnd = first cue of next image)
- Adjacent images share the boundary: image[i].cueEnd === image[i+1].cueStart
- Image 0 must use cueStart=0; image ${gorselSayisi - 1} must use cueEnd=${cueler.length}
- Cue indexes are 0..${cueler.length - 1}; no cueEnd may exceed ${cueler.length}
- Every image must get at least one cue — the array has exactly ${gorselSayisi} pairs
- Match each image's visual content to the narration that describes it
- Target: each image on screen at least ${minKlip}s and at most ${maxKlip}s (average is ${idealSure.toFixed(1)}s)
- Prioritise content matching over hitting the duration target exactly

Output ONLY the JSON array, no explanation:
[[0,5],[5,12],...]`;

    let sonucArr = null;
    let onarildi = false;
    let oturum = null;
    let oncekiHam = null;
    let oncekiHata = null;

    for (let deneme = 0; deneme < 2 && !sonucArr; deneme++) {
      // Süre dolduysa ikinci deneme açılmaz: kaybeden istek arka planda sürüp sonucu çöpe
      // giden bir sohbet turu yakmasın. Düzeltme turu için de en az 1 sn kalmalı — yoksa
      // açılır açılmaz iptal edilecek bir istek yollanır.
      // Bir deneme CEVAP verip reddedildiyse asıl sebep o kalır; zaman aşımı yalnız cevap
      // hiç gelmediyse sebeptir — operatör "LLM sustu" ile "LLM yanlış plan verdi"yi ayırt edebilsin.
      if (zamanAsimiMs && (kalanMs() <= 0 || (deneme > 0 && kalanMs() < 1000))) {
        oncekiHata = oncekiHata ? `${oncekiHata} (düzeltme turu için süre kalmadı)` : zamanAsimiHatasi();
        break;
      }
      try {
        // Düzeltme turunda GÖREVİN TAMAMI yeniden gönderilir. Claude'da oturum taşındığı
        // için ilk istek sohbette duruyor, ama Gemini'de sohbet zinciri YOK: yalnızca
        // "bunu düzelt" demek, modelin kaç görsel/kaç cue olduğunu, sınır ve süre
        // kurallarını görmeden düzeltme yazması demekti.
        const istek = (deneme === 0 || !oncekiHata)
          ? anaIstek
          : `${anaIstek}

---
YOUR PREVIOUS OUTPUT WAS INVALID.
Error: ${oncekiHata}
Previous output: ${oncekiHam}

Apply the rules above and output ONLY the corrected JSON array:`;

        const r = await zamanSinirli(gonderFn(istek, oturum, zamanAsimiMs ? { timeoutMs: kalanMs() } : {}), kalanMs());
        if (r && r.zamanAsimi) { oncekiHata = zamanAsimiHatasi(); break; }
        oturum = (r && r.oturum) || null; // Claude aynı sohbette devam eder; Gemini'de null

        const m = String((r && r.metin) || "").match(/\[\s*\[[\s\S]*?\]\s*\]/);
        if (!m) {
          oncekiHam = String((r && r.metin) || "").slice(0, 300);
          oncekiHata = "cevapta JSON dizisi bulunamadı";
          continue;
        }
        let arr;
        try { arr = JSON.parse(m[0]); } catch (pe) {
          oncekiHam = m[0].slice(0, 300);
          oncekiHata = "JSON ayrıştırılamadı";
          continue;
        }
        // Süre ihlalleri onarılır: içerik eşleştirmesi korunur, yalnızca sahne sınırları
        // en yakın uygun cue'ya kaydırılır. Yapısal bozuklukta düzeltme turu atılır.
        const sonuc = parsers.scenePlanDuzelt(arr, cueler, gorselSayisi, minKlip);
        if (sonuc.plan) {
          sonucArr = sonuc.plan;
          onarildi = sonuc.onarildi;
        } else {
          oncekiHam = m[0].slice(0, 500);
          oncekiHata = sonuc.hata;
        }
      } catch (e) {
        if (bekliyorMu(e)) throw e;
        oncekiHata = "istek hatası: " + (e?.message || String(e));
        console.warn("[scenePlan] deneme", deneme + 1, "hatası:", oncekiHata);
      }
    }

    if (!sonucArr) {
      const hata = `2 denemede geçerli plan alınamadı — son hata: ${oncekiHata || "bilinmiyor"}`;
      console.warn("[scenePlan]", hata, "| ham:", oncekiHam);
      return { plan: null, onarildi: false, hata, capaNeden };
    }

    if (onarildi) console.log("[scenePlan] süre ihlalleri onarıldı — sahne sınırları en yakın uygun cue'ya kaydırıldı");
    return { plan: capaPlaniBicimle(sonucArr), onarildi, hata: null, kaynak: "llm", capaNeden };
  } catch (e) {
    if (bekliyorMu(e)) throw e;
    // Buraya düşmek beklenmedik bir çökme demek; sebebi yutulmasın, çağıran loglayabilsin.
    return { plan: null, onarildi: false, hata: "beklenmedik hata: " + (e?.message || String(e)) };
  }
}
