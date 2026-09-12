import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import { flowProjeCoz, flowUrlCoz } from "../yt-extension/lib/flow-url.js";
import { flowTabHazirla, tamYuklenmeyiBekle, saglik, OTURUM_UCLARI, yetkiHatasi, _labsBaglamiYokAyarla } from "../yt-extension/adapters/flow.js";
import { sayfadaFlowRpc } from "../yt-extension/adapters/flow-rpc.js";
import { hataSinifla, SINIF } from "../yt-extension/lib/orkestra.js";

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
    create: async ({ url }) => {
      const tab = { id: 100, url, status: "complete" };
      acilan.push(tab);
      return tab;
    },
    onUpdated: { addListener: (f) => dinleyiciler.add(f), removeListener: (f) => dinleyiciler.delete(f) }
  };
  return { api, acilan, dinleyiciler };
}

export default async function calistir() {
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
    dogru(/batchexecute/i.test(gocmus), "yeni protokol yolu soylenmeli");
    dogru(!/elle|storyboard/i.test(gocmus), "elle yukleme onerilmemeli");
    dogru(/HER denemede/.test(gocmus), "tekrarin ise yaramayacagi soylenmeli");
    _labsBaglamiYokAyarla(false);
  });

  grup("Flow — proje bağlantısı ve sekme hazırlığı");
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

  await test("sağlık denetimi yeni Flow arayüzünde Labs jetonu istemeden RPC canary çalıştırır", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: "" } } });
    const eskiFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error("yeni Flow canary Labs oturum ucunu çağırmamalı"); };
    let enjekteEdilenTab = null;
    api.scripting = { executeScript: async ({ target }) => {
      enjekteEdilenTab = await api.tabs.get(target.tabId);
      return [{ result: { ok: true, tani: "Flow RPC · proje erişimi ✓ · Nano Banana 2 · 16:9" } }];
    } };
    try {
      const sonuc = await saglik();
      dogru(sonuc.ok, "canary yeşil olmalı: " + sonuc.tani);
      dogru(sonuc.tani.includes("Flow RPC"), "yeni RPC canary tanısı dönmeli");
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
}
