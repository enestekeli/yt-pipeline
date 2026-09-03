// Kanal varsayılanları TEK KAYNAKTAN okunuyor. Burada kopyasını tutmak, format.js
// değişince ayar ekranının eski değeri göstermesi demekti — ve boş görünen bir alan
// Kaydet'e basıldığında varsayılanı boş string'le eziyordu.
import { VARSAYILAN as FORMAT_VARSAYILAN } from "../lib/format.js";
import * as helper from "../adapters/helper-istemci.js";

// Kanalı kanal yapan serbest metin alanları. Hepsi aynı biçimde yüklenip kaydediliyor;
// tek tek yazmak, yeni bir alan eklenince kaydetme tarafının unutulması demekti.
// Alan adı = ayar anahtarı = <textarea id> — üçü aynı, eşleme tablosu yok.
const KANAL_KIMLIGI_ALANLARI = ["kanalStil", "gorselStil", "sahneTipleri", "kapakFormulu"];

const OGRENCI_KAYIT_DOSYA_ADI = "ogrenci-kayit-sablonu.xlsx";

const DURUM_BILGI = {
  SIRADA:               ["Sırada", "gri"],
  KONU_BULMA:           ["Konu", "mavi"],
  ONAY_BEKLIYOR_KONU:   ["Konu seç", "sari"],
  SENARYO_YAZILIYOR:    ["Senaryo", "mavi"],
  GEMINI_KONTROL:       ["Kontrol", "mavi"],
  BASLIK_VE_PAKET:      ["Başlık", "mavi"],
  ONAY_BEKLIYOR_BASLIK: ["Başlık seç", "sari"],
  GORSEL_PROMPT:        ["Prompt", "mavi"],
  ONAY_BEKLIYOR_PROMPT: ["Onay", "sari"],
  FLOW_URETIM:          ["Üretim", "mavi"],
  ONAY_BEKLIYOR_GORSEL: ["Görsel onayı", "sari"],
  SESLENDIRME:          ["Seslendirme", "mavi"],
  ACIKLAMA_YAZILIYOR:   ["Açıklama", "mavi"],
  ONAY_BEKLIYOR_VIDEO:  ["Onay", "sari"],
  FFMPEG_MONTAJ:        ["Montaj (ffmpeg)", "mavi"],
  TAMAM:                ["Tamam", "yesil"],
  HATA:                 ["Hata", "kirmizi"],
  IPTAL:                ["İptal", "gri"]
};
const BITMIS = ["TAMAM", "HATA", "IPTAL"];
const iki = (n) => String(n).padStart(2, "0");

// Aşama adlarını kısa ve okunur etikete çevir (akış listesi için)
const ASAMA_KISA = {
  SIRADA: "sırada", KONU_BULMA: "konu", ONAY_BEKLIYOR_KONU: "konu seç", SENARYO_YAZILIYOR: "senaryo", GEMINI_KONTROL: "kontrol",
  BASLIK_VE_PAKET: "başlık", ONAY_BEKLIYOR_BASLIK: "başlık seç", GORSEL_PROMPT: "prompt", ONAY_BEKLIYOR_PROMPT: "onay",
  FLOW_URETIM: "görsel", ONAY_BEKLIYOR_GORSEL: "görsel onay", SESLENDIRME: "ses", ACIKLAMA_YAZILIYOR: "açıklama", ONAY_BEKLIYOR_VIDEO: "onay",
  FFMPEG_MONTAJ: "montaj", TAMAM: "tamam", HATA: "hata"
};
const sureYaz = (ms) => {
  if (!ms || ms < 900) return "";
  const s = Math.round(ms / 1000);
  return s < 60 ? s + "sn" : Math.floor(s / 60) + "dk" + (s % 60 ? iki(s % 60) : "");
};

async function akisYenile() {
  const { loglar = [] } = await chrome.storage.local.get("loglar");
  const ul = document.getElementById("akis");
  if (!ul) return;
  const son = loglar.slice(-120).reverse(); // en yeni üstte
  document.getElementById("akisSayac").textContent = loglar.length ? loglar.length + " kayıt" : "";
  ul.innerHTML = "";
  if (!son.length) {
    const li = document.createElement("li");
    li.innerHTML = '<span class="ms">— henüz kayıt yok —</span>';
    ul.appendChild(li);
    return;
  }
  for (const k of son) {
    const li = document.createElement("li");
    li.className = k.seviye || "bilgi";
    const d = new Date(k.zaman);
    const saat = `${iki(d.getHours())}:${iki(d.getMinutes())}:${iki(d.getSeconds())}`;
    const asama = ASAMA_KISA[k.asama] || (k.asama || "").toLowerCase().slice(0, 12);
    li.innerHTML =
      `<span class="sa">${saat}</span><span class="as">${asama}</span>` +
      `<span class="ms"></span><span class="sr">${sureYaz(k.sure)}</span>`;
    li.querySelector(".ms").textContent = k.mesaj || "";
    ul.appendChild(li);
  }
}

async function yenile() {
  const { jobs = [], montajDurum, ayarlar = {} } = await chrome.storage.local.get(["jobs", "montajDurum", "ayarlar"]);
  const ul = document.getElementById("jobListesi");
  ul.innerHTML = "";

  const aktif = jobs.filter((j) => !BITMIS.includes(j.durum)).length;
  const otoAcik = ayarlar.otoOnay === true;
  document.getElementById("ustSayac").innerHTML =
    (jobs.length ? `${iki(aktif)} aktif · ${iki(jobs.length)} toplam` : "boş") +
    (otoAcik ? ' <span class="oto-uyari" title="otoOnay AÇIK — onay adımları otomatik geçer. Kapatmak için: ayarlar → otoOnay">⚠ otoOnay</span>' : '');

  if (!jobs.length) {
    const li = document.createElement("li");
    li.className = "bos";
    li.textContent = "— kuyruk boş —";
    ul.appendChild(li);
    return;
  }
  jobs.forEach((j, i) => {
    const [etiket, renk] = DURUM_BILGI[j.durum] || [j.durum, "gri"];
    const li = document.createElement("li");
    li.className = "job";

    const top = document.createElement("div");
    top.className = "job-top";
    const idx = document.createElement("span");
    idx.className = "idx";
    idx.textContent = iki(i + 1);
    const konu = document.createElement("div");
    konu.className = "job-konu";
    konu.textContent = j.konu || "(konu Claude tarafından seçilecek)";
    konu.title = j.konu || "";
    const pill = document.createElement("span");
    pill.className = "pill " + renk;
    pill.textContent = etiket;
    top.append(idx, konu, pill);

    // Hataya düşen işi kaldığı adımdan yeniden başlat (↻)
    if (j.durum === "HATA") {
      const tekrar = document.createElement("button");
      tekrar.className = "job-x";
      tekrar.textContent = "↻";
      tekrar.title = "Kaldığı adımdan yeniden dene";
      tekrar.addEventListener("click", async (e) => {
        e.stopPropagation();
        await chrome.runtime.sendMessage({ tip: "yenidenDene", id: j.id });
        yenile();
      });
      top.append(tekrar);
    }

    // Montaj aşamasındaki (ya da hataya düşen) işte: montajı sıfırdan kur (↺).
    // Görsel ve ses IndexedDB’de durduğu için KREDİ HARCAMAZ.
    if (["FFMPEG_MONTAJ", "ONAY_BEKLIYOR_VIDEO", "HATA", "TAMAM"].includes(j.durum)) {
      const montaj = document.createElement("button");
      montaj.className = "job-x";
      montaj.textContent = "↺";
      montaj.title = "Montajı sıfırdan kur (görsel/ses korunur, kredi harcanmaz)";
      montaj.addEventListener("click", async (e) => {
        e.stopPropagation();
        await chrome.runtime.sendMessage({ tip: "adimaDon", id: j.id, hedef: "ONAY_BEKLIYOR_VIDEO" });
        yenile();
      });
      top.append(montaj);
    }

    // Aktif işlerde durdur (×) düğmesi
    if (!BITMIS.includes(j.durum)) {
      const kapat = document.createElement("button");
      kapat.className = "job-x";
      kapat.textContent = "×";
      kapat.title = "Durdur ve sil";
      kapat.addEventListener("click", async (e) => {
        e.stopPropagation();
        await chrome.runtime.sendMessage({ tip: "jobIptal", id: j.id });
        yenile();
      });
      top.append(kapat);
    }
    li.appendChild(top);

    // Yayın paketi: A/B/C başlık paketleri — her biri kopyalanabilir.
    const kopyaSatiri = (etiket, deger, baslikMi) => {
      if (!deger) return;
      const el = document.createElement("div");
      el.className = "job-alt";
      el.textContent = baslikMi ? deger : etiket;
      el.title = deger.slice(0, 300) + (deger.length > 300 ? "…" : "");
      el.style.cursor = "pointer";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(deger).then(() => {
          const eski = el.textContent;
          el.textContent = "kopyalandı";
          setTimeout(() => { el.textContent = eski; }, 900);
        }).catch(() => {});
      });
      li.appendChild(el);
    };
    if (j.baslik_paketleri && j.baslik_paketleri.length) {
      j.baslik_paketleri.forEach((p, ix) => {
        const harf = ["A", "B", "C"][ix] || (ix + 1);
        kopyaSatiri("", `${harf}: ${p.baslik}`, true);
        if (p.baslikEn) kopyaSatiri(`↓ ${harf} başlık (EN)`, p.baslikEn);
        kopyaSatiri(`↓ ${harf} kapak 1`, p.kapakYazisi);
        kopyaSatiri(`↓ ${harf} kapak 2`, p.kapakYazisi2);
      });
    } else {
      kopyaSatiri("", j.baslik, true);
    }
    // Açıklama artık başlık başına değil, video başına tek — seslendirme sonrası üretilir.
    kopyaSatiri("↓ video açıklaması", j.aciklama);
    kopyaSatiri("↓ bölümler (kapitel)", j.bolumler);

    // "İçeriği aç" — iş içeriklerini (senaryo, Gemini raporu, görsel promptları, yayın paketi)
    // ayrı bir tam sayfada göster/düzenle. Popup dar; ayrıntı işleri orada kolay.
    const icerikBtn = document.createElement("div");
    icerikBtn.className = "job-alt icerik-ac";
    icerikBtn.textContent = "📋 İçeriği aç (senaryo · promptlar · paket)";
    icerikBtn.style.cursor = "pointer";
    icerikBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.tabs.create({ url: chrome.runtime.getURL("popup/isler.html") + "?id=" + encodeURIComponent(j.id) });
    });
    li.appendChild(icerikBtn);

    // Konu seçim kapısı: 15 fikri kategori kategori göster, operatör birini seçsin.
    if (j.durum === "ONAY_BEKLIYOR_KONU" && j.konu_onerileri && j.konu_onerileri.length) {
      const kutu = document.createElement("div");
      kutu.className = "konu-sec";
      const bas = document.createElement("div");
      bas.className = "konu-sec-bas";
      bas.textContent = `Bir konu seç (${j.konu_onerileri.length} fikir):`;
      kutu.appendChild(bas);
      // Kategori sırası sabit: önce güvenli, sonra yeni açı, en sonda viral.
      const KATEGORILER = [
        ["benzer", "KANALA BENZER"],
        ["farkli", "ÇİZGİNİN DIŞINDA"],
        ["viral", "VİRAL · FOMO"]
      ];
      const fikirDugmesi = (o, ix) => {
        const btn = document.createElement("button");
        btn.className = "konu-oge" + (j.secilen_konu && j.secilen_konu.baslik === o.baslik ? " secili" : "");
        btn.innerHTML = `<b>${(ix + 1)}. ${(o.baslik || "").replace(/</g, "&lt;")}</b>` +
          (o.aciklama ? `<span>${(o.aciklama || "").replace(/</g, "&lt;")}</span>` : "");
        btn.title = o.neden || "";
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          await chrome.runtime.sendMessage({ tip: "konuSec", id: j.id, indeks: ix });
          yenile();
        });
        return btn;
      };
      // Kategorisiz eski işler tek liste olarak gösterilir (grup başlığı çıkmaz).
      const kategorili = j.konu_onerileri.some((o) => o && o.kategori);
      if (!kategorili) {
        j.konu_onerileri.forEach((o, ix) => kutu.appendChild(fikirDugmesi(o, ix)));
      } else {
        for (const [anahtar, etiket] of KATEGORILER) {
          const grup = j.konu_onerileri
            .map((o, ix) => ({ o, ix }))
            .filter(({ o }) => (o.kategori || "benzer") === anahtar);
          if (!grup.length) continue;
          const grupBas = document.createElement("div");
          grupBas.className = "konu-grup-bas";
          grupBas.textContent = `${etiket} (${grup.length})`;
          kutu.appendChild(grupBas);
          grup.forEach(({ o, ix }) => kutu.appendChild(fikirDugmesi(o, ix)));
        }
      }
      // Farklı fikirler iste (öncekilerden farklı 15 yeni öneri)
      const yeniBtn = document.createElement("button");
      yeniBtn.className = "konu-yenile";
      yeniBtn.textContent = "↻ Farklı fikirler";
      yeniBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        yeniBtn.disabled = true;
        yeniBtn.textContent = "↻ yeni fikirler geliyor…";
        const r = await chrome.runtime.sendMessage({ tip: "konuYenile", id: j.id });
        if (r && !r.ok) { yeniBtn.textContent = "↻ hata, tekrar dene"; yeniBtn.disabled = false; }
        else yenile();
      });
      kutu.appendChild(yeniBtn);
      li.appendChild(kutu);
    }

    // Başlık seçimi: 20 öneri checkbox (İngilizcesi + kapak yazılarıyla), tam 3 seçilince onay aktif.
    if (j.durum === "ONAY_BEKLIYOR_BASLIK" && j.baslik_onerileri && j.baslik_onerileri.length) {
      const kutu = document.createElement("div");
      kutu.className = "konu-sec";
      const bas = document.createElement("div");
      bas.className = "konu-sec-bas";
      bas.textContent = `3 başlık seç (A / B / C) — ${j.baslik_onerileri.length} öneri:`;
      kutu.appendChild(bas);
      const secilen = new Set();
      const onayBtn = document.createElement("button");
      onayBtn.className = "onay-btn";
      onayBtn.textContent = "✓ Seç ve devam et (0/3)";
      onayBtn.disabled = true;
      let sonKaynak = null;
      j.baslik_onerileri.forEach((b, ix) => {
        // Eski işlerde öneri düz string olabilir; ikisini de karşıla.
        const de = typeof b === "string" ? b : String((b && b.baslikDe) || "");
        const en = typeof b === "string" ? "" : String((b && b.baslikEn) || "");
        const kapaklar = (typeof b === "string" ? [] : (b && b.kapaklar) || []).filter((k) => k && k.de);
        const kaynak = typeof b === "string" ? null : (b && b.kaynak) || "proje";
        if (kaynak && kaynak !== sonKaynak) {
          sonKaynak = kaynak;
          const grupBas = document.createElement("div");
          grupBas.className = "konu-grup-bas";
          grupBas.textContent = kaynak === "ozgun" ? "ÖZGÜN BAŞLIKLAR" : "PROJE ANALİZİNDEN";
          kutu.appendChild(grupBas);
        }
        const satir = document.createElement("label");
        satir.className = "baslik-oneri";
        satir.style.cssText = "display:flex;align-items:flex-start;gap:8px;padding:6px 0;cursor:pointer;";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.style.marginTop = "3px";
        cb.addEventListener("change", () => {
          if (cb.checked) secilen.add(ix); else secilen.delete(ix);
          if (secilen.size > 3) { cb.checked = false; secilen.delete(ix); return; }
          onayBtn.disabled = secilen.size !== 3;
          onayBtn.textContent = `✓ Seç ve devam et (${secilen.size}/3)`;
        });
        const txt = document.createElement("span");
        txt.style.lineHeight = "1.4";
        const esc = (s) => String(s).replace(/</g, "&lt;");
        txt.innerHTML = `<b>${ix + 1}. ${esc(de)}</b>` +
          (en ? `<br><i style="opacity:.65">${esc(en)}</i>` : "") +
          (kapaklar.length
            ? `<br><span style="opacity:.8;font-size:11px">${kapaklar.map((k) => `▸ ${esc(k.de)}${k.en ? ` <i style="opacity:.6">(${esc(k.en)})</i>` : ""}`).join("<br>")}</span>`
            : "");
        satir.append(cb, txt);
        kutu.appendChild(satir);
      });
      onayBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        onayBtn.disabled = true; onayBtn.textContent = "gönderiliyor…";
        // Background indeks bekler — nesne önerilerinde kapak yazıları metinden geri türetilemez.
        const indeksler = [...secilen].sort((a, b) => a - b);
        const r = await chrome.runtime.sendMessage({ tip: "baslikSec", id: j.id, indeksler });
        if (r && !r.ok) { onayBtn.textContent = "hata, tekrar dene"; onayBtn.disabled = false; }
        else yenile();
      });
      kutu.appendChild(onayBtn);
      li.appendChild(kutu);
    }

    // Onay kapıları (prompt / video) — Telegram olmadan popup'tan onayla
    if (j.durum === "ONAY_BEKLIYOR_PROMPT" || j.durum === "ONAY_BEKLIYOR_GORSEL" || j.durum === "ONAY_BEKLIYOR_VIDEO") {
      const kutu = document.createElement("div");
      kutu.className = "onay-kutu";
      const bilgi = document.createElement("div");
      bilgi.className = "onay-bilgi";
      bilgi.textContent = j.durum === "ONAY_BEKLIYOR_PROMPT"
        ? `⏸ ${(j.gorsel_promptlar || []).length} görsel promptu üretildi — Flow'a göndermeden önce bekliyor. İçeriği aç → gör/düzenle → onayla.`
        : j.durum === "ONAY_BEKLIYOR_GORSEL"
          ? `⏸ Flow görselleri hazır — Dashboard'da değiştir/kullanma seçimlerini yap, sonra ses üretimine geç.`
          : `⏸ Görseller + ses hazır — Montaja başlamadan önce bekliyor.`;
      const satir = document.createElement("div");
      satir.className = "onay-satir";
      const dzn = document.createElement("button");
      dzn.className = "onay-dzn";
      dzn.textContent = "📋 İçeriği aç/düzenle";
      dzn.addEventListener("click", (e) => {
        e.stopPropagation();
        chrome.tabs.create({ url: chrome.runtime.getURL("popup/isler.html") + "?id=" + encodeURIComponent(j.id) });
      });
      const btn = document.createElement("button");
      btn.className = "onay-btn";
      btn.textContent = "✓ Onayla ve devam et";
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        btn.disabled = true; btn.textContent = "✓ devam ediliyor…";
        await chrome.runtime.sendMessage({ tip: "onayVer", id: j.id });
        yenile();
      });
      satir.append(dzn, btn);
      kutu.append(bilgi, satir);
      li.appendChild(kutu);
    }

    if (j.durum === "FLOW_URETIM" && j.gorsel_promptlar && j.gorsel_promptlar.length) {
      const toplam = j.gorsel_promptlar.length;
      const yapilan = j.flow_index || 0;
      const alt = document.createElement("div");
      alt.className = "job-alt";
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("i");
      fill.style.width = Math.round((yapilan / toplam) * 100) + "%";
      bar.appendChild(fill);
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = `${iki(yapilan)} / ${iki(toplam)}`;
      alt.append(bar, num);
      li.appendChild(alt);
    }

    // FFmpeg montaj canlı ilerleme (montaj yapılıyor mu net görünsün)
    if (j.durum === "FFMPEG_MONTAJ") {
      const d = (montajDurum && montajDurum.jobId === j.id) ? montajDurum : null;
      const kutu = document.createElement("div");
      kutu.className = "montaj-ilerleme";
      if (!d || d.asama === "hazirlaniyor") {
        kutu.innerHTML = '<span class="spin">◐</span> hazırlanıyor…';
      } else if (d.asama === "yukleniyor") {
        const alt = document.createElement("div");
        alt.className = "job-alt";
        const bar = document.createElement("div"); bar.className = "bar";
        const fill = document.createElement("i"); fill.style.width = Math.round((d.gonderilen / (d.toplam || 1)) * 100) + "%"; bar.appendChild(fill);
        const num = document.createElement("span"); num.className = "num"; num.textContent = `${iki(d.gonderilen)} / ${iki(d.toplam)} görsel`;
        alt.append(bar, num);
        kutu.appendChild(alt);
      } else if (d.asama === "render") {
        kutu.innerHTML = '<span class="spin">◐</span> ffmpeg render ediliyor… (zoom + altyazı + ses, ~1-3 dk)';
      }
      li.appendChild(kutu);
    }

    if (j.hata && j.durum === "HATA") {
      const hata = document.createElement("div");
      hata.className = "job-hata";
      hata.textContent = j.hata;
      li.appendChild(hata);
    } else if (j.hata && !BITMIS.includes(j.durum)) {
      // Aktif ama beklemede (oturum düştü ya da otomatik tekrar turunda) — sarı uyarı notu
      const not = document.createElement("div");
      not.className = "job-not";
      const tur = j.buyukDeneme ? `↻ otomatik tekrar (tur ${j.buyukDeneme}/6) · ` : "";
      not.textContent = tur + j.hata;
      li.appendChild(not);
    }
    ul.appendChild(li);
  });
}

async function ayarlariYukle() {
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  document.getElementById("botToken").value = ayarlar.botToken || "";
  document.getElementById("chatId").value = ayarlar.chatId || "";
  document.getElementById("otoOnay").checked = ayarlar.otoOnay === true;

  const g = ayarlar.gemini || {};
  document.getElementById("gemModelMod").value = g.modelHeader ? "ozel" : "miras";
  document.getElementById("gemModelHeader").value = g.modelHeader || "";
  document.getElementById("gemProjeUrl").value = g.gemUrl || "";
  modelModGuncelle();
  // Daha önce keşfedilen Gem listesini doldur
  gemListesiDoldur(g.gemListesi || [], g.gemUrl || "");

  const c = ayarlar.claude || {};
  document.getElementById("claudeProjeUrl").value = c.projectUrl || "";
  document.getElementById("claudeModel").value = c.model || "";


  const f = ayarlar.flow || {};
  document.getElementById("flowProjeUrl").value = f.projectUrl || "";
  document.getElementById("flowReferansId").value = f.referansMediaId || "";

  const t = ayarlar.genaipro || {};
  document.getElementById("ttsApiKey").value = t.apiKey || "";
  document.getElementById("ttsVoiceId").value = t.voiceId || "";
  document.getElementById("ttsModel").value = t.modelId || "";

  const y = ayarlar.youtube || {};
  document.getElementById("kanalUrl").value = y.kanalUrl || "";

  const fm = ayarlar.format || {};
  document.getElementById("gorselAdet").value = fm.gorselAdet || "";
  document.getElementById("kelimeBasinaKare").value = fm.kelimeBasinaKare || FORMAT_VARSAYILAN.kelimeBasinaKare;
  document.getElementById("gorselOtomatik").checked =
    Number(fm.kelimeBasinaKare ?? FORMAT_VARSAYILAN.kelimeBasinaKare) > 0;
  document.getElementById("kelimeMin").value = fm.kelimeMin || "";
  // ?? kullanılıyor, || değil: kullanıcı alanı bilerek boşaltıp kaydettiyse boş KALMALI.
  // || olsaydı boşaltma her açılışta sessizce varsayılana geri dönerdi.
  document.getElementById("personaAktif").checked =
    (fm.personaAktif ?? FORMAT_VARSAYILAN.personaAktif) === true;
  document.getElementById("personaAd").value = fm.persona ?? FORMAT_VARSAYILAN.persona;
  document.getElementById("sahneTipleriAktif").checked =
    (fm.sahneTipleriAktif ?? FORMAT_VARSAYILAN.sahneTipleriAktif) === true;
  for (const alan of KANAL_KIMLIGI_ALANLARI) {
    document.getElementById(alan).value = fm[alan] ?? FORMAT_VARSAYILAN[alan];
  }
  personaAlaniGuncelle();

  formatOzetGuncelle();
}

function projeUuidCikar(url) {
  return (String(url).match(/project\/([0-9a-f-]{36})/i) || [])[1] || "";
}

function modelModGuncelle() {
  const ozel = document.getElementById("gemModelMod").value === "ozel";
  document.getElementById("gemModelHeader").style.display = ozel ? "block" : "none";
}

function gemListesiDoldur(liste, seciliUrl) {
  const sel = document.getElementById("gemProje");
  sel.innerHTML = '<option value="">Proje/Gem: normal Gemini</option>';
  for (const gem of liste) {
    const o = document.createElement("option");
    o.value = gem.url;
    o.textContent = "Gem: " + gem.ad;
    if (gem.url === seciliUrl) o.selected = true;
    sel.appendChild(o);
  }
}

document.getElementById("gemModelMod").addEventListener("change", modelModGuncelle);
document.getElementById("gemProje").addEventListener("change", (e) => {
  if (e.target.value) document.getElementById("gemProjeUrl").value = e.target.value;
});

document.getElementById("gemKesfetBtn").addEventListener("click", async () => {
  const not = document.getElementById("gemKesfetNotu");
  not.textContent = "Aranıyor… (Gemini sekmesi açık ve girişli olmalı)";
  const cevap = await chrome.runtime.sendMessage({ tip: "geminiKesfet" });
  if (cevap?.ok) {
    const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
    ayarlar.gemini = { ...(ayarlar.gemini || {}), gemListesi: cevap.gemler || [] };
    await chrome.storage.local.set({ ayarlar });
    gemListesiDoldur(cevap.gemler || [], document.getElementById("gemProjeUrl").value);
    not.textContent = `Bulundu: ${(cevap.gemler || []).length} Gem, ${(cevap.modeller || []).length} model. ${cevap.tani || ""}`;
  } else {
    not.textContent = "Bulunamadı: " + (cevap?.hata || "bilinmeyen") + " — şimdilik 'miras' modunu kullan.";
  }
});

document.getElementById("ekleBtn").addEventListener("click", async () => {
  // Konu boş bırakılabilir: Claude kanalı analiz edip yeni bir konu seçer.
  const kutu = document.getElementById("konu");
  const konu = kutu.value.trim();
  await chrome.runtime.sendMessage({ tip: "konuEkle", konu });
  kutu.value = "";
  yenile();
});

document.getElementById("konu").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("ekleBtn").click();
});

document.getElementById("tikBtn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ tip: "tik" });
  yenile();
});

document.getElementById("temizleBtn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ tip: "gecmisiTemizle" });
  yenile();
});

document.getElementById("promptEditor").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("popup/promptlar.html") });
});

document.getElementById("ffmpegKontrolBtn").addEventListener("click", async () => {
  const el = document.getElementById("ffmpegDurum");
  el.textContent = "kontrol ediliyor…";
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  const port = (ayarlar.ffmpeg && ayarlar.ffmpeg.port) || 8765;
  try {
    const r = await fetch("http://127.0.0.1:" + port + "/health", { method: "GET" });
    const j = await r.json();
    if (j.ok && j.ffmpeg) el.textContent = "✓ çalışıyor — " + (j.surum || "ffmpeg");
    else if (j.ok && !j.ffmpeg) el.textContent = "⚠ yardımcı açık ama FFmpeg kurulu değil";
    else el.textContent = "⚠ yanıt bozuk";
  } catch (e) {
    el.textContent = "✗ kapalı — node server.js çalıştır";
  }
});

document.getElementById("kaydetBtn").addEventListener("click", async () => {
  const { ayarlar: eski = {} } = await chrome.storage.local.get("ayarlar");
  const modelOzel = document.getElementById("gemModelMod").value === "ozel";
  const ayarlar = {
    botToken: document.getElementById("botToken").value.trim(),
    chatId: document.getElementById("chatId").value.trim(),
    otoOnay: document.getElementById("otoOnay").checked,
    gemini: {
      ...(eski.gemini || {}),
      modelHeader: modelOzel ? document.getElementById("gemModelHeader").value.trim() : "",
      gemUrl: document.getElementById("gemProjeUrl").value.trim()
    },
    claude: {
      ...(eski.claude || {}),
      projectUrl: document.getElementById("claudeProjeUrl").value.trim(),
      projectUuid: projeUuidCikar(document.getElementById("claudeProjeUrl").value.trim()),
      model: document.getElementById("claudeModel").value.trim() || "claude-sonnet-5"
    },
    flow: {
      ...(eski.flow || {}),
      projectUrl: document.getElementById("flowProjeUrl").value.trim(),
      projectId: projeUuidCikar(document.getElementById("flowProjeUrl").value.trim()),
      referansMediaId: document.getElementById("flowReferansId").value.trim()
    },
    genaipro: {
      ...(eski.genaipro || {}),
      apiKey: document.getElementById("ttsApiKey").value.trim(),
      voiceId: document.getElementById("ttsVoiceId").value.trim(),
      modelId: document.getElementById("ttsModel").value.trim() || "eleven_multilingual_v2"
    },
    youtube: {
      ...(eski.youtube || {}),
      // Kodda gömülü kanal varsayılanı YOK. Boş bırakılan alan, başka bir kanala
      // geçildiğinde sessizce ESKİ kanalın videolarını taratıyor ve yeni kanalın konu
      // önerileri yanlış geçmişe göre üretiliyordu. adapters/youtube.js boş ayarda
      // açık hata verir; buradaki fallback tam o korumayı deliyordu.
      kanalUrl: document.getElementById("kanalUrl").value.trim()
    },
    format: {
      ...(eski.format || {}),
      gorselAdet: Number(document.getElementById("gorselAdet").value) || FORMAT_VARSAYILAN.gorselAdet,
      kelimeBasinaKare: document.getElementById("gorselOtomatik").checked
        ? (Number(document.getElementById("kelimeBasinaKare").value) || FORMAT_VARSAYILAN.kelimeBasinaKare)
        : 0,
      kelimeMin: Number(document.getElementById("kelimeMin").value) || FORMAT_VARSAYILAN.kelimeMin,
      personaAktif: document.getElementById("personaAktif").checked,
      persona: document.getElementById("personaAd").value.trim(),
      sahneTipleriAktif: document.getElementById("sahneTipleriAktif").checked,
      ...Object.fromEntries(
        KANAL_KIMLIGI_ALANLARI.map((alan) => [alan, document.getElementById(alan).value.trim()])
      )
    }
  };
  await chrome.storage.local.set({ ayarlar });
  const not = document.getElementById("kayitNotu");
  not.textContent = "Kaydedildi ✓";
  setTimeout(() => (not.textContent = ""), 2000);
});

async function ogrenciDurumYaz(metin, hata = false) {
  const el = document.getElementById("ogrenciExcelDurum");
  if (!el) return;
  el.textContent = metin;
  el.classList.toggle("err", !!hata);
}

document.getElementById("ogrenciSablonIndir")?.addEventListener("click", async () => {
  try {
    await ogrenciDurumYaz("Şablon hazırlanıyor...");
    const c = await helper.cfg();
    const r = await helper.ham(c, "/ogrenci-kayit/sablon", { method: "GET" }, 30000, "öğrenci excel");
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: OGRENCI_KAYIT_DOSYA_ADI, saveAs: true });
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    await ogrenciDurumYaz("Boş Excel şablonu indirildi.");
  } catch (e) {
    await ogrenciDurumYaz("Şablon indirilemedi: " + ((e && e.message) || e), true);
  }
});

document.getElementById("ogrenciExcelYukle")?.addEventListener("change", async (e) => {
  const dosya = e.target.files && e.target.files[0];
  if (!dosya) return;
  try {
    await ogrenciDurumYaz("Excel okunuyor...");
    const c = await helper.cfg();
    const r = await helper.ham(c, "/ogrenci-kayit/yukle", {
      method: "POST",
      headers: { "Content-Type": dosya.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      body: dosya
    }, 60000, "öğrenci excel");
    const sonuc = await r.json();
    const { ogrenciler: eski = [] } = await chrome.storage.local.get("ogrenciler");
    const onceki = Array.isArray(eski) ? eski : [];
    const gelen = Array.isArray(sonuc.kayitlar) ? sonuc.kayitlar : [];
    await chrome.storage.local.set({ ogrenciler: gelen });
    const hataNotu = sonuc.hataSayisi ? ` · ${sonuc.hataSayisi} satır atlandı` : "";
    const ilkHatalar = Array.isArray(sonuc.hatalar)
      ? sonuc.hatalar.slice(0, 3).map((h) => `${h.satir}. satır: ${h.hata}`).join(" · ")
      : "";
    await ogrenciDurumYaz(`${gelen.length} öğrenci yüklendi${hataNotu}. Önceki kayıt: ${onceki.length}.${ilkHatalar ? " " + ilkHatalar : ""}`, !!sonuc.hataSayisi && !gelen.length);
  } catch (err) {
    await ogrenciDurumYaz("Excel yüklenemedi: " + ((err && err.message) || err), true);
  } finally {
    e.target.value = "";
  }
});

function personaAlaniGuncelle() {
  const aktif = document.getElementById("personaAktif").checked;
  document.getElementById("personaAlani").style.display = aktif ? "block" : "none";
}
document.getElementById("personaAktif").addEventListener("change", personaAlaniGuncelle);

// Format ayarlarının ne anlama geldiğini canlı göster (Almanca ~140 kelime/dk konuşma hızı).
function formatOzetGuncelle() {
  const el = document.getElementById("formatOzet");
  if (!el) return;
  const kelime = Number(document.getElementById("kelimeMin").value) || 3400;
  const sabit = Number(document.getElementById("gorselAdet").value) || FORMAT_VARSAYILAN.gorselAdet;
  const oran = Number(document.getElementById("kelimeBasinaKare").value) || FORMAT_VARSAYILAN.kelimeBasinaKare;
  const otomatik = document.getElementById("gorselOtomatik").checked;
  const gorsel = otomatik ? Math.min(120, Math.max(12, Math.round(kelime / Math.max(1, oran)))) : sabit;
  const dakika = kelime / 140;
  const sahneSn = Math.round((dakika * 60) / gorsel);
  el.textContent = `≈ ${Math.round(dakika)} dk video · ${otomatik ? "sistem" : "sabit"} ${gorsel} görsel · her görsel ~${sahneSn} sn ekranda · ~${Math.round(kelime * 5.9 / 1000)}k kredi`;
}
["gorselAdet", "kelimeMin", "kelimeBasinaKare"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("input", formatOzetGuncelle);
});
document.getElementById("gorselOtomatik").addEventListener("change", formatOzetGuncelle);

document.getElementById("krediBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  const el = document.getElementById("krediDeger");
  el.textContent = "…";
  const r = await chrome.runtime.sendMessage({ tip: "kredi" });
  el.textContent = r && r.ok ? Number(r.kalan).toLocaleString("tr-TR") + " kredi" : "hata";
});

document.getElementById("akisTemizle").addEventListener("click", async (e) => {
  e.preventDefault();
  await chrome.storage.local.set({ loglar: [] });
  akisYenile();
});

yenile();
akisYenile();
ayarlariYukle();
setInterval(() => { yenile(); akisYenile(); }, 2000);
