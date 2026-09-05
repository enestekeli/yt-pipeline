import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import { flowProjeCoz, flowUrlCoz } from "../yt-extension/lib/flow-url.js";
import { flowTabHazirla, flowApiTabHazirla, tamYuklenmeyiBekle, saglik } from "../yt-extension/adapters/flow.js";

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
  await test("sağlık denetimi URL'den kimliği kurtarır", async () => {
    const { api } = sekmeler([{ id: 4, status: "complete", url: yeni }]);
    await api.storage.local.set({ ayarlar: { flow: { projectUrl: yeni, projectId: "" } } });
    api.scripting = { executeScript: async ({ target }) => {
      const tab = await api.tabs.get(target.tabId);
      dogru(tab.url.startsWith("https://labs.google/"), "Oturum kodu yeni Angular sayfasında çalışmamalı");
      return [{ result: { ok: true, tani: "oturum canlı" } }];
    } };
    const sonuc = await saglik();
    dogru(sonuc.ok);
    dogru(sonuc.tani.includes(id.slice(0, 12)));
  });
  await test("yeni arayüz için mevcut Labs API sekmesini kullanır", async () => {
    const { acilan } = sekmeler([{ id: 4, status: "complete", url: yeni }, { id: 5, status: "complete", url: eski }]);
    esit(await flowApiTabHazirla(yeni, id), 5);
    esit(acilan.length, 0);
  });
}
