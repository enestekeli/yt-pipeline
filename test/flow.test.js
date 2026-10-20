import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import { flowProjeCoz, flowUrlCoz } from "../yt-extension/lib/flow-url.js";
import { flowTabHazirla, tamYuklenmeyiBekle, saglik, uretCoklu, flowRpaBosSonucuOnayla, flowRpaKurtarmaAdayi, flowRpaUretileniBagla, OTURUM_UCLARI, yetkiHatasi, _labsBaglamiYokAyarla, promptuFlowIcinTemizle, sahneHarfi, sahneReferansi, flowTamBoyutUrl, flowGorselIndir, _pencereBeklemeAyarla, _rpaSekmeYenilemeAyarla, _rpaEszamanliAyarla, flowKareleriEslestir, flowMedyaUrl, flowMedyaKimligi, olagandisiSay } from "../yt-extension/adapters/flow.js";
import { sayfadaFlowRpc } from "../yt-extension/adapters/flow-rpc.js";
import { sayfadaFlowRpa, sayfadaFlowGorselAl, sayfadaFlowMedyaAdresi } from "../yt-extension/adapters/flow-rpa.js";
import { hataSinifla, SINIF } from "../yt-extension/lib/orkestra.js";
import { readFileSync } from "node:fs";
import * as artifact from "../yt-extension/lib/artifact.js";

const id = "11111111-2222-3333-4444-555555555555";
const eski = `https://labs.google/fx/tools/flow/project/${id}`;
const yeni = `https://flow.google.com/project/${id}`;

function sekmeler(liste) {
  const dinleyiciler = new Set();
  const acilan = [];
  const api = chromeKur();
  api.tabs = {
    query: async ({ url }) => typeof url === "string" ? liste.filter((t) => t.url.startsWith("https://labs.google/")) : liste,
    get: async (tabId) => [...liste, ...acilan].find((t) => t.id === tabId),
    update: async (tabId, deger) => {
      const tab = [...liste, ...acilan].find((t) => t.id === tabId);
      if (!tab) throw new Error("sekme bulunamadı");
      if (deger.active) {
        for (const t of [...liste, ...acilan]) if (t.windowId === tab.windowId) t.active = false;
      }
      Object.assign(tab, deger);
      return tab;
    },
    create: async ({ url }) => {
      const tab = { id: 100, url, status: "complete" };
      acilan.push(tab);
      return tab;
    },
    reload: async (tabId) => {
      const tab = [...liste, ...acilan].find((t) => t.id === tabId);
      if (!tab) throw new Error("sekme bulunamadı");
      tab.status = "complete";
    },
    onUpdated: { addListener: (f) => dinleyiciler.add(f), removeListener: (f) => dinleyiciler.delete(f) }
  };
  api.debugger = {
    attach: async () => {},
    sendCommand: async () => {},
    detach: async () => {},
  };
  api.windows = { update: async (windowId, deger) => ({ id: windowId, ...deger }) };
  return { api, acilan, dinleyiciler };
}

export default async function calistir() {
  // Aşağıdaki testlerin çoğu sıralı gönderimi (tık → sonuç → tık) modelliyor; eşzamanlı
  // gönderim kendi grubunda ("Flow — eşzamanlı gönderim") açıkça 3 ile sınanıyor.
  _rpaEszamanliAyarla(1);
  grup("Flow — yetki hatası sınıflandırması");

  // Hesap yeni Flow arayüzüne taşınınca eski REST ucu 401 veriyor ve BU TEKRARLANABİLİR
  // DEĞİL: her batch aynı sonucu verir. Eskiden GENEL sınıfına düşüp 61 batch boyunca
  // deneniyordu. Ölçüldü: labs.google proje adresi flow.google.com'a yönleniyor.
  await test("Labs bağlamı yokken 401 TEKRARLANMAZ — operatör çağrılır", () => {
    _labsBaglamiYokAyarla(false);
    const normal = yetkiHatasi("görsel üretimi", 401, "a@b.com");
    esit(hataSinifla(normal), SINIF.OTURUM, "yetki hatası otomatik tekrar yerine operatör müdahalesi istemeli");
    dogru(/Flow projesinin sahibi/.test(normal), "hesap/proje uyuşmazlığı açıkça söylenmeli");
    dogru(/Otomatik tekrar bunu çözmez/.test(normal), "tekrarın işe yaramayacağı söylenmeli");

    _labsBaglamiYokAyarla(true);
    const gocmus = yetkiHatasi("görsel üretimi", 401, "a@b.com");
    esit(hataSinifla(gocmus), SINIF.OTURUM, "Labs yokken otomatik tekrar DURMALI");
    dogru(/YENİ arayüze taşınmış/.test(gocmus), "sebep acikca soylenmeli");
    dogru(/üretim düğmesi/i.test(gocmus), "yeni arayüz yolu söylenmeli");
    dogru(!/elle|storyboard/i.test(gocmus), "elle yukleme onerilmemeli");
    dogru(/HER denemede/.test(gocmus), "tekrarin ise yaramayacagi soylenmeli");
    _labsBaglamiYokAyarla(false);
  });

  grup("Flow — prompt temizliği");

  await test("operatör notları Flow'a gitmez: numara, etiket, sahne tipi harfi", () => {
    const stil = "Hand-painted watercolor on white paper.";
    esit(promptuFlowIcinTemizle(`12. Peter at the fire (B) tight close-up. A weary fisherman warms his hands. ${stil}`),
      `Peter at the fire tight close-up. A weary fisherman warms his hands. ${stil}`);
    esit(promptuFlowIcinTemizle("3. [yanan lamba] (I) single object centered. A clay lamp."),
      "(I) single object centered. A clay lamp.".replace("(I) ", ""));
    // Sahne içindeki parantezlere dokunulmaz: tek harf DEĞİL ya da satır başında değil.
    const korunan = "Two readings compared (F) two panels. A scroll quoted (NIV) beside a wide shot (two panels).";
    esit(promptuFlowIcinTemizle(korunan), "Two readings compared two panels. A scroll quoted (NIV) beside a wide shot (two panels).");
    esit(promptuFlowIcinTemizle("A lamp on a table, no text."), "A lamp on a table");
  });

  await test("sahne tipi harfi okunur; profil eşlemesi harfe göre referans seçer", () => {
    esit(sahneHarfi("12. Peter at the fire (B) tight close-up."), "B");
    esit(sahneHarfi("3. [yanan lamba] (I) single object centered."), "I");
    esit(sahneHarfi("A scroll quoted (NIV) beside a lamp."), null);
    esit(sahneHarfi("A lamp on a table."), null);
    const format = { sahneReferanslari: { A: "stil-A.png", C: "stil-C.png" } };
    esit(sahneReferansi("Woman at the window (A) wide shot.", format), "stil-A.png");
    esit(sahneReferansi("The word (C) three steps.", format), "stil-C.png");
    // Eşlemede olmayan harf, harfsiz prompt ve eşlemesiz profil → varsayılan stil referansı (null).
    esit(sahneReferansi("A face (B) close-up.", format), null);
    esit(sahneReferansi("A lamp on a table.", format), null);
    esit(sahneReferansi("Woman at the window (A) wide shot.", {}), null);
    // Liste: aynı prompt hep aynı referansı alır; farklı promptlar listeye dağılır.
    const liste = { sahneReferanslari: { A: ["a1.jpg", "a2.jpg", "a3.jpg"], B: [] } };
    const p1 = "Woman at the window (A) wide shot.";
    esit(sahneReferansi(p1, liste), sahneReferansi(p1, liste), "aynı prompt aynı referans");
    const secilen = new Set(Array.from({ length: 30 }, (_, i) => sahneReferansi(`Scene ${i} (A) wide shot.`, liste)));
    esit(secilen.size, 3, "30 farklı A karesi üç referansın hepsine dağılmalı");
    esit(sahneReferansi("A face (B) close-up.", liste), null, "boş liste varsayılana düşer");
  });

  grup("Flow — proje bağlantısı ve sekme hazırlığı");
  await test("gerçek tarayıcı girdisi için debugger izni manifest'te tanımlı", () => {
    const manifest = JSON.parse(readFileSync(new URL("../yt-extension/manifest.json", import.meta.url), "utf8"));
    dogru(manifest.permissions.includes("debugger"));
  });
  await test("eski, kısa, yerelleştirilmiş ve çoğul proje yolları", () => {
    for (const url of [eski, yeni, `https://labs.google/fx/tr/tools/flow/project/${id}/edit?asset=abc#preview`, `https://labs.google/fx/flow/projects/${id}`]) {
      esit(flowProjeCoz(url).projectId, id);
      esit(flowProjeCoz(url).projectUrl, url);
    }
  });
  await test("URL kayıtlı eski kimliği düzeltir; yalnızca kimlik de kabul edilir", () => {
    esit(flowProjeCoz(yeni, "eski-id").projectId, id);
    esit(flowProjeCoz("", id), { projectUrl: yeni, projectId: id });
    esit(flowProjeCoz(id), { projectUrl: yeni, projectId: id });
    esit(flowProjeCoz(""), { projectUrl: "", projectId: "" });
  });
  await test("başka araç, paylaşım, sorgu UUID'si ve bozuk adres proje sayılmaz", async () => {
    for (const url of [`https://evil.example/project/${id}`, `https://labs.google/fx/tools/whisk/project/${id}`, `https://labs.google/fx/tools/flow/shared/tool/${id}`, `https://labs.google/fx/tools/flow?project=${id}`, `${eski}oops`, `http://labs.google/fx/tools/flow/project/${id}`]) {
      esit(flowUrlCoz(url), null);
      await patlar(() => flowProjeCoz(url, id), /geçersiz/);
    }
  });
  await test("yükleme olayı önceden geldiyse mevcut complete durumunu kullanır", async () => {
    const { dinleyiciler } = sekmeler([{ id: 1, status: "complete", url: eski }]);
    await tamYuklenmeyiBekle(1, 0);
    esit(dinleyiciler.size, 0);
  });
  await test("yükleniyor durumunda complete olayını bekler", async () => {
    const { dinleyiciler } = sekmeler([{ id: 1, status: "loading", url: eski }]);
    const bekle = tamYuklenmeyiBekle(1, 0);
    await Promise.resolve();
    esit(dinleyiciler.size, 1);
    for (const f of dinleyiciler) f(1, { status: "complete" });
    await bekle;
    esit(dinleyiciler.size, 0);
  });
  await test("kapanan sekmenin hatası dinleyiciyi temizler", async () => {
    const { api, dinleyiciler } = sekmeler([]);
    api.tabs.get = async () => { throw new Error("No tab"); };
    await patlar(() => tamYuklenmeyiBekle(1, 0), /No tab/);
    esit(dinleyiciler.size, 0);
  });
  await test("aynı projenin yeni adresli sekmesini yeniden kullanır", async () => {
    const { acilan } = sekmeler([{ id: 7, status: "complete", url: yeni }]);
    esit(await flowTabHazirla(eski, id), 7);
    esit(acilan.length, 0);
  });
  await test("sorguda UUID geçen başka sekmeye dokunmadan proje açar", async () => {
    const { acilan } = sekmeler([{ id: 2, status: "complete", url: `https://labs.google/fx/tools/whisk?ref=${id}` }]);
    esit(await flowTabHazirla(yeni, id), 100);
    esit(acilan[0].url, yeni);
  });
  await test("giriş sayfasına yönlenme üretim öncesi hata verir", async () => {
    const { api } = sekmeler([{ id: 3, status: "complete", url: eski }]);
    api.tabs.get = async () => ({ id: 3, status: "complete", url: "https://labs.google/fx/tools/flow" });
    await patlar(() => flowTabHazirla(eski, id), /seçili projeyi açmadı/);
  });
  // Jeton ARKA PLANDA alindigi icin sekmenin hangi on yuzde oldugu artik onemli degil.
  // Eski surumde oturum kodu sayfaya enjekte ediliyordu ve sekme yeni Angular arayuzune
  // dustugunde jeton bulunamiyordu; bu iki test o ayrimi sabitliyor.
  function oturumUcuTakli(cevap) {
    const eski = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (!OTURUM_UCLARI.includes(String(url))) throw new Error("beklenmeyen istek: " + url);
      return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => cevap };
    };
    return () => { globalThis.fetch = eski; };
  }

  await test("sağlık denetimi yeni Flow arayüzünde Labs jetonu istemeden RPA canary çalıştırır", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: "" } } });
    const eskiFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error("yeni Flow canary Labs oturum ucunu çağırmamalı"); };
    let enjekteEdilenTab = null;
    api.scripting = { executeScript: async ({ target, func }) => {
      enjekteEdilenTab = await api.tabs.get(target.tabId);
      esit(func, sayfadaFlowRpa);
      return [{ result: { ok: true, tani: "Flow arayüzü · istem kutusu ve üretim düğmesi hazır" } }];
    } };
    try {
      const sonuc = await saglik();
      dogru(sonuc.ok, "canary yeşil olmalı: " + sonuc.tani);
      dogru(sonuc.tani.includes("Flow arayüzü"), "yeni RPA canary tanısı dönmeli");
      dogru(enjekteEdilenTab.url.startsWith("https://flow.google.com/"),
        "yeni arayüzde enjeksiyon Flow sekmesine yapılmalı: " + enjekteEdilenTab.url);
    } finally { globalThis.fetch = eskiFetch; }
  });

  await test("eski Labs arayüzünde jeton hâlâ sayfadan DEĞİL arka plandan gelir", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: eski }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: eski, projectId: id } } });
    // Oturum ucu düşerse canary KIRMIZI olmalı ve sebebi jeton diye adlandırmalı — sekmeyi
    // suçlamamalı. Eskiden bu durum "oturum ucu bulunamadı" diye adres sorunu gibi görünüyordu.
    const geriAl = oturumUcuTakli({});
    api.scripting = { executeScript: async () => [{ result: { ok: true, tani: "grecaptcha hazır" } }] };
    try {
      const sonuc = await saglik();
      dogru(!sonuc.ok, "Labs REST yolu jeton yokken kırmızı olmalı");
      dogru(/jeton/.test(sonuc.tani), "sebep jeton olarak adlandırılmalı: " + sonuc.tani);
    } finally { geriAl(); }
  });

  grup("Flow — yeni batchexecute RPC");

  function rpcText(rpcId, payload) {
    return ")]}'\n\n" + JSON.stringify([["wrb.fr", rpcId, JSON.stringify(payload)]]);
  }

  function modelPayload() {
    const usage = [];
    usage[0] = "nano2-backend-key";
    usage[8] = [[[[1]], [[1, 3]]]];
    usage[13] = [[3]];
    const aile = [];
    aile[0] = "Nano Banana 2";
    aile[1] = [usage];
    aile[3] = "NANO_BANANA_2";
    const config = [];
    config[5] = [aile];
    return [config];
  }

  async function rpcDeneme(islem, veri, davranis) {
    const eski = {
      window: globalThis.window,
      location: globalThis.location,
      document: globalThis.document,
      XMLHttpRequest: globalThis.XMLHttpRequest,
    };
    const istekler = [];
    globalThis.location = {
      protocol: "https:",
      hostname: "flow.google.com",
      origin: "https://flow.google.com",
      pathname: "/project/" + id,
      search: "",
    };
    globalThis.document = { documentElement: { lang: "tr" } };
    globalThis.window = {
      WIZ_global_data: { SNlM0e: "at-token", cfb2h: "build-label", FdrFJe: "sid", xZbWve: "site-key" },
      grecaptcha: { enterprise: { execute: async () => "recaptcha-token" } },
    };
    globalThis.XMLHttpRequest = function () {
      this.headers = {};
      this.open = (method, url) => { this.method = method; this.url = url; };
      this.setRequestHeader = (k, v) => { this.headers[k.toLowerCase()] = v; };
      this.send = (body) => {
        const rpcId = new URL(this.url).searchParams.get("rpcids");
        const fReq = JSON.parse(new URLSearchParams(body).get("f.req"));
        const payload = JSON.parse(fReq[0][0][1]);
        istekler.push({ rpcId, payload, body, headers: this.headers, timeout: this.timeout });
        const cevap = davranis(rpcId, payload, istekler);
        this.status = cevap.status ?? 200;
        this.responseText = cevap.text ?? rpcText(rpcId, cevap.payload);
        this.onload();
      };
    };
    try {
      const seriFonksiyon = (0, eval)("(" + sayfadaFlowRpc.toString() + ")");
      const sonuc = await seriFonksiyon(islem, { projectId: id, ...veri });
      return { sonuc, istekler };
    } finally {
      globalThis.window = eski.window;
      globalThis.location = eski.location;
      globalThis.document = eski.document;
      globalThis.XMLHttpRequest = eski.XMLHttpRequest;
    }
  }

  await test("yeni RPC üretim isteği promptları ve referansları batchGenerateImages'e taşır", async () => {
    const { sonuc, istekler } = await rpcDeneme("uret", {
      promptlar: ["green cup", "blue bowl"],
      referanslar: ["media/style-ref"],
    }, (rpcId, payload) => {
      if (rpcId === "HTrJv") return { payload: modelPayload() };
      if (rpcId === "ogiZ0b") {
        const media = payload[1].map((req, i) => {
          esit(req[2][0][0], "media/style-ref", "referans media adı taşınmalı");
          esit(req[4], 3, "16:9 aspect enum kullanılmalı");
          esit(req[5], "nano2-backend-key", "dinamik model anahtarı kullanılmalı");
          const prompt = i === 0 ? "green cup" : "blue bowl";
          esit(req[8][0][0][0], prompt, "prompt proto alanına yazılmalı");
          const image = [];
          image[7] = prompt;
          image[13] = "https://example.test/image-" + i + ".png";
          const item = [];
          item[6] = [image];
          return item;
        });
        return { payload: [media] };
      }
      throw new Error("beklenmeyen rpc: " + rpcId);
    });
    dogru(sonuc.ok, "üretim başarılı olmalı: " + sonuc.hata);
    esit(sonuc.kalemler.map((x) => x.url), ["https://example.test/image-0.png", "https://example.test/image-1.png"]);
    esit(istekler.map((x) => x.rpcId), ["HTrJv", "ogiZ0b"]);
  });

  await test("üretim gönderildikten sonra bozuk RPC cevabı FLOW_BELIRSIZ olur", async () => {
    const { sonuc } = await rpcDeneme("uret", { promptlar: ["green cup"] }, (rpcId) => {
      if (rpcId === "HTrJv") return { payload: modelPayload() };
      if (rpcId === "ogiZ0b") return { text: ")]}'\n\nnot-json" };
      throw new Error("beklenmeyen rpc: " + rpcId);
    });
    dogru(!sonuc.ok, "bozuk üretim cevabı başarısız olmalı");
    dogru(/^FLOW_BELIRSIZ:/.test(sonuc.hata), "gönderilmiş üretim belirsiz sınıfa düşmeli: " + sonuc.hata);
  });

  await test("yeni Flow üretimi RPC yerine arayüz eylemine gider", async () => {
    const { api } = sekmeler([{ id: 5, status: "complete", url: yeni, active: false, windowId: 2 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let cagrilar = 0;
    const sira = [];
    const odaklamalar = [];
    let sekmeSuruklemeKilitli = true;
    const tabGuncelle = api.tabs.update;
    api.tabs.update = async (tabId, deger) => {
      odaklamalar.push(["tab", tabId, deger]);
      if (sekmeSuruklemeKilitli) {
        sekmeSuruklemeKilitli = false;
        throw new Error("Tabs cannot be edited right now (user may be dragging a tab).");
      }
      return tabGuncelle(tabId, deger);
    };
    api.windows.update = async (windowId, deger) => {
      odaklamalar.push(["window", windowId, deger]);
      return { id: windowId, ...deger };
    };
    api.debugger = {
      attach: async (hedef, surum) => { esit(hedef, { tabId: 5 }); esit(surum, "1.2"); sira.push("attach"); },
      sendCommand: async (_hedef, komut, deger) => {
        if (komut === "Input.insertText") {
          esit(deger, { text: "green cup" });
        } else if (komut === "Emulation.setFocusEmulationEnabled") {
          esit(deger, { enabled: true });
        } else {
          esit(komut, "Input.dispatchMouseEvent");
          dogru(["mouseMoved", "mousePressed", "mouseReleased"].includes(deger.type));
          esit({ x: deger.x, y: deger.y }, { x: 42, y: 24 });
          if (deger.type !== "mouseMoved") {
            esit({ button: deger.button, clickCount: deger.clickCount }, { button: "left", clickCount: 1 });
          }
        }
        sira.push(deger.type || komut);
      },
      detach: async () => { sira.push("detach"); },
    };
    api.scripting = { executeScript: async ({ func, world, args }) => {
      esit(func, sayfadaFlowRpa);
      esit(world, "ISOLATED");
      sira.push(args[0]);
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      cagrilar++;
      esit(args[1].prompt, "green cup");
      esit(args[1].oncekiIds, ["eski"]);
      esit(args[1].oncekiKareler, []);
      return [{ result: { ok: true, kalem: { url: "https://flow.google.com/asb/test", prompt: "green cup" } } }];
    } };
    esit(await uretCoklu(["green cup"]), ["https://flow.google.com/asb/test"]);
    esit(cagrilar, 1);
    esit(odaklamalar, [
      ["tab", 5, { active: true }], // Chrome'ın geçici sürükleme kilidi
      ["tab", 5, { active: true }], ["window", 2, { focused: true }],
      ["tab", 5, { active: true }], ["window", 2, { focused: true }],
      ["tab", 5, { active: true }], ["window", 2, { focused: true }],
    ]);
    // Her hata ayıklayıcı oturumunda sayfaya dokunmadan ÖNCE odak taklidi açılır; pencere
    // denetimi de taklitten SONRA yapılır ki arkadaki Chrome her görselde bekleme yemesin.
    esit(sira, ["hazirla", "attach", "Emulation.setFocusEmulationEnabled", "odakla", "Input.insertText", "detach", "dogrula",
      "attach", "Emulation.setFocusEmulationEnabled", "pencere", "tiklaHazirla", "mouseMoved", "mousePressed", "mouseReleased",
      "detach", "sonuc"]);
  });

  await test("pencere denetimi gizli ama odaklı sayfayı hazır sayar (görünürlük şart değil)", async () => {
    const eski = { location: globalThis.location, document: globalThis.document };
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    try {
      globalThis.document = { visibilityState: "hidden", hasFocus: () => true };
      const gizli = await sayfadaFlowRpa("pencere", { projectId: id });
      esit([gizli.ok, gizli.hazir], [true, true], "odak taklidi açıkken gizli sekme beklenmemeli");
      dogru(/hidden/.test(gizli.tani), "görünürlük tanıda kalmalı");
      globalThis.document = { visibilityState: "visible", hasFocus: () => false };
      esit((await sayfadaFlowRpa("pencere", { projectId: id })).hazir, false, "odaksız sayfa hazır sayılmamalı");
    } finally {
      globalThis.location = eski.location;
      globalThis.document = eski.document;
    }
  });

  // Sahada görüldü (2026-09-24): "Flow sekmesi görünür ve odakta değil" her denemede tekrarlandı.
  // Windows başka uygulama öndeyken Chrome'a odak vermiyor. Ölçüldü: gizli sekmede üretim
  // çalışıyor, odaksız sayfada yazı kutuya düşmüyor; odak taklidiyle düşüyor.
  await test("arkada kalan Flow penceresi işi durdurmaz: kısa denemeden sonra odak taklidiyle devam edilir", async () => {
    const { api } = sekmeler([{ id: 8, status: "complete", url: yeni, active: false, windowId: 3 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let pencereSorusu = 0, basma = 0, taklit = 0;
    let hazirOlacak = 3;
    api.debugger.sendCommand = async (_hedef, komut, deger) => {
      if (komut === "Input.dispatchMouseEvent" && deger.type === "mousePressed") basma++;
      if (komut === "Emulation.setFocusEmulationEnabled" && deger.enabled) taklit++;
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "pencere") {
        pencereSorusu++;
        return [{ result: { ok: true, hazir: pencereSorusu >= hazirOlacak, tani: "görünürlük: hidden; odak: false" } }];
      }
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") return [{ result: { ok: true, kalem: { url: "https://flow.google.com/asb/p" } } }];
      return [{ result: { ok: true } }];
    } };
    _pencereBeklemeAyarla(1000, 5);
    try {
      esit(await uretCoklu(["green cup"]), ["https://flow.google.com/asb/p"]);
      esit([pencereSorusu, basma], [3, 1], "pencere öne gelince beklemeden devam edilmeli");

      pencereSorusu = 0;
      basma = 0;
      taklit = 0;
      hazirOlacak = Infinity;
      _pencereBeklemeAyarla(30, 5);
      esit(await uretCoklu(["green cup"]), ["https://flow.google.com/asb/p"]);
      esit(basma, 1, "pencere hiç öne gelmese de üretim gönderilmeli");
      esit(taklit, 2, "yazma ve tıklama oturumlarının ikisinde de odak taklidi açılmalı");
      const uyari = (await api.storage.local.get("loglar")).loglar?.find((k) => /öne gelmedi/.test(k.mesaj));
      dogru(uyari && /odak taklidiyle devam/.test(uyari.mesaj), "operatöre ne olduğu söylenmeli");
    } finally {
      _pencereBeklemeAyarla(10000, 1000);
    }
  });

  await test("Flow proje kontrolleri geç açıldığında RPA sağlık denetimi bekler", async () => {
    const onceki = {
      document: globalThis.document,
      location: globalThis.location,
      getComputedStyle: globalThis.getComputedStyle,
    };
    const gorunum = { width: 100, height: 30 };
    const eleman = (ad) => ({
      getAttribute: (anahtar) => anahtar === "aria-label" ? ad : null,
      getBoundingClientRect: () => gorunum,
      textContent: "",
    });
    const editor = eleman("");
    const olustur = eleman("Oluşturmaya başla");
    const ayarlar = eleman("Ayarlar tetikleyicisi");
    let yoklama = 0;
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      querySelector: () => (++yoklama < 3 ? null : editor),
      querySelectorAll: (secici) => secici === "button" && yoklama >= 3 ? [olustur, ayarlar] : [],
    };
    try {
      const sonuc = await sayfadaFlowRpa("saglik", { projectId: id });
      dogru(sonuc.ok, sonuc.hata);
      dogru(yoklama >= 4, "kontroller iki ardışık yoklamada görünmeden hazır sayılmamalı");
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  await test("RPA sayfa fonksiyonu yüklenmiş Flow medyasını döndürür", async () => {
    const onceki = {
      document: globalThis.document,
      location: globalThis.location,
      getComputedStyle: globalThis.getComputedStyle,
    };
    const gorunum = { left: 10, top: 10, width: 100, height: 30 };
    const dugme = (ad, yazi = "") => ({
      textContent: yazi,
      disabled: false,
      getAttribute: (anahtar) => anahtar === "aria-label" ? ad : null,
      getBoundingClientRect: () => gorunum,
      click() {},
    });
    const editor = {
      textContent: "",
      getBoundingClientRect: () => gorunum,
      focus() { globalThis.document.activeElement = this; },
    };
    const olustur = dugme("Oluşturmaya başla");
    olustur.disabled = true;
    const ayarlar = dugme("Ayarlar tetikleyicisi");
    let ayarlarAcik = true;
    ayarlar.click = () => { ayarlarAcik = !ayarlarAcik; };
    const model = dugme("Model ailesi seçin", "Nano Banana 2");
    const resimUrl = "https://flow-content.google/image/test-media?Expires=1";
    const eskiUrl = "https://flow-content.google/image/eski-medya";
    const resim = (mediaId, url) => ({
      naturalWidth: 1376,
      currentSrc: url,
      src: url,
      getAttribute: (anahtar) => anahtar === "data-media-id" ? mediaId : null,
    });
    const resimler = [resim("eski-medya", eskiUrl)];
    resimler[0].naturalWidth = 0;
    let uretimSayisi = 0;
    olustur.click = () => {
      uretimSayisi++;
      editor.textContent = "";
      resimler.push(resim("gec-yuklenen-eski-medya", eskiUrl));
      resimler.unshift(resim("test-media", resimUrl), resim("test-media", resimUrl));
    };
    const radio = (ad) => ({
      textContent: ad,
      getBoundingClientRect: () => ayarlarAcik ? gorunum : { width: 0, height: 0 },
      getAttribute: (anahtar) => anahtar === "aria-checked" ? "true" : null,
      querySelector: (secici) => secici === ".toggle-text" ? { textContent: ad } : null,
    });
    const radyolar = ["Resim", "16:9", "x1"].map(radio);
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      querySelector: (secici) => secici === '.ProseMirror[contenteditable="true"]' ? editor : null,
      elementFromPoint: () => olustur,
      querySelectorAll: (secici) => ({
        button: [olustur, ayarlar, model],
        '[role="radio"]': radyolar,
        'img[data-media-id][src]': resimler,
        'img[data-media-id]': resimler,
      })[secici] || [],
      execCommand: () => { throw new Error("sahte DOM yazımı kullanılmamalı"); },
    };
    try {
      const hazirlaVeYaz = async (prompt, referansDosya = "") => {
        const veri = { projectId: id, prompt, enBoy: "yatay", referansDosya };
        const hazirlik = await sayfadaFlowRpa("hazirla", veri);
        dogru(hazirlik.ok, hazirlik.hata);
        const odak = await sayfadaFlowRpa("odakla", { projectId: id });
        dogru(odak.ok, odak.hata);
        editor.textContent = prompt;
        olustur.disabled = false;
        const dogrulama = await sayfadaFlowRpa("dogrula", veri);
        dogru(dogrulama.ok, dogrulama.hata);
        const oncekiUretim = uretimSayisi;
        const tiklama = await sayfadaFlowRpa("tiklaHazirla", veri);
        dogru(tiklama.ok, tiklama.hata);
        esit([tiklama.x, tiklama.y], [60, 25]);
        esit(uretimSayisi, oncekiUretim, "sayfa hazırlığı üretime basmamalı");
        olustur.click();
        return sayfadaFlowRpa("sonuc", { ...veri, oncekiIds: tiklama.oncekiIds, oncekiKareler: tiklama.oncekiKareler });
      };
      dogru((await sayfadaFlowRpa("saglik", { projectId: id })).ok);
      const sonuc = await hazirlaVeYaz("green cup");
      dogru(sonuc.ok, sonuc.hata);
      esit(sonuc.kalem.url, resimUrl);
      esit(sonuc.mediaId, "test-media");
      esit(uretimSayisi, 1);

      let seciciAcik = false, referansCipi = false;
      const ekle = dugme("İçerik öğelerini istem kutusuna ekle");
      ekle.getAttribute = (anahtar) => anahtar === "aria-label"
        ? "İçerik öğelerini istem kutusuna ekle" : anahtar === "aria-expanded" ? String(seciciAcik) : null;
      ekle.click = () => { seciciAcik = !seciciAcik; };
      const cip = dugme("İçerik öğesi");
      const temizle = dugme("İstemi temizle");
      temizle.click = () => { referansCipi = false; editor.textContent = ""; };
      const secenek = {
        getBoundingClientRect: () => gorunum,
        querySelector: (secici) => secici === ".asset-title" ? { textContent: "stil-referansi.png" } : null,
        click: () => { referansCipi = true; seciciAcik = false; },
      };
      olustur.disabled = true;
      olustur.click = () => {
        uretimSayisi++;
        editor.textContent = "";
        const yeniId = "referansli-medya-" + uretimSayisi;
        resimler.unshift(resim(yeniId, "https://flow-content.google/image/" + yeniId));
      };
      globalThis.document.querySelector = (secici) => secici === '.ProseMirror[contenteditable="true"]'
        ? editor : secici === 'button[aria-label="İçerik öğesi"]' && referansCipi ? cip : null;
      globalThis.document.querySelectorAll = (secici) => ({
        button: [olustur, ayarlar, model, ekle, ...(referansCipi ? [cip, temizle] : [])],
        '[role="radio"]': radyolar,
        '[role="option"]': seciciAcik ? [secenek] : [],
        'img[data-media-id][src]': resimler,
        'img[data-media-id]': resimler,
      })[secici] || [];
      const referansli = await hazirlaVeYaz("blue bowl", "stil-referansi.png");
      dogru(referansli.ok, referansli.hata);
      esit(referansli.mediaId, "referansli-medya-2");
      esit(uretimSayisi, 2);

      let onizlemeDenemesi = 0, detaySecili = false;
      secenek.click = () => { detaySecili = true; };
      const istemeEkle = dugme("İsteme ekle");
      istemeEkle.click = () => {
        dogru(onizlemeDenemesi >= 2, "eski önizleme varken ekleme yapılmamalı");
        referansCipi = true;
        seciciAcik = false;
      };
      const onizleme = {
        getBoundingClientRect: () => gorunum,
        getAttribute: (anahtar) => anahtar === "alt"
          ? (++onizlemeDenemesi < 2 ? "başka-görsel önizlemesi" : "stil-referansi.png önizlemesi") : null,
      };
      const oncekiTum = globalThis.document.querySelectorAll;
      globalThis.document.querySelectorAll = (secici) => secici === "button"
        ? [...oncekiTum(secici), ...(detaySecili ? [istemeEkle] : [])]
        : secici === "img[alt]" && detaySecili ? [onizleme] : oncekiTum(secici);
      olustur.disabled = true;
      const gecikmeli = await hazirlaVeYaz("red plate", "stil-referansi.png");
      dogru(gecikmeli.ok, gecikmeli.hata);
      esit(gecikmeli.mediaId, "referansli-medya-3");
      esit(uretimSayisi, 3);

      detaySecili = false;
      secenek.click = () => { referansCipi = true; seciciAcik = false; };
      let imlecDenemesi = 0;
      const paragraf = {};
      editor.lastElementChild = paragraf;
      globalThis.document.getSelection = () => ({
        removeAllRanges() {},
        addRange() { imlecDenemesi++; },
      });
      globalThis.document.createRange = () => ({
        selectNodeContents(hedef) { esit(hedef, paragraf); },
        collapse(son) { esit(son, false); },
      });
      const tekrarVeri = { projectId: id, prompt: "retry prompt", enBoy: "yatay", referansDosya: "stil-referansi.png" };
      olustur.disabled = true;
      dogru((await sayfadaFlowRpa("hazirla", tekrarVeri)).ok);
      dogru((await sayfadaFlowRpa("odakla", { projectId: id })).ok);
      editor.textContent = "retry prompt";
      const dugmeKapali = await sayfadaFlowRpa("dogrula", tekrarVeri);
      dogru(!dugmeKapali.ok && /gerçek metin girişinden sonra da etkinleşmedi/.test(dugmeKapali.hata));
      esit(uretimSayisi, 3, "görünen metin tek başına üretim başlatmamalı");
      olustur.disabled = false;
      dogru((await sayfadaFlowRpa("dogrula", tekrarVeri)).ok);
      const tekrarTiklama = await sayfadaFlowRpa("tiklaHazirla", tekrarVeri);
      dogru(tekrarTiklama.ok, tekrarTiklama.hata);
      olustur.click();
      const tekrar = await sayfadaFlowRpa("sonuc", { ...tekrarVeri, oncekiIds: tekrarTiklama.oncekiIds,
        oncekiKareler: tekrarTiklama.oncekiKareler });
      dogru(tekrar.ok, tekrar.hata);
      esit(tekrar.mediaId, "referansli-medya-4");
      esit(imlecDenemesi, 1);
      esit(uretimSayisi, 4);

      referansCipi = true;
      const mevcutTaslak = await sayfadaFlowRpa("hazirla", {
        projectId: id, prompt: "untouched draft", enBoy: "yatay", referansDosya: "stil-referansi.png",
      });
      dogru(!mevcutTaslak.ok && /referans görsel taslağı/.test(mevcutTaslak.hata));
      dogru(referansCipi, "önceden duran çip kullanıcı onayı olmadan silinmemeli");
      esit(uretimSayisi, 4);

      referansCipi = false;
      detaySecili = false;
      secenek.click = () => { referansCipi = true; throw new Error("seçim arızası"); };
      const secimHatasi = await sayfadaFlowRpa("hazirla", {
        projectId: id, prompt: "failed selection", enBoy: "yatay", referansDosya: "stil-referansi.png",
      });
      dogru(!secimHatasi.ok && /seçim arızası/.test(secimHatasi.hata));
      dogru(!referansCipi, "RPA'nın eklediği çip seçim hatasında temizlenmeli");
      dogru(!seciciAcik, "başarısız seçimden sonra açılır pencere kapanmalı");
      esit(uretimSayisi, 4);

      secenek.click = () => { referansCipi = true; seciciAcik = false; };
      const kismiVeri = { projectId: id, prompt: "partial prompt", enBoy: "yatay", referansDosya: "stil-referansi.png" };
      dogru((await sayfadaFlowRpa("hazirla", kismiVeri)).ok);
      dogru((await sayfadaFlowRpa("odakla", { projectId: id })).ok);
      editor.textContent = "partial";
      olustur.disabled = false;
      const kismi = await sayfadaFlowRpa("dogrula", kismiVeri);
      dogru(!kismi.ok && /beklenen 14, görünen 7 karakter/.test(kismi.hata));
      esit(uretimSayisi, 4);
      dogru((await sayfadaFlowRpa("temizle", kismiVeri)).ok);
      dogru(!referansCipi && !editor.textContent, "kısmi prompt ve referans temizlenmeli");
      editor.textContent = "blocked button";
      olustur.disabled = false;
      globalThis.document.hasFocus = () => false;
      const odaksiz = await sayfadaFlowRpa("tiklaHazirla", {
        projectId: id, prompt: "blocked button", enBoy: "yatay",
      });
      dogru(!odaksiz.ok && /odakta değil/.test(odaksiz.hata));
      delete globalThis.document.hasFocus;
      globalThis.document.elementFromPoint = () => null;
      const kapali = await sayfadaFlowRpa("tiklaHazirla", {
        projectId: id, prompt: "blocked button", enBoy: "yatay",
      });
      dogru(!kapali.ok && /tıklanabilir konumda değil/.test(kapali.hata));
      esit(uretimSayisi, 4);
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  // Sahada görüldü (2026-09-24): "… · Flow taslağı kalmış olabilir" — sonraki her deneme
  // kutudaki kendi yarım promptumuzu "taslak var" diye reddedip işi kilitliyordu.
  await test("kutuda kalan KENDİ yarım promptumuz temizlenir; başkasının metnine dokunulmaz", async () => {
    const onceki = { document: globalThis.document, location: globalThis.location, getComputedStyle: globalThis.getComputedStyle };
    const gorunum = { left: 10, top: 10, width: 100, height: 30 };
    const dugme = (ad, yazi = "") => ({ textContent: yazi, disabled: false, getBoundingClientRect: () => gorunum,
      getAttribute: (a) => a === "aria-label" ? ad : null, click() {} });
    const editor = { textContent: "", getBoundingClientRect: () => gorunum };
    let temizlemeSayisi = 0;
    const temizle = dugme("İstemi temizle");
    temizle.click = () => { temizlemeSayisi++; editor.textContent = ""; };
    const radyolar = ["Resim", "16:9", "x1"].map((ad) => ({ textContent: ad, getBoundingClientRect: () => gorunum,
      getAttribute: (a) => a === "aria-checked" ? "true" : null, querySelector: (q) => q === ".toggle-text" ? { textContent: ad } : null }));
    const olustur = dugme("Oluşturmaya başla"), ayarlar = dugme("Ayarlar tetikleyicisi"), model = dugme("Model ailesi seçin", "Nano Banana 2");
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      querySelector: (q) => q === '.ProseMirror[contenteditable="true"]' ? editor : null,
      querySelectorAll: (q) => ({ button: [olustur, ayarlar, model, ...(editor.textContent ? [temizle] : [])],
        '[role="radio"]': radyolar })[q] || [],
    };
    const veri = { projectId: id, prompt: "An old bearded man kneels at the bedside", enBoy: "yatay", referansDosya: "" };
    try {
      editor.textContent = "An old bearded man kne";
      const kendi = await sayfadaFlowRpa("hazirla", veri);
      dogru(kendi.ok, kendi.hata);
      esit([temizlemeSayisi, editor.textContent], [1, ""]);

      editor.textContent = "operatörün kendi notu";
      const baska = await sayfadaFlowRpa("hazirla", veri);
      dogru(!baska.ok && /metin taslağı var/.test(baska.hata), baska.hata);
      esit([temizlemeSayisi, editor.textContent], [1, "operatörün kendi notu"], "başkasının metni silinmemeli");
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  await test("Flow sonuç kutucuğu tek üretimi önizleme img kopyalarından ayırır", async () => {
    const onceki = {
      document: globalThis.document,
      location: globalThis.location,
      getComputedStyle: globalThis.getComputedStyle,
    };
    const gorunum = { width: 100, height: 100 };
    const editor = { textContent: "green cup" };
    const resim = (mediaId) => ({
      naturalWidth: 1024,
      currentSrc: "https://flow-content.google/image/" + mediaId,
      getAttribute: (ad) => ad === "data-media-id" ? mediaId : null,
    });
    const oldImg = resim("old");
    const newImg = resim("new");
    const kare = (img, failed = false, metin = "Flow rejected this image") => ({
      textContent: failed ? metin : "",
      getAttribute: (ad) => ad === "aria-label" ? "green cup" : null,
      getBoundingClientRect: () => gorunum,
      querySelector: (secici) => secici === "flow-error-tile, .error-tile" ? (failed ? {} : null)
        : secici === "img[data-media-id]" || secici === "img" ? img : null,
    });
    const eskiKare = kare(oldImg);
    let gorunenKareler = [kare(newImg), eskiKare];
    const temizle = {
      getAttribute: (ad) => ad === "aria-label" ? "İstemi temizle" : null,
      getBoundingClientRect: () => gorunum,
      textContent: "",
      click: () => { editor.textContent = ""; },
    };
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      visibilityState: "visible",
      hasFocus: () => true,
      querySelector: (secici) => secici === '.ProseMirror[contenteditable="true"]' ? editor : null,
      querySelectorAll: (secici) => ({
        "flow-grid-tile-container": gorunenKareler,
        "img[data-media-id]": [newImg, newImg, oldImg],
        button: [temizle],
      })[secici] || [],
    };
    const veri = { projectId: id, prompt: "green cup", oncekiIds: ["old"],
      oncekiKareler: [{ key: "old", failed: false }], timeoutMs: 1000, kutuTimeoutMs: 0 };
    try {
      const aday = await sayfadaFlowRpa("kurtarAday", { projectId: id });
      dogru(aday.ok, aday.hata);
      esit(aday.kalem.key, "new");
      esit(aday.kalem.caption, "green cup");
      esit(aday.kareAnahtarlari, ["new", "old"]);
      const sonuc = await sayfadaFlowRpa("sonuc", veri);
      dogru(sonuc.ok, sonuc.hata);
      esit(sonuc.mediaId, "new");
      esit(sonuc.kalem.url, newImg.currentSrc);

      gorunenKareler = [kare(null), eskiKare];
      editor.textContent = "green cup";
      setTimeout(() => { gorunenKareler = [kare(newImg), eskiKare]; }, 20);
      const gecDolan = await sayfadaFlowRpa("sonuc", { ...veri, kutuTimeoutMs: 1000 });
      dogru(gecDolan.ok, gecDolan.hata);
      esit(gecDolan.mediaId, "new");

      gorunenKareler = [kare(newImg)];
      editor.textContent = "green cup";
      const yenidenKullanilan = await sayfadaFlowRpa("sonuc", veri);
      dogru(yenidenKullanilan.ok, yenidenKullanilan.hata);
      esit(yenidenKullanilan.mediaId, "new");

      gorunenKareler = [kare(null, true), eskiKare];
      const ret = await sayfadaFlowRpa("sonuc", veri);
      dogru(!ret.ok && /Flow rejected this image/.test(ret.hata), ret.hata);
      dogru(/^FLOW_RED:/.test(ret.hata), "hata kutucuğu belirsiz değil kesin ret sayılmalı: " + ret.hata);

      gorunenKareler = [kare(null, true, "warningBaşarısız Olağan dışı etkinlikler tespit ettik."), eskiKare];
      const guvenlik = await sayfadaFlowRpa("sonuc", veri);
      dogru(!guvenlik.ok && /^FLOW_ENGEL:/.test(guvenlik.hata), "güvenlik reddi belirsiz sayılmamalı: " + guvenlik.hata);
      dogru(/güvenlik reddi/.test(guvenlik.hata), guvenlik.hata);

      gorunenKareler = [kare(resim("first")), kare(resim("second")), eskiKare];
      const fazla = await sayfadaFlowRpa("sonuc", veri);
      dogru(!fazla.ok && /birden fazla yeni sonuç kutucuğu/.test(fazla.hata), fazla.hata);

      gorunenKareler = [eskiKare];
      editor.textContent = "green cup";
      const bekliyor = await sayfadaFlowRpa("sonuc", { ...veri, araYoklama: true });
      dogru(!bekliyor.ok && bekliyor.bekliyor && /yeni sonuç kutucuğu açmadı/.test(bekliyor.tani));
      const bos = await sayfadaFlowRpa("sonuc", veri);
      dogru(!bos.ok && /yeni sonuç kutucuğu açmadı/.test(bos.hata), bos.hata);
      dogru(/odak: true/.test(bos.hata), bos.hata);
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  await test("arayüz grubunda tamamlanan prompt tekrar gönderilmez", async () => {
    const { api } = sekmeler([{ id: 6, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const cagrilar = [];
    let ikinciHazir = false;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: args[1].prompt === "blue bowl" && !ikinciHazir
        ? { ok: false, hata: "Flow referansı bulunamadı" }
        : { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      const prompt = args[1].prompt;
      cagrilar.push(prompt);
      return [{ result: { ok: true, kalem: { url: "https://flow.google.com/asb/" + prompt.replace(" ", "-") } } }];
    } };
    const secenekler = { rpaIslemId: "job-1:grup-0" };
    await patlar(() => uretCoklu(["green cup", "blue bowl", "red plate"], null, secenekler), /FLOW_ENGEL/);
    esit(cagrilar, ["green cup"]);
    ikinciHazir = true;
    esit(await uretCoklu(["green cup", "blue bowl", "red plate"], null, secenekler), [
      "https://flow.google.com/asb/green-cup",
      "https://flow.google.com/asb/blue-bowl",
      "https://flow.google.com/asb/red-plate",
    ]);
    esit(cagrilar, ["green cup", "blue bowl", "red plate"]);
  });

  await test("ilk sonuç yoklaması gecikse de aynı Flow üretimi ikinci kez tıklanmaz", async () => {
    const { api } = sekmeler([{ id: 18, status: "complete", url: yeni, windowId: 4 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let yoklama = 0, tiklama = 0;
    api.debugger.sendCommand = async (_hedef, komut, veri) => {
      if (komut === "Input.dispatchMouseEvent" && veri.type === "mousePressed") tiklama++;
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: {
        ok: true, x: 42, y: 24, oncekiIds: ["old"], oncekiKareler: [{ key: "old" }],
      } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      yoklama++;
      dogru(args[1].araYoklama, "sonuç kısa yoklamalarla izlenmeli");
      if (yoklama === 1) return [{ result: { ok: false, bekliyor: true, tani: "yeni sonuç kutucuğu açmadı" } }];
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/new" } } }];
    } };
    esit(await uretCoklu(["green cup"], null, { rpaIslemId: "job-yavas-sonuc" }),
      ["https://flow-content.google/image/new"]);
    esit([yoklama, tiklama], [2, 1]);
  });

  await test("uzun Flow serisinde başarılı aralıktan sonra sekme yenilenir", async () => {
    const { api } = sekmeler([{ id: 20, status: "complete", url: yeni, windowId: 4 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    _rpaSekmeYenilemeAyarla(3, 0, 0);
    let reload = 0, uretim = 0, saglik = 0;
    api.tabs.reload = async (tabId) => {
      const tab = await api.tabs.get(tabId);
      tab.status = "complete";
      reload++;
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: {
        ok: true, x: 42, y: 24, oncekiIds: ["old-" + uretim], oncekiKareler: [],
      } }];
      if (args[0] === "sonuc") {
        uretim++;
        return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/" + args[1].prompt.replace(" ", "-") } } }];
      }
      if (args[0] === "saglik") {
        saglik++;
        return [{ result: { ok: true, tani: "hazır" } }];
      }
      return [{ result: { ok: true } }];
    } };
    try {
      esit(await uretCoklu(["one", "two", "three", "four"], null, { rpaIslemId: "job-yenileme-araligi" }), [
        "https://flow-content.google/image/one",
        "https://flow-content.google/image/two",
        "https://flow-content.google/image/three",
        "https://flow-content.google/image/four",
      ]);
      esit([reload, saglik, uretim], [1, 1, 4], "üçüncü başarıdan sonra tek yenileme yapılmalı");

      // media-step her çağrıda en fazla 3 prompt veriyor: sayaç çağrılar arasında birikmeli.
      // Yukarıdaki çağrı yenilemeden sonra 1 görsel üretti (sayaç 1).
      reload = 0;
      await uretCoklu(["a1", "a2"], null, { rpaIslemId: "job-yenileme-grup-1" }); // sayaç 3
      esit(reload, 0, "aralık dolmadan yenileme olmamalı");
      await uretCoklu(["b1"], null, { rpaIslemId: "job-yenileme-grup-2" });
      esit(reload, 1, "önceki gruplarda dolan aralık, sonraki grubun ÖNCESİNDE yenilemeli");
      esit((await api.storage.local.get("flowRpaSekmeSayaci")).flowRpaSekmeSayaci, { tabId: 20, sayac: 1 },
        "yenilemeden sonra sayaç sıfırlanıp yeni üretimi saymalı");
      await api.storage.local.set({ flowRpaSekmeSayaci: { tabId: 99, sayac: 50 } });
      await uretCoklu(["c1"], null, { rpaIslemId: "job-yenileme-grup-3" });
      esit(reload, 1, "başka sekmenin sayacı bu sekmeyi yenilettirmemeli");
    } finally {
      _rpaSekmeYenilemeAyarla(9, 15000, 5000);
    }
  });

  await test("üretilmiş en üst görsel manuel bağlanır ve aynı prompt tekrar gönderilmez", async () => {
    const { api } = sekmeler([{ id: 19, status: "complete", url: yeni, windowId: 4 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let mediaId = "new", tiklama = 0, adayOkuma = 0;
    api.debugger.sendCommand = async (_hedef, komut, veri) => {
      if (komut === "Input.dispatchMouseEvent" && veri.type === "mousePressed") tiklama++;
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: {
        ok: true, x: 42, y: 24, oncekiIds: ["old"], oncekiKareler: [{ key: "old" }],
      } }];
      if (args[0] === "sonuc") return [{ result: { ok: false, hata: "FLOW_BELIRSIZ: sonuç okunamadı" } }];
      if (args[0] === "kurtarAday") {
        adayOkuma++;
        return [{ result: { ok: true,
          kalem: { key: mediaId, url: `https://flow-content.google/image/${mediaId}`, caption: "green cup" },
          kareAnahtarlari: [mediaId, "old"],
        } }];
      }
      return [{ result: { ok: true } }];
    } };
    const islemId = "job-manuel-kurtarma";
    await patlar(() => uretCoklu(["green cup"], null, { rpaIslemId: islemId }), /FLOW_BELIRSIZ/);
    esit(tiklama, 1);
    await api.storage.local.set({ ayarlar: { flow: {
      projectUrl: "https://flow.google.com/project/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      referansMediaId: "yok",
    } } });
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /Flow projesi bekleyen işlemden sonra değişti/);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    mediaId = "old";
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /üretimden önce de vardı/);
    mediaId = "new";
    esit((await flowRpaKurtarmaAdayi(islemId)).mediaId, "new");
    const anahtar = Object.keys(api._depo).find((ad) => ad.startsWith("flowRpa:"));
    const guncelKayit = api._depo[anahtar];
    api._depo[anahtar] = { ...guncelKayit, onceki: null, projectId: undefined };
    esit((await flowRpaKurtarmaAdayi(islemId)).mediaId, "new", "eski bekleyen kayıt da kurtarılmalı");
    api._depo[anahtar] = guncelKayit;
    await patlar(() => flowRpaUretileniBagla(islemId, "other"), /en üstteki görseli değişti/);
    mediaId = "other";
    await patlar(() => flowRpaUretileniBagla(islemId, "new"), /en üstteki görseli değişti/);
    mediaId = "new";
    esit((await flowRpaUretileniBagla(islemId, "new")).url, "https://flow-content.google/image/new");
    const okumaOnce = adayOkuma;
    esit((await flowRpaKurtarmaAdayi(islemId)).mediaId, "new");
    esit((await flowRpaUretileniBagla(islemId, "new")).mediaId, "new");
    esit(adayOkuma, okumaOnce, "önceden bağlanmış görsel tekrar okunup yazılmamalı");
    esit(await uretCoklu(["green cup"], null, { rpaIslemId: islemId }),
      ["https://flow-content.google/image/new#flowMedia=new"], "bağlanan görsel kimliğiyle saklanmalı");
    esit(tiklama, 1, "kurtarma sırasında üretim tıklaması yapılmamalı");
  });

  // Ölçüldü 2026-09-24: ~200 görsellik projede Flow yalnız 16 kutucuk çiziyor (cdk-virtual-scroll).
  // Yeni görsel en üste girince kutucuk sayısı 16'da KALIYOR, sondaki düşüyor. Eski kural sayı
  // artışı beklediği için üretilen görseli hiç görmüyor, 3 dk sonra FLOW_BELIRSIZ'e düşüyordu.
  await test("sanal ızgarada sayı değişmeden kayan tek yeni kutucuk sonuç sayılır", async () => {
    const onceki = {
      document: globalThis.document,
      location: globalThis.location,
      getComputedStyle: globalThis.getComputedStyle,
    };
    const editor = { textContent: "" };
    const kare = (key, yuklu = true) => {
      const img = key ? {
        naturalWidth: yuklu ? 1024 : 0,
        currentSrc: "https://flow-content.google/image/" + key,
        getAttribute: (ad) => ad === "data-media-id" ? key : null,
      } : null;
      return {
        textContent: "",
        getAttribute: (ad) => ad === "aria-label" ? String(key || "") : null,
        getBoundingClientRect: () => ({ width: 100, height: 100 }),
        querySelector: (secici) => secici === "flow-error-tile, .error-tile" ? null
          : secici === "img[data-media-id]" || secici === "img" ? img : null,
      };
    };
    const PENCERE = 4;
    const tum = ["a", "b", "c", "d", "e", "f"];
    const kaydirici = { scrollTop: 0 };
    let izgara = tum;
    const gorunen = () => izgara.slice(kaydirici.scrollTop, kaydirici.scrollTop + PENCERE).map((k) => kare(k));
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      visibilityState: "visible",
      hasFocus: () => true,
      querySelector: (secici) => secici === '.ProseMirror[contenteditable="true"]' ? editor : null,
      querySelectorAll: (secici) => ({
        "flow-grid-tile-container": gorunen(),
        ".cdk-virtual-scrollable, cdk-virtual-scroll-viewport": [kaydirici],
      })[secici] || [],
    };
    const oncekiKareler = tum.slice(0, PENCERE).map((key) => ({ key, failed: false }));
    const veri = { projectId: id, prompt: "green cup", oncekiIds: tum.slice(0, PENCERE), oncekiKareler, timeoutMs: 1000 };
    try {
      izgara = ["yeni", ...tum];
      const sonuc = await sayfadaFlowRpa("sonuc", veri);
      dogru(sonuc.ok, sonuc.hata);
      esit(sonuc.mediaId, "yeni");

      // Bekleyen kutucuk (henüz görsel yok) önce açılır, sonra dolar.
      izgara = [null, ...tum];
      setTimeout(() => { izgara = ["yeni", ...tum]; }, 20);
      const gec = await sayfadaFlowRpa("sonuc", veri);
      dogru(gec.ok, gec.hata);
      esit(gec.mediaId, "yeni");

      izgara = ["iki", "yeni", ...tum];
      const fazla = await sayfadaFlowRpa("sonuc", veri);
      dogru(!fazla.ok && /birden fazla yeni sonuç kutucuğu/.test(fazla.hata), fazla.hata);

      // Operatör aşağı kaydırdıysa pencerenin başı başka bir eski görsel: o sonuç SAYILMAZ,
      // ızgara başa alınır ve gerçek yeni kutucuk okunur.
      izgara = ["yeni", ...tum];
      kaydirici.scrollTop = 2;
      const kaymis = await sayfadaFlowRpa("sonuc", veri);
      dogru(kaymis.ok, kaymis.hata);
      esit(kaymis.mediaId, "yeni");
      esit(kaydirici.scrollTop, 0, "ızgara başa alınmalı");

      izgara = tum;
      const bos = await sayfadaFlowRpa("sonuc", { ...veri, araYoklama: true, timeoutMs: 50 });
      dogru(!bos.ok && bos.bekliyor && /yeni sonuç kutucuğu açmadı/.test(bos.tani), bos.tani);

      const aday = await sayfadaFlowRpa("kurtarAday", { projectId: id });
      dogru(aday.ok, aday.hata);
      esit(aday.kareAnahtarlari, tum.slice(0, PENCERE));
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  // DR UPDATE §14.119'da ölçüldü: flow.google.com/asb/... çerezsiz istenince HTTP 200 + giriş
  // sayfası döner; ızgaranın `=s1600-rw` eki webp önizleme, `=s0-l100` tam kalite JPEG.
  await test("Flow görsel adresi tam boyuta çevrilir, imzalı adres korunur", () => {
    const asb = "https://flow.google.com/asb/AB-nOUZs8NwY_T53-pGt=s1600-rw";
    esit(flowTamBoyutUrl(asb), "https://flow.google.com/asb/AB-nOUZs8NwY_T53-pGt=s0-l100");
    const imzali = "https://flow-content.google/image/abc?Expires=1&Signature=x=";
    esit(flowTamBoyutUrl(imzali), imzali);
    esit(flowTamBoyutUrl(""), "");
  });

  await test("sayfa içi indirme giriş sayfasını görsel diye kabul etmez", async () => {
    const oncekiFetch = globalThis.fetch;
    const cevap = (tip, govde, status = 200) => ({ ok: status < 400, status,
      blob: async () => new Blob([govde], { type: tip }) });
    try {
      let istenen = null;
      globalThis.fetch = async (url, secenek) => { istenen = { url, secenek }; return cevap("text/html", "<html>giriş</html>"); };
      const html = await sayfadaFlowGorselAl("https://flow.google.com/asb/x=s0-l100");
      dogru(!html.ok && /görsel değil: text\/html/.test(html.hata), html.hata);
      esit(istenen.secenek.credentials, "include", "oturum çerezi gitmeli");
      globalThis.fetch = async () => cevap("image/jpeg", new Uint8Array([255, 216, 255, 0, 1]));
      const jpeg = await sayfadaFlowGorselAl("https://flow.google.com/asb/x=s0-l100");
      dogru(jpeg.ok, jpeg.hata);
      esit([jpeg.tip, jpeg.boyut, jpeg.veri], ["image/jpeg", 5, Buffer.from([255, 216, 255, 0, 1]).toString("base64")]);
      globalThis.fetch = async () => cevap("image/jpeg", "", 403);
      esit((await sayfadaFlowGorselAl("https://flow.google.com/asb/x")).hata, "HTTP 403");
    } finally {
      globalThis.fetch = oncekiFetch;
    }
  });

  await test("flow.google.com görseli Flow sekmesinden, tam boyutla indirilir", async () => {
    const { api } = sekmeler([{ id: 31, status: "complete", url: yeni }]);
    const istekler = [];
    let tamBoyutReddi = false;
    api.scripting = { executeScript: async ({ target, world, func, args }) => {
      esit(target, { tabId: 31 });
      esit(world, "ISOLATED");
      esit(func, sayfadaFlowGorselAl);
      istekler.push(args[0]);
      if (tamBoyutReddi && /=s0-l100$/.test(args[0])) return [{ result: { ok: false, hata: "HTTP 404" } }];
      return [{ result: { ok: true, tip: "image/jpeg", boyut: 3, veri: Buffer.from([1, 2, 3]).toString("base64") } }];
    } };
    const blob = await flowGorselIndir("https://flow.google.com/asb/TOKEN=s1600-rw");
    esit(istekler, ["https://flow.google.com/asb/TOKEN=s0-l100"]);
    esit(blob.type, "image/jpeg");
    esit([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3]);

    tamBoyutReddi = true;
    istekler.length = 0;
    await flowGorselIndir("https://flow.google.com/asb/TOKEN=s1600-rw");
    esit(istekler, ["https://flow.google.com/asb/TOKEN=s0-l100", "https://flow.google.com/asb/TOKEN=s1600-rw"],
      "tam boyut reddedilirse ızgaranın kendi adresi denenmeli");

    api.scripting.executeScript = async () => [{ result: { ok: false, hata: "görsel değil: text/html" } }];
    const oncekiFetch = globalThis.fetch;
    try {
      // Sayfa yolu tutmazsa arka plan indirmesi denenir; o da görsel değilse hata.
      globalThis.fetch = async () => ({ ok: true, status: 200, blob: async () => new Blob(["<html>"], { type: "text/html" }) });
      await patlar(() => flowGorselIndir("https://flow.google.com/asb/TOKEN=s1600-rw"), /görsel değil: text\/html/);
      let istenen = null;
      globalThis.fetch = async (u) => { istenen = u; return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([9])], { type: "image/jpeg" }) }; };
      const yedek = await flowGorselIndir("https://flow.google.com/asb/TOKEN=s1600-rw");
      esit([yedek.type, istenen], ["image/jpeg", "https://flow.google.com/asb/TOKEN=s0-l100"]);
    } finally {
      globalThis.fetch = oncekiFetch;
    }
  });

  // Sahada görüldü (2026-09-24): "görsel 4: indirme başarısız (3 deneme): HTTP 403" — kayıtlı
  // adres artık çalışmıyordu ve iş aynı adresi sonsuza dek yeniden deniyordu.
  await test("görsel kimliği adresle taşınır; eski imzalı adresten de okunur", () => {
    const asb = "https://flow.google.com/asb/TOKEN=s1600-rw";
    const etiketli = flowMedyaUrl(asb, "9cd0350c-a8a5");
    esit(etiketli, asb + "#flowMedia=9cd0350c-a8a5");
    esit(flowMedyaKimligi(etiketli), "9cd0350c-a8a5");
    esit(flowTamBoyutUrl(etiketli), "https://flow.google.com/asb/TOKEN=s0-l100", "parça sunucuya gitmemeli");
    esit(flowMedyaKimligi("https://flow-content.google/image/abc-123?Expires=1"), "abc-123");
    esit(flowMedyaKimligi(asb), "");
    esit(flowMedyaUrl(asb, ""), asb);
  });

  await test("süresi dolmuş Flow adresi görsel kimliğiyle projeden yeniden bulunur", async () => {
    const { api } = sekmeler([{ id: 51, status: "complete", url: yeni }]);
    const cagrilar = [];
    api.scripting = { executeScript: async ({ func, args }) => {
      if (func === sayfadaFlowMedyaAdresi) {
        cagrilar.push(["bul", args[0]]);
        return [{ result: { ok: true, src: "https://flow.google.com/asb/GUNCEL=s1600-rw" } }];
      }
      esit(func, sayfadaFlowGorselAl);
      cagrilar.push(["al", args[0]]);
      return [{ result: { ok: true, tip: "image/jpeg", boyut: 1, veri: Buffer.from([7]).toString("base64") } }];
    } };
    const oncekiFetch = globalThis.fetch;
    const istenen = [];
    globalThis.fetch = async (u) => { istenen.push(u); return { ok: false, status: 403, blob: async () => new Blob([]) }; };
    try {
      const blob = await flowGorselIndir("https://flow-content.google/image/medya-4?Expires=1");
      esit(blob.type, "image/jpeg");
      esit(istenen[0], "https://flow-content.google/image/medya-4?Expires=1", "imzalı adres önce doğrudan denenmeli");
      esit(cagrilar, [["bul", "medya-4"], ["al", "https://flow.google.com/asb/GUNCEL=s0-l100"]]);

      cagrilar.length = 0;
      api.scripting.executeScript = async ({ func, args }) => {
        if (func === sayfadaFlowMedyaAdresi) { cagrilar.push(["bul", args[0]]); return [{ result: { ok: false, hata: "görsel (x) Flow projesinde bulunamadı" } }]; }
        cagrilar.push(["al", args[0]]);
        return [{ result: { ok: false, hata: "HTTP 403" } }];
      };
      await patlar(() => flowGorselIndir("https://flow.google.com/asb/ESKI=s1600-rw#flowMedia=x"),
        /flow görseli indirilemedi: .*kimlikle yeniden bulma: görsel \(x\) Flow projesinde bulunamadı/);
      esit(cagrilar.filter(([tur]) => tur === "bul"), [["bul", "x"]]);
    } finally {
      globalThis.fetch = oncekiFetch;
    }
  });

  await test("Flow arayüzü sonucu görsel kimliğini adresle döndürür", async () => {
    const { api } = sekmeler([{ id: 52, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") return [{ result: { ok: true, mediaId: "m-1", kalem: { url: "https://flow.google.com/asb/T=s1600-rw" } } }];
      return [{ result: { ok: true } }];
    } };
    esit(await uretCoklu(["green cup"]), ["https://flow.google.com/asb/T=s1600-rw#flowMedia=m-1"]);
  });

  await test("sayfa: çizili olmayan görsel sanal ızgara taranarak bulunur, sonra başa dönülür", async () => {
    const onceki = { document: globalThis.document };
    const kaydirici = { scrollTop: 0, clientHeight: 500 };
    const img = (id) => ({ currentSrc: "https://flow.google.com/asb/" + id, getAttribute: (ad) => ad === "data-media-id" ? id : null });
    globalThis.document = {
      querySelector: (secici) => secici === ".cdk-virtual-scrollable" ? kaydirici : null,
      querySelectorAll: () => kaydirici.scrollTop >= 800 ? [img("aranan")] : [img("baska")],
    };
    const tavan = 2000;
    let sayac = 0;
    Object.defineProperty(kaydirici, "scrollTop", {
      get: () => sayac,
      set: (v) => { sayac = Math.min(v, tavan); },
    });
    try {
      const r = await sayfadaFlowMedyaAdresi("aranan");
      dogru(r.ok, r.hata);
      esit(r.src, "https://flow.google.com/asb/aranan");
      esit(kaydirici.scrollTop, 0, "tarama sonunda ızgara başa dönmeli");
      const yok = await sayfadaFlowMedyaAdresi("olmayan");
      dogru(!yok.ok && /bulunamadı/.test(yok.hata), yok.hata);
    } finally {
      globalThis.document = onceki.document;
    }
  });

  // Sahada görüldü (2026-09-24): Flow "prophet"/çocuk içeren promptları reddetti. Hata kutucuğu
  // eskiden FLOW_BELIRSIZ sayılıyor, iş kurtarma ekranı isteyip kilitleniyordu. Ret kesin sonuçtur.
  await test("Flow'un reddettiği prompt kesin hata verir; düzeltilen prompt kurtarmasız yeniden denenir", async () => {
    const { api } = sekmeler([{ id: 61, status: "complete", url: yeni, windowId: 5 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const gonderilen = [];
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") {
        gonderilen.push(args[1].prompt);
        if (/prophet/.test(args[1].prompt)) return [{ result: { ok: false, hata: "FLOW_RED: Flow bu görseli üretmedi (policy)" } }];
        return [{ result: { ok: true, kalem: { url: "https://flow.google.com/asb/" + gonderilen.length } } }];
      }
      return [{ result: { ok: true } }];
    } };
    const islemId = "media:job-ret:ilk:0";
    const hata = await uretCoklu(["an old lamp", "The prophet lies over the boy"], null, { rpaIslemId: islemId })
      .then(() => "", (e) => String(e.message || e));
    dogru(/FLOW_ENGEL/.test(hata) && /reddedilen prompt: «The prophet lies over the boy»/.test(hata), hata);
    esit(hataSinifla(hata), SINIF.ENGEL, "ret belirsiz sınıfına düşmemeli");
    esit(gonderilen, ["an old lamp", "The prophet lies over the boy"]);

    // Kurtarma ekranına uğramadan: düzeltilen prompt doğrudan gönderilir, ilk görsel korunur.
    esit(await uretCoklu(["an old lamp", "An old man kneels at the bedside"], null, { rpaIslemId: islemId }),
      ["https://flow.google.com/asb/1", "https://flow.google.com/asb/3"]);
    esit(gonderilen, ["an old lamp", "The prophet lies over the boy", "An old man kneels at the bedside"],
      "kabul edilen ilk görsel yeniden üretilmemeli");
  });

  // Sahada görüldü (2026-09-24): "Flow RPA girdisi değişmiş; kayıtlı 1 görsel yeni isteğe güvenle
  // bağlanamaz" — ve iş orada KALICI olarak kilitlendi, kaydı temizleyen hiçbir yol yoktu.
  await test("değişen Flow grubu kilitlenmez: aynı prompta ait görsel korunur, gerisi yeniden üretilir", async () => {
    const { api } = sekmeler([{ id: 41, status: "complete", url: yeni, windowId: 5 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const uretilen = [];
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") {
        uretilen.push(args[1].prompt);
        return [{ result: { ok: true, kalem: { url: "https://flow.google.com/asb/" + args[1].prompt.replace(/\s+/g, "-") } } }];
      }
      return [{ result: { ok: true } }];
    } };
    const islemId = "media:job-degisen:ilk:0";
    const anahtar = "flowRpa:" + artifact.hash(islemId);
    // İzleri bilinmeyen eski kayıt: hangi prompta ait olduğu doğrulanamaz, bağlanmaz.
    await api.storage.local.set({ [anahtar]: { islemId, iz: "eski-iz", projectId: id, durum: "hazir", idx: 1,
      urller: ["https://flow.google.com/asb/baska-bir-prompt"], tarih: 1 } });
    esit(await uretCoklu(["green cup", "blue bowl"], null, { rpaIslemId: islemId }),
      ["https://flow.google.com/asb/green-cup", "https://flow.google.com/asb/blue-bowl"]);
    esit(uretilen, ["green cup", "blue bowl"]);

    uretilen.length = 0;
    esit(await uretCoklu(["green cup", "red plate"], null, { rpaIslemId: islemId }),
      ["https://flow.google.com/asb/green-cup", "https://flow.google.com/asb/red-plate"]);
    esit(uretilen, ["red plate"], "değişmeyen ilk prompt yeniden üretilmemeli");

    uretilen.length = 0;
    esit(await uretCoklu(["green cup", "red plate"], null, { rpaIslemId: islemId }),
      ["https://flow.google.com/asb/green-cup", "https://flow.google.com/asb/red-plate"]);
    esit(uretilen, [], "aynı grup tekrar gönderilmemeli");
  });

  await test("kanal referansı okunamazsa referanssız üretim başlamaz", async () => {
    const { api } = sekmeler([{ id: 42, status: "complete", url: yeni, windowId: 5 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "" } } });
    let sayfaCagrisi = 0;
    api.scripting = { executeScript: async () => { sayfaCagrisi++; return [{ result: { ok: true } }]; } };
    const oncekiFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
    try {
      await patlar(() => uretCoklu(["green cup"], { channelId: "kanal" }), /FLOW_ENGEL: kanal stil referansı okunamadı/);
      esit(sayfaCagrisi, 0, "Flow sayfasına hiç dokunulmamalı");
    } finally {
      globalThis.fetch = oncekiFetch;
    }
  });

  await test("sanal ızgarada kurtarma: sayı aynı kalsa da tek kayma kabul edilir", async () => {
    const { api } = sekmeler([{ id: 21, status: "complete", url: yeni, windowId: 4 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let anahtarlar = ["new", "a", "b", "c"];
    api.debugger.sendCommand = async () => {};
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: {
        ok: true, x: 42, y: 24, oncekiIds: ["a", "b", "c", "d"],
        oncekiKareler: ["a", "b", "c", "d"].map((key) => ({ key, failed: false })),
      } }];
      if (args[0] === "sonuc") return [{ result: { ok: false, hata: "FLOW_BELIRSIZ: sonuç okunamadı" } }];
      if (args[0] === "kurtarAday") return [{ result: { ok: true,
        kalem: { key: anahtarlar[0], url: `https://flow-content.google/image/${anahtarlar[0]}`, caption: "" },
        kareAnahtarlari: anahtarlar,
      } }];
      return [{ result: { ok: true } }];
    } };
    const islemId = "job-sanal-kurtarma";
    await patlar(() => uretCoklu(["green cup"], null, { rpaIslemId: islemId }), /FLOW_BELIRSIZ/);
    esit((await flowRpaKurtarmaAdayi(islemId)).mediaId, "new");
    // Pencere büyüdüyse sanal ızgara daha çok kutucuk çizer: tek kayma yine tek kaymadır.
    anahtarlar = ["new", "a", "b", "c", "d", "e", "f"];
    esit((await flowRpaKurtarmaAdayi(islemId)).mediaId, "new");
    anahtarlar = ["new2", "new", "a", "b"];
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /beklenen tek yeni görselle eşleşmiyor/);
    anahtarlar = ["new", "a", "x", "c"];
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /beklenen tek yeni görselle eşleşmiyor/);
    anahtarlar = ["new"];
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /beklenen tek yeni görselle eşleşmiyor/);
  });

  await test("hazırlık başarısızsa bekleyen RPA kaydı bırakılmaz; sonraki deneme başlayabilir", async () => {
    const { api } = sekmeler([{ id: 11, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let hazirlikSayisi = 0, uretimSayisi = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "hazirla") {
        hazirlikSayisi++;
        return [{ result: hazirlikSayisi === 1
          ? { ok: false, hata: "Flow proje istem kutusu 30 sn içinde hazır olmadı" }
          : { ok: true } }];
      }
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      uretimSayisi++;
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/sonuc" } } }];
    } };
    const secenekler = { rpaIslemId: "job-hazirlik:grup-0" };
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_ENGEL:.*30 sn/);
    dogru(!Object.keys(api._depo).some((anahtar) => anahtar.startsWith("flowRpa:")),
      "hazırlık hatası üretim bekliyor kaydı yazmamalı");
    esit(uretimSayisi, 0);
    esit(await uretCoklu(["green cup"], null, secenekler), ["https://flow-content.google/image/sonuc"]);
    esit(uretimSayisi, 1);
  });

  await test("tarayıcı metin girdisi hata verirse debugger ayrılır ve kredi adımı açılmaz", async () => {
    const { api } = sekmeler([{ id: 12, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let girdiHatasi = true, attach = 0, detach = 0, temizle = 0, uretim = 0;
    api.debugger = {
      attach: async () => { attach++; },
      sendCommand: async () => { if (girdiHatasi) throw new Error("Input unavailable"); },
      detach: async () => { detach++; },
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "temizle") temizle++;
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      uretim++;
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/sonuc" } } }];
    } };
    const secenekler = { rpaIslemId: "job-girdi:grup-0" };
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_ENGEL:.*Input unavailable/);
    esit([attach, detach, temizle, uretim], [1, 1, 1, 0]);
    dogru(!Object.keys(api._depo).some((anahtar) => anahtar.startsWith("flowRpa:")));
    girdiHatasi = false;
    esit(await uretCoklu(["green cup"], null, secenekler), ["https://flow-content.google/image/sonuc"]);
    esit([attach, detach, uretim], [3, 3, 1]);
  });

  await test("düğme etkinleşmezse üretim başlamaz ve işlem bekliyor kalmaz", async () => {
    const { api } = sekmeler([{ id: 13, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let dogrulama = 0, temizle = 0, uretim = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "dogrula" && ++dogrulama === 1) {
        return [{ result: { ok: false, hata: "Flow üretim düğmesi gerçek metin girişinden sonra da etkinleşmedi" } }];
      }
      if (args[0] === "temizle") temizle++;
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      uretim++;
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/sonuc" } } }];
    } };
    const secenekler = { rpaIslemId: "job-dugme:grup-0" };
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_ENGEL:.*etkinleşmedi/);
    esit([temizle, uretim], [1, 0]);
    dogru(!Object.keys(api._depo).some((anahtar) => anahtar.startsWith("flowRpa:")));
    esit(await uretCoklu(["green cup"], null, secenekler), ["https://flow-content.google/image/sonuc"]);
    esit(uretim, 1);
  });

  await test("sekme kopunca belirsiz prompt otomatik tekrar edilmez", async () => {
    const { api } = sekmeler([{ id: 7, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let cagrilar = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      cagrilar++;
      throw new Error("Frame removed");
    } };
    const secenekler = { rpaIslemId: "job-2:grup-0" };
    await patlar(() => uretCoklu(["green cup", "blue bowl"], null, secenekler), /FLOW_BELIRSIZ/);
    await patlar(() => uretCoklu(["green cup", "blue bowl"], null, secenekler), /FLOW_BELIRSIZ/);
    esit(cagrilar, 1);
  });

  await test("fare bırakma başarısızsa tıklama belirsiz kalır ve tekrar gönderilmez", async () => {
    const { api } = sekmeler([{ id: 14, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const komutlar = [];
    let detach = 0, sonuc = 0;
    api.debugger = {
      attach: async () => {},
      sendCommand: async (_hedef, komut, veri) => {
        komutlar.push(veri.type || komut);
        if (veri.type === "mouseReleased") throw new Error("mouse release lost");
      },
      detach: async () => { detach++; },
    };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") sonuc++;
      return [{ result: { ok: true } }];
    } };
    const secenekler = { rpaIslemId: "job-fare:grup-0" };
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_BELIRSIZ:.*mouse release lost/);
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_BELIRSIZ/);
    esit(komutlar, ["Emulation.setFocusEmulationEnabled", "Input.insertText", "Emulation.setFocusEmulationEnabled", "mouseMoved", "mousePressed", "mouseReleased"]);
    esit(detach, 2);
    esit(sonuc, 0);
  });

  await test("Flow sekmesi tıklamadan önce arka plana geçerse kredi adımı başlamaz", async () => {
    const { api } = sekmeler([{ id: 16, status: "complete", url: yeni, active: false, windowId: 3 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const komutlar = [];
    api.debugger.sendCommand = async (_hedef, komut) => { komutlar.push(komut); };
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") {
        (await api.tabs.get(16)).active = false;
        return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      }
      return [{ result: { ok: true } }];
    } };
    await patlar(() => uretCoklu(["green cup"], null, { rpaIslemId: "job-arka-plan:grup-0" }),
      /FLOW_ENGEL:.*tıklamadan önce etkin değil/);
    esit(komutlar, ["Emulation.setFocusEmulationEnabled", "Input.insertText", "Emulation.setFocusEmulationEnabled"]);
    dogru(!Object.keys(api._depo).some((anahtar) => anahtar.startsWith("flowRpa:")));
  });

  await test("tıklama sonrası etiketsiz sayfa hatası da otomatik tekrar açmaz", async () => {
    const { api } = sekmeler([{ id: 15, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let sonuc = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] === "sonuc") { sonuc++; return [{ result: { ok: false, hata: "Flow hata verdi" } }]; }
      return [{ result: { ok: true } }];
    } };
    const secenekler = { rpaIslemId: "job-sonuc-hatasi:grup-0" };
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_BELIRSIZ: Flow hata verdi/);
    await patlar(() => uretCoklu(["green cup"], null, secenekler), /FLOW_BELIRSIZ/);
    esit(sonuc, 1);
  });

  await test("görsel oluşmadığı operatörce doğrulanınca yalnız bekleyen prompt yeniden açılır", async () => {
    const { api } = sekmeler([{ id: 9, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const cagrilar = [];
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      cagrilar.push(args[1].prompt);
      if (args[1].prompt === "blue bowl" && cagrilar.length === 2) {
        return [{ result: { ok: false, hata: "FLOW_BELIRSIZ: galeri sonucu eşleştirilemedi" } }];
      }
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/" + args[1].prompt.replace(" ", "-") } } }];
    } };
    const secenekler = { rpaIslemId: "job-4:grup-0" };
    const promptlar = ["green cup", "blue bowl", "red plate"];
    await patlar(() => uretCoklu(promptlar, null, secenekler), /FLOW_BELIRSIZ/);
    await patlar(() => uretCoklu(promptlar, null, secenekler), /FLOW_BELIRSIZ/);
    dogru(await flowRpaBosSonucuOnayla(secenekler.rpaIslemId));
    esit(await uretCoklu(promptlar, null, secenekler), [
      "https://flow-content.google/image/green-cup",
      "https://flow-content.google/image/blue-bowl",
      "https://flow-content.google/image/red-plate",
    ]);
    esit(cagrilar, ["green cup", "blue bowl", "blue bowl", "red plate"]);
  });

  await test("onaylanmış boş RPA kaydı yeni prompta geçer, dolu kayıt başka prompta bağlanmaz", async () => {
    const { api } = sekmeler([{ id: 10, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    let cagrilar = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      cagrilar++;
      if (cagrilar === 1) return [{ result: { ok: false, hata: "FLOW_BELIRSIZ: galeri sonucu eşleştirilemedi" } }];
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/sonuc" } } }];
    } };
    const secenekler = { rpaIslemId: "job-5:grup-0" };
    await patlar(() => uretCoklu(["old prompt"], null, secenekler), /FLOW_BELIRSIZ/);
    await patlar(() => uretCoklu(["new prompt"], null, secenekler), /FLOW_BELIRSIZ/);
    esit(cagrilar, 1);
    dogru(await flowRpaBosSonucuOnayla(secenekler.rpaIslemId));
    esit(await uretCoklu(["new prompt"], null, secenekler), ["https://flow-content.google/image/sonuc"]);
    esit(cagrilar, 2);
    // Eskiden burada FLOW_ENGEL atılıyor ve iş kalıcı kilitleniyordu. Şimdi "new prompt"un
    // görseli "third prompt"a bağlanmaz; üçüncü prompt kendi görselini üretir.
    esit(await uretCoklu(["third prompt"], null, secenekler), ["https://flow-content.google/image/sonuc"]);
    esit(cagrilar, 3, "değişen prompt için yeni üretim yapılmalı, eski görsel bağlanmamalı");
  });

  await test("üretilen görselin kaydı başarısızsa kredi koruması devreye girer", async () => {
    const { api } = sekmeler([{ id: 8, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const gercekSet = api.storage.local.set;
    let kayitSayisi = 0;
    api.storage.local.set = async (deger) => {
      if (Object.keys(deger).some((anahtar) => anahtar.startsWith("flowRpa:")) && ++kayitSayisi === 2) {
        throw new Error("storage unavailable");
      }
      return gercekSet(deger);
    };
    let uretimSayisi = 0;
    api.scripting = { executeScript: async ({ args }) => {
      if (args[0] === "tiklaHazirla") return [{ result: { ok: true, x: 42, y: 24, oncekiIds: ["eski"], oncekiKareler: [] } }];
      if (args[0] !== "sonuc") return [{ result: { ok: true } }];
      uretimSayisi++;
      return [{ result: { ok: true, kalem: { url: "https://flow-content.google/image/test-media" } } }];
    } };
    await patlar(() => uretCoklu(["green cup"], null, { rpaIslemId: "job-3:grup-0" }), /FLOW_BELIRSIZ/);
    await patlar(() => uretCoklu(["green cup"], null, { rpaIslemId: "job-3:grup-0" }), /FLOW_BELIRSIZ/);
    esit(uretimSayisi, 1);
  });

  await test("UNUSUAL_ACTIVITY reddi belirsiz değil kalıcı engel olur", async () => {
    const { sonuc } = await rpcDeneme("uret", { promptlar: ["green cup"] }, (rpcId) => {
      if (rpcId === "HTrJv") return { payload: modelPayload() };
      if (rpcId === "ogiZ0b") return { text: ")]}'\n" + JSON.stringify([["wrb.fr", rpcId, null, null, null,
        [7, "UNUSUAL_ACTIVITY", "extension_hijack_detected"]]]) };
      throw new Error("beklenmeyen RPC");
    });
    dogru(!sonuc.ok && /^FLOW_ENGEL:/.test(sonuc.hata), "engel açıkça sınıflanmalı: " + sonuc.hata);
    esit(hataSinifla(sonuc.hata), SINIF.ENGEL);
  });

  await test("HTTP 403 gövdesindeki güvenlik engeli oturum hatası sanılmaz", async () => {
    const { sonuc } = await rpcDeneme("uret", { promptlar: ["green cup"] }, (rpcId) => {
      if (rpcId === "HTrJv") return { payload: modelPayload() };
      if (rpcId === "ogiZ0b") return { status: 403, text: "UNUSUAL_ACTIVITY: extension_hijack_detected" };
      throw new Error("beklenmeyen RPC");
    });
    dogru(!sonuc.ok && /^FLOW_ENGEL:/.test(sonuc.hata), "HTTP reddi kalıcı engel olmalı: " + sonuc.hata);
  });

  grup("Flow — eşzamanlı gönderim");

  const P = ["green cup on a wooden table", "blue bowl on a wooden table", "red plate on a wooden table"];
  const sonucKare = (key, caption = "") => ({ key, url: "https://flow-content.google/image/" + key, caption, failed: false, why: "" });
  const bagli = (key) => `https://flow-content.google/image/${key}#flowMedia=${key}`;
  const rpaKaydi = (api) => api._depo[Object.keys(api._depo).find((ad) => ad.startsWith("flowRpa:"))];
  // Adaptör sahnesi: sayfa eylemleri kaydedilir; verilmeyen eylemler başarılı döner.
  async function paralelSahne(ozel = {}) {
    const { api } = sekmeler([{ id: 30, status: "complete", url: yeni, windowId: 6 }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id, referansMediaId: "yok" } } });
    const olaylar = [];
    const tikKayitlari = [];
    api.debugger.sendCommand = async (_hedef, komut, veri) => {
      if (komut === "Input.dispatchMouseEvent" && veri.type === "mousePressed") {
        olaylar.push("tik");
        tikKayitlari.push({ ...rpaKaydi(api) });
      }
    };
    api.scripting = { executeScript: async ({ args }) => {
      const [islem, veri] = args;
      olaylar.push(islem + (veri.prompt ? ":" + veri.prompt : ""));
      if (ozel[islem]) return [{ result: await ozel[islem](veri) }];
      if (islem === "tiklaHazirla") return [{ result: { ok: true, x: 1, y: 1, oncekiIds: ["old"], oncekiKareler: [{ key: "old" }] } }];
      return [{ result: { ok: true } }];
    } };
    return { api, olaylar, tikKayitlari, tik: () => olaylar.filter((o) => o === "tik").length };
  }
  const eszamanli = async (fn) => {
    _rpaEszamanliAyarla(3, 50);
    try { await fn(); } finally { _rpaEszamanliAyarla(1); }
  };

  await test("eşleştirme: kutucuklar ters gönderim sırasında; açıklama başka promptu gösterirse bağlanmaz", () => {
    const k = [sonucKare("m3"), sonucKare("m2", "Blue bowl on a wooden table"), sonucKare("m1", "Görsel")];
    esit(flowKareleriEslestir(P, k).map((kare) => kare.key), ["m1", "m2", "m3"]);
    patlar(() => flowKareleriEslestir(P, [sonucKare("m3", P[0]), sonucKare("m2"), sonucKare("m1")]), /FLOW_BELIRSIZ:.*uyuşmuyor/);
    patlar(() => flowKareleriEslestir(P, k.slice(0, 2)), /3 gönderim için 2 sonuç/);
    // Aynı prompt iki kez (x2) gönderildiyse açıklama hangisine denk gelse de doğrudur.
    esit(flowKareleriEslestir(["same prompt text here", "same prompt text here"],
      [sonucKare("b", "same prompt text here"), sonucKare("a", "same prompt text here")]).map((kare) => kare.key), ["a", "b"]);
  });

  await test("üç prompt art arda gönderilir, sonuçları birlikte beklenir ve sahne sırasıyla bağlanır", () => eszamanli(async () => {
    const s = await paralelSahne({
      sonucCoklu: async (veri) => {
        esit([veri.adet, veri.ekBelirsiz, veri.oncekiIds, veri.oncekiKareler], [3, false, ["old"], [{ key: "old" }]]);
        return { ok: true, kareler: [sonucKare("m3", P[2]), sonucKare("m2"), sonucKare("m1")] };
      },
    });
    esit(await uretCoklu(P, null, { rpaIslemId: "job-par:0" }), [bagli("m1"), bagli("m2"), bagli("m3")]);
    esit(s.olaylar.filter((o) => o === "tik" || o.startsWith("sonuc") || o.startsWith("gonderim")),
      ["tik", "gonderimBekle", "tik", "gonderimBekle", "tik", "gonderimBekle", "sonucCoklu"],
      "üç tıklama da sonuç beklenmeden yapılmalı, her biri kutucukla doğrulanmalı");
    esit(s.olaylar.filter((o) => o.startsWith("temizle:")).length, 3, "her gönderimden sonra istem kutusu boşaltılmalı");
    // Kredi harcayan her basıştan ÖNCE kayıt o ana kadarki bütün gönderimleri bekliyor saymalı.
    esit(s.tikKayitlari.map((k) => [k.durum, k.idx, k.adet || 1, k.onceki?.ids]),
      [["bekliyor", 0, 1, ["old"]], ["bekliyor", 0, 2, ["old"]], ["bekliyor", 0, 3, ["old"]]]);
    esit(s.tikKayitlari[2].bekleyenPromptlar, P);
    const son = rpaKaydi(s.api);
    esit([son.durum, son.idx, son.urller.length, son.izler.length], ["hazir", 3, 3, 3]);
  }));

  await test("açıklama sırası tutmazsa hiçbir görsel bağlanmaz ve prompt tekrar gönderilmez", () => eszamanli(async () => {
    const s = await paralelSahne({
      sonucCoklu: async () => ({ ok: true, kareler: [sonucKare("m3", P[0]), sonucKare("m2"), sonucKare("m1", P[2])] }),
    });
    await patlar(() => uretCoklu(P, null, { rpaIslemId: "job-par:1" }), /FLOW_BELIRSIZ:.*uyuşmuyor/);
    await patlar(() => uretCoklu(P, null, { rpaIslemId: "job-par:1" }), /FLOW_BELIRSIZ/);
    esit(s.tik(), 3);
    esit([rpaKaydi(s.api).durum, rpaKaydi(s.api).adet], ["bekliyor", 3]);
  }));

  await test("ortadaki prompt reddedilirse önceki bağlanır, sonrakiler yeniden üretilir", () => eszamanli(async () => {
    let tur = 0;
    const s = await paralelSahne({
      sonucCoklu: async (veri) => {
        tur++;
        if (tur === 1) return { ok: true, kareler: [sonucKare("m3"),
          { key: "", url: "", caption: "", failed: true, why: "Flow rejected this image" }, sonucKare("m1")] };
        esit(veri.adet, 2);
        return { ok: true, kareler: [sonucKare("m5"), sonucKare("m4")] };
      },
    });
    const hata = await uretCoklu(P, null, { rpaIslemId: "job-par:2" }).then(() => null, (e) => String(e.message));
    dogru(/FLOW_ENGEL: Flow bu görseli üretmedi \(Flow rejected this image\).*«blue bowl/.test(hata), hata);
    esit(hataSinifla(hata), SINIF.ENGEL);
    esit([rpaKaydi(s.api).durum, rpaKaydi(s.api).urller], ["hazir", [bagli("m1")]]);
    const duzeltilmis = [P[0], "a blue vase on a wooden table", P[2]];
    esit(await uretCoklu(duzeltilmis, null, { rpaIslemId: "job-par:2" }), [bagli("m1"), bagli("m4"), bagli("m5")]);
    esit(s.tik(), 5, "yalnız reddedilen ve ondan sonrakiler yeniden gönderilmeli");
  }));

  await test("sonraki promptun hazırlığı düşerse gönderilmiş olan kaybolmaz", () => eszamanli(async () => {
    const s = await paralelSahne({
      tiklaHazirla: async (veri) => veri.prompt === P[1]
        ? { ok: false, hata: "Flow üretim düğmesi hazır değil" }
        : { ok: true, x: 1, y: 1, oncekiIds: ["old"], oncekiKareler: [{ key: "old" }] },
      sonucCoklu: async (veri) => {
        esit(veri.adet, 1);
        return { ok: true, kareler: [sonucKare("m1")] };
      },
    });
    await patlar(() => uretCoklu(P, null, { rpaIslemId: "job-par:3" }), /FLOW_ENGEL:.*hazırlanamadı/);
    esit(s.tik(), 1);
    esit([rpaKaydi(s.api).durum, rpaKaydi(s.api).urller], ["hazir", [bagli("m1")]]);
    const uyari = (await s.api.storage.local.get("loglar")).loglar?.find((k) => /eşzamanlı Flow gönderimi 1\. görselden sonra durdu/.test(k.mesaj));
    dogru(uyari, "durma sebebi akış kaydına yazılmalı");
  }));

  await test("kutucuğu görünmeyen gönderim tek başına beklenir, öncekiler birlikte toplanır", () => eszamanli(async () => {
    let gonderim = 0;
    let beklerkenKayit = null;
    let s;
    s = await paralelSahne({
      gonderimBekle: async () => (++gonderim === 2 ? { ok: false, bekliyor: true } : { ok: true }),
      sonucCoklu: async (veri) => {
        esit([veri.adet, veri.ekBelirsiz], [1, true]);
        return { ok: true, kareler: [sonucKare("m1")] };
      },
      sonuc: async (veri) => {
        if (veri.prompt === P[1]) beklerkenKayit = { ...rpaKaydi(s.api) };
        const key = veri.prompt === P[1] ? "m2" : "m3";
        return { ok: true, kalem: { url: "https://flow-content.google/image/" + key }, mediaId: key };
      },
    });
    esit(await uretCoklu(P, null, { rpaIslemId: "job-par:4" }), [bagli("m1"), bagli("m2"), bagli("m3")]);
    esit(s.tik(), 3);
    esit([beklerkenKayit.durum, beklerkenKayit.idx, beklerkenKayit.adet, beklerkenKayit.urller.length],
      ["bekliyor", 1, undefined, 1], "belirsiz gönderim tek bekleyen olarak kalmalı");
  }));

  await test("birlikte bekleme koparsa kurtarma en üstteki üç görseli sırayla bağlar", () => eszamanli(async () => {
    let ust = ["m3", "m2", "m1"];
    const s = await paralelSahne({
      sonucCoklu: async () => ({ ok: false, hata: "FLOW_BELIRSIZ: Flow sayfası yanıt vermedi" }),
      kurtarAday: async (veri) => {
        esit(veri.adet, 3);
        const kareler = ust.map((key, i) => sonucKare(key, i === 0 ? P[2] : ""));
        return { ok: true, kalem: kareler[0], kareAnahtarlari: [...ust, "old"], ustKareler: kareler };
      },
    });
    const islemId = "job-par:5";
    await patlar(() => uretCoklu(P, null, { rpaIslemId: islemId }), /FLOW_BELIRSIZ/);
    esit([rpaKaydi(s.api).durum, rpaKaydi(s.api).adet], ["bekliyor", 3]);
    ust = ["m3", "m2", "old"];
    await patlar(() => flowRpaKurtarmaAdayi(islemId), /üretimden önce de vardı/);
    ust = ["m3", "m2", "m1"];
    const aday = await flowRpaKurtarmaAdayi(islemId);
    esit([aday.mediaId, aday.adet, aday.kalemler.map((k) => k.key)], ["m3", 3, ["m1", "m2", "m3"]]);
    esit((await flowRpaUretileniBagla(islemId, "m3")).adet, 3);
    const kayit = rpaKaydi(s.api);
    esit([kayit.durum, kayit.idx, kayit.adet, kayit.izler.length], ["hazir", 3, undefined, 3]);
    esit(await uretCoklu(P, null, { rpaIslemId: islemId }), [bagli("m1"), bagli("m2"), bagli("m3")]);
    esit(s.tik(), 3, "kurtarma üretim tıklaması yapmamalı");
  }));

  await test("birlikte bekleyen gönderim boş onaylanınca üçü de yeniden açılır", () => eszamanli(async () => {
    const s = await paralelSahne({ sonucCoklu: async () => ({ ok: false, hata: "FLOW_BELIRSIZ: yok" }) });
    const islemId = "job-par:6";
    await patlar(() => uretCoklu(P, null, { rpaIslemId: islemId }), /FLOW_BELIRSIZ/);
    esit(await flowRpaBosSonucuOnayla(islemId), true);
    const kayit = rpaKaydi(s.api);
    esit([kayit.durum, kayit.adet, kayit.bekleyenPromptlar, kayit.urller], ["hazir", undefined, undefined, []]);
  }));

  await test("sayfa: gönderim tek yeni kutucukla doğrulanır; eşzamanlı sonuçlar kaymayla okunur", async () => {
    const onceki = { document: globalThis.document, location: globalThis.location, getComputedStyle: globalThis.getComputedStyle };
    const kare = (key) => {
      const failed = key === "HATA";
      const img = key && !failed ? {
        naturalWidth: 1024,
        currentSrc: "https://flow-content.google/image/" + key,
        getAttribute: (ad) => ad === "data-media-id" ? key : null,
      } : null;
      return {
        textContent: failed ? "Flow rejected this image" : "",
        getAttribute: (ad) => ad === "aria-label" ? String(key || "") : null,
        getBoundingClientRect: () => ({ width: 100, height: 100 }),
        querySelector: (secici) => secici === "flow-error-tile, .error-tile" ? (failed ? {} : null)
          : secici === "img[data-media-id]" || secici === "img" ? img : null,
      };
    };
    let izgara = [];
    globalThis.location = { protocol: "https:", hostname: "flow.google.com", pathname: `/project/${id}` };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible" });
    globalThis.document = {
      visibilityState: "visible",
      hasFocus: () => true,
      querySelector: () => null,
      querySelectorAll: (secici) => secici === "flow-grid-tile-container" ? izgara.map(kare) : [],
    };
    const oncekiKareler = ["a", "b", "c"].map((key) => ({ key, failed: false }));
    const temel = { projectId: id, oncekiKareler, oncekiIds: ["a", "b", "c"] };
    try {
      izgara = [null, "a", "b", "c"];
      esit((await sayfadaFlowRpa("gonderimBekle", { ...temel, timeoutMs: 200 })).ok, true, "bekleyen kutucuk yeter, görsel beklenmez");
      izgara = ["a", "b", "c"];
      const yok = await sayfadaFlowRpa("gonderimBekle", { ...temel, timeoutMs: 30 });
      dogru(!yok.ok && yok.bekliyor, "kutucuk açılmadıysa belirsiz değil bekliyor dönmeli");
      izgara = [null, null, "a", "b", "c"];
      const iki = await sayfadaFlowRpa("gonderimBekle", { ...temel, timeoutMs: 200 });
      dogru(!iki.ok && /^FLOW_BELIRSIZ:.*birden fazla/.test(iki.hata), iki.hata);

      const coklu = { ...temel, adet: 3, araYoklama: true, timeoutMs: 30 };
      izgara = ["n3", null, null, "a", "b", "c"];
      const kismi = await sayfadaFlowRpa("sonucCoklu", { ...coklu, kismi: true });
      dogru(kismi.ok, "kısmi sonuçta boş kimlikli bekleyen kutucuklar yinelenen görsel sayılmamalı");
      izgara = ["n3", null, "n1", "a", "b", "c"];
      const yarim = await sayfadaFlowRpa("sonucCoklu", coklu);
      dogru(!yarim.ok && yarim.bekliyor && /2\/3 sonuç hazır/.test(yarim.tani), yarim.tani);
      izgara = ["n3", "HATA", "n1", "a", "b", "c"];
      const tam = await sayfadaFlowRpa("sonucCoklu", coklu);
      dogru(tam.ok, tam.hata);
      esit(tam.kareler.map((k) => [k.key, k.failed]), [["n3", false], ["", true], ["n1", false]]);
      izgara = ["x", "n3", "n2", "n1", "a", "b", "c"];
      const fazla = await sayfadaFlowRpa("sonucCoklu", coklu);
      dogru(!fazla.ok && /3 gönderim için Flow 4 yeni/.test(fazla.hata), fazla.hata);
      const ekli = await sayfadaFlowRpa("sonucCoklu", { ...coklu, ekBelirsiz: true });
      esit(ekli.kareler.map((k) => k.key), ["n3", "n2", "n1"], "belirsiz gönderimin kutucuğu atlanmalı");
      izgara = ["n3", "n2", "n1", "a", "b", "c"];
      esit((await sayfadaFlowRpa("sonucCoklu", { ...coklu, ekBelirsiz: true })).kareler.map((k) => k.key), ["n3", "n2", "n1"]);
      izgara = ["n3", "n2", "a", "n1", "b", "c"];
      const bozuk = await sayfadaFlowRpa("sonucCoklu", coklu);
      dogru(!bozuk.ok && bozuk.bekliyor, "hizası bozuk ızgara sonuç sayılmamalı");
      izgara = ["n3", "n2", "n1", "a", "b", "c"];
      const aday = await sayfadaFlowRpa("kurtarAday", { projectId: id, adet: 3 });
      esit(aday.ustKareler.map((k) => k.key), ["n3", "n2", "n1"]);
    } finally {
      globalThis.document = onceki.document;
      globalThis.location = onceki.location;
      globalThis.getComputedStyle = onceki.getComputedStyle;
    }
  });

  await test("Flow olağan dışı etkinlik retleri kanal bazında gün gün sayılır, 14 günden eskisi silinir", async () => {
    chromeKur();
    const g1 = new Date("2026-10-21T10:00:00Z"), g2 = new Date("2026-10-22T10:00:00Z");
    esit(await olagandisiSay({ channelId: "bajo" }, g1), { kanal: "bajo", bugun: 1, son7: 1 });
    esit(await olagandisiSay({ channelId: "bajo" }, g1), { kanal: "bajo", bugun: 2, son7: 2 });
    esit(await olagandisiSay({ channelId: "bible" }, g1), { kanal: "bible", bugun: 1, son7: 1 }, "kanallar ayrı sayılır");
    esit(await olagandisiSay({ channelId: "bajo" }, g2), { kanal: "bajo", bugun: 1, son7: 3 });
    const r = await olagandisiSay({ channelId: "bajo" }, new Date("2026-11-20T10:00:00Z"));
    esit(r, { kanal: "bajo", bugun: 1, son7: 1 }, "eski günler silinmeli");
  });
}
