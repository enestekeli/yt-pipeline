// İş içeriği tam sayfası — senaryo, Gemini raporu, görsel promptları, yayın paketi.
// Hepsi textarea'da düzenlenebilir. Kaydet basınca chrome.storage.local'daki job güncellenir.

const DURUM_ROZET = {
  SIRADA: ["Sırada", "gri"], KONU_BULMA: ["Konu", "mavi"], ONAY_BEKLIYOR_KONU: ["Konu seç", "sari"],
  SENARYO_YAZILIYOR: ["Senaryo", "mavi"], GEMINI_KONTROL: ["Kontrol", "mavi"],
  BASLIK_VE_PAKET: ["Başlık", "mavi"], GORSEL_PROMPT: ["Prompt", "mavi"],
  ONAY_BEKLIYOR_PROMPT: ["Onay", "sari"], FLOW_URETIM: ["Üretim", "mavi"], ONAY_BEKLIYOR_GORSEL: ["Görsel onayı", "sari"],
  SESLENDIRME: ["Ses", "mavi"], ONAY_BEKLIYOR_VIDEO: ["Onay", "sari"],
  FFMPEG_MONTAJ: ["Montaj (ffmpeg)", "mavi"], CAPCUT_MONTAJ: ["Montaj", "mavi"],
  CAPCUT_EXPORT: ["Dışa aktarma", "mavi"], TAMAM: ["Tamam", "yesil"], HATA: ["Hata", "kirmizi"], IPTAL: ["İptal", "gri"]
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

// Basit içerik kartı: etiket + (opsiyonel) meta + textarea + Kaydet.
function metinKart(baslik, aciklama, alan, minH = 120) {
  const j = window.__job;
  const deger = j[alan];
  const kart = el("div", { class: "kart" });
  const h = el("h2", null, baslik);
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
  g.appendChild(metinKart("Senaryo", (j.senaryo || "").trim().split(/\s+/).filter(Boolean).length + " kelime · TTS'e giden metin", "senaryo", 260));
  g.appendChild(metinKart("Başlık", "Metinden sonra üretilir", "baslik", 60));
  g.appendChild(metinKart("Açıklama (video)", "YouTube açıklama metni", "aciklama", 140));
  g.appendChild(metinKart("Topluluk gönderisi", "Kanal topluluk sekmesi için", "post", 100));
  g.appendChild(metinKart("Kapak görseli promptu", "Thumbnail için görsel üretim promptu", "kapak_prompt", 100));
  g.appendChild(metinKart("Gemini kalite raporu", "Görsel adımına 'editör notu' olarak eklenir", "gemini_notu", 180));
  g.appendChild(gorselPromptKart());
}

render();
