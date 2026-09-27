// Flow BOQ frontend protocol, observed 2026-09-12 (build 20260909.10_p0).
// Runs in MAIN world: credentials stay in the Flow page, never in extension storage/logs.
// Keep this function self-contained: Chrome serializes it without module scope.
export async function sayfadaFlowRpc(islem, veri) {
  let uretimGonderildi = false;
  const proto = (alanlar) => {
    const a = [];
    for (const [k, v] of Object.entries(alanlar)) if (v !== undefined) a[Number(k) - 1] = v;
    return a;
  };
  const hata = (mesaj) => { throw new Error(mesaj); };
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const { projectId } = veri;
    if (location.protocol !== "https:" || location.hostname !== "flow.google.com"
      || !location.pathname.split("/").includes(projectId)) hata("oturum: seçili Flow projesi açık değil");
    // Read only the page's own request context. No Labs token, cookie extraction or token logging.
    const wiz = window.WIZ_global_data;
    if (!wiz?.SNlM0e || !wiz?.cfb2h || !wiz?.FdrFJe) hata("oturum: Flow sayfa bağlamı hazır değil; proje sekmesini yenile");
    const endpoint = new URL("/_/AiSandboxAngularFrontend/data/batchexecute", location.origin);
    const yanitCoz = (text, rpcId) => {
      const frames = [];
      const visit = (a) => {
        if (!Array.isArray(a)) return;
        if (a[0] === "wrb.fr" && a[1] === rpcId) frames.push(a);
        else for (const v of a) if (Array.isArray(v)) visit(v);
      };
      for (const line of String(text).replace(/^\)\]\}'\s*/, "").split(/\r?\n/)) {
        if (!line.trim() || /^\d+$/.test(line.trim())) continue;
        try { visit(JSON.parse(line)); } catch { hata("Flow RPC yanıtı ayrıştırılamadı"); }
      }
      if (frames.length !== 1) hata("Flow RPC yanıtı eksik veya birden fazla: " + rpcId);
      const frame = frames[0];
      if (typeof frame[2] !== "string") {
        // wrb.fr field 6 carries google.rpc.Status when the RPC was rejected.
        const status = Array.isArray(frame[5]) ? Number(frame[5][0]) : 0;
        if ([3, 7, 8, 16].includes(status)) {
          uretimGonderildi = false;
          // Status mesajı gerekçeyi taşır (ör. reCAPTCHA / olağandışı etkinlik); kodu tek başına ayırt etmez.
          let neden = "";
          try { neden = JSON.stringify(frame[5].slice(1)).slice(0, 300); } catch { neden = ""; }
          if (neden === "[]") neden = "";
          if (/extension_hijack_detected|UNUSUAL_ACTIVITY/i.test(neden)) {
            hata("FLOW_ENGEL: Flow eklenti kaynaklı reCAPTCHA çağrısını reddetti (" + status + ")");
          }
          if (status === 7 || status === 16) hata("oturum: Flow RPC erişimi reddedildi (" + status + ")" + (neden ? ": " + neden : ""));
          if (status === 8) hata("Flow quota: üretim limiti doldu");
          hata("Flow RPC istek biçimi reddedildi (3)");
        }
        hata("Flow RPC sonucu yok: " + rpcId);
      }
      try { return JSON.parse(frame[2]); } catch { hata("Flow RPC içerik biçimi değişmiş: " + rpcId); }
    };
    // Süre RPC'ye göre: küçük okuma çağrıları 20 sn; referans yükleme MB'larca base64 taşıdığı için
    // yavaş yükleme hızında 20 sn'yi aşıyordu ve önbelleğe yazılamadığından her grupta tekrar ediyordu.
    const rpc = async (rpcId, payload, uretim = false, sureMs = 20000) => {
      const sure = uretim ? (veri.timeoutMs || 180000) : sureMs;
      const url = new URL(endpoint);
      url.search = new URLSearchParams({
        rpcids: rpcId, "source-path": location.pathname, bl: wiz.cfb2h,
        "f.sid": String(wiz.FdrFJe), hl: document.documentElement.lang || "en",
        _reqid: String(Math.floor(Math.random() * 900000) + 100000), rt: "c",
      }).toString();
      const authuser = new URLSearchParams(location.search).get("authuser");
      if (authuser !== null) url.searchParams.set("authuser", authuser);
      const body = new URLSearchParams({
        "f.req": JSON.stringify([[[rpcId, JSON.stringify(payload), null, "generic"]]]),
        at: wiz.SNlM0e,
      }).toString();
      const response = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url.href);
        xhr.setRequestHeader("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
        xhr.timeout = sure;
        xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
        xhr.onerror = () => reject(new Error("Flow RPC ağ bağlantısı kesildi"));
        xhr.ontimeout = () => reject(new Error("Flow RPC zaman aşımı (" + rpcId + ", " + Math.round(sure / 1000) + " sn)"));
        xhr.onabort = () => reject(new Error("Flow RPC bağlantısı iptal edildi"));
        if (uretim) uretimGonderildi = true;
        xhr.send(body);
      });
      if ([400, 401, 403, 429].includes(response.status)) {
        uretimGonderildi = false;
        if (/extension_hijack_detected|UNUSUAL_ACTIVITY/i.test(response.text)) {
          hata("FLOW_ENGEL: Flow eklenti kaynaklı reCAPTCHA çağrısını reddetti (HTTP " + response.status + ")");
        }
        if (response.status === 401 || response.status === 403) hata("oturum: Flow RPC erişimi reddedildi (HTTP " + response.status + ")");
        if (response.status === 429) hata("Flow rate limit: HTTP 429");
        hata("Flow RPC istek biçimi reddedildi (HTTP 400)");
      }
      if (response.status !== 200) hata("Flow RPC HTTP " + response.status);
      return yanitCoz(response.text, rpcId);
    };
    const recaptcha = async (action) => {
      const key = wiz.xZbWve;
      if (!key) hata("oturum: Flow reCAPTCHA site anahtarı bulunamadı");
      const son = Date.now() + 15000;
      while (!window.grecaptcha?.enterprise && Date.now() < son) await bekle(200);
      if (!window.grecaptcha?.enterprise) hata("oturum: Flow reCAPTCHA hazır değil");
      let zamanlayici;
      const token = await Promise.race([
        window.grecaptcha.enterprise.execute(key, { action }),
        new Promise((_, reject) => { zamanlayici = setTimeout(() => reject(new Error("Flow reCAPTCHA zaman aşımı")), 15000); }),
      ]).finally(() => clearTimeout(zamanlayici));
      if (!token) hata("oturum: Flow reCAPTCHA jetonu boş");
      return proto({ 1: token, 2: 1 });
    };
    const context = (rc) => proto({ 2: 22, 6: projectId, 11: rc });
    // En-boy kodu (ImageAspectRatio): 3 = yatay 16:9 (canlı doğrulandı), 2 = dikey 9:16 (aynı enum'un
    // PORTRAIT değeri; model desteği aşağıda KREDİSİZ kontrol edilir, sonuç boyutu medya adımında
    // doğrulanır). Başka değer gelirse yatay kalınır.
    const enBoyKodu = veri.enBoy === "dikey" ? 2 : 3;
    const enBoyAdi = enBoyKodu === 2 ? "9:16" : "16:9";
    const modelSec = async (referansli) => {
      // GetModels -> config(field 1) -> image families(field 6).
      const models = await rpc("HTrJv", []);
      const aileler = models?.[0]?.[5];
      if (!Array.isArray(aileler)) hata("Flow görsel model listesi okunamadı");
      const normalize = (s) => String(s || "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
      const ad = normalize(veri.model || "Nano Banana 2");
      const aile = aileler.find((a) => normalize(a?.[0]) === ad || normalize(a?.[3]) === ad);
      const gereken = referansli ? [1, 3] : [1];
      const model = aile?.[1]?.find((u) => typeof u?.[0] === "string"
        && u?.[13]?.[0]?.includes(enBoyKodu)
        && u?.[8]?.[0]?.some((o) => Array.isArray(o?.[0])
          && o[0].length === gereken.length && gereken.every((n) => o[0].includes(n))));
      if (!model) hata("Flow seçili model için " + enBoyAdi + (referansli ? " referanslı" : "") + " üretim seçeneği bulunamadı");
      return { key: model[0], ad: aile[0] };
    };
    if (islem === "saglik") {
      const project = await rpc("ngNC2", ["tools/PINHOLE/projects/" + projectId]);
      if (!String(project?.[0] || "").endsWith(projectId)) hata("oturum: Flow proje erişimi doğrulanamadı");
      const model = await modelSec(false);
      if (!wiz.xZbWve || !window.grecaptcha?.enterprise) hata("oturum: Flow reCAPTCHA hazır değil");
      return { ok: true, tani: "Flow RPC · proje erişimi ✓ · " + model.ad + " · " + enBoyAdi, model: model.key };
    }
    if (islem === "referans") {
      if (!veri.base64 || !/^image\//.test(veri.mimeType)) hata("Flow referans dosyası geçersiz");
      const cc = context(await recaptcha("UPLOAD_IMAGE"));
      const response = await rpc("maseQ", proto({
        1: cc, 2: veri.base64, 3: veri.mimeType, 4: true, 8: false, 9: veri.fileName,
      }), false, 120000);
      const name = response?.[0]?.[0];
      if (typeof name !== "string" || !name) hata("Flow referans yanıtında media name yok");
      return { ok: true, name };
    }
    if (islem !== "uret" || !Array.isArray(veri.promptlar) || !veri.promptlar.length
      || veri.promptlar.some((p) => typeof p !== "string" || !p.trim())) hata("Flow üretim promptları boş veya geçersiz");
    const refs = veri.referanslar || [];
    const model = await modelSec(refs.length > 0);
    const cc = context(await recaptcha("IMAGE_GENERATION"));
    // BatchGenerateImages fields: requests=2, useNewMedia=3, context=4, generationContext=5.
    // Image request: references=3, seed=4, aspect=5, modelKey=6, context=8, prompt=9.
    const requests = veri.promptlar.map((p) => proto({
      3: refs.map((name) => proto({ 1: name, 5: 1 })),
      4: Math.floor(Math.random() * 2147483647), 5: enBoyKodu, 6: model.key,
      8: cc, 9: [[[p]]],
    }));
    const response = await rpc("ogiZ0b", proto({
      2: requests, 3: true, 4: cc, 5: [crypto.randomUUID()],
    }), true);
    const media = response?.[0];
    if (!Array.isArray(media) || media.length !== requests.length) hata("Flow üretim yanıt sayısı uyuşmuyor");
    const kalemler = media.map((m) => {
      // Media.image(field 7).generatedImage(field 1): fifeUrl=14, prompt=8.
      const image = m?.[6]?.[0];
      const url = image?.[13];
      if (typeof url !== "string" || !/^https:\/\//.test(url)) hata("Flow üretim yanıtında görsel URL'si yok");
      return { url, prompt: typeof image[7] === "string" ? image[7] : null };
    });
    return { ok: true, kalemler, model: model.key };
  } catch (e) {
    const mesaj = String(e?.message || e);
    return { ok: false, hata: (uretimGonderildi ? "FLOW_BELIRSIZ: " : "") + mesaj };
  }
}
