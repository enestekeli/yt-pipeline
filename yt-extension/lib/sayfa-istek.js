// Uzun süren sayfa isteklerini (Claude / Gemini cevabı) KISA çağrılarla yürütür.
//
// Neden: Chrome, uzantının arka plan işçisini TEK bir çağrı 5 dakikadan uzun sürerse
// kapatıyor. Cevap eskiden tek bir executeScript içinde bekleniyordu; 201 karelik görsel
// prompt listesi gibi uzun cevaplarda çağrı 5 dakikayı geçiyor, işçi ölüyor, sonraki
// zamanlayıcı adımı BAŞTAN çalıştırıyor ve sağlayıcıya aynı istek ikinci kez gidiyordu
// (akış kaydında hatasız iki "201 kare istenecek" satırı — ölçüldü 2026-10-02).
//
// Şimdi istek sayfada başlatılır ve sayfa belleğinde (window.__ytpIstekler) bir anahtarla
// kaydedilir; işçi 2 saniyede bir kısa bir çağrıyla durumunu sorar. Hiçbir çağrı 5 dakikaya
// yaklaşmaz. İşçi yine de ölürse (tarayıcı kapanması vb.) yeniden başlayan adım AYNI
// anahtarı üretir ve sayfadaki süren isteğe yeniden bağlanır: ikinci istek gitmez.
//
// Anahtar isteğin girdilerinden türer (mesaj, sohbet, model...). Biten bir sonuç okununca
// sayfadan silinir; bu yüzden bilerek tekrarlanan istek (kısa çıkan senaryoyu yeniden
// istemek gibi) önbellekten değil sağlayıcıdan cevap alır.

// İki bağımsız 32 bit özet + uzunluk: aynı anahtara düşen iki farklı istek pratikte imkânsız.
export function istekAnahtari(parcalar) {
  const s = JSON.stringify(parcalar);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return "ytp_" + (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}

// SAYFA BAĞLAMINDA çalışır (kaynak olarak enjekte edilir, modül kapsamına erişemez).
// Kaydı okur; bittiyse sonucu verip kaydı siler.
export function sayfadaIstekDurumu(anahtar) {
  const kayitlar = window.__ytpIstekler || {};
  const k = kayitlar[anahtar];
  if (!k) return { durum: "yok" };
  if (k.durum !== "bitti") return { durum: "suruyor", gecenMs: Date.now() - k.basladi };
  delete kayitlar[anahtar];
  return { durum: "bitti", sonuc: k.sonuc };
}

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// func: sayfa işlevi; SON argümanı kayıt anahtarıdır. Anahtar verildiğinde işlev isteği
// kaydedip hemen { basladi: true } döner (kayıt zaten varsa yeni istek atmaz). Anahtarsız
// (eski) dönüş biçimi de kabul edilir: işlev doğrudan sonuç dönerse o kullanılır.
export async function uzunSayfaIstegi({ tabId, world = "MAIN", func, args = [], anahtar, aralikMs = 2000 }) {
  const [bas] = await chrome.scripting.executeScript({ target: { tabId }, world, func, args: [...args, anahtar] });
  const ilk = bas && bas.result;
  if (!ilk) return null;
  if (!ilk.basladi) return ilk;
  for (;;) {
    await bekle(aralikMs);
    const [p] = await chrome.scripting.executeScript({ target: { tabId }, world, func: sayfadaIstekDurumu, args: [anahtar] });
    const d = p && p.result;
    if (!d || d.durum === "yok") {
      return { ok: false, hata: "istek sayfada kayboldu — sekme yenilendi ya da kapandı, adım yeniden denenecek" };
    }
    if (d.durum === "bitti") return d.sonuc;
  }
}
