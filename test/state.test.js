// state.js testleri: birleştirme (merge), göç (migration) ve kuyruk seçimi.
// Bunlar projenin en kritik veri katmanı — yarış durumları burada kaybediliyordu.

import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";

export default async function calistir() {
  grup("state — kaydet() birleştirmesi");

  await test("iki okuyucu farklı alanları değiştirirse ikisi de korunur", async () => {
    chromeKur();
    const state = await import("../yt-extension/lib/state.js?m1");
    const j = await state.jobEkle("konu");

    const a = await state.bul(j.id); // arka plan kopyası
    const b = await state.bul(j.id); // ekran kopyası
    a.durum = "SENARYO_YAZILIYOR";
    a.ses_task_id = "task-123";
    await state.kaydet(a);

    b.senaryo = "operatörün yazdığı metin";
    await state.kaydet(b);

    const son = await state.bul(j.id);
    esit(son.durum, "SENARYO_YAZILIYOR", "arka planın durumu ezilmemeli");
    esit(son.ses_task_id, "task-123", "arka planın task id'si ezilmemeli");
    esit(son.senaryo, "operatörün yazdığı metin", "ekranın düzenlemesi yazılmalı");
  });

  await test("aynı alanı ikisi de değiştirirse son yazan kazanır", async () => {
    chromeKur();
    const state = await import("../yt-extension/lib/state.js?m2");
    const j = await state.jobEkle("konu");
    const a = await state.bul(j.id);
    const b = await state.bul(j.id);
    a.senaryo = "A";
    await state.kaydet(a);
    b.senaryo = "B";
    await state.kaydet(b);
    esit((await state.bul(j.id)).senaryo, "B");
  });

  await test("silinmiş iş kaydet() ile diriltilmez", async () => {
    chromeKur();
    const state = await import("../yt-extension/lib/state.js?m3");
    const j = await state.jobEkle("konu");
    const kopya = await state.bul(j.id);
    await state.sil(j.id);
    kopya.senaryo = "geç kalan yazma";
    const sonuc = await state.kaydet(kopya);
    esit(sonuc, null, "kaydet null dönmeli");
    esit((await state.tumJoblar()).length, 0, "iş geri gelmemeli");
  });

  await test("alan silme birleştirmede de uygulanır", async () => {
    chromeKur();
    const state = await import("../yt-extension/lib/state.js?m4");
    const j = await state.jobEkle("konu");
    const a = await state.bul(j.id);
    a.flow_bekleyen = { idx: 0, urller: ["u1"] };
    await state.kaydet(a);
    const b = await state.bul(j.id);
    delete b.flow_bekleyen;
    await state.kaydet(b);
    dogru(!("flow_bekleyen" in (await state.bul(j.id))), "alan silinmeliydi");
  });

  grup("state — şema göçü");

  await test("sürümsüz eski kayıt en güncel şemaya çekilir", async () => {
    chromeKur({ jobs: [{ id: "eski_1", konu: "x", durum: "SIRADA", op: { adim: "FLOW_URETIM" } }] });
    const state = await import("../yt-extension/lib/state.js?m5");
    const j = await state.bul("eski_1");
    esit(j.schemaVersion, state.SEMA_SURUMU, "sürüm yazılmalı");
    esit(Array.isArray(j.gorsel_promptlar), true, "eksik dizi alanı tamamlanmalı");
    dogru(!("op" in j), "eski yarım işlem izi temizlenmeli");
  });

  await test("göç diske bir kez yazılır ve kalıcıdır", async () => {
    const c = chromeKur({ jobs: [{ id: "eski_2", konu: "x", durum: "SIRADA" }] });
    const state = await import("../yt-extension/lib/state.js?m6");
    await state.tumJoblar();
    esit(c._depo.jobs[0].schemaVersion, state.SEMA_SURUMU, "göç storage'a yazılmalı");
  });

  await test("güncel kayıt göçten etkilenmez", async () => {
    const state0 = await import("../yt-extension/lib/state.js?m7a");
    chromeKur({ jobs: [{ id: "yeni", konu: "x", durum: "SIRADA", schemaVersion: state0.SEMA_SURUMU, gorsel_promptlar: ["p"] }] });
    const state = await import("../yt-extension/lib/state.js?m7");
    const j = await state.bul("yeni");
    esit(j.gorsel_promptlar, ["p"], "mevcut veri korunmalı");
  });

  grup("state — kuyruk seçimi");

  await test("onay bekleyen iş arkasındaki kuyruğu kilitlemez", async () => {
    chromeKur({ jobs: [
      { id: "j1", durum: "ONAY_BEKLIYOR_KONU", schemaVersion: 2 },
      { id: "j2", durum: "SIRADA", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?m8");
    esit((await state.aktifJob()).id, "j2", "ilerleyebilen iş seçilmeli");
  });

  await test("onay geldiyse o iş yeniden öne geçer", async () => {
    chromeKur({ jobs: [
      { id: "j1", durum: "ONAY_BEKLIYOR_KONU", secilen_konu: { baslik: "seçildi" }, schemaVersion: 2 },
      { id: "j2", durum: "SIRADA", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?m9");
    esit((await state.aktifJob()).id, "j1", "girdisi gelen iş atlanmamalı");
  });

  await test("hepsi bekliyorsa ilk iş yine de döner", async () => {
    chromeKur({ jobs: [
      { id: "j1", durum: "ONAY_BEKLIYOR_PROMPT", schemaVersion: 2 },
      { id: "j2", durum: "GEMINI_ONAY_BEKLIYOR", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?m10");
    esit((await state.aktifJob()).id, "j1");
  });

  await test("bitmiş işler aktif seçilmez", async () => {
    chromeKur({ jobs: [
      { id: "j1", durum: "TAMAM", schemaVersion: 2 },
      { id: "j2", durum: "HATA", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?m11");
    esit(await state.aktifJob(), null);
  });
}
