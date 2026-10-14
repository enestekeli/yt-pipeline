// Operatör çağrısı: onay kapısı açıldığında ya da iş durduğunda haber ver.
//
// Pipeline kasıtlı olarak insan onaylı: altı ayrı kapıda durup operatör bekliyor. Ama kapının
// açıldığını görmenin tek yolu dashboard'a bakmaktı — sekme arkada kaldığında iş saatlerce
// bekliyor, operatör de "çalışıyor" sanıyordu. Onay kapılı bir hatta bildirim, süs değil
// akışın parçasıdır.
//
// İki katman: kalıcı rozet (uzantı ikonunda kaç iş beklediği) + tek seferlik masaüstü bildirimi.

const IKON = "ikonlar/ikon128.png";

// Aynı iş+durum için tek bildirim: tik dakikada bir çalıştığı ve durum değişmediği sürece
// operatörü aynı şeyle defalarca rahatsız etmemeli.
const BILDIRIM_ANAHTARI = "bildirilenler";

const KAPI_METNI = {
  ONAY_BEKLIYOR_KONU: ["Konu seçimi bekliyor", "15 fikir hazır — birini seç, senaryo başlasın."],
  GEMINI_ONAY_BEKLIYOR: ["Kalite raporu hazır", "Claude senaryoyu inceledi; devam mı, düzeltme mi?"],
  ONAY_BEKLIYOR_BASLIK: ["Başlık seçimi bekliyor", "A/B testi için 3 başlık seç."],
  ONAY_BEKLIYOR_PROMPT: ["Görsel promptları onay bekliyor", "Onaydan sonra Flow kredi harcamaya başlar."],
  ONAY_BEKLIYOR_GORSEL: ["Görseller hazır", "Storyboard'u gözden geçir, sonra seslendirmeye geç."],
  ONAY_BEKLIYOR_VIDEO: ["Montaj onayı bekliyor", "Son kontrol; onaydan sonra render alınır."]
};

async function bildirilenler() {
  return (await chrome.storage.local.get(BILDIRIM_ANAHTARI))[BILDIRIM_ANAHTARI] || {};
}

// Rozet: kaç iş operatör bekliyor. Sıfırsa temizlenir.
export async function rozetGuncelle(joblar) {
  try {
    const bekleyen = (joblar || []).filter((j) => KAPI_METNI[j.durum] || j.durum === "HATA");
    const sayi = bekleyen.length;
    const hataVar = bekleyen.some((j) => j.durum === "HATA");
    await chrome.action.setBadgeText({ text: sayi ? String(sayi) : "" });
    if (sayi) {
      await chrome.action.setBadgeBackgroundColor({ color: hataVar ? "#e5484d" : "#f0c36d" });
      await chrome.action.setTitle({ title: `YT Pipeline — ${sayi} iş ${hataVar ? "müdahale" : "onay"} bekliyor` });
    } else {
      await chrome.action.setTitle({ title: "YT Pipeline kontrol masasini ac" });
    }
  } catch (e) { /* rozet kozmetik: başarısızlığı akışı durdurmamalı */ }
}

// İş bir kapıya YENİ geldiyse bir kez bildir. Durum değişmediği sürece tekrar etmez;
// iş kapıdan çıkınca iz temizlenir ki bir dahaki gelişinde yeniden bildirilebilsin.
export async function kapiBildir(job) {
  if (!job || !job.id) return;
  const metin = KAPI_METNI[job.durum] || (job.durum === "HATA"
    ? ["Akış durdu — müdahale gerekiyor", String(job.hata || "").slice(0, 180) || "Ayrıntı için akış kaydına bak."]
    : null);
  try {
    const izler = await bildirilenler();
    if (!metin) {
      if (izler[job.id]) { delete izler[job.id]; await chrome.storage.local.set({ [BILDIRIM_ANAHTARI]: izler }); }
      return;
    }
    if (izler[job.id] === job.durum) return; // bu kapı için zaten bildirildi
    izler[job.id] = job.durum;
    await chrome.storage.local.set({ [BILDIRIM_ANAHTARI]: izler });
    const baslik = job.baslik || job.konu || "Yeni yayın";
    await chrome.notifications.create(`ytp_${job.id}_${job.durum}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL(IKON),
      title: metin[0],
      message: `${baslik}\n${metin[1]}`,
      priority: job.durum === "HATA" ? 2 : 1
    });
  } catch (e) { /* bildirim izni reddedilmiş olabilir; akış etkilenmez */ }
}

// Silinen işlerin izlerini temizle — sonsuza dek birikmesin.
export async function izleriBudama(mevcutIdler) {
  try {
    const izler = await bildirilenler();
    const gecerli = new Set(mevcutIdler || []);
    let degisti = false;
    for (const id of Object.keys(izler)) if (!gecerli.has(id)) { delete izler[id]; degisti = true; }
    if (degisti) await chrome.storage.local.set({ [BILDIRIM_ANAHTARI]: izler });
  } catch (e) { /* yoksay */ }
}
