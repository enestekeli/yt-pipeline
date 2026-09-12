import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import { flowProjeCoz, flowUrlCoz } from "../yt-extension/lib/flow-url.js";
import { flowTabHazirla, tamYuklenmeyiBekle, saglik, OTURUM_UCLARI, yetkiHatasi, _labsBaglamiYokAyarla } from "../yt-extension/adapters/flow.js";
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
    dogru(/elle|batchexecute/i.test(gocmus), "operatore ne yapacagi soylenmeli");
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

  await test("sağlık denetimi URL'den kimliği kurtarır ve jetonu arka planda alır", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: "" } } });
    const geriAl = oturumUcuTakli({ access_token: "tok", expires: "2026-09-06T01:16:02Z" });
    let enjekteEdilenTab = null;
    api.scripting = { executeScript: async ({ target }) => {
      enjekteEdilenTab = await api.tabs.get(target.tabId);
      return [{ result: { ok: true, tani: "grecaptcha hazır · BOQ/Angular" } }];
    } };
    try {
      const sonuc = await saglik();
      dogru(sonuc.ok, "canary yeşil olmalı: " + sonuc.tani);
      dogru(sonuc.tani.includes(id.slice(0, 12)), "proje kimliği URL'den kurtarılmalı");
      dogru(sonuc.tani.includes("jeton"), "jeton ayrı raporlanmalı");
      // ENJEKSİYON LABS BAĞLAMINDA OLMALI — sahada 401 ile öğrenildi. Jeton Labs oturumundan
      // basılıyor, XHR ise sayfadan gidiyor ve isteğin Origin'i sayfanın alan adı oluyor;
      // yeni arayüzden gönderilen istek "hesap doğru, giriş sağlam" olduğu hâlde reddediliyor.
      // Canary de üretimle aynı sekmeyi kullanmalı, yoksa yeşil yanıp üretimde patlar.
      dogru(enjekteEdilenTab.url.startsWith("https://labs.google/"),
        "API bağlamı Labs olmalı, enjeksiyon burada yapıldı: " + enjekteEdilenTab.url);
    } finally { geriAl(); }
  });

  await test("jeton sayfadan DEĞİL arka plandan gelir (yeni arayüzde de çalışır)", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: id } } });
    // Oturum ucu düşerse canary KIRMIZI olmalı ve sebebi jeton diye adlandırmalı — sekmeyi
    // suçlamamalı. Eskiden bu durum "oturum ucu bulunamadı" diye adres sorunu gibi görünüyordu.
    const geriAl = oturumUcuTakli({});
    api.scripting = { executeScript: async () => [{ result: { ok: true, tani: "grecaptcha hazır" } }] };
    try {
      const sonuc = await saglik();
      dogru(!sonuc.ok, "jeton yokken canary kırmızı olmalı");
      dogru(/jeton/.test(sonuc.tani), "sebep jeton olarak adlandırılmalı: " + sonuc.tani);
    } finally { geriAl(); }
  });
}
