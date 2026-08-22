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
      job.final_video = null;
      job.montaj_revizyon = Number(job.montaj_revizyon || 0) + 1;
      delete job.gorsel_degistir_bekleyen;
      delete job.gorsel_degistir_idx;
      delete job.gorsel_degistir_sonra;
    }
  }
};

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
  job.montaj_revizyon = Number(job.montaj_revizyon || 0) + 1;
  job.final_video = null;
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
  job.montaj_revizyon = Number(job.montaj_revizyon || 0) + 1;
  job.final_video = null;
}

function downstreamRuntimeTemizle(job) {
  const montajRevizyon = Number(job.montaj_revizyon || 0);
  gorselRuntimeTemizle(job);
  sesRuntimeTemizle(job);
  job.montaj_revizyon = montajRevizyon + 1;
  job.final_video = null;
}

function runtimeTemizle(job) {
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
