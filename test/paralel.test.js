// Sınırlı eşzamanlılık havuzu — lib/paralel.js.
// Kritik olan üç şey: sonuç sırası, eşzamanlılık tavanı, ilk hatada durma.

import { test, grup, esit, dogru } from "./yardimci.js";
import { havuz } from "../yt-extension/lib/paralel.js";

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function calistir() {
  grup("paralel — havuz");

  await test("sonuçlar GİRDİ SIRASINI korur (bitiş sırası değil)", async () => {
    // Kasten ters bitiş: ilk iş en yavaş. Sıra korunmazsa görsel i yanlış sahneye gider.
    const girdi = [30, 20, 10, 0];
    const sonuc = await havuz(girdi, 4, async (ms, i) => { await bekle(ms); return "i" + i; });
    esit(JSON.stringify(sonuc), JSON.stringify(["i0", "i1", "i2", "i3"]));
  });

  await test("eşzamanlılık tavanı aşılmaz", async () => {
    let anlik = 0, zirve = 0;
    await havuz([...Array(12).keys()], 3, async () => {
      anlik++; zirve = Math.max(zirve, anlik);
      await bekle(5);
      anlik--;
    });
    dogru(zirve <= 3, "ayni anda en fazla 3 is olmali, zirve: " + zirve);
    dogru(zirve > 1, "gercekten paralel calismali, zirve: " + zirve);
  });

  await test("boş liste → boş sonuç, çağrı yapılmaz", async () => {
    let cagri = 0;
    const sonuc = await havuz([], 4, async () => { cagri++; });
    esit(sonuc.length, 0);
    esit(cagri, 0);
  });

  await test("limit girdiden büyükse sorun çıkmaz", async () => {
    const sonuc = await havuz([1, 2], 10, async (x) => x * 2);
    esit(JSON.stringify(sonuc), JSON.stringify([2, 4]));
  });

  await test("limit 0/negatif → en az 1 (sıralı) olarak ele alınır", async () => {
    const sonuc = await havuz([1, 2, 3], 0, async (x) => x + 1);
    esit(JSON.stringify(sonuc), JSON.stringify([2, 3, 4]));
  });

  await test("ilk hata fırlatılır", async () => {
    let hata = null;
    try {
      await havuz([1, 2, 3], 2, async (x) => { if (x === 2) throw new Error("patladi:" + x); return x; });
    } catch (e) { hata = e; }
    dogru(hata, "hata firlatilmali");
    dogru(/patladi/.test(hata.message), "orijinal hata korunmali: " + (hata && hata.message));
  });

  await test("hatadan sonra YENİ iş başlatılmaz", async () => {
    // Sıralı döngünün "ilk hatada dur" davranışı korunmalı: 20 işten hepsi koşmamalı.
    let baslayan = 0;
    try {
      await havuz([...Array(20).keys()], 2, async (x) => {
        baslayan++;
        await bekle(2);
        if (x === 0) throw new Error("ilk is patladi");
      });
    } catch (e) { /* beklenen */ }
    dogru(baslayan < 20, "hatadan sonra kalan isler baslatilmamali, baslayan: " + baslayan);
  });

  await test("işlev indeksi de alır", async () => {
    const sonuc = await havuz(["a", "b", "c"], 2, async (deger, i) => deger + i);
    esit(JSON.stringify(sonuc), JSON.stringify(["a0", "b1", "c2"]));
  });
}
