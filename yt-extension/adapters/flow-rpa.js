// Flow görselini Flow sekmesinin İÇİNDEN indirir. Yeni arayüzün kutucukları
// `flow.google.com/asb/...` adresinde. DR UPDATE (§14.119) çerezsiz isteğe HTTP 200 +
// ~940 KB giriş sayfası döndüğünü ölçtü; burada 2026-09-24'te çerezsiz istek de görsel
// döndü. İkisi de doğru olabilir, o yüzden en sağlam yol seçildi: sayfadan aynı kaynak,
// çerez gider, CORS doğmaz. Görsel olmayan cevap reddedilir — yanlış cevap doğruya benzer.
export async function sayfadaFlowGorselAl(url) {
  try {
    const cevap = await fetch(url, { credentials: "include" });
    if (!cevap.ok) return { ok: false, hata: "HTTP " + cevap.status };
    const blob = await cevap.blob();
    if (!String(blob.type || "").startsWith("image/")) {
      return { ok: false, hata: "görsel değil: " + (blob.type || "türsüz") + " · " + blob.size + " bayt" };
    }
    const baytlar = new Uint8Array(await blob.arrayBuffer());
    let ikili = "";
    for (let i = 0; i < baytlar.length; i += 8192) {
      ikili += String.fromCharCode.apply(null, baytlar.subarray(i, Math.min(i + 8192, baytlar.length)));
    }
    return { ok: true, tip: blob.type, boyut: blob.size, veri: btoa(ikili) };
  } catch (e) {
    return { ok: false, hata: String(e?.message || e) };
  }
}

// Kayıtlı adres artık çalışmıyorsa (imzalı adresin süresi doldu → HTTP 403) görselin GÜNCEL
// adresini Flow projesinden kimliğiyle bulur. Izgara sanal kaydırmalı: kutucuk çizili değilse
// ızgara adım adım taranır, sonunda başa dönülür. Hiçbir şeye tıklamaz, kredi harcamaz.
export async function sayfadaFlowMedyaAdresi(mediaId) {
  const bekle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const bul = () => {
    const img = [...document.querySelectorAll("img[data-media-id]")]
      .find((el) => el.getAttribute("data-media-id") === mediaId && (el.currentSrc || el.src));
    return img ? (img.currentSrc || img.src) : "";
  };
  try {
    let src = bul();
    if (src) return { ok: true, src };
    const kaydirici = document.querySelector(".cdk-virtual-scrollable")
      || document.querySelector("cdk-virtual-scroll-viewport");
    if (!kaydirici) return { ok: false, hata: "görsel (" + mediaId + ") Flow ızgarasında görünmüyor" };
    kaydirici.scrollTop = 0;
    await bekle(400);
    for (let adim = 0; adim < 600 && !src; adim++) {
      src = bul();
      if (src) break;
      const onceki = kaydirici.scrollTop;
      kaydirici.scrollTop = onceki + Math.max(200, kaydirici.clientHeight * 0.8);
      await bekle(300);
      if (kaydirici.scrollTop === onceki) { src = bul(); break; }
    }
    kaydirici.scrollTop = 0;
    return src ? { ok: true, src } : { ok: false, hata: "görsel (" + mediaId + ") Flow projesinde bulunamadı" };
  } catch (e) {
    return { ok: false, hata: String(e?.message || e) };
  }
}

// Flow'un kendi Angular kontrollerini kullanır. Tek kredi harcayan işlem en sondaki
// oluştur düğmesidir; ondan önceki her ayar/çıktı denetlenir.
export async function sayfadaFlowRpa(islem, veri) {
  let basladi = false;
  let taslakDegisti = false;
  const bekle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const gorunur = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
  };
  const buton = (ad) => [...document.querySelectorAll("button")]
    .find((el) => gorunur(el) && (el.getAttribute("aria-label") === ad || el.textContent.trim() === ad));
  const hata = (mesaj) => { throw new Error(mesaj); };
  const tek = (liste, ad) => {
    if (liste.length !== 1) hata(ad + " bulunamadı veya birden fazla (" + liste.length + ")");
    return liste[0];
  };
  const radio = (ad) => tek([...document.querySelectorAll('[role="radio"]')]
    .filter((el) => gorunur(el) && el.querySelector(".toggle-text")?.textContent.trim() === ad), ad + " ayarı");
  const galeri = () => new Map([...document.querySelectorAll("img[data-media-id][src]")]
    .filter((img) => {
      if (!img.getAttribute("data-media-id") || !img.naturalWidth) return false;
      try {
        const url = new URL(img.currentSrc || img.src);
        return url.protocol === "https:"
          && ["flow.google.com", "flow-content.google"].includes(url.hostname);
      } catch { return false; }
    })
    .map((img) => [img.getAttribute("data-media-id"), img.currentSrc || img.src]));
  const gorunenIdler = () => [...new Set([...document.querySelectorAll("img[data-media-id]")]
    .map((img) => img.getAttribute("data-media-id")).filter(Boolean))];
  const kareler = () => [...document.querySelectorAll("flow-grid-tile-container")]
    .filter(gorunur).map((tile) => {
      const img = tile.querySelector("img[data-media-id]") || tile.querySelector("img");
      const src = img?.currentSrc || img?.src || "";
      let url = "";
      let key = img?.getAttribute("data-media-id") || "";
      try {
        const adres = new URL(src);
        if (adres.protocol === "https:" && ["flow.google.com", "flow-content.google"].includes(adres.hostname)) {
          key ||= adres.pathname.split("/").filter(Boolean).at(-1) || "";
          if (img.naturalWidth) url = src;
        }
      } catch {}
      const failed = !!tile.querySelector("flow-error-tile, .error-tile");
      return { key, url, caption: (tile.getAttribute("aria-label") || "").trim().slice(0, 160),
        failed, why: failed ? tile.textContent.trim().slice(0, 160) : "" };
    });
  // Flow ızgarası sanal kaydırmalı (cdk-virtual-scroll): DOM'da yalnız görünen pencerenin
  // kutucukları var (ölçüldü 2026-09-24: ~200 görsellik projede 16). Yeni kutucuk yalnız
  // ızgaranın başı çiziliyken görünür; bu yüzden karşılaştırmadan önce başa dönülür.
  const basaKaydir = async () => {
    const kaydiricilar = [...document.querySelectorAll(".cdk-virtual-scrollable, cdk-virtual-scroll-viewport")]
      .filter((el) => el.scrollTop > 0);
    if (!kaydiricilar.length) return false;
    for (const el of kaydiricilar) el.scrollTop = 0;
    let onceki = "";
    for (let i = 0; i < 30; i++) {
      await bekle(100);
      const simdiki = kareler().map((kare) => kare.key).join("|");
      if (simdiki && simdiki === onceki) break;
      onceki = simdiki;
    }
    return true;
  };
  // Önceki kutucuklar `ofset` sıra aşağı kaymış mı? Sanal ızgarada sondakiler DOM'dan
  // düştüğü için kutucuk SAYISI değişmez; kayma yalnız anahtarların yerinden okunur.
  const hizali = (oncekiKareler, simdikiKareler, ofset) => {
    let eslesen = 0;
    for (let index = 0; index < oncekiKareler.length; index++) {
      const simdiki = simdikiKareler[index + ofset];
      if (!oncekiKareler[index].key || !simdiki) continue;
      if (simdiki.key !== oncekiKareler[index].key) return false;
      eslesen++;
    }
    return eslesen > 0;
  };
  const kaymaBul = (oncekiKareler, simdikiKareler) => {
    if (!oncekiKareler.some((kare) => kare.key)) {
      const kayma = simdikiKareler.length - oncekiKareler.length;
      return kayma > 0 ? kayma : null;
    }
    for (let ofset = 1; ofset < simdikiKareler.length; ofset++) {
      if (hizali(oncekiKareler, simdikiKareler, ofset)) return ofset;
    }
    return null;
  };
  try {
    const projectId = veri?.projectId;
    if (location.protocol !== "https:" || location.hostname !== "flow.google.com"
      || !location.pathname.split("/").includes(projectId)) hata("oturum: seçili Flow projesi açık değil");
    if (islem === "pencere") {
      // Hazır olmak için ODAK yeter: gizli sekmede yazma ve tıklama çalışıyor (ölçüldü
      // 2026-09-24). Görünürlük şartı, pencere başka uygulamanın arkasındayken her görselde
      // tam bekleme süresini boşa harcatıyordu; tanıda kalır.
      const odak = typeof document.hasFocus !== "function" || document.hasFocus();
      return { ok: true, hazir: odak,
        tani: "görünürlük: " + (document.visibilityState || "bilinmiyor") + "; odak: " + odak };
    }
    if (islem === "kurtarAday") {
      await basaKaydir();
      const simdiki = kareler();
      const ilk = simdiki[0];
      if (!ilk?.key || !ilk.url || ilk.failed) hata("Flow projesinin en üstünde indirilebilir bir görsel yok");
      return { ok: true, kalem: ilk, kareAnahtarlari: simdiki.map((kare) => kare.key),
        ustKareler: simdiki.slice(0, Math.max(1, Number(veri.adet) || 1)) };
    }
    // Tıklamadan sonra Flow'un bu gönderim için TEK yeni kutucuk açtığını doğrular. Görsel
    // beklenmez; aynı anda gönderilen promptların sırası buna dayanır (bkz. sonucCoklu).
    if (islem === "gonderimBekle") {
      basladi = true;
      if (!Array.isArray(veri.oncekiKareler)) hata("FLOW_BELIRSIZ: Flow sonuç kutucukları başlangıç kaydı eksik");
      const son = Date.now() + (veri.timeoutMs || 20000);
      while (Date.now() < son) {
        await basaKaydir();
        const kayma = kaymaBul(veri.oncekiKareler, kareler());
        if (kayma === 1) return { ok: true };
        if (kayma !== null && kayma > 1) hata("FLOW_BELIRSIZ: Flow tek tıklamaya birden fazla yeni sonuç kutucuğu açtı");
        await bekle(250);
      }
      return { ok: false, bekliyor: true, tani: "gönderimden sonra yeni sonuç kutucuğu görünmedi" };
    }
    // Aynı anda gönderilen `adet` promptun sonuçları. İlk gönderimden önceki galeriye göre ızgara
    // tam `adet` sıra kaymış olmalı; en üstteki `adet` kutucuk bu gönderimlerindir (en yeni en üstte).
    // ekBelirsiz: son gönderimin kutucuğu doğrulanamadı — gelirse en üste oturur ve atlanır.
    // Hepsi bitince (görsel ya da hata kutucuğu) ızgara sırasında döner; eşleştirme adaptörde.
    if (islem === "sonucCoklu") {
      basladi = true;
      const adet = Number(veri.adet);
      if (!Number.isInteger(adet) || adet < 1) hata("FLOW_BELIRSIZ: eşzamanlı gönderim sayısı geçersiz");
      if (!Array.isArray(veri.oncekiIds) || !Array.isArray(veri.oncekiKareler)) {
        hata("FLOW_BELIRSIZ: Flow galeri başlangıç kaydı eksik");
      }
      const oncekiKumesi = new Set(veri.oncekiIds.filter(Boolean));
      const son = Date.now() + (veri.timeoutMs || 180000);
      let tani = "yeni sonuç kutucukları beklenen yerde değil";
      let sonUyari = "";
      while (Date.now() < son) {
        await basaKaydir();
        const simdiki = kareler();
        const kayma = kaymaBul(veri.oncekiKareler, simdiki);
        if (kayma !== null) {
          if (kayma !== adet && !(veri.ekBelirsiz && kayma === adet + 1)) {
            hata("FLOW_BELIRSIZ: " + adet + " gönderim için Flow " + kayma + " yeni sonuç kutucuğu gösteriyor");
          }
          const yeniler = simdiki.slice(kayma - adet, kayma);
          if (yeniler.length !== adet) hata("FLOW_BELIRSIZ: Flow yeni sonuç kutucuklarını kaldırdı; projeyi kontrol et");
          const hazir = (kare) => kare.url && kare.key && !oncekiKumesi.has(kare.key);
          if (yeniler.every((kare) => kare.failed || hazir(kare))
            || (veri.kismi && yeniler.some((kare) => kare.failed || hazir(kare)))) {
            // Kısmi sonuç yoklamasında henüz üretilmeyen kutucukların key'i boştur;
            // boş değerleri yinelenen medya kimliği olarak değerlendirme.
            const anahtarlar = yeniler.filter((kare) => !kare.failed && kare.key).map((kare) => kare.key);
            if (new Set(anahtarlar).size !== anahtarlar.length) hata("FLOW_BELIRSIZ: Flow iki sonuç kutucuğunda aynı görseli gösteriyor");
            return { ok: true, kareler: yeniler };
          }
          tani = yeniler.filter((kare) => kare.failed || hazir(kare)).length + "/" + adet + " sonuç hazır";
        }
        const uyari = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .filter(gorunur).map((el) => el.textContent.trim()).filter(Boolean).join(" | ");
        if (uyari) sonUyari = uyari.slice(0, 200);
        await bekle(800);
      }
      tani += (sonUyari ? "; Flow: " + sonUyari : "");
      if (veri.araYoklama) return { ok: false, bekliyor: true, tani };
      hata("FLOW_BELIRSIZ: Flow sonuçları zamanında görünmedi; " + tani);
    }
    if (islem === "sonuc") {
      basladi = true;
      if (!Array.isArray(veri.oncekiIds)) hata("FLOW_BELIRSIZ: Flow galeri başlangıç kaydı eksik");
      if (!Array.isArray(veri.oncekiKareler)) hata("FLOW_BELIRSIZ: Flow sonuç kutucukları başlangıç kaydı eksik");
      const ilkMediaId = veri.oncekiIds[0] || null;
      const oncekiKumesi = new Set(veri.oncekiIds);
      const son = Date.now() + (veri.timeoutMs || 180000);
      let yeniKareIndex = null;
      let yerinde = false;
      let hizaBozuldu = false;
      let sonUyari = "";
      const oncekiKareler = veri.oncekiKareler;
      const yerindeDegisen = (simdikiKareler) => {
        if (simdikiKareler.length !== oncekiKareler.length) return null;
        const degisenler = oncekiKareler.map((onceki, index) =>
          onceki.key && onceki.key !== simdikiKareler[index]?.key ? index : -1).filter((index) => index >= 0);
        return degisenler.length === 1 ? degisenler[0] : null;
      };
      while (Date.now() < son) {
        await basaKaydir();
        const simdikiKareler = kareler();
        const kutuDestegi = oncekiKareler.length > 0 || simdikiKareler.length > 0;
        if (yeniKareIndex === null && kutuDestegi) {
          const kayma = kaymaBul(oncekiKareler, simdikiKareler);
          if (kayma !== null) {
            if (kayma !== 1) hata("FLOW_BELIRSIZ: Flow x1 seçiliyken birden fazla yeni sonuç kutucuğu açtı");
            yeniKareIndex = 0;
          } else {
            yeniKareIndex = yerindeDegisen(simdikiKareler);
            yerinde = yeniKareIndex !== null;
          }
        }
        // Tespitten sonra ızgara kayarsa (operatör kaydırdı, sanal pencere değişti) aynı
        // sıradaki kutucuk artık başka görsel olabilir: hiza sürmedikçe sonuç okunmaz.
        const hizaSuruyor = yeniKareIndex === null || !oncekiKareler.some((kare) => kare.key)
          || (yerinde ? yerindeDegisen(simdikiKareler) === yeniKareIndex
            : hizali(oncekiKareler, simdikiKareler, 1));
        hizaBozuldu = !hizaSuruyor;
        const yeniKare = yeniKareIndex === null || !hizaSuruyor ? null : simdikiKareler[yeniKareIndex];
        if (yeniKareIndex !== null && hizaSuruyor && !yeniKare) {
          hata("FLOW_BELIRSIZ: Flow yeni sonuç kutucuğunu kaldırdı; projeyi kontrol et");
        }
        // Hata kutucuğu KESİN sonuçtur: Flow bu promptu üretmedi, kutucuk oturum boyunca boş
        // kalır (DR UPDATE §14.43/§14.75 ölçtü). Belirsiz değil — prompt değişince yeniden denenir.
        if (yeniKare?.failed) {
          const neden = yeniKare.why || "";
          if (/UNUSUAL_ACTIVITY|ola[ğg]an d[ıi]ş[ıi]\s+etkinlik|unusual activit/i.test(neden)) {
            hata("FLOW_ENGEL: Flow güvenlik reddi verdi"
              + (neden ? " (" + neden + ")" : "")
              + " — otomatik üretim durduruldu; Flow sekmesini yenileyip bir süre bekledikten sonra devam et");
          }
          hata("FLOW_RED: Flow bu görseli üretmedi"
            + (neden ? " (" + neden + ")" : ""));
        }
        const gorunen = kutuDestegi ? [] : gorunenIdler();
        const sinir = ilkMediaId ? gorunen.indexOf(ilkMediaId) : gorunen.length;
        const ustte = sinir < 0 ? [] : gorunen.slice(0, sinir);
        if (!kutuDestegi && ustte.some((id) => oncekiKumesi.has(id))) {
          hata("FLOW_BELIRSIZ: Flow galeri sırası değişti; üretilen görsel güvenle eşleştirilemedi");
        }
        if (!kutuDestegi && ustte.length > 1) {
          hata("FLOW_BELIRSIZ: Flow x1 seçiliyken birden fazla yeni görsel gösterdi");
        }
        const medya = yeniKare?.url && yeniKare.key && !oncekiKumesi.has(yeniKare.key)
          ? yeniKare.url : !kutuDestegi && ustte.length === 1 ? galeri().get(ustte[0]) : null;
        if (medya) {
          const editor = document.querySelector('.ProseMirror[contenteditable="true"]');
          if (editor?.textContent.trim() === veri.prompt.trim()
            || document.querySelector('button[aria-label="İçerik öğesi"]')) {
            buton("İstemi temizle")?.click();
            for (let i = 0; i < 30; i++) {
              if (!editor?.textContent.trim() && !document.querySelector('button[aria-label="İçerik öğesi"]')) break;
              await bekle(100);
            }
          }
          return { ok: true, kalem: { url: medya, prompt: veri.prompt }, mediaId: yeniKare?.key || ustte[0] };
        }
        const uyari = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .filter(gorunur).map((el) => el.textContent.trim()).filter(Boolean).join(" | ");
        if (uyari) sonUyari = uyari.slice(0, 200);
        await bekle(800);
      }
      const editor = document.querySelector('.ProseMirror[contenteditable="true"]');
      const tani = (yeniKareIndex === null ? "yeni sonuç kutucuğu açmadı"
        : hizaBozuldu ? "sonuç kutucuğu açıldı, sonra ızgara kaydı" : "sonuç kutucuğu açıldı, görsel henüz görünmedi")
        + "; istemde " + (editor?.textContent || "").trim().length + " karakter"
        + "; görünürlük: " + (document.visibilityState || "bilinmiyor")
        + "; odak: " + (typeof document.hasFocus === "function" ? document.hasFocus() : "bilinmiyor")
        + (sonUyari ? "; Flow: " + sonUyari : "");
      if (veri.araYoklama) return { ok: false, bekliyor: true, tani };
      hata("FLOW_BELIRSIZ: Flow arayüzünde yeni görsel zamanında görünmedi; "
        + tani + "; projeyi kontrol etmeden yeniden deneme");
    }
    let editor, olustur, ayarlar;
    let oncekiHazir = null;
    let arayuzHazir = false;
    const hazirlikSonu = Date.now() + 30000;
    while (Date.now() < hazirlikSonu) {
      editor = document.querySelector('.ProseMirror[contenteditable="true"]');
      olustur = buton("Oluşturmaya başla");
      ayarlar = buton("Ayarlar tetikleyicisi");
      if (gorunur(editor) && olustur && ayarlar) {
        if (oncekiHazir?.editor === editor && oncekiHazir.olustur === olustur
          && oncekiHazir.ayarlar === ayarlar) {
          arayuzHazir = true;
          break;
        }
        oncekiHazir = { editor, olustur, ayarlar };
      } else {
        oncekiHazir = null;
      }
      await bekle(250);
    }
    if (!arayuzHazir) {
      const eksik = [!gorunur(editor) && "editör", !olustur && "oluştur düğmesi",
        !ayarlar && "ayarlar düğmesi"].filter(Boolean).join(", ");
      hata("Flow proje istem kutusu 30 sn içinde hazır olmadı" + (eksik ? " (" + eksik + ")" : ""));
    }
    if (islem === "saglik") {
      return { ok: true, tani: "Flow arayüzü · istem kutusu ve üretim düğmesi hazır" };
    }
    if (islem === "temizle") {
      const metin = String(editor.textContent || "").replace(/\s+/g, " ").trim();
      const beklenen = String(veri.prompt || "").replace(/\s+/g, " ").trim();
      if (metin && (!beklenen || !beklenen.startsWith(metin))) {
        hata("Flow istem kutusu başka bir taslak içeriyor; otomatik temizlenmedi");
      }
      buton("İstemi temizle")?.click();
      for (let i = 0; i < 30; i++) {
        if (!editor.textContent.trim() && !document.querySelector('button[aria-label="İçerik öğesi"]')) {
          return { ok: true };
        }
        await bekle(100);
      }
      hata("Flow istem kutusu temizlenemedi");
    }
    if (islem === "odakla") {
      if (editor.textContent.trim()) hata("Flow istem kutusu yazımdan önce boş değil");
      editor.focus();
      const secim = document.getSelection?.();
      if (secim && document.createRange) {
        const aralik = document.createRange();
        aralik.selectNodeContents(editor.lastElementChild || editor);
        aralik.collapse(false);
        secim.removeAllRanges();
        secim.addRange(aralik);
      }
      if (document.activeElement !== editor) hata("Flow istem editörü odaklanmadı");
      return { ok: true };
    }
    if (!["hazirla", "dogrula", "tiklaHazirla"].includes(islem) || !veri.prompt?.trim()) hata("Flow RPA promptu boş");
    if (islem === "hazirla") {
      let mevcutMetin = !!editor.textContent.trim();
      let mevcutReferans = !!document.querySelector('button[aria-label="İçerik öğesi"]');
      // Kutudaki metin BU promptun (kısmen) yazılmış hâliyse önceki yarım denemenin artığıdır:
      // kendi artığımızı temizleriz. Eskiden temizlik bir kez tutmayınca iş her denemede
      // "taslak var" diye kilitleniyordu. Başka bir metne ya da tek başına çipe dokunulmaz.
      const artik = String(editor.textContent || "").replace(/\s+/g, " ").trim();
      if (artik && veri.prompt.replace(/\s+/g, " ").trim().startsWith(artik)) {
        buton("İstemi temizle")?.click();
        for (let i = 0; i < 30 && (editor.textContent.trim()
          || document.querySelector('button[aria-label="İçerik öğesi"]')); i++) await bekle(100);
        mevcutMetin = !!editor.textContent.trim();
        mevcutReferans = !!document.querySelector('button[aria-label="İçerik öğesi"]');
      }
      if (mevcutMetin || mevcutReferans) {
        const tur = mevcutMetin && mevcutReferans ? "metin ve referans görsel" : mevcutMetin ? "metin" : "referans görsel";
        hata("Flow istem kutusunda " + tur + " taslağı var; Flow'da 'İstemi temizle' ile temizleyip yeniden dene");
      }
      const ajan = document.querySelector("button.agent-mode-chip");
      if (ajan?.getAttribute("aria-pressed") === "true") {
        ajan.click();
        await bekle(100);
        if (ajan.getAttribute("aria-pressed") !== "false") hata("Flow Ajan modu kapatılamadı");
      }

      if (!gorunur([...document.querySelectorAll('[role="radio"]')].find((el) => el.textContent.includes("Resim")))) {
        ayarlar.click();
        await bekle(100);
      }
      for (const ad of ["Resim", veri.enBoy === "dikey" ? "9:16" : "16:9", "x1"]) {
        const secenek = radio(ad);
        if (secenek.getAttribute("aria-checked") !== "true") {
          secenek.click();
          await bekle(100);
        }
        if (radio(ad).getAttribute("aria-checked") !== "true") hata("Flow " + ad + " seçimini kabul etmedi");
      }
      const modelDugmesi = buton("Model ailesi seçin");
      if (!modelDugmesi) hata("Flow model seçimi bulunamadı");
      if (!modelDugmesi.textContent.includes("Nano Banana 2")
        || /Nano Banana 2 Lite|Nano Banana Pro/.test(modelDugmesi.textContent)) {
        modelDugmesi.click();
        await bekle(100);
        const model = tek([...document.querySelectorAll('[role="menuitem"]')]
          .filter((el) => gorunur(el) && el.textContent.trim().endsWith("Nano Banana 2")), "Nano Banana 2");
        model.click();
        await bekle(100);
      }
      const seciliModel = buton("Model ailesi seçin")?.textContent || "";
      if (!seciliModel.includes("Nano Banana 2")
        || /Nano Banana 2 Lite|Nano Banana Pro/.test(seciliModel)) hata("Flow Nano Banana 2 seçilmedi");
      if ([...document.querySelectorAll('[role="radio"]')].some((el) => gorunur(el))) ayarlar.click();

      if (veri.referansDosya) {
        const ekle = buton("İçerik öğelerini istem kutusuna ekle");
        if (!ekle) hata("Flow referans ekleme düğmesi bulunamadı");
        if (ekle.getAttribute("aria-expanded") !== "true") ekle.click();
        let ara = document.querySelector('input[aria-label="Öğe arayın"]');
        for (let i = 0; !gorunur(ara) && i < 30; i++) {
          await bekle(100);
          ara = document.querySelector('input[aria-label="Öğe arayın"]');
        }
        if (ara && gorunur(ara)) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          setter.call(ara, veri.referansDosya);
          ara.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const eslesenler = () => [...document.querySelectorAll('[role="option"]')]
          .filter((el) => gorunur(el) && el.querySelector(".asset-title")?.textContent.trim() === veri.referansDosya);
        for (let i = 0; !eslesenler().length && i < 50; i++) await bekle(100);
        const secenek = tek(eslesenler(), "Flow referansı " + veri.referansDosya);
        // Seçenek tıklaması bazı Flow durumlarında çipi doğrudan ekliyor.
        taslakDegisti = true;
        secenek.click();
        for (let i = 0; !buton("İçerik öğesi") && i < 50; i++) {
          const onizleme = [...document.querySelectorAll('img[alt]')]
            .some((img) => gorunur(img) && img.getAttribute("alt") === veri.referansDosya + " önizlemesi");
          const istemeEkle = buton("İsteme ekle");
          if (onizleme && istemeEkle && !istemeEkle.disabled) {
            istemeEkle.click();
            taslakDegisti = true;
            break;
          }
          await bekle(100);
        }
        for (let i = 0; !buton("İçerik öğesi") && i < 30; i++) await bekle(100);
        if (!buton("İçerik öğesi")) hata("Flow referansı istem kutusunda görünmüyor");
        taslakDegisti = true;
      }
      return { ok: true };
    }

    const gorunenMetin = () => String(editor.textContent || "").replace(/\s+/g, " ").trim();
    const beklenenMetin = veri.prompt.replace(/\s+/g, " ").trim();
    if (islem === "dogrula") {
      for (let i = 0; (gorunenMetin() !== beklenenMetin || olustur.disabled
        || olustur.getAttribute("aria-disabled") === "true") && i < 50; i++) await bekle(100);
    }
    if (gorunenMetin() !== beklenenMetin) {
      hata("Flow istem kutusu promptu kabul etmedi (beklenen " + beklenenMetin.length
        + ", görünen " + gorunenMetin().length + " karakter)");
    }
    if (olustur.disabled || olustur.getAttribute("aria-disabled") === "true") {
      hata("Flow üretim düğmesi gerçek metin girişinden sonra da etkinleşmedi");
    }
    if (islem === "dogrula") return { ok: true };
    // Izgara başa alınması sürebilir (~3 sn): önce o, SONRA düğme ölçülür ve denetlenir ki
    // dönen nokta denetlenen noktanın ta kendisi olsun.
    await basaKaydir();
    await bekle(300);
    if (gorunenMetin() !== beklenenMetin || olustur.disabled || olustur.getAttribute("aria-disabled") === "true") {
      hata("Flow istem kutusu veya üretim düğmesi kararlı değil; üretim başlatılmadı");
    }
    // Gizli sekme engel değil (ölçüldü: gizli sekmede üretim başladı ve sonuç okundu). Odak
    // gerekir; pencere öne gelmese de hata ayıklayıcının odak taklidi bunu sağlar.
    if (typeof document.hasFocus === "function" && !document.hasFocus()) {
      hata("Flow sayfası odakta değil (odak taklidi tutmadı); üretim başlatılmadı");
    }
    const dikdortgen = olustur.getBoundingClientRect();
    const x = dikdortgen.left + dikdortgen.width / 2;
    const y = dikdortgen.top + dikdortgen.height / 2;
    if (!dikdortgen.width || !dikdortgen.height || x < 0 || y < 0
      || (typeof window !== "undefined" && (x > window.innerWidth || y > window.innerHeight))) {
      hata("Flow üretim düğmesi pencerenin dışında; üretim başlatılmadı");
    }
    const hedef = document.elementFromPoint(x, y);
    if (!hedef || (hedef !== olustur && !olustur.contains(hedef))) {
      hata("Flow üretim düğmesi tıklanabilir konumda değil; üretim başlatılmadı");
    }
    let onceki = gorunenIdler();
    for (let i = 0; !onceki.length && i < 20; i++) {
      await bekle(500);
      onceki = gorunenIdler();
    }
    return { ok: true, x, y, oncekiIds: onceki, oncekiKareler: kareler().map(({ key, failed }) => ({ key, failed })) };
  } catch (e) {
    const mesaj = String(e?.message || e);
    let temizlendi = true;
    if (!basladi) {
      if (taslakDegisti) {
        temizlendi = false;
        try {
          buton("İstemi temizle")?.click();
          for (let i = 0; i < 30; i++) {
            const aktifEditor = document.querySelector('.ProseMirror[contenteditable="true"]');
            if (!aktifEditor?.textContent.trim() && !document.querySelector('button[aria-label="İçerik öğesi"]')) {
              temizlendi = true;
              break;
            }
            await bekle(100);
          }
        } catch {}
      }
      try {
        const ekle = buton("İçerik öğelerini istem kutusuna ekle");
        if (ekle?.getAttribute("aria-expanded") === "true") ekle.click();
      } catch {}
    }
    const hataMetni = mesaj + (temizlendi ? "" : " · Flow taslağı kalmış olabilir");
    return { ok: false, hata: basladi && !/^FLOW_(BELIRSIZ|RED|ENGEL):/.test(hataMetni) ? "FLOW_BELIRSIZ: " + hataMetni : hataMetni };
  }
}
