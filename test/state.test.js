// state.js testleri: birleştirme (merge), göç (migration) ve kuyruk seçimi.
// Bunlar projenin en kritik veri katmanı — yarış durumları burada kaybediliyordu.

import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";

export default async function calistir() {
  grup("konu geçmişi — kanal değişimi");

  // Bu liste Claude'a "bunları tekrarlama" diye gidiyor. Yeni bir kanala geçildiğinde eski
  // kanalın 400 fikri yasaklı kalırsa, yeni kanal HİÇ YAPMADIĞI konuları öneremiyor —
  // kimse "neden bu konu hiç gelmiyor" diye aramaz, sessiz bir kalite kaybı.
  await test("önerilmiş konular temizlenebilir", async () => {
    chromeKur({ onerilmisKonular: ["eski kanal fikri 1", "eski kanal fikri 2"] });
    // Modül chrome taklidi kurulduktan SONRA yüklenmeli; sorgu eki önbelleği kırıyor.
    const state = await import("../yt-extension/lib/state.js?kanal1");
    esit((await state.onerilmisKonular()).length, 2, "başlangıç");
    esit(await state.onerileriTemizle(), 2, "kaç başlık silindiği bildirilmeli");
    esit((await state.onerilmisKonular()).length, 0, "liste boşalmalı");
    // Temizlikten sonra normal ekleme çalışmaya devam etmeli.
    await state.onerileriEkle(["yeni kanal fikri"]);
    esit((await state.onerilmisKonular()).length, 1);
  });

  await test("boş listeyi temizlemek hata vermez", async () => {
    chromeKur({});
    const state = await import("../yt-extension/lib/state.js?kanal2");
    esit(await state.onerileriTemizle(), 0);
  });

  grup("kanal arşivi — boş kanal ile başarısız tarama");

  // Bu ikisi UZUN SÜRE aynı şeye indirgeniyordu: ikisi de boş liste döndürüyordu, kod da
  // ikisini birden "tarama başarısız" sayıp her turda "Claude kanal geçmişini GÖRMEDEN fikir
  // üretecek, konu tekrarı olabilir" uyarısı düşüyordu. Henüz hiç video yayınlamamış bir
  // kanalda bu uyarı YALAN ve her konu bulma turunda tekrarlıyor — operatörü uyarı körü
  // yapmanın en kısa yolu, üstelik gerçek bir tarama arızası da aynı metinle geleceği için
  // ayırt edilemez hale geliyor.
  function youtubeChromeKur(sayfaSonucu, baslangic = {}) {
    const api = chromeKur(baslangic);
    let sonTabId = 0;
    api.sonYoutubeUrl = null;
    api.tabs = {
      async create(opts = {}) { sonTabId += 1; api.sonYoutubeUrl = opts.url || null; return { id: sonTabId }; },
      async remove() {},
      onUpdated: {
        addListener(fn) { setTimeout(() => fn(sonTabId, { status: "complete" }), 0); },
        removeListener() {}
      }
    };
    api.scripting = { async executeScript() { return [{ result: sayfaSonucu }]; } };
    return api;
  }

  const AYAR = { ayarlar: { youtube: { kanalUrl: "https://www.youtube.com/@YeniKanal" } } };
  const sonLog = async (api) => ((await api.storage.local.get("loglar")).loglar || []).slice(-1)[0];

  await test("kanalda hiç video yoksa BİLGİ düşer, uyarı değil", async () => {
    const api = youtubeChromeKur({ ok: true, videolar: [] }, AYAR);
    const yt = await import("../yt-extension/adapters/youtube.js?bos");
    esit(await yt.kanalBasliklari(), [], "boş liste dönmeli");
    const l = await sonLog(api);
    esit(l.seviye, "bilgi", "boş kanal bir arıza değil");
    dogru(!/başarısız/i.test(l.mesaj), "mesaj 'başarısız' dememeli: " + l.mesaj);
  });

  await test("tarama gerçekten patlarsa UYARI düşer (RSS de yoksa)", async () => {
    const api = youtubeChromeKur({ ok: false, hata: "ytInitialData yok", videolar: [] }, AYAR);
    const fetchOnceki = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error("ağ yok"); };
    try {
      const yt = await import("../yt-extension/adapters/youtube.js?patlak");
      esit(await yt.kanalBasliklari(), [], "boş liste dönmeli");
      const l = await sonLog(api);
      esit(l.seviye, "uyari", "gerçek arıza uyarı olmalı");
      dogru(/başarısız/i.test(l.mesaj) && /RSS: ağ yok/.test(l.mesaj), "mesaj arızayı ve RSS sebebini söylemeli: " + l.mesaj);
    } finally { globalThis.fetch = fetchOnceki; }
  });

  await test("tarama patlarsa RSS yedeği devreye girer: son videolar önbellekle birleşir, zaman damgası yazılmaz", async () => {
    // Çerez duvarı / arayüz değişikliği sayfa taramasını düşürebiliyor (2026-10-15). RSS izin
    // istemez ve yönlenmez; yalnız son 15 videoyu verir, o yüzden tam tarama yine denenmeli.
    const api = youtubeChromeKur({ ok: false, hata: "Cannot access contents of url", videolar: [] }, {
      ayarlar: { youtube: { kanalUrl: "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv", videolarV3: [{ id: "eski1", title: "Eski video" }], basliklarKanalV3: "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv" } }
    });
    const fetchOnceki = globalThis.fetch;
    const istekler = [];
    globalThis.fetch = async (url) => {
      istekler.push(String(url));
      if (!/feeds\/videos\.xml\?channel_id=UCabcdefghijklmnopqrstuv$/.test(String(url))) throw new Error("beklenmeyen istek: " + url);
      return { ok: true, status: 200, async text() {
        return "<feed><entry><yt:videoId>eski1</yt:videoId><title>Eski video</title></entry><entry><yt:videoId>yeni2</yt:videoId><title>Why a GOAT? &amp; more</title></entry></feed>";
      } };
    };
    try {
      const yt = await import("../yt-extension/adapters/youtube.js?rss");
      const sonuc = await yt.kanalBasliklari();
      esit(sonuc.map((v) => v.id), ["eski1", "yeni2"], "önbellek + RSS, tekrar yok");
      esit(sonuc[1].title, "Why a GOAT? & more", "XML varlıkları çözülmeli");
      esit(istekler.length, 1, "kanal kimliği adresten çıkınca HTML isteği yapılmamalı");
      const l = await sonLog(api);
      dogru(/RSS yedeği/.test(l.mesaj), "uyarı RSS'i söylemeli: " + l.mesaj);
      const y = (await api.storage.local.get("ayarlar")).ayarlar.youtube;
      esit(y.videolarV3.length, 2, "birleşik liste önbelleğe yazılmalı");
      dogru(!y.basliklarZamanV3, "RSS yedeği tam tarama sayılmamalı (zaman damgası yok)");
      esit(yt.kanalIdCoz("https://www.youtube.com/@Kanal", '<link rel="alternate" href="https://www.youtube.com/feeds/videos.xml?channel_id=UCzyxwvutsrqponmlkjihgfe">'), "UCzyxwvutsrqponmlkjihgfe");
      esit(yt.kanalIdCoz("https://www.youtube.com/@Kanal", "<html>yok</html>"), null);
    } finally { globalThis.fetch = fetchOnceki; }
  });

  await test("YouTube taraması job context kanal URL'sini kullanır ve canlı önbelleği kirletmez", async () => {
    const api = youtubeChromeKur({ ok: true, videolar: [{ id: "v1", title: "Snapshot videosu" }] }, {
      ayarlar: { youtube: { kanalUrl: "https://www.youtube.com/@CanliKanal" } }
    });
    const yt = await import("../yt-extension/adapters/youtube.js?ctx1");
    const ctx = {
      channelId: "kanal-a",
      ayarlar: { youtube: { kanalUrl: "https://www.youtube.com/@SnapshotKanal" } }
    };
    const sonuc = await yt.kanalBasliklari(false, ctx);
    esit(sonuc[0].title, "Snapshot videosu");
    esit(api.sonYoutubeUrl, "https://www.youtube.com/@SnapshotKanal/videos", "taranan URL snapshot kanalından gelmeli");
    const y = (await api.storage.local.get("ayarlar")).ayarlar.youtube;
    esit(y.kanalUrl, "https://www.youtube.com/@CanliKanal", "canlı aktif kanal cache yazımıyla kirlenmemeli");
    dogru(!y.videolarV3, "contextli job canlı YouTube önbelleği yazmamalı");
  });

  // Boş sonucu önbelleğe almak, ilk video yüklendiğinde 12 saat boyunca görülmemesi demek —
  // yani bu listenin önlemek için var olduğu konu tekrarına kapı açmak.
  await test("boş sonuç ÖNBELLEĞE ALINMAZ", async () => {
    const api = youtubeChromeKur({ ok: true, videolar: [] }, AYAR);
    const yt = await import("../yt-extension/adapters/youtube.js?onbellek");
    await yt.kanalBasliklari();
    const y = (await api.storage.local.get("ayarlar")).ayarlar.youtube;
    dogru(!y.basliklarZamanV3, "boş tarama zaman damgası yazmamalı");
    dogru(!y.videolarV3, "boş tarama önbellek yazmamalı");
  });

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
    chromeKur({ jobs: [{ id: "eski_1", konu: "x", durum: "SIRADA" }] });
    const state = await import("../yt-extension/lib/state.js?m5");
    const j = await state.bul("eski_1");
    esit(j.schemaVersion, state.SEMA_SURUMU, "sürüm yazılmalı");
    esit(Array.isArray(j.gorsel_promptlar), true, "eksik dizi alanı tamamlanmalı");
    esit(j.op_belirsiz, false, "yeni alan varsayılana çekilmeli");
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

// --- Regresyon testleri -----------------------------------------------------
export async function regresyonlar() {
  const { test, grup, esit, dogru, chromeKur } = await import("./yardimci.js");

  grup("state — göç regresyonları");

  await test("sürümsüz kayıttaki GEÇERLİ op izi KORUNUR (çift kredi koruması)", async () => {
    // v0.21.2 `op` alanını sürümlemeden önce eklemişti. Sürümsüz bir kayıtta geçerli bir iz
    // bulunabilir; silmek, op sisteminin önlemek için var olduğu çift harcamaya kapı açar.
    chromeKur({ jobs: [{ id: "izli", durum: "SESLENDIRME", op: { adim: "SESLENDIRME", ts: 1 } }] });
    const state = await import("../yt-extension/lib/state.js?r2");
    const j = await state.bul("izli");
    dogru(j.op && j.op.adim === "SESLENDIRME", "geçerli iz silinmemeliydi");
  });

  await test("bozuk op izi atılır", async () => {
    chromeKur({ jobs: [{ id: "bozuk", durum: "SIRADA", op: "saçma" }] });
    const state = await import("../yt-extension/lib/state.js?r3");
    dogru(!(await state.bul("bozuk")).op, "yapısı bozuk iz temizlenmeliydi");
  });

  grup("state — CapCut emekliliği göçü");

  await test("CAPCUT_* durumundaki iş FFMPEG_MONTAJ'a taşınır (takılı kalmasın)", async () => {
    // CapCut adaptörü kaldırıldı. Yolda kalmış bir iş artık var olmayan bir duruma bakıyor olurdu:
    // durum makinesi onu ilerletemez. Görsel ve ses IndexedDB'de durduğu için FFmpeg'e
    // aktarmak kredi harcamaz.
    chromeKur({ jobs: [
      { id: "c1", durum: "CAPCUT_MONTAJ", schemaVersion: 2, export_bas: 123 },
      { id: "c2", durum: "CAPCUT_EXPORT", schemaVersion: 2 },
      { id: "c3", durum: "HATA", hata_durum: "CAPCUT_EXPORT", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?c1");
    esit((await state.bul("c1")).durum, "FFMPEG_MONTAJ");
    esit((await state.bul("c2")).durum, "FFMPEG_MONTAJ");
    esit((await state.bul("c3")).hata_durum, "FFMPEG_MONTAJ", "↻ yeniden dene doğru adıma dönmeli");
    dogru(!("export_bas" in (await state.bul("c1"))), "CapCut'a özgü alan temizlenmeli");
  });

  await test("göç yalnız CapCut durumlarına dokunur", async () => {
    chromeKur({ jobs: [{ id: "s1", durum: "SESLENDIRME", hata_durum: "FLOW_URETIM", schemaVersion: 2, ses_task_id: "t1" }] });
    const state = await import("../yt-extension/lib/state.js?c2");
    const j = await state.bul("s1");
    esit(j.durum, "SESLENDIRME");
    esit(j.hata_durum, "FLOW_URETIM");
    esit(j.ses_task_id, "t1", "kredi taşıyan alan korunmalı");
  });

  await test("yarıda kalmış düzeltme bayrağı durum makinesine taşınır", async () => {
    // duzeltiliyor bayrağı mesaj handler'ında yaşıyordu: worker ölürse storage'da sonsuza dek
    // takılı kalıyor ve "düzelt" düğmesi o iş için hep reddediyordu. İş artık kendi durumunda
    // yaşıyor; tik onu kaldığı yerden devam ettirir.
    chromeKur({ jobs: [{ id: "d1", durum: "GEMINI_ONAY_BEKLIYOR", duzeltiliyor: true, duzeltiliyor_ts: 1, schemaVersion: 3 }] });
    const state = await import("../yt-extension/lib/state.js?d1");
    const j = await state.bul("d1");
    esit(j.durum, "SENARYO_DUZELTILIYOR", "takılı düzeltme akışa dönmeli");
    dogru(!("duzeltiliyor" in j) && !("duzeltiliyor_ts" in j), "ölü bayraklar temizlenmeli");
  });

  grup("state — kuyruk seçimi regresyonları");

  await test("3 başlık seçilen iş 'atıl' sayılmaz (alan adı driftı)", async () => {
    // atilBekliyor var olmayan `secilen_baslik` (tekil) alanına bakıyordu; baslikSec ise
    // `secilen_basliklar` (çoğul) yazıyor. Sonuç: başlıkları seçilmiş iş, önünde operatör
    // bekleyen başka bir iş varken hiç işlenmiyordu.
    chromeKur({ jobs: [
      { id: "j1", durum: "ONAY_BEKLIYOR_KONU", schemaVersion: 2 },
      { id: "j2", durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["A", "B", "C"], schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?r5");
    esit((await state.aktifJob()).id, "j2", "girdisi gelen iş seçilmeliydi");
  });

  await test("başlık seçimi eksikse (3'ten az) iş hâlâ atıl sayılır", async () => {
    chromeKur({ jobs: [
      { id: "j1", durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["A", "B"], schemaVersion: 2 },
      { id: "j2", durum: "SIRADA", schemaVersion: 2 }
    ] });
    const state = await import("../yt-extension/lib/state.js?r6");
    esit((await state.aktifJob()).id, "j2", "yarım seçim akışı ilerletmemeli");
  });

  await test("göç, eşzamanlı kaydet() ile yarışıp alan kaybettirmez", async () => {
    // Göç tüm diziyi yeniden yazıyor. Kilit dışında yapılırsa arada kaydedilen alanlar silinir.
    chromeKur({ jobs: [{ id: "yaris", durum: "FLOW_URETIM" }] });
    const state = await import("../yt-extension/lib/state.js?r4");
    const okunan = await state.bul("yaris");           // göçü tetikler
    okunan.flow_index = 12;                            // arka planın yazdığı alan
    await state.kaydet(okunan);
    await state.tumJoblar();                           // göç tekrar çalışsa bile
    esit((await state.bul("yaris")).flow_index, 12, "göç yazımı alanı ezmemeli");
  });

  await test("kaydet artifacts'ı alt alan bazında birleştirir: eşzamanlı stale işareti adımın kaydıyla ezilmez", async () => {
    // Adım (tik) iş kopyasını okur, dakikalarca çalışır; bu arada operatör senaryoyu düzenler ve
    // ses/mp4 stale işaretlenir. Adım bitip kendi kopyasını kaydedince işaretler kayboluyordu.
    chromeKur({ jobs: [{ id: "art", durum: "GORSEL_PROMPT", schemaVersion: 6,
      artifacts: { ses: { rev: 1, stale: false }, mp4: { rev: 1, stale: false }, images: { "0": { rev: 1 }, "1": { rev: 1 } } } }] });
    const state = await import("../yt-extension/lib/state.js?art1");
    const adim = await state.bul("art");                 // tik'in kopyası
    const duzenleme = await state.bul("art");            // mesaj işleyicisinin kopyası
    duzenleme.artifacts.ses.stale = true;
    duzenleme.artifacts.mp4.stale = true;
    await state.kaydet(duzenleme);
    adim.artifacts.gorselPromptlar = { rev: 2, stale: false };   // adımın ürettiği
    adim.artifacts.images["1"] = { rev: 2 };
    await state.kaydet(adim);
    const son = await state.bul("art");
    esit(son.artifacts.ses.stale, true, "eşzamanlı stale işareti korunmalı");
    esit(son.artifacts.mp4.stale, true);
    esit(son.artifacts.gorselPromptlar, { rev: 2, stale: false }, "adımın yazdığı artifact girmeli");
    esit(son.artifacts.images, { "0": { rev: 1 }, "1": { rev: 2 } }, "görsel alt alanı da ayrı birleşmeli");
    // Silme de alt alan bazında: kopya bir görseli kaldırırsa yalnız o gider.
    const k = await state.bul("art");
    delete k.artifacts.images["0"];
    await state.kaydet(k);
    esit(Object.keys((await state.bul("art")).artifacts.images), ["1"]);
  });

  grup("state — şema göçü 5→6 (medya stratejisi)");

  await test("sürüm 5 kayıt medya_stratejisi ve medya_plan alır", async () => {
    chromeKur({ jobs: [{ id: "s5", durum: "SIRADA", schemaVersion: 5 }] });
    const state = await import("../yt-extension/lib/state.js?ms1");
    const j = await state.bul("s5");
    esit(j.schemaVersion, state.SEMA_SURUMU, "en güncel sürüme çekilmeli");
    esit(j.medya_stratejisi?.mod, "full_flow", "varsayılan mod full_flow");
    esit(Array.isArray(j.medya_plan), true, "medya_plan dizi olmalı");
    esit(j.medya_plan.length, 0, "başlangıçta boş");
  });

  await test("bozuk medya_stratejisi objesi de düzelir", async () => {
    chromeKur({ jobs: [{ id: "s5b", durum: "SIRADA", schemaVersion: 5, medya_stratejisi: "yanlis" }] });
    const state = await import("../yt-extension/lib/state.js?ms2");
    const j = await state.bul("s5b");
    esit(j.medya_stratejisi?.mod, "full_flow", "bozuk değer full_flow'a çekilmeli");
  });

  await test("yeni job medya_stratejisi full_flow ve medya_plan [] ile oluşur", async () => {
    chromeKur();
    const state = await import("../yt-extension/lib/state.js?ms3");
    const j = await state.jobEkle("test konusu");
    esit(j.medya_stratejisi?.mod, "full_flow", "yeni job full_flow ile başlamalı");
    esit(Array.isArray(j.medya_plan), true, "medya_plan dizi olmalı");
    esit(j.medya_plan.length, 0, "medya_plan boş başlamalı");
    esit(j.schemaVersion, state.SEMA_SURUMU, "yeni job güncel şemada");
  });

  grup("state — kanal bağı");

  await test("yeni job aktif kanal ve kanal snapshot'ı ile pinlenir", async () => {
    chromeKur({ ayarlar: {
      aktifKanal: "kanal-a",
      kanalOnbellek: {
        format: { dil: "Almanca" },
        videoQuality: { timing: { required: "semantic_scene_plan", fallbackPolicy: "review" } },
        policies: { persona: { content: "Kanal A persona policy" } }
      },
      youtube: { kanalUrl: "https://www.youtube.com/@KanalA", videolarV3: [{ title: "cache" }], basliklarZamanV3: 123 }
    } });
    const state = await import("../yt-extension/lib/state.js?ch1");
    const j = await state.jobEkle("kanal bağlı konu");
    esit(j.channelId, "kanal-a", "job aktif kanala bağlanmalı");
    dogru(j.channelConfigHash && j.channelConfigHash === j.channelRevision, "kanal hash/revision yazılmalı");
    esit(j.channelSnapshot.format.dil, "Almanca", "snapshot kanal profilini taşımalı");
    esit(j.channelSnapshot.videoQuality.timing.required, "semantic_scene_plan", "quality policy snapshot'a girmeli");
    esit(j.channelSnapshot.policies.persona.content, "Kanal A persona policy", "generic policies snapshot'a girmeli");
    esit(j.channelSnapshot.youtube.kanalUrl, "https://www.youtube.com/@KanalA", "YouTube kanal kimliği snapshot'a girmeli");
    dogru(!j.channelSnapshot.youtube.videolarV3, "YouTube tarama cache'i snapshot'a girmemeli");
  });

  await test("kanal bazlı öneri geçmişleri birbirini kirletmez", async () => {
    chromeKur({});
    const state = await import("../yt-extension/lib/state.js?ch2");
    await state.onerileriEkle(["Kanal A fikri"], "kanal-a");
    await state.onerileriEkle(["Kanal B fikri"], "kanal-b");
    esit(await state.onerilmisKonular("kanal-a"), ["Kanal A fikri"]);
    esit(await state.onerilmisKonular("kanal-b"), ["Kanal B fikri"]);
    esit(await state.onerileriTemizle("kanal-a"), 1);
    esit(await state.onerilmisKonular("kanal-a"), []);
    esit(await state.onerilmisKonular("kanal-b"), ["Kanal B fikri"], "başka kanal korunmalı");
  });

  await test("aynı kanal filtresi bağlı job'ları ayırır, eski unbound job global kalır", async () => {
    chromeKur({});
    const state = await import("../yt-extension/lib/state.js?ch3");
    dogru(state.ayniKanal({ channelId: "a" }, { channelId: "a" }), "aynı kanal geçmeli");
    dogru(!state.ayniKanal({ channelId: "b" }, { channelId: "a" }), "farklı kanal dışlanmalı");
    dogru(state.ayniKanal({ channelId: "b" }, { channelId: null }), "eski unbound hedef global davranmalı");
  });
}

// İş arşivi gözlemcisi: kaydet() değişen alanları bildirir. En büyük risk KİLİTLENME —
// kilit yeniden girişli değil, gözlemci kilidin içinden çağrılırsa state çağıran her
// gözlemci boru hattını sonsuza kadar dondurur.
export async function gozlemciTestleri() {
  grup("state — değişim gözlemcisi (iş arşivi kancası)");

  const yukle = async (etiket) => {
    chromeKur({});
    return await import("../yt-extension/lib/state.js?" + etiket);
  };

  await test("yalnızca GERÇEKTEN değişen alanlar bildirilir", async () => {
    const state = await yukle("goz1");
    const job = await state.jobEkle("konu");
    const gorulen = [];
    state.degisimGozle((kayit, degisenler) => { gorulen.push(degisenler); });

    job.senaryo = "metin";
    await state.kaydet(job);
    await new Promise((r) => setTimeout(r, 0));

    dogru(gorulen.length === 1, "bir bildirim gelmeli");
    dogru(gorulen[0].includes("senaryo"), "senaryo değişmiş olmalı");
    dogru(!gorulen[0].includes("konu"), "değişmeyen alan bildirilmemeli");
    state._gozlemcileriSil();
  });

  await test("hiçbir şey değişmediyse gözlemci ÇAĞRILMAZ", async () => {
    // Her tikte aynı dosyayı diske tekrar yazmak klasörü gürültüye boğardı.
    const state = await yukle("goz2");
    const job = await state.jobEkle("konu");
    let sayac = 0;
    state.degisimGozle(() => { sayac++; });
    await state.kaydet(job);
    await new Promise((r) => setTimeout(r, 0));
    esit(sayac, 0, "değişiklik yokken bildirim olmamalı");
    state._gozlemcileriSil();
  });

  await test("gözlemci PATLASA BİLE kaydet başarılı olur", async () => {
    // Arşiv yazımının başarısızlığı bir videonun üretimini durdurmak için sebep değil.
    const state = await yukle("goz3");
    const job = await state.jobEkle("konu");
    state.degisimGozle(() => { throw new Error("arşiv patladı"); });
    state.degisimGozle(() => Promise.reject(new Error("async patladı")));
    job.senaryo = "metin";
    const sonuc = await state.kaydet(job);
    esit(sonuc.senaryo, "metin", "kaydetme etkilenmemeli");
    await new Promise((r) => setTimeout(r, 0));
    state._gozlemcileriSil();
  });

  await test("gözlemci state çağırabilir — KİLİTLENME olmamalı", async () => {
    // Kritik: gözlemci kilidin İÇİNDEN çağrılsaydı, state yazan her gözlemci
    // (ayarPatch, kaydet) boru hattını sonsuza kadar dondururdu.
    const state = await yukle("goz4");
    const job = await state.jobEkle("konu");
    let tamamlandi = false;
    state.degisimGozle(async () => {
      await state.ayarPatch({ arsivIzi: 1 });   // kilit kullanır
      await state.tumJoblar();                  // kilit kullanabilir
      tamamlandi = true;
    });
    job.senaryo = "metin";
    await state.kaydet(job);

    const zamanAsimi = new Promise((_, red) => setTimeout(() => red(new Error("KİLİTLENDİ")), 2000));
    await Promise.race([
      (async () => { while (!tamamlandi) await new Promise((r) => setTimeout(r, 5)); })(),
      zamanAsimi
    ]);
    dogru(tamamlandi, "gözlemci kilit beklemeden tamamlanmalı");
    state._gozlemcileriSil();
  });

  await test("profil tazeleme: aynı kanaldaki işin sabitlenmiş profili canlıya çekilir; Shorts, başka kanal ve güncel profil dokunulmaz", async () => {
    chromeKur({ ayarlar: { aktifKanal: "k1", kanalOnbellek: { format: { dil: "English", yeniKural: true } } } });
    const state = await import("../yt-extension/lib/state.js?profil");
    const is = { id: "j1", channelId: "k1", channelConfigHash: "eski", channelSnapshot: { format: { dil: "English" } } };
    const r = await state.jobProfiliniTazele(is);
    dogru(r.degisti, JSON.stringify(r));
    esit(is.channelSnapshot.format.yeniKural, true);
    dogru(is.channelConfigHash && is.channelConfigHash !== "eski", "hash da güncellenmeli");
    esit((await state.jobProfiliniTazele(is)).degisti, false, "ikinci kez: zaten güncel");
    esit((await state.jobProfiliniTazele({ ...is, channelConfigHash: "x", tur: "shorts" })).degisti, false, "Shorts dokunulmaz");
    esit((await state.jobProfiliniTazele({ ...is, channelConfigHash: "x", channelId: "k2" })).degisti, false, "başka kanal dokunulmaz");
  });
  grup("state — bitmiş işler ayrı anahtarda (2026-10-23: 15 MB'lık tek dizi her kayıtta yazılıyordu)");

  await test("bitmiş iş okumada arşive taşınır; tik yolu (acikJoblar) arşivi okumaz, tumJoblar sırayı korur", async () => {
    const c = chromeKur({ jobs: [
      { id: "eski", durum: "TAMAM", olusturuldu: "2026-10-01T00:00:00Z", schemaVersion: 7 },
      { id: "aktif", durum: "FLOW_URETIM", olusturuldu: "2026-10-20T00:00:00Z", schemaVersion: 7 },
      { id: "iptal", durum: "IPTAL", olusturuldu: "2026-10-10T00:00:00Z", schemaVersion: 7 },
      { id: "hata", durum: "HATA", olusturuldu: "2026-10-15T00:00:00Z", schemaVersion: 7 },
    ] });
    const state = await import("../yt-extension/lib/state.js?arsiv1");
    esit((await state.acikJoblar()).map((j) => j.id), ["aktif", "hata"], "HATA açık sayılır");
    esit(c._depo.jobs.map((j) => j.id), ["aktif", "hata"]);
    esit(c._depo.jobs_bitmis.map((j) => j.id).sort(), ["eski", "iptal"]);
    esit((await state.tumJoblar()).map((j) => j.id), ["eski", "iptal", "hata", "aktif"], "oluşturma sırası");
    esit((await state.bul("eski")).durum, "TAMAM", "bul arşivde de arar");
    esit((await state.aktifJob()).id, "aktif");
  });

  await test("açık işin kaydı arşivi yazmaz; bitince arşive, geri çağrılınca açığa geçer", async () => {
    const c = chromeKur({ jobs: [{ id: "a", durum: "FLOW_URETIM", olusturuldu: "2026-10-20T00:00:00Z", schemaVersion: 7 }],
      jobs_bitmis: [{ id: "b", durum: "TAMAM", olusturuldu: "2026-10-01T00:00:00Z", schemaVersion: 7 }] });
    const state = await import("../yt-extension/lib/state.js?arsiv2");
    const yazilan = [];
    const asil = chrome.storage.local.set;
    chrome.storage.local.set = async (n) => { yazilan.push(...Object.keys(n)); return asil(n); };
    const a = await state.bul("a");
    a.flow_index = 9;
    await state.kaydet(a);
    esit(yazilan, ["jobs"], "açık iş kaydı yalnız açık diziyi yazar");
    a.durum = "TAMAM";
    await state.kaydet(a);
    esit(c._depo.jobs.length, 0);
    esit(c._depo.jobs_bitmis.map((j) => j.id).sort(), ["a", "b"], "biten iş arşive geçer");
    const b = await state.bul("b");
    b.durum = "FFMPEG_MONTAJ";
    await state.kaydet(b);
    esit(c._depo.jobs.map((j) => j.id), ["b"], "montaj ↺ ile geri çağrılan iş açığa döner");
    esit(c._depo.jobs_bitmis.map((j) => j.id), ["a"]);
    esit((await state.bul("b")).durum, "FFMPEG_MONTAJ");
    chrome.storage.local.set = asil;
  });

  await test("sil ve bitmisleriSil iki anahtarda da çalışır", async () => {
    const c = chromeKur({ jobs: [{ id: "a", durum: "SIRADA", schemaVersion: 7 }, { id: "h", durum: "HATA", schemaVersion: 7 }],
      jobs_bitmis: [{ id: "b", durum: "TAMAM", schemaVersion: 7 }, { id: "i", durum: "IPTAL", schemaVersion: 7 }] });
    const state = await import("../yt-extension/lib/state.js?arsiv3");
    esit((await state.sil("b")).id, "b");
    esit(c._depo.jobs_bitmis.map((j) => j.id), ["i"]);
    esit((await state.bitmisleriSil(["TAMAM", "IPTAL"])).map((j) => j.id), ["i"]);
    esit(c._depo.jobs_bitmis, []);
    esit(c._depo.jobs.map((j) => j.id), ["a", "h"], "HATA 'biteni temizle'de kalır");
    esit(await state.sil("yok"), null);
  });
}
