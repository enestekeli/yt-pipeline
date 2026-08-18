// Sağlayıcı canary'leri — üretime başlamadan canlı sözleşmeyi doğrular.
//
// Neden var: bu sistemin kodu sağlam olsa bile çalışması dört harici servisin İÇ API'sine
// bağlı (claude.ai, gemini.google.com, Google Labs Flow, GenAIPro). Onlar bir çerez adını,
// bir alan adını ya da bir ucu değiştirdiğinde biz ancak akışın ortasında öğreniyoruz —
// üstelik senaryo yazılmış, görseller üretilmiş, kredi harcanmış olarak.
//
// Bu oturumda tam bunu yaşadık: GenAIPro'nun altyazı alanı boş görünüyordu ve sebebi
// yalnızca "subtitle=''" satırıydı; hangi alanda ne olduğu görünmüyordu.
//
// KURAL: hiçbir canary KREDİ HARCAMAZ ve içerik üretmez. Yalnızca kimlik/şekil doğrular.
// Bu yüzden Flow'da görsel üretilmez, Claude'a mesaj gönderilmez, TTS başlatılmaz.

import * as claude from "../adapters/claude.js";
import * as gemini from "../adapters/gemini.js";
import * as flow from "../adapters/flow.js";
import * as ses from "../adapters/ses.js";
import * as ffmpeg from "../adapters/ffmpeg.js";

// Her canary'nin kendi zaman aşımı var: sekme açılmıyorsa ya da sayfa yanıt vermiyorsa
// kontrol ekranı sonsuza kadar beklemesin.
const CANARY_TIMEOUT_MS = 25000;

// NOT: Promise.race zaman aşımında sonucu YOK SAYAR ama altta koşan canary'yi DURDURMAZ —
// sekme açma / fetch arka planda sürer. Kredi harcamadıkları için bu tehlikeli değil, ama
// geç gelen sonucun ekranı bozmaması gerekir; bunu çağıran taraf kuşak sayacıyla engeller
// (bkz. dashboard saglikKusak). Gerçek iptal için AbortController gerekir; adapter'lar
// sayfa bağlamına enjekte ettiği için o ayrı bir iş.
function zamanSinirli(sozVerilen, etiket) {
  return Promise.race([
    sozVerilen,
    new Promise((res) => setTimeout(() => res({ ok: false, tani: `${Math.round(CANARY_TIMEOUT_MS / 1000)} sn içinde yanıt vermedi` }), CANARY_TIMEOUT_MS))
  ]).catch((e) => ({ ok: false, tani: String((e && e.message) || e) }));
}

// Hangi adım hangi sağlayıcıya bağlı — sonuç ekranında "bu bozuksa ne durur" demek için.
const SAGLAYICILAR = [
  { anahtar: "claude", ad: "Claude", adim: "konu · senaryo · başlık · görsel promptları", calistir: () => claude.saglik() },
  { anahtar: "gemini", ad: "Gemini", adim: "kalite kontrolü · açıklama", calistir: () => gemini.saglik() },
  { anahtar: "flow", ad: "Flow", adim: "görsel üretimi (KREDİLİ)", calistir: () => flow.saglik() },
  { anahtar: "ses", ad: "GenAIPro", adim: "seslendirme · altyazı (KREDİLİ)", calistir: () => ses.saglik() },
  { anahtar: "ffmpeg", ad: "FFmpeg yardımcısı", adim: "montaj", calistir: () => ffmpegSaglik() },
];

async function ffmpegSaglik() {
  try {
    const s = await ffmpeg.saglik();
    if (!s || !s.ok) return { ok: false, tani: "yardımcı çalışmıyor — ffmpeg-helper başlat (start.bat)" };
    if (s.ffmpeg === false) return { ok: false, tani: "yardımcı ayakta ama ffmpeg bulunamadı (PATH)" };
    return { ok: true, tani: (s.surum || "ffmpeg").replace(/^ffmpeg version /, "") };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

// Hepsini PARALEL çalıştırır — her biri sekme açabildiği için sıralı yapmak dakikalar sürerdi.
// Dönen: { tumu: bool, sonuclar: [{anahtar, ad, adim, ok, tani, sure}] }
// Sonuç üç durumlu: ok+uyarısız (yeşil), ok+uyarı (sarı), başarısız (kırmızı).
// SAĞLIK ile KAPASİTE ayrıdır: düşük TTS bakiyesi servisin bozuk olduğu anlamına gelmez,
// o yüzden uyarı "tumu"yu düşürmez ama operatöre görünür.
export async function hepsiniKontrolEt() {
  const t0 = Date.now();
  const sonuclar = await Promise.all(SAGLAYICILAR.map(async (s) => {
    const b = Date.now();
    const r = await zamanSinirli(Promise.resolve().then(s.calistir), s.ad);
    return {
      anahtar: s.anahtar, ad: s.ad, adim: s.adim,
      ok: !!(r && r.ok), uyari: !!(r && r.uyari),
      tani: (r && r.tani) || "", sure: Date.now() - b
    };
  }));
  return {
    tumu: sonuclar.every((s) => s.ok),
    uyariVar: sonuclar.some((s) => s.ok && s.uyari),
    sure: Date.now() - t0,
    sonuclar
  };
}
