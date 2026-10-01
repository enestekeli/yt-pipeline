// lib/kayit-listesi.js — bellekte tutulan, sınırlı, yalnız-ekle kayıt listesi.
//
// Akış kaydı ve telemetri bunun üstünde. Sözleşme: her ekleme depoyu OKUMAZ (yalnız yazar),
// art arda eklemeler tek yazımda toplanır, dışarıdan (dashboard "kaydı temizle") yazılan
// değer önbelleği günceller, yazma hatası kayıt kaybettirmez.

import { test, grup, esit, dogru } from "./yardimci.js";
import { kayitListesi } from "../yt-extension/lib/kayit-listesi.js";

// onChanged destekli stub: sayaçlar + olay tetikleme. yardimci.chromeKur'da onChanged yok.
function depoKur(baslangic = {}) {
  const depo = JSON.parse(JSON.stringify(baslangic));
  const dinleyiciler = [];
  let getSayisi = 0, setSayisi = 0, setHatasi = null;
  const api = {
    storage: {
      local: {
        async get(anahtar) {
          getSayisi++;
          const anahtarlar = Array.isArray(anahtar) ? anahtar : [anahtar];
          const c = {};
          for (const a of anahtarlar) if (a in depo) c[a] = JSON.parse(JSON.stringify(depo[a]));
          return c;
        },
        async set(nesne) {
          setSayisi++;
          if (setHatasi) throw setHatasi;
          const changes = {};
          for (const a of Object.keys(nesne)) {
            changes[a] = { oldValue: depo[a], newValue: JSON.parse(JSON.stringify(nesne[a])) };
            depo[a] = JSON.parse(JSON.stringify(nesne[a]));
          }
          // Gerçek API gibi: yazımın olayı sonradan, asenkron gelir.
          setTimeout(() => dinleyiciler.forEach((d) => d(changes, "local")), 0);
        },
      },
      onChanged: { addListener: (d) => dinleyiciler.push(d) },
    },
  };
  globalThis.chrome = api;
  // Dışarıdan yazım taklidi: dashboard aynı anahtarı doğrudan yazıyor (sürüm anahtarı yok).
  const disaridanYaz = async (anahtar, deger) => {
    const changes = { [anahtar]: { oldValue: depo[anahtar], newValue: JSON.parse(JSON.stringify(deger)) } };
    depo[anahtar] = JSON.parse(JSON.stringify(deger));
    dinleyiciler.forEach((d) => d(changes, "local"));
  };
  const bekle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
  return { depo, api, disaridanYaz, bekle, sayac: () => ({ get: getSayisi, set: setSayisi }), setHatasiKur: (e) => { setHatasi = e; } };
}

export default async function calistir() {
  grup("kayit-listesi — bellekte sınırlı liste");

  await test("ekleme depoyu bir kez okur, sonra yalnız yazar", async () => {
    const d = depoKur({ loglar: [{ mesaj: "eski" }] });
    const liste = kayitListesi("loglar", 400);
    await liste.ekle({ mesaj: "a" });
    await liste.ekle({ mesaj: "b" });
    await liste.ekle({ mesaj: "c" });
    esit(d.sayac().get, 1, "liste yalnız ilk eklemede okunmalı");
    esit(d.depo.loglar.map((k) => k.mesaj), ["eski", "a", "b", "c"], "depo sırayı korumalı");
    dogru(Number(d.depo.loglarSurum) >= 3, "her yazıma sürüm eşlik etmeli");
  });

  await test("art arda eklemeler tek yazımda toplanır, sözler yazım bitince çözülür", async () => {
    const d = depoKur();
    const liste = kayitListesi("loglar", 400);
    const sozler = [liste.ekle({ mesaj: "1" }), liste.ekle({ mesaj: "2" }), liste.ekle({ mesaj: "3" })];
    await Promise.all(sozler);
    esit(d.sayac().set, 1, "üç ekleme tek set olmalı");
    esit(d.depo.loglar.map((k) => k.mesaj), ["1", "2", "3"]);
    await liste.ekle({ mesaj: "4" });
    esit(d.sayac().set, 2, "yazım bittikten sonra gelen ekleme yeni yazım açmalı");
    esit((await liste.oku()).length, 4, "oku önbellekten tam listeyi vermeli");
  });

  await test("liste sınırı aşılınca en eski kayıtlar düşer", async () => {
    const d = depoKur();
    const liste = kayitListesi("loglar", 3);
    for (let i = 1; i <= 5; i++) await liste.ekle({ mesaj: String(i) });
    esit(d.depo.loglar.map((k) => k.mesaj), ["3", "4", "5"]);
  });

  await test("dışarıdan temizlenince önbellek depoyu izler; sonraki kayıtlar temiz listeye gider", async () => {
    const d = depoKur();
    const liste = kayitListesi("loglar", 400);
    await liste.ekle({ mesaj: "a" });
    await liste.ekle({ mesaj: "b" });
    await d.bekle(); // kendi yazımımızın olayı (sürüm anahtarlı) gelsin ve YOK SAYILSIN
    esit((await liste.oku()).length, 2, "kendi yazımımızın olayı önbelleği bozmamalı");
    await d.disaridanYaz("loglar", []); // dashboard "kaydı temizle"
    esit(await liste.oku(), [], "dışarıdan temizlik önbelleğe yansımalı");
    await liste.ekle({ mesaj: "c" });
    esit(d.depo.loglar.map((k) => k.mesaj), ["c"], "eski kayıtlar diriltilmemeli");
  });

  await test("yazma hatası kayıt kaybettirmez: sonraki yazımla gider, önbellek depodan tazelenir", async () => {
    const d = depoKur({ loglar: [{ mesaj: "x" }] });
    const liste = kayitListesi("loglar", 400);
    d.setHatasiKur(new Error("kota dolu"));
    await liste.ekle({ mesaj: "a" }); // reddetmez
    esit(d.depo.loglar.map((k) => k.mesaj), ["x"], "hatalı yazım depoya geçmemeli");
    d.setHatasiKur(null);
    await liste.ekle({ mesaj: "b" });
    esit(d.depo.loglar.map((k) => k.mesaj), ["x", "a", "b"], "kaybolan kayıt sonraki yazımla gitmeli, tekrar etmemeli");
    esit(d.sayac().get, 2, "hata sonrası depo yeniden okunmalı (gerçek kaynak)");
  });

  await test("temizle sıralı bir işlem: öncekileri siler, sonra eklenenler kalır, sürüm taşır", async () => {
    const d = depoKur({ loglar: [{ mesaj: "x" }] });
    const liste = kayitListesi("loglar", 400);
    // Aynı turda: a → temizle → c. c temizlikten SONRA eklendi, kalmalı.
    const pa = liste.ekle({ mesaj: "a" });
    const pt = liste.temizle();
    const pc = liste.ekle({ mesaj: "c" });
    await Promise.all([pa, pt, pc]);
    esit(d.depo.loglar.map((k) => k.mesaj), ["c"], "temizlikten sonra eklenen satır kaybolmamalı");
    dogru("loglarSurum" in d.depo, "temizlik de sürüm taşımalı (kendi yazımımız sayılsın)");
    // Yazım sürerken (set bekleniyor) temizle → ekle sırası da aynı sonucu vermeli.
    liste.ekle({ mesaj: "d" });
    await new Promise((r) => setTimeout(r, 0));
    const pt2 = liste.temizle();
    const pe = liste.ekle({ mesaj: "e" });
    await Promise.all([pt2, pe]);
    esit(d.depo.loglar.map((k) => k.mesaj), ["e"], "süren yazım sırasında da temizlik sonrası satır kalmalı");
  });

  await test("depo nesnesi değişirse (test stub'ı) önbellek düşer", async () => {
    depoKur({ loglar: [{ mesaj: "ilk" }] });
    const liste = kayitListesi("loglar", 400);
    await liste.ekle({ mesaj: "a" });
    const d2 = depoKur({ loglar: [] });
    await liste.ekle({ mesaj: "b" });
    esit(d2.depo.loglar.map((k) => k.mesaj), ["b"], "eski stub'ın listesi yeni depoya sızmamalı");
  });
}
