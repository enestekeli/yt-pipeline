// gorseldb — saf fonksiyon testleri (IndexedDB bağımlısı olmayan).
// montajMedyaSeti: medya setini doğrular, haric/eksik/fazla durumlarını test eder.
//
// IndexedDB gerektiren fonksiyonlar (jobGorselleri, eskiGenerasyonlariSil, ekle…)
// için integration testi gerekir; Node ortamında fake-indexeddb ile ayrı kurulum ister.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import { montajMedyaSeti } from "../yt-extension/lib/gorseldb.js";

function gorsel(idx, gen = null) {
  return { id: `gorsel:job1:${idx}`, jobId: "job1", idx, tur: "gorsel", gen, blob: new Uint8Array([idx]), boyut: 1 };
}
function ses() {
  return { id: "ses:job1", jobId: "job1", idx: -1, tur: "ses", blob: new Uint8Array([0]), boyut: 1 };
}

export default async function calistir() {
  grup("gorseldb — montajMedyaSeti temel");

  await test("tam set 0..N-1 → geçer", () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(2), ses()];
    const { gorseller, sesler, haricAdet } = montajMedyaSeti(kayitlar, 3);
    esit(gorseller.length, 3, "3 görsel");
    esit(sesler.length, 1, "ses dahil");
    esit(haricAdet, 0, "haric yok");
  });

  await test("eksik indeks → hata", async () => {
    const kayitlar = [gorsel(0), gorsel(2)]; // 1 eksik
    await patlar(() => montajMedyaSeti(kayitlar, 3), /eksik/);
  });

  await test("fazla/bozuk indeks → hata", async () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(2), gorsel(5)]; // idx 5 >= beklenen 3
    await patlar(() => montajMedyaSeti(kayitlar, 3), /fazla/);
  });

  await test("boş kayıt listesi → hata", async () => {
    await patlar(() => montajMedyaSeti([], 3), /bos/);
  });

  grup("gorseldb — montajMedyaSeti haric desteği");

  await test("haric olan blobu eksik bile olsa → geçer", () => {
    // idx 2 haric ve IndexedDB'de blobu yok → geçmeli (fix #3).
    const kayitlar = [gorsel(0), gorsel(1), ses()]; // idx 2 kasıtlı yok
    const { gorseller, haricAdet } = montajMedyaSeti(kayitlar, 3, "test", [2]);
    esit(gorseller.length, 2, "0 ve 1 kullanılacak");
    esit(haricAdet, 1, "1 haric");
  });

  await test("haric olan blob varsa da filtrelenir", () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(2), ses()];
    const { gorseller } = montajMedyaSeti(kayitlar, 3, "test", [1]);
    esit(gorseller.length, 2, "0 ve 2 kalmalı");
    dogru(gorseller.every((g) => g.idx !== 1), "idx 1 filtrelenmeli");
  });

  await test("birden fazla haric → aktif gorseller doğru", () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(4), ses()]; // 2 ve 3 haric, blob yok
    const { gorseller, haricAdet } = montajMedyaSeti(kayitlar, 5, "test", [2, 3]);
    esit(gorseller.length, 3, "0, 1, 4 aktif");
    esit(haricAdet, 2);
  });

  await test("tüm görseller haric → hata", async () => {
    const kayitlar = [gorsel(0), gorsel(1)];
    await patlar(() => montajMedyaSeti(kayitlar, 2, "test", [0, 1]), /kullanim disi/);
  });

  await test("haric indeks aktif bloğu dışında (>= beklenen) → sessizce yoksayılır", () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(2)];
    const { gorseller } = montajMedyaSeti(kayitlar, 3, "test", [99]);
    esit(gorseller.length, 3, "idx 99 haric listeden çıkarılmalı (geçersiz idx yoksayılır)");
  });

  grup("gorseldb — montajMedyaSeti beklenenAdet çıkarımı");

  await test("beklenenAdet verilmezse max(idx)+1 kullanılır", () => {
    const kayitlar = [gorsel(0), gorsel(1), gorsel(2)];
    const { gorseller } = montajMedyaSeti(kayitlar);
    esit(gorseller.length, 3);
  });
}
