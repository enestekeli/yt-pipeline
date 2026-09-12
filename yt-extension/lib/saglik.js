// Sağlayıcı canary'leri — üretime başlamadan canlı sözleşmeyi doğrular.
//
// Neden var: bu sistemin kodu sağlam olsa bile çalışması dört harici servisin İÇ API'sine
// bağlı (claude.ai, gemini.google.com, Google Flow, GenAIPro). Onlar bir çerez adını,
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
import * as youtubeAnalytics from "../adapters/youtube-analytics.js";
import * as state from "./state.js";
import * as kanalIstemci from "./kanal-istemci.js";
import * as saglayici from "./saglayici.js";
import { flowProjeCoz } from "./flow-url.js";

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
  { anahtar: "claude", ad: "Claude", adim: "seçili Claude adımları", calistir: () => claude.saglik() },
  { anahtar: "gemini", ad: "Gemini", adim: "seçili Gemini adımları", calistir: () => gemini.saglik() },
  { anahtar: "flow", ad: "Flow", adim: "görsel üretimi (KREDİLİ)", calistir: () => flow.saglik() },
  { anahtar: "ses", ad: "GenAIPro", adim: "seslendirme · altyazı (KREDİLİ)", calistir: () => ses.saglik() },
  { anahtar: "ffmpeg", ad: "FFmpeg yardımcısı", adim: "montaj", calistir: () => ffmpegSaglik() },
  { anahtar: "youtube-analytics", ad: "YouTube Analytics", adim: "Growth Record metrikleri", calistir: () => youtubeAnalytics.saglik() },
];

const zorunluFormatAlanlari = [
  ["dil", "dil"],
  ["kanalStil", "kanal stili"],
  ["senaryoRegister", "senaryo register'ı"],
  ["gorselStil", "görsel stili"],
  ["kapakFormulu", "kapak formülü"],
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

function bosMu(v) {
  return String(v == null ? "" : v).trim() === "";
}

function kisalt(v, n = 12) {
  const s = String(v || "");
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function kullanilanAdimlar(secimler, saglayiciAdi) {
  return Object.entries(secimler || {})
    .filter(([, s]) => s === saglayiciAdi)
    .map(([adim]) => (saglayici.ADIMLAR[adim] && saglayici.ADIMLAR[adim].ad) || adim);
}

async function kanalProfilSaglik() {
  const t0 = Date.now();
  try {
    const aktif = await kanalIstemci.aktifKanal();
    if (!aktif) {
      return {
        anahtar: "kanal-profil", ad: "Kanal profili", adim: "aktif kanal · disk profili · referans",
        ok: false, tani: "aktif kanal seçilmemiş — Prompt Merkezi'nden kanal klasörü seç", sure: Date.now() - t0
      };
    }

    let profil, kanallar = [], referans = null, referansHata = "";
    try {
      [profil, kanallar, referans] = await Promise.all([
        kanalIstemci.profilOku(aktif),
        kanalIstemci.listele().catch(() => []),
        kanalIstemci.referansOku().catch((e) => { referansHata = String((e && e.message) || e); return null; })
      ]);
    } catch (e) {
      return {
        anahtar: "kanal-profil", ad: "Kanal profili", adim: "aktif kanal · disk profili · referans",
        ok: false, tani: `kanal "${aktif}" diskten okunamadı — ${String((e && e.message) || e)}`, sure: Date.now() - t0
      };
    }

    const ayar = profil.ayarlar || {};
    const format = ayar.format || {};
    const promptlar = ayar.promptlar || {};
    const eksik = zorunluFormatAlanlari.filter(([k]) => bosMu(format[k])).map(([, ad]) => ad);
    const notlar = [`aktif: ${aktif}`];
    if (profil.dizin) notlar.push(profil.dizin);
    if (kanallar.length && !kanallar.some((k) => String(k.ad || k).trim() === aktif)) {
      notlar.push("aktif kanal helper listesindeki klasörlerle eşleşmiyor");
    }
    if (eksik.length) notlar.push("eksik kanal alanı: " + eksik.join(", "));
    else notlar.push("format alanları dolu");
    if (format.personaAktif && bosMu(format.persona)) notlar.push("persona aktif ama persona metni boş");
    const promptSayisi = Object.values(promptlar).filter((v) => !bosMu(v)).length;
    notlar.push(promptSayisi ? `${promptSayisi} özel prompt` : "özel prompt yok, varsayılanlar kullanılacak");
    if (referans) {
      const boyut = referans.base64 ? Math.round(referans.base64.length * 3 / 4 / 1024) + " KB" : "dosya var";
      notlar.push(`stil-referansi.png hazır (${referans.mime || "mime yok"} · ${boyut})`);
    } else {
      notlar.push(referansHata ? "stil-referansi.png okunamadı: " + referansHata : "stil-referansi.png yok; Flow referanssız üretir");
    }

    const uyari = eksik.length > 0 || (format.personaAktif && bosMu(format.persona)) || !referans;
    return {
      anahtar: "kanal-profil", ad: "Kanal profili", adim: "aktif kanal · disk profili · referans",
      ok: true, uyari, tani: notlar.join(" · "), sure: Date.now() - t0
    };
  } catch (e) {
    return {
      anahtar: "kanal-profil", ad: "Kanal profili", adim: "aktif kanal · disk profili · referans",
      ok: false, tani: String((e && e.message) || e), sure: Date.now() - t0
    };
  }
}

async function kanalUretimAyarlariSaglik() {
  const t0 = Date.now();
  try {
    const a = await state.ayarlar();
    const secimler = await saglayici.tumSaglayicilar();
    const notlar = [];
    const hatalar = [];

    if (bosMu(a.youtube && a.youtube.kanalUrl)) {
      hatalar.push("YouTube kanal URL boş");
    } else {
      notlar.push("YouTube URL hazır");
    }

    const flowCfg = flowProjeCoz(a.flow && a.flow.projectUrl, a.flow && a.flow.projectId);
    if (!flowCfg.projectId) hatalar.push("Flow proje URL/ID boş");
    else notlar.push("Flow proje " + kisalt(flowCfg.projectId));

    const refId = String((a.flow && a.flow.referansMediaId) || "").trim();
    if (/^(-|yok|none|kapali|kapalı)$/i.test(refId)) notlar.push("Flow referansı ayardan kapalı");
    else if (refId) notlar.push("Flow manuel referans ID var");
    else notlar.push("Flow referansı aktif kanal dosyasından alınacak");

    const claudeAdimlari = kullanilanAdimlar(secimler, "claude");
    if (claudeAdimlari.length) {
      const c = a.claude || {};
      if (bosMu(c.projectUrl) || bosMu(c.projectUuid)) {
        hatalar.push("Claude kullanan adımlar var ama Claude proje URL/UUID eksik: " + claudeAdimlari.join(", "));
      } else {
        notlar.push("Claude proje bağlı: " + claudeAdimlari.join(", "));
      }
    }

    const geminiAdimlari = kullanilanAdimlar(secimler, "gemini");
    if (geminiAdimlari.length) {
      const g = a.gemini || {};
      if (bosMu(g.gemUrl)) {
        notlar.push("Gemini varsayılan sohbetle çalışacak: " + geminiAdimlari.join(", "));
      } else {
        notlar.push("Gemini bağlam URL hazır: " + geminiAdimlari.join(", "));
      }
    }

    return {
      anahtar: "kanal-uretim", ad: "Kanal üretim ayarları", adim: "YouTube · Flow · provider bağlamı",
      ok: hatalar.length === 0, uyari: hatalar.length === 0 && notlar.some((n) => /varsayılan sohbet/.test(n)),
      tani: [...hatalar, ...notlar].join(" · "), sure: Date.now() - t0
    };
  } catch (e) {
    return {
      anahtar: "kanal-uretim", ad: "Kanal üretim ayarları", adim: "YouTube · Flow · provider bağlamı",
      ok: false, tani: String((e && e.message) || e), sure: Date.now() - t0
    };
  }
}

// Hepsini PARALEL çalıştırır — her biri sekme açabildiği için sıralı yapmak dakikalar sürerdi.
// Dönen: { tumu: bool, sonuclar: [{anahtar, ad, adim, ok, tani, sure}] }
// Sonuç üç durumlu: ok+uyarısız (yeşil), ok+uyarı (sarı), başarısız (kırmızı).
// SAĞLIK ile KAPASİTE ayrıdır: düşük TTS bakiyesi servisin bozuk olduğu anlamına gelmez,
// o yüzden uyarı "tumu"yu düşürmez ama operatöre görünür.
export async function hepsiniKontrolEt() {
  const t0 = Date.now();
  const kontroller = [
    kanalProfilSaglik(),
    kanalUretimAyarlariSaglik(),
    ...SAGLAYICILAR.map(async (s) => {
    const b = Date.now();
    const r = await zamanSinirli(Promise.resolve().then(s.calistir), s.ad);
    return {
      anahtar: s.anahtar, ad: s.ad, adim: s.adim,
      ok: !!(r && r.ok), uyari: !!(r && r.uyari),
      tani: (r && r.tani) || "", sure: Date.now() - b
    };
    })
  ];
  const sonuclar = await Promise.all(kontroller);
  return {
    tumu: sonuclar.every((s) => s.ok),
    uyariVar: sonuclar.some((s) => s.ok && s.uyari),
    sure: Date.now() - t0,
    sonuclar
  };
}
