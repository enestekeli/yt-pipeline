// StepRuntime: adımların orkestratörden istediği HER ŞEYİN tek nesnesi.
//
// Neden var: adımlar background'dan çıkarılırken her biri kendi bağımlılık torbasını
// aldı ({ state, opBasla, opBitir, blobIndir, sonrakiDurum, zamanlama sabitleri... }).
// Torbalar büyüdükçe ÜÇ somut zarar çıktı:
//   · aynı bağımlılık kümesi beş çağrı yerinde elle tekrarlanıyordu (sözleşme sapması),
//   · aynı zamanlama sabiti iki adımda ayrı ayrı varsayılanlanıyordu (audio + render):
//     birini değiştiren diğerini sessizce ıskalıyordu,
//   · sağlayıcı AYNI mantıksal işlem içinde İKİ KEZ çözülüyordu (bkz. saglayiciCalistir).
//
// Nesne bir kez kurulur ve DEĞİŞMEZ: adımlar aynı referansı paylaşır, alt yordamlar
// (ör. render'ın CapCut döngüsü) ayrı bir torba kurmak yerine bunu geçirir.
import * as promptlar from "./promptlar.js";
import * as saglayici from "./saglayici.js";
import * as telemetri from "./telemetri.js";
import * as providerRuntime from "./provider-runtime.js";

// Harici servis yoklama aralığı ve bütçeler. TEK KAYNAK: audio ve render adımı aynı
// değerleri okur. Bütçeler tik SAYISI değil duvar saati — tik sayısına dayandıklarında
// gerçek karşılıkları alarm periyoduna bağlı kalıyor ve yoklama hızlanınca sessizce
// kısalıyorlardı.
export const ZAMANLAMA = Object.freeze({
  sesPollAralikMs: 15000,
  sesAzamiBeklemeMs: 90 * 60 * 1000,        // ses üretimi; uzun metin + yoğun kuyrukta 30 dk yetmedi
  altyaziAzamiBeklemeMs: 12 * 60 * 1000,    // SESLENDIRME'de altyazı (eskiden 12 tik × ~60 sn)
  altyaziTekrarAralikMs: 4 * 60 * 1000,     // altyazı export'u periyodik yeniden POST edilir
  altyaziKurtarmaSuresiMs: 6 * 60 * 1000,   // FFMPEG_MONTAJ yedek penceresi (eskiden 6 tik)
  aciklamaAraMs: 15000,                     // açıklama denemeleri arası (Claude sekmesi yüklenmedi)
});

// Adımın istediği alan gerçekten var mı? Kurulumda bir kez doğrulanıyor ama adım kendi
// sözleşmesini de yazsın: eksik alan, çağrı yerinde değil ADIMIN içinde patlamalı.
export function gerekli(runtime, alanlar = []) {
  if (!runtime || typeof runtime !== "object") throw new Error("step runtime eksik");
  for (const alan of alanlar) {
    if (typeof runtime[alan] === "undefined" || runtime[alan] === null) {
      throw new Error(`step runtime: ${alan} eksik`);
    }
  }
  return runtime;
}

// --- Faz 1: adım → sağlayıcı dağıtımı ---------------------------------------
// Her çağrı telemetriye yazılır (sessiz; arayüzü yok, otomatik karar vermez).
// promptSurum = prompt METNİNİN hash'i: promptlar arayüzden düzenlenebildiği için elle
// sürüm tutmak kaçınılmaz olarak kayardı; hash kendiliğinden değişir.
// Dönen: { sonuc, saglayici, runtime } — sağlayıcı SONUÇLA BİRLİKTE döner.
//
// Adım içinde ikinci kez saglayiciAl() çağrılmamalı: üretim sürerken operatör ayarı
// değiştirirse ikinci okuma FARKLI değer verir ve sonuç yanlış sağlayıcıya atfedilir.
// Somut zarar: senaryoyu Gemini yazmışken ikinci okuma "claude" derse
// `job.claudeOturum = r.oturum` çalışır, r.oturum null'dur ve konu adımında kurulan
// Claude sohbeti SİLİNİR — tam da önlemeye çalıştığımız hata, yarış yoluyla geri gelir.
//
// ÇÖZÜLMÜŞ runtime'ı alır: sağlayıcıyı bu fonksiyon ÇÖZMEZ. Adım çağrıdan önce
// context/etiket/model'e bakmak isterse (ör. görsel adımı kare sayısını ctx'ten
// hesaplıyor) aynı runtime'ı geçirir ve ikinci çözümleme olmaz.
export async function saglayiciCalistir(saglayiciRuntime, job, {
  promptAnahtari = null,
  calistir,
  ciktiCikar = null,
  promptImzasi = null,
} = {}) {
  if (!job) throw new Error("iş bulunamadı");
  if (!saglayiciRuntime || !saglayiciRuntime.saglayici) throw new Error("çözülmüş sağlayıcı runtime'ı gerekli");
  if (typeof calistir !== "function") throw new Error("çalıştırılacak sağlayıcı çağrısı eksik");
  const jobId = job.id;
  const adim = saglayiciRuntime.adim;
  const secilenSaglayici = saglayiciRuntime.saglayici;
  const ctx = saglayiciRuntime.context;
  // KONFİGÜRASYON PARMAK İZİ. Deney birimi "sağlayıcı + model + prompt", imza hepsini içerir:
  //   · Prompt Merkezi şablonu (operatör düzenleyebiliyor)
  //   · koda gömülü statik kurallar (scene plan gibi, şablonda görünmez)
  //   · sağlayıcıya özgü sarmalayıcı (şablonda YOK ama isteğe giriyor)
  //   · gerçek model
  // Çalışma anı verisi (senaryo metni, cue listesi) BİLEREK dışarıda: içeri girseydi
  // her video ayrı "sürüm" sayılır ve karşılaştırma imkânsızlaşırdı.
  const model = saglayiciRuntime.model;
  const imzaParcalari = [
    promptAnahtari ? await promptlar.al(promptAnahtari, ctx) : "",
    promptImzasi || "",
    saglayici.sarmalayiciImzasi(secilenSaglayici, adim),
    secilenSaglayici,
    model,
  ].filter(Boolean);
  const sonuc = await telemetri.olc({
    adim,
    jobId,
    saglayici: ctx?.externalAI ? "external-ai" : secilenSaglayici,
    model,
    promptSurum: imzaParcalari.length ? telemetri.promptSurumu(imzaParcalari.join("")) : "",
    ciktiCikar,
  }, () => calistir(secilenSaglayici, ctx, saglayiciRuntime));
  return { sonuc, saglayici: secilenSaglayici, runtime: saglayiciRuntime };
}

// Orkestratörün adımlara geçirdiği DEĞİŞMEZ yürütme nesnesi.
// Alan kümesi tasarlanmadı, ÇIKARILAN ADIMLARDAN toplandı:
//   state       → media, audio, render
//   opBasla/Bitir → media, audio (ücretli işlem izi)
//   blobIndir   → media, audio, render
//   onayKapisi  → media, render
//   sonrakiDurum → script, audio
//   adimiCalistir → script, quality, visual, description, render
//   zamanlama   → audio, render
export function kur({
  state,
  opBasla,
  opBitir,
  blobIndir,
  onayKapisi,
  sonrakiDurum,
  zamanlama = null,
} = {}) {
  if (!state || typeof state.ayarlar !== "function" || typeof state.kaydet !== "function") throw new Error("step runtime: state eksik");
  for (const [ad, fn] of Object.entries({ opBasla, opBitir, blobIndir, onayKapisi, sonrakiDurum })) {
    if (typeof fn !== "function") throw new Error(`step runtime: ${ad} eksik`);
  }

  const runtime = {
    state,
    opBasla,
    opBitir,
    blobIndir,
    onayKapisi,
    sonrakiDurum,
    zamanlama: Object.freeze({ ...ZAMANLAMA, ...(zamanlama || {}) }),

    // Sağlayıcıyı ÇÖZ (tek okuma). Adım çağrıdan önce context/etiket/model'e bakacaksa
    // bunu kullanır ve aynı runtime'ı saglayiciCalistir'a geçirir.
    saglayiciCoz: (adim, is) => providerRuntime.forStep(adim, is),

    // Çözülmüş runtime ile ölçülmüş çağrı.
    saglayiciCalistir,

    // Çöz + çalıştır. Adımın çağrıdan önce sağlayıcıya bakması gerekmiyorsa tek adımlık yol.
    async adimiCalistir(adim, is, promptAnahtari, calistir, ciktiCikar, promptImzasi) {
      if (!is) throw new Error("iş bulunamadı");
      const saglayiciRuntime = await providerRuntime.forStep(adim, is);
      return saglayiciCalistir(saglayiciRuntime, is, { promptAnahtari, calistir, ciktiCikar, promptImzasi });
    },
  };
  return Object.freeze(runtime);
}
