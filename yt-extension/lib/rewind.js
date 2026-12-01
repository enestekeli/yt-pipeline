// Rewind sistemi: adimaDon() ile pipeline'ın herhangi bir aşamasına güvenli dönüş.
//
// Tasarım ilkeleri:
//   - invalid ≠ deleted: eski çıktılar stale olur, silinmez
//   - job.op varsa reddet: yarıda kalmış ücretli işlem ikinci kredie yol açmasın
//   - maliyet alanı: UI'ın paid adımlar için onay dialog'u göstermesi için
//   - runtimeTemizle: retry sayaçları, onay bayrakları her rewind'da ortak sıfırlanır

export const REWIND_POLITIKASI = {
  KONU_BULMA: {
    maliyet: "yok",
    hazirla(job, artifact) {
      job.konu_onerileri = null;
      delete job.secilen_konu;
      downstreamRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["senaryo"]);
      // gosterilen_konular korunur — Claude'a yasaklı liste gönderilsin
    }
  },

  ONAY_BEKLIYOR_KONU: {
    maliyet: "yok",
    hazirla(job, artifact) {
      delete job.secilen_konu;
      downstreamRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["senaryo"]);
      // konu_onerileri korunur — mevcut öneriler gösterilir, seçim sıfırlanır
    }
  },

  ARASTIRMA_YAPILIYOR: {
    maliyet: "yok",
    hazirla(job, artifact) {
      delete job.research;
      delete job.narrative;
      downstreamRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["research"]);
    }
  },

  ANLATI_HAZIRLANIYOR: {
    maliyet: "yok",
    hazirla(job, artifact) {
      delete job.narrative;
      downstreamRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["narrative"]);
    }
  },

  SENARYO_YAZILIYOR: {
    maliyet: "yok",
    hazirla(job, artifact) {
      // Senaryo metni silinmez; stale olur, yenisi üretilince üstüne yazılır.
      downstreamRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["senaryo"]);
    }
  },

  GEMINI_KONTROL: {
    maliyet: "yok",
    hazirla(job, artifact) {
      job.gemini_notu = null;
      job.gemini_karar = null;
      gorselRuntimeTemizle(job);
      baslikRuntimeTemizle(job);
      artifact.invalidate(job, ["gemini"]);
    }
  },

  GEMINI_ONAY_BEKLIYOR: {
    maliyet: "yok",
    hazirla(job) {
      job.elleOnay = false;
      // gemini_notu korunur — mevcut rapor yeniden gösterilir
    }
  },

  BASLIK_VE_PAKET: {
    maliyet: "yok",
    hazirla(job, artifact) {
      job.baslik_onerileri = null;
      job.baslik_paketleri = null;
      delete job.secilen_basliklar;
      delete job.baslik;
      artifact.invalidate(job, ["baslik"]);
    }
  },

  ONAY_BEKLIYOR_BASLIK: {
    maliyet: "yok",
    hazirla(job) {
      delete job.secilen_basliklar;
      // baslik_onerileri korunur — mevcut öneriler gösterilir, seçim sıfırlanır
    }
  },

  GORSEL_PROMPT: {
    maliyet: "yok",
    hazirla(job, artifact) {
      // Görsel promptlar tamamen yenileniyor: eski blob'lar silinmez, generation artar.
      job.gorsel_promptlar = [];
      gorselRuntimeTemizle(job);
      artifact.invalidate(job, ["gorselPromptlar"]);
    }
  },

  ONAY_BEKLIYOR_PROMPT: {
    maliyet: "yok",
    hazirla(job) {
      job.elleOnay = false;
      // gorsel_promptlar korunur — mevcut promptlar gösterilir, onay sıfırlanır
    }
  },

  FLOW_URETIM: {
    maliyet: "flow",
    hazirla(job) {
      // Promptlar korunur; yeni generation ile görseller yeniden üretilir.
      // Eski blob'lar IndexedDB'de kalır (kredi harcanmış asset = korunur).
      gorselRuntimeTemizle(job, { flowX2Koru: true });
    }
  },

  ONAY_BEKLIYOR_GORSEL: {
    maliyet: "yok",
    hazirla(job) {
      job.elleOnay = false;
    }
  },

  SESLENDIRME: {
    maliyet: "tts",
    hazirla(job, artifact) {
      sesRuntimeTemizle(job);
      artifact.staleEt(job, "ses");
      artifact.invalidate(job, ["ses"]);
    }
  },

  ONAY_BEKLIYOR_VIDEO: {
    maliyet: "yok",
    hazirla(job) {
      job.elleOnay = false;
      job.final_video = null;
      delete job.render_izni;
    }
  },

  FFMPEG_MONTAJ: {
    maliyet: "yok",
    hazirla(job) {
      job.render_izni = true;
      montajTuruYenile(job);
      delete job.gorsel_degistir_bekleyen;
      delete job.gorsel_degistir_idx;
      delete job.gorsel_degistir_sonra;
      delete job.gorsel_degistir_kuyruk;
      delete job.gorsel_degistir_istek;
    }
  }
};

// YENİ MONTAJ TURU. Revizyonu artırmakla render çalışma zamanını temizlemek AYRILAMAZ:
// ikisi ayrı yazıldığında biri unutuluyor ve sonuç sessiz bir yanlış oluyor.
//
// Somut zarar (yaşandı): CapCut yolunda ↺ sonrası montaj_revizyon artıyor ama capcut_is_id
// ve render_asama duruyordu. Yeni tur "export_bekliyor" görüp projeyi HİÇ kurmadan eski
// revizyonun projesini yokluyordu; o eski proje export edilirse iş TAMAM'a çekiliyordu.
// Yani montaj_revizyon'un sağladığı ad alanı koruması extension tarafında baypas ediliyordu.
//
// Motor da burada düşüyor: motor seçimi ancak yeni turda yeniden yapılabilsin (süren iş
// motor değiştirmemeli, ama ↺ diyen operatör ayarı değiştirdiyse onu görmeli).
export function renderRuntimeTemizle(job) {
  delete job.render_motoru;
  delete job.render_asama;
  delete job.capcut_is_id;
  delete job.capcut_proje;
  job.final_video = null;
  // invalid != deleted: eski mp4 duruyor ama artık ÖNCEKİ turun çıktısı. İşaretlenmezse
  // dashboard yeni tur bitene kadar eski damgayı (ör. motor: capcut) güncel sanır —
  // motor değiştirerek ↺ diyen operatör için doğrudan yanlış bilgi.
  if (job.artifacts?.mp4) job.artifacts.mp4.stale = true;
}

// montaj_revizyon'u artırmanın TEK yolu. Doğrudan artırma yapılırsa temizlik unutulur.
export function montajTuruYenile(job) {
  job.montaj_revizyon = Number(job.montaj_revizyon || 0) + 1;
  renderRuntimeTemizle(job);
}

function baslikRuntimeTemizle(job) {
  job.baslik_onerileri = null;
  job.baslik_paketleri = null;
  delete job.secilen_basliklar;
  delete job.baslik;
}

export function gorselRuntimeTemizle(job, secenekler = {}) {
  const flowX2 = job.flow_x2;
  const flowPromptCarpan = job.flow_prompt_carpan;
  job.flow_index = 0;
  delete job.flow_bekleyen;
  delete job.flow_x2;
  job.video_urller = [];
  if (job.artifacts && job.artifacts.images) job.artifacts.images = {};
  job.image_generation = (Number(job.image_generation) || 0) + 1;
  job.gorsel_haric = [];
  job.gorsel_revizyonlar = {};
  montajTuruYenile(job);
  if (secenekler.flowX2Koru && flowX2) {
    job.flow_x2 = true;
    job.flow_prompt_carpan = flowPromptCarpan || 2;
  }
}

export function sesRuntimeTemizle(job) {
  delete job.ses_task_id;
  delete job.ses_url;
  delete job.altyazi_srt;
  delete job.altyazi_url;
  delete job.ses_bekleme_sonu;
  delete job.altyazi_bekleme_sonu;
  delete job.altyazi_kurtarma_sonu;
  delete job.ses_zaman_asimi;
  // Altyazı istek izleri de düşmeli: yeni task açılıyor ve bu bayrak eski task'tan
  // devralınırsa "zaten istendi" sayılıp yeni task için ilk export POST'u atlanıyordu.
  // Altyazı ancak periyodik yeniden tetiklemeyle geliyordu — boşuna dakikalar.
  delete job.altyazi_istendi;
  delete job.altyazi_son_istek;
  delete job.anlatim;
  montajTuruYenile(job);
}

function downstreamRuntimeTemizle(job) {
  // İki temizleyici de turu artırıyor; tur SAYISI değil yeniliği önemli olduğu için
  // başlangıç değerinden tek artışa sabitleniyor.
  const montajRevizyon = Number(job.montaj_revizyon || 0);
  gorselRuntimeTemizle(job);
  sesRuntimeTemizle(job);
  job.montaj_revizyon = montajRevizyon;
  montajTuruYenile(job);
}

function runtimeTemizle(job) {
  if (job.external_ai) { delete job.external_ai_wait; job.external_ai_revision = (job.external_ai_revision || 0) + 1; job.claude_senaryo_hash = null; }
  job.deneme = 0;
  job.buyukDeneme = 0;
  job.hata = null;
  job.hata_durum = null;
  job.onayIstendi = false;
  job.oturumBildirildi = false;
  delete job.sonrakiKontrol;
  delete job.elleOnay;
  delete job.render_izni;
  delete job.gorsel_degistir_idx;
  delete job.gorsel_degistir_sonra;
  delete job.gorsel_degistir_bekleyen;
  delete job.gorsel_degistir_kuyruk;
  delete job.gorsel_degistir_istek;
  delete job.ek_gorsel_adet;
}

// Belirtilen hedef duruma güvenli geri dönüş.
// artifact: lib/artifact.js modülü (dependency injection → test edilebilir).
// Dönüş: politika.maliyet ("yok" | "flow" | "tts") — UI uyarı kararı için.
export function adimaDon(job, hedef, artifact) {
  const politika = REWIND_POLITIKASI[hedef];
  if (!politika) throw new Error(`adimaDon: bilinmeyen hedef: ${hedef}`);
  if (job.op) throw new Error("yarıda kalmış ücretli işlem var; ↻ ile önce netleştir");
  runtimeTemizle(job);
  politika.hazirla(job, artifact);
  job.durum = hedef;
  return politika.maliyet;
}

// Operatör düğmelerinin hangi durumda anlamlı olduğu. Ekran düğmeyi bunlarla gösterir/kapatır,
// background aynı kuralla isteği reddeder — yanlış zamanda basılan düğme akışı atlatmasın.

// Görseller BİTTİKTEN sonra gelen hata durumları. Flow üretimi sırasındaki hata bilerek yok:
// ek sahne flow_bekleyen'i sıfırlıyor ve belirsiz (kredisi harcanmış olabilecek) promptun
// koruması atlanırdı — o iş "Yeniden dene"/"Flow görselini bağla" ile çözülür.
const GORSEL_SONRASI_HATALAR = ["ONAY_BEKLIYOR_GORSEL", "SESLENDIRME", "ACIKLAMA_YAZILIYOR", "ONAY_BEKLIYOR_VIDEO", "FFMPEG_MONTAJ"];

// "10 sahne ekle": iş FLOW_URETIM'e geçer. Başlık ya da prompt onayı beklenirken basılırsa o
// kapıları atlayıp onaysız Flow kredisi harcıyordu; yalnız görseller üretildikten sonra açık.
export function ekSahneEklenebilir(job) {
  if (!job || !(job.gorsel_promptlar || []).length) return false;
  if (["ONAY_BEKLIYOR_GORSEL", "ONAY_BEKLIYOR_VIDEO", "TAMAM"].includes(job.durum)) return true;
  return job.durum === "HATA" && !job.flow_belirsiz && GORSEL_SONRASI_HATALAR.includes(job.hata_durum);
}

// "Altyazı seç + render al": montaj onayına döner. Ses/altyazı yokken basılırsa iş başlık ya da
// konu aşamasından doğrudan montaj onayına atlıyordu.
// Eski turdan kalan altyazı yetmez: senaryoya geri dönülmüş işte altyazı durabilir, o yüzden
// durum da ses sonrasında olmalı.
export function altyaziyaDonulebilir(job) {
  if (!job || !String(job.altyazi_srt || "").trim()) return false;
  if (["ONAY_BEKLIYOR_VIDEO", "TAMAM", "FFMPEG_MONTAJ"].includes(job.durum)) return true;
  return job.durum === "HATA" && ["SESLENDIRME", "ACIKLAMA_YAZILIYOR", "ONAY_BEKLIYOR_VIDEO", "FFMPEG_MONTAJ"].includes(job.hata_durum);
}
