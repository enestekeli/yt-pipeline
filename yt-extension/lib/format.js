// Kanal formatı (uzun-form anlatı videosu). Ayarlardan geçersiz kılınabilir.
//
// claude.js içinde yaşıyordu; Faz 1'de aynı adımları Gemini de yapabildiği için ortak
// yere taşındı. İki adapter'ın ayrı varsayılan tutması, format değişince birinin
// eskide kalması demekti.
//
// BURASI KANAL DİLİNİN TEK VARSAYILANI. Ekranlar bu nesneyi import eder, kendi
// kopyasını yazmaz: "Almanca" üç ayrı yerde sabitken kanal İngilizceye geçtiğinde
// ayar kutusu boş bırakılan her yol sessizce eski dile düşüyordu.

import * as state from "./state.js";

export const VARSAYILAN = {
  dil: "İngilizce",
  kelimeMin: 3400,
  // Referans kanalların 13 metni 3466-4270 kelime, ortanca 3927. 4000 üst sınır üçünü
  // kırpıyordu; 4300 ölçülen aralığın tamamını kapsıyor.
  kelimeMax: 4300,
  gorselAdet: 45, // YEDEK: kelimeBasinaKare kapalıysa ya da metin yoksa kullanılır
  // Görsel sayısı metnin UZUNLUĞUNDAN türer, sabit sayıdan değil. 0 yazılırsa devre dışı
  // kalır ve gorselAdet kullanılır. Kanal kimliğinden bağımsız üretim mekaniğidir.
  kelimeBasinaKare: 45,
  // Flow çarpanı: her prompt kaç kez üretilsin. 2 = iki varyant üret, operatör birini eler.
  // Test işlerinde bu ayara bakılmaz; çarpan her zaman 1'dir.
  flowCarpan: 2,
  // GenAIPro konuşma hızı (0.7–1.2). Ölçüm 2026-10-15: 1.0'da ~147 kelime/dk, referans kanallar ~185.
  // Kanal bazlı: ayarlar.json → format.sesHizi.
  sesHizi: 1.15,
  // Bitiş ekranı çıkışı (sn): videonun son bölümü bulanık/karartılmış kareye geçer, yazı yok,
  // son paragraf (kapanış CTA'sı) bu süreye oturur. 0 = kapalı. Yalnız CapCut draft'ında.
  cikisSure: 20,
  // Kanal-spesifik açıklama sonu metni. Varsayılan boş kalır ki yeni kurulumda eski bir
  // kanalın disclaimer metni başka kanala sızmasın.
  sorumlulukReddi: "",
  // Kanal kimliği repo varsayılanı değildir. Yeni kurulum temiz başlar; operatör bu alanları
  // arayüzden ya da yerel ayar importundan doldurur. Böylece Git'ten kurulan başka PC'ye eski
  // kanalın adı, nişi, görsel dili veya kapak formülü sızmaz.
  persona: "",
  // personaAktif: false → senaryo promptuna persona talimatı enjekte edilmez (anonim anlatıcı).
  personaAktif: false,
  kanalStil: "",
  // Senaryo register'ı kanal ayarıdır: hasta, doktor, protokol, mahkeme, finansal panik
  // gibi alana özgü anlatım kalıpları repo varsayılanına gömülmemeli.
  senaryoRegister: "",
  gorselStil: "",
  // Sahne harf sistemi (A/B/C...) kanal ayarıdır. Kapalıyken sahneTipleri metni saklanır
  // ama görsel promptuna enjekte edilmez; yeni kurulum temiz başlar.
  sahneTipleriAktif: false,
  sahneTipleri: "",
  kapakFormulu: "",
  // Ekran metni: o an seslendirilen kısa ifadenin GÖRSELİN İÇİNDE yazılı durması
  // (tahta, pano, alt bant vb.). Kapalıyken görsel prompta hiçbir şey eklenmez —
  // yazının nasıl göründüğü kanal kimliğidir, konum rotasyonu ve uzunluk mekaniktir.
  ekranMetniAktif: false,
  ekranMetni: "",
  // Görsel zoom: her karede başlangıç → bitiş ölçeği (1.0 = %100).
  // 0 veya boş bırakılırsa server dinamik formula kullanır (süreye orantılı, maks 1.4).
  zoomSon: 1.1
};

export async function formatOku(ctx = null) {
  const a = ctx && ctx.ayarlar ? ctx.ayarlar : await state.ayarlar();
  return Object.assign({}, VARSAYILAN, (ctx && ctx.format) || (a.format || {}));
}

// Metnin kelime sayısından kare sayısı. Saf fonksiyon; kanal metinlerinden bağımsızdır.
export const KARE_ALT = 12;
export const KARE_UST = 180;
// Kanal profili tavanı yükseltebilir (format.kareUst). Sınırsız değil: görsel adapterleri
// devam turlarıyla bile bu kadar satırı tek işte toplayabilmeli.
export const KARE_UST_AZAMI = 300;

// Etkin tavan: profilde geçerli bir kareUst varsa o (KARE_ALT..KARE_UST_AZAMI), yoksa KARE_UST.
// Neden profilde: kare temposu kanal kimliği. Deep Made Simple ölçümünde ~22 kelimede bir kare
// (2026-09-16); 4000+ kelimelik metin 180'de kesiliyordu. Profilinde alan olmayan kanal değişmez.
export function kareUstSiniri(f) {
  const v = Math.round(Number(f && f.kareUst));
  if (!Number.isFinite(v) || v <= 0) return KARE_UST;
  return Math.min(KARE_UST_AZAMI, Math.max(KARE_ALT, v));
}

export function kareSayisiHesapla(kelimeSayisi, f) {
  const oran = Number(f && f.kelimeBasinaKare);
  const yedek = Math.max(1, Number((f && f.gorselAdet) || VARSAYILAN.gorselAdet));
  const kelime = Number(kelimeSayisi);
  if (!Number.isFinite(oran) || oran <= 0 || !Number.isFinite(kelime) || kelime < 1) return yedek;
  return Math.min(kareUstSiniri(f), Math.max(KARE_ALT, Math.round(kelime / oran)));
}

export function kelimeSay(metin) {
  return String(metin || "").trim().split(/\s+/).filter(Boolean).length;
}
