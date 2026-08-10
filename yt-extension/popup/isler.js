// İş içeriği tam sayfası — senaryo, Gemini raporu, görsel promptları, yayın paketi.
// Hepsi textarea'da düzenlenebilir. Kaydet basınca chrome.storage.local'daki job güncellenir.

const DURUM_ROZET = {
  SIRADA: ["Sırada", "gri"], KONU_BULMA: ["Konu", "mavi"], ONAY_BEKLIYOR_KONU: ["Konu seç", "sari"],
  SENARYO_YAZILIYOR: ["Senaryo", "mavi"], GEMINI_KONTROL: ["Kontrol", "mavi"],
  GEMINI_ONAY_BEKLIYOR: ["Rapor onayı", "sari"], SENARYO_DUZELTILIYOR: ["Düzeltiliyor", "mavi"],
  BASLIK_VE_PAKET: ["Başlık", "mavi"], ONAY_BEKLIYOR_BASLIK: ["Başlık seç", "sari"],
  BASLIK_PAKETI: ["Yayın paketi", "mavi"], GORSEL_PROMPT: ["Prompt", "mavi"],
  ONAY_BEKLIYOR_PROMPT: ["Onay", "sari"], FLOW_URETIM: ["Üretim", "mavi"], ONAY_BEKLIYOR_GORSEL: ["Görsel onayı", "sari"],
  SESLENDIRME: ["Ses", "mavi"], ONAY_BEKLIYOR_VIDEO: ["Onay", "sari"],
  FFMPEG_MONTAJ: ["Montaj (ffmpeg)", "mavi"],
  GORSEL_DEGISTIRME: ["Görsel yenileniyor", "mavi"],
  EK_GORSEL_YAZILIYOR: ["Sahne ekleniyor", "mavi"],
  TAMAM: ["Tamam", "yesil"], HATA: ["Hata", "kirmizi"], IPTAL: ["İptal", "gri"]
};

const params = new URLSearchParams(location.search);
const JOB_ID = params.get("id");

document.getElementById("kapat").addEventListener("click", (e) => { e.preventDefault(); window.close(); });

async function jobBul(id) {
  const { jobs = [] } = await chrome.storage.local.get("jobs");
  return jobs.find((x) => x.id === id) || null;
}

// Storage'a DOĞRUDAN yazma yok. Burada tüm `jobs` dizisini geri yazmak, arka planın bu ekran
// açıkken kaydettiği alanları (flow_index, ses_task_id, durum...) sessizce ezerdi. Bunun yerine
// yalnızca değişen alanlar background'a gönderilir; o da state.kaydet() birleştirmesini kullanır.
async function jobGuncelle(id, degisiklikler) {
  const c = await chrome.runtime.sendMessage({ tip: "jobPatch", id, degisiklikler });
  if (!c || !c.ok) throw new Error((c && c.hata) || "kaydedilemedi");
  return true;
}

const el = (tag, attrs, ...kids) => {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) { if (k === "class") n.className = attrs[k]; else if (k.startsWith("on")) n.addEventListener(k.slice(2), attrs[k]); else n.setAttribute(k, attrs[k]); }
  for (const kid of kids) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
};

const durumGoster = (dEl) => { dEl.classList.add("gor"); setTimeout(() => dEl.classList.remove("gor"), 1600); };

// Alan adı → artifact adı eşlemesi (stale badge için).
const ALAN_ARTIFACT = { gemini_notu: "gemini", gorsel_promptlar: "gorselPromptlar", baslik_paketleri: "baslik" };

// Basit içerik kartı: etiket + (opsiyonel) meta + textarea + Kaydet.
function metinKart(baslik, aciklama, alan, minH = 120) {
  const j = window.__job;
  const deger = j[alan];
  const kart = el("div", { class: "kart" });
  const h = el("h2", null, baslik);
  // Stale badge: bu artifact downstream'i etkileyecek biçimde bayatsa göster.
  const artAdi = ALAN_ARTIFACT[alan];
  const stale = artAdi && j.artifacts && j.artifacts[artAdi] && j.artifacts[artAdi].stale;
  if (stale) h.appendChild(el("span", { class: "stale-badge" }, "BAYAT"));
  kart.appendChild(h);
  if (aciklama) kart.appendChild(el("p", { class: "meta" }, aciklama));
  if (!deger) { kart.appendChild(el("p", { class: "yok" }, "— henüz üretilmedi —")); return kart; }
  const ta = el("textarea");
  ta.value = String(deger); ta.style.minHeight = minH + "px";
  kart.appendChild(ta);
  const satir = el("div", { class: "satir" });
  const kaydet = el("button", { class: "birincil" }, "Kaydet");
  const durum = el("span", { class: "durum" }, "kaydedildi ✓");
  kaydet.addEventListener("click", async () => {
    try {
      await jobGuncelle(JOB_ID, { [alan]: ta.value });
      window.__job[alan] = ta.value;
      durum.textContent = "kaydedildi ✓";
      durumGoster(durum);
    } catch (e) {
      durum.textContent = "kaydedilemedi: " + ((e && e.message) || e);
      durumGoster(durum);
    }
  });
  const kopya = el("button", { class: "sade" }, "Kopyala");
  kopya.addEventListener("click", () => { navigator.clipboard.writeText(ta.value).then(() => { const eski = kopya.textContent; kopya.textContent = "kopyalandı"; setTimeout(() => kopya.textContent = eski, 900); }).catch(() => {}); });
  satir.append(kaydet, kopya, durum);
  kart.appendChild(satir);
  return kart;
}

// Panoya kopyala + butonda kısa geri bildirim.
function kopyalayici(btn, deger) {
  btn.addEventListener("click", () => {
    navigator.clipboard.writeText(typeof deger === "function" ? deger() : deger)
      .then(() => { const eski = btn.textContent; btn.textContent = "kopyalandı ✓"; setTimeout(() => { btn.textContent = eski; }, 900); })
      .catch(() => { btn.textContent = "kopyalanamadı"; });
  });
}

// Yayın paketi: pipeline'ın nihai çıktısı — YouTube'a yüklerken buradan kopyalanır.
// A/B/C başlıkların her biri için açıklama ve kapak yazısı; hepsi düzenlenebilir.
function paketKart() {
  const j = window.__job;
  const paketler = Array.isArray(j.baslik_paketleri) ? j.baslik_paketleri : [];
  const kart = el("div", { class: "kart" });
  kart.appendChild(el("h2", null, "Yayın paketi (A / B / C)"));
  kart.appendChild(el("p", { class: "meta" }, paketler.length
    ? paketler.length + " paket · YouTube'a yüklerken kullanılacak nihai çıktı"
    : "Başlıklar seçildikten sonra üretilir"));
  if (!paketler.length) { kart.appendChild(el("p", { class: "yok" }, "— henüz üretilmedi —")); return kart; }

  // Düzenlemeler yerel kopyada birikir; Kaydet tüm diziyi tek jobPatch ile gönderir.
  const yerel = paketler.map((p) => ({
    baslik: String((p && p.baslik) || ""),
    aciklama: String((p && p.aciklama) || ""),
    kapakYazisi: String((p && p.kapakYazisi) || "")
  }));

  const alan = (kutu, etiket, ix, anahtar, minH) => {
    const sar = el("div", { class: "alan" });
    sar.appendChild(el("label", null, etiket));
    const ta = el("textarea");
    ta.value = yerel[ix][anahtar];
    if (minH) ta.style.minHeight = minH + "px";
    ta.addEventListener("input", () => { yerel[ix][anahtar] = ta.value; });
    sar.appendChild(ta);
    const satir = el("div", { class: "satir" });
    const kopya = el("button", { class: "sade" }, "Kopyala");
    kopyalayici(kopya, () => ta.value);
    satir.appendChild(kopya);
    sar.appendChild(satir);
    kutu.appendChild(sar);
  };

  yerel.forEach((p, ix) => {
    const harf = ["A", "B", "C"][ix] || String(ix + 1);
    const kutu = el("div", { class: "paket" });
    const ust = el("div", { class: "paket-ust" });
    ust.appendChild(el("span", { class: "paket-harf" }, harf));
    ust.appendChild(el("span", { class: "paket-ad" }, "seçenek " + harf));
    const tumu = el("button", { class: "sade" }, "Başlık + açıklama kopyala");
    kopyalayici(tumu, () => `${yerel[ix].baslik}\n\n${yerel[ix].aciklama}`);
    ust.appendChild(tumu);
    kutu.appendChild(ust);
    alan(kutu, "Başlık", ix, "baslik", 38);
    alan(kutu, "Açıklama (YouTube)", ix, "aciklama", 120);
    alan(kutu, "Kapak yazısı (thumbnail)", ix, "kapakYazisi", 38);
    kart.appendChild(kutu);
  });

  const satir = el("div", { class: "satir" });
  const kaydet = el("button", { class: "birincil" }, "Paketleri kaydet");
  const durum = el("span", { class: "durum" }, "kaydedildi ✓");
  kaydet.addEventListener("click", async () => {
    try {
      const temiz = yerel.map((p) => ({ baslik: p.baslik.trim(), aciklama: p.aciklama.trim(), kapakYazisi: p.kapakYazisi.trim() }));
      await jobGuncelle(JOB_ID, { baslik_paketleri: temiz });
      window.__job.baslik_paketleri = temiz;
      durum.textContent = "kaydedildi ✓";
      durumGoster(durum);
    } catch (e) {
      durum.textContent = "kaydedilemedi: " + ((e && e.message) || e);
      durumGoster(durum);
    }
  });
  satir.append(kaydet, durum);
  kart.appendChild(satir);
  return kart;
}

// Görsel promptları kartı: her prompt ayrı satır (textarea) — tek tek düzenlenebilir + eklenebilir/silinebilir.
function gorselPromptKart() {
  const j = window.__job;
  const liste = Array.isArray(j.gorsel_promptlar) ? j.gorsel_promptlar.slice() : [];
  // Üretim başladıysa sahne SAYISI kilitlenir: görseller IndexedDB'de jobId+indeks ile duruyor,
  // listeden eleman silmek/eklemek indeksleri kaydırıp üretilmiş kareleri yanlış sahnelere
  // bağlardı. Metin düzeltmesi serbest kalır. (background jobPatch aynı kuralı uyguluyor.)
  const uretilen = Number(j.flow_index || 0);
  const sayiKilitli = uretilen > 0;
  const kart = el("div", { class: "kart" });
  kart.appendChild(el("h2", null, "Görsel promptları"));
  kart.appendChild(el("p", { class: "meta" }, liste.length + " prompt"
    + (sayiKilitli
      ? ` · ${uretilen} kare üretildi → sahne sayısı kilitli, metinler düzeltilebilir`
      : " · Claude ürettikten sonra Flow'a bu promptlar gider")));
  if (!liste.length) { kart.appendChild(el("p", { class: "yok" }, "— henüz üretilmedi —")); return kart; }

  const ul = el("ul", { class: "promptlar" });
  const kur = () => {
    ul.innerHTML = "";
    liste.forEach((p, ix) => {
      const li = el("li");
      const n = el("span", { class: "n" }, String(ix + 1) + ".");
      const ta = el("textarea");
      ta.value = String(p); ta.rows = 2;
      ta.addEventListener("input", () => { liste[ix] = ta.value; });
      li.append(n, ta);
      if (!sayiKilitli) {
        const sil = el("button", { class: "sade", title: "Bu promptu sil" }, "×");
        sil.addEventListener("click", () => { liste.splice(ix, 1); kur(); });
        li.appendChild(sil);
      }
      ul.appendChild(li);
    });
  };
  kur();
  kart.appendChild(ul);

  const satir = el("div", { class: "satir" });
  if (!sayiKilitli) {
    const ekle = el("button", { class: "sade" }, "+ Yeni prompt");
    ekle.addEventListener("click", () => { liste.push(""); kur(); });
    satir.appendChild(ekle);
  }
  const kaydet = el("button", { class: "birincil" }, "Kaydet");
  const durum = el("span", { class: "durum" }, "kaydedildi ✓");
  kaydet.addEventListener("click", async () => {
    const temiz = liste.map((x) => String(x || "").trim()).filter(Boolean);
    try {
      await jobGuncelle(JOB_ID, { gorsel_promptlar: temiz });
      window.__job.gorsel_promptlar = temiz;
      durum.textContent = "kaydedildi ✓";
      durumGoster(durum);
    } catch (e) {
      durum.textContent = "kaydedilemedi: " + ((e && e.message) || e);
      durumGoster(durum);
    }
  });
  const kopya = el("button", { class: "sade" }, "Tümünü kopyala");
  kopya.addEventListener("click", () => {
    const metin = liste.map((p, i) => (i + 1) + ". " + p).join("\n");
    navigator.clipboard.writeText(metin).then(() => { const eski = kopya.textContent; kopya.textContent = "kopyalandı"; setTimeout(() => kopya.textContent = eski, 900); }).catch(() => {});
  });
  satir.append(kaydet, kopya, durum);
  kart.appendChild(satir);
  return kart;
}

async function render() {
  const j = await jobBul(JOB_ID);
  if (!j) {
    document.getElementById("baslik").textContent = "İş bulunamadı";
    document.getElementById("altBilgi").textContent = "id: " + (JOB_ID || "(yok)");
    return;
  }
  window.__job = j;
  document.getElementById("baslik").textContent = j.baslik || j.konu || "(başlıksız)";
  const [etiket, renk] = DURUM_ROZET[j.durum] || [j.durum, "gri"];
  const alt = document.getElementById("altBilgi");
  alt.innerHTML = "";
  const rozet = el("span", { class: "rozet " + renk }, etiket);
  alt.appendChild(rozet);
  alt.appendChild(document.createTextNode(" · id: " + j.id.slice(-8) + " · oluşturuldu: " + new Date(j.olusturuldu).toLocaleString("tr-TR")));
  if (j.konu) { alt.appendChild(el("br")); alt.appendChild(document.createTextNode("Konu: " + j.konu)); }

  const g = document.getElementById("govde");
  g.innerHTML = "";
  g.appendChild(paketKart());
  g.appendChild(metinKart("Senaryo", (j.senaryo || "").trim().split(/\s+/).filter(Boolean).length + " kelime · TTS'e giden metin", "senaryo", 260));
  g.appendChild(metinKart("Başlık", "Seçilen A başlığı — montaj/arşiv adı olarak kullanılır", "baslik", 60));
  // Not: aciklama / post / kapak_prompt kartları kaldırıldı. Bu alanları hiçbir adım üretmiyordu
  // ve jobPatch izin listesinde de yoklar — kaydet her koşulda reddediliyordu. Gerçek karşılıkları
  // yayın paketi kartında (baslik_paketleri).
  g.appendChild(metinKart("Gemini kalite raporu", "Görsel adımına 'editör notu' olarak eklenir", "gemini_notu", 180));
  g.appendChild(gorselPromptKart());
}

render();
