// Başlık/kapak kural motoru. Kurallar kanal profilinden okunur (test/fixtures/ornek-kanal/ayarlar.json);
// test verisi kanalmd/Konu ve Teaser Takibi.md §7.3'teki gerçek başlıklar.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { kurallariHazirla, kalipKodu, videoKodu, sonVideolar, sinirliDurum, oneriKontrol, otoriteBloku } from "../yt-extension/lib/baslik-kontrol.js";

const FORMAT = JSON.parse(fs.readFileSync("test/fixtures/ornek-kanal/ayarlar.json", "utf8")).format;
const K = kurallariHazirla(FORMAT.baslikKurallari);

export default async function calistir() {
  grup("başlık kontrolü — motor kanal-bağımsız");

  await test("profilde kural yoksa hiçbir şey işaretlenmez", () => {
    const bos = kurallariHazirla(undefined);
    esit(kalipKodu("Cardiologist Warns: x", bos), "-");
    const r = oneriKontrol({ baslikDe: "Doctor Reveals: x", kapaklar: [{ de: "YOUR CUFF IS" }] }, { kurallar: bos });
    esit(r.uyarilar.length, 0, JSON.stringify(r.uyarilar));
    esit(otoriteBloku(sinirliDurum([{ baslik: "x", kod: "-" }], bos), bos), "", "kalıp yoksa prompta blok girmez");
  });

  await test("motor dosyasında kanal kalıbı yazmaz", () => {
    const kod = fs.readFileSync("yt-extension/lib/baslik-kontrol.js", "utf8").replace(/^\s*\/\/.*$/gm, "");
    dogru(!/doctor|cardiolog|ologist|cure/i.test(kod), "kanal terimleri profilde durmalı");
    const gk = fs.readFileSync("yt-extension/lib/gorsel-kontrol.js", "utf8").replace(/^\s*\/\/.*$/gm, "");
    dogru(!/doctor|stethoscope|orange|realistic|hyper/i.test(gk), "görsel motorunda kanal terimi olmamalı");
  });

  grup("başlık kontrolü — Dr. Ernest Clyde profili (§7.3)");

  await test("ledger'daki yayınlanmış başlıklar doğru kodlanır", () => {
    esit(kalipKodu("Cardiologist Warns: If Your Grip Feels Weaker Than Before, Your Heart May Be Involved", K), "A1");
    esit(kalipKodu("Cardiologist Reveals: Why Some Heart Attack Patients Survive and Others Don't", K), "A1");
    esit(kalipKodu("Doctor Warns: This Sleeping Position Can Make Heartburn Worse After 60!", K), "A2");
    esit(kalipKodu("Over 60? The Best Side to Sleep On for Nighttime Heartburn — Doctor Explains Why", K), "A2");
    esit(kalipKodu("Doctors Warn: This Habit Raises Blood Pressure", K), "B");
    esit(kalipKodu("I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You.", K), "-");
    esit(kalipKodu("What Your Doctor Does in the Second Reading That You Skip at Home", K), "-");
  });

  await test("varyantlardan en kısıtlayıcısı videonun kodudur", () => {
    esit(videoKodu(["The One Body Part You Check Least.", "Doctor Reveals: Why Your Tongue Looks Different"], K), "A2");
    esit(videoKodu(["Doctor Warns: x", "Cardiologist Warns: y"], K), "A1");
  });

  await test("V9 kararı yeniden üretilir: A2 kapalı (V8 çerçevesiz, pencerede üç A2)", () => {
    const yayinlanan = [
      "Doctor Warns: This Sleeping Position Can Make Heartburn Worse After 60!",
      "I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You.",
      "The Eye Number That Predicts Falls Better Than Your Vision Chart Ever Could",
      "The Secret Backup Roads Inside Your Body That Decide Who Survives",
    ];
    const joblar = [
      { id: "v8", durum: "TAMAM", olusturuldu: "2026-09-14T08:00:00.000Z", baslik_paketleri: [{ baslik: "What Your Doctor Does in the Second Reading That You Skip at Home" }, { baslik: "Over 60? Sit Like This Before Your Next Blood Pressure Reading" }] },
      { id: "v6", durum: "TAMAM", olusturuldu: "2026-09-10T08:00:00.000Z", baslik_paketleri: [{ baslik: "I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You." }, { baslik: "Doctor Reveals: Why Your Tongue Looks Different Every Morning After 60" }] },
      { id: "v5", durum: "TAMAM", olusturuldu: "2026-09-08T08:00:00.000Z", baslik_paketleri: [{ baslik: "The Eye Number That Predicts Falls Better Than Your Vision Chart Ever Could" }, { baslik: "Doctor Warns: Why Bright Light Suddenly Feels Painful After 60" }] },
    ];
    const son = sonVideolar(yayinlanan, joblar, K);
    esit(son.map((v) => v.kod).join(","), "-,A2,A2,A2", "V8 taranmamış olsa da en yeni sayılır");
    const d = sinirliDurum(son, K);
    esit(d.kapaliKodlar.A2, "son 4 videonun 3 tanesi A2");
  });

  await test("pencerede sınırlı kalıp yoksa açık; geçmiş yoksa kapatmaz", () => {
    dogru(!sinirliDurum(sonVideolar(["A plain title", "Another plain one"], [], K), K).kapaliKodlar.A2);
    const yok = sinirliDurum([], K);
    dogru(yok.bilinmiyor && !Object.keys(yok.kapaliKodlar).length);
    esit(otoriteBloku(yok, K), "");
  });

  await test("sinirliEnFazla profilden okunur", () => {
    const gevsek = kurallariHazirla({ ...FORMAT.baslikKurallari, sinirliEnFazla: 1, oncekiVideoYasak: false });
    const son = [{ kod: "-" }, { kod: "A2" }, { kod: "-" }, { kod: "-" }];
    dogru(!sinirliDurum(son, gevsek).kapaliKodlar.A2, "dörtte bir A2 serbest");
    dogru(!!sinirliDurum(son, K).kapaliKodlar.A2, "kanalın bugünkü kuralında kapalı");
  });

  await test("2026-09-14 seçimleri yakalanır, düzeltilmiş öneri temiz", () => {
    const d = { kapaliKodlar: { A2: "önceki video A2" } };
    const o = { kurallar: K, durum: d, kapakKelimeMin: FORMAT.kapakKelimeMin, kapakKelimeMax: FORMAT.kapakKelimeMax };
    const a = oneriKontrol({ baslikDe: "Doctor Reveals: Why Your SECOND Blood Pressure Reading Is the One That Matters After 60!", kapaklar: [{ de: "TRUST THE SECOND" }] }, o);
    dogru(a.uyarilar.some((u) => u.seviye === "yasak" && /A2/.test(u.mesaj)));
    dogru(a.uyarilar.some((u) => /3 kelime/.test(u.mesaj)));
    const b = oneriKontrol({ baslikDe: "Your Blood Pressure Cuff Could Be Reading WRONG!", kapaklar: [{ de: "YOUR CUFF IS" }] }, o);
    dogru(b.uyarilar.some((u) => /yarım/.test(u.mesaj)));
    const c = oneriKontrol({ baslikDe: "What Your Doctor Does in the Second Reading That You Skip at Home", kapaklar: [{ de: "CHECK YOUR BLOOD PRESSURE" }, { de: "TWICE AT HOME" }] }, o);
    esit(c.uyarilar.length, 0, JSON.stringify(c.uyarilar));
    const y = oneriKontrol({ baslikDe: "Cardiologist Warns: x", kapaklar: [{ de: "THIS HABIT" }, { de: "CURES YOUR HEART FAST" }] }, o);
    dogru(y.uyarilar.some((u) => /A1/.test(u.mesaj)) && y.uyarilar.some((u) => /tedavi/.test(u.mesaj)));
  });

  await test("kapak_cevap: vurgu kelimesi ya da 'means Y' cevabı kapakta cümle olarak geçerse uyarı; soru bloğu serbest", () => {
    const o = { kurallar: K, durum: { kapaliKodlar: {} } };
    // Ölçülen hata: başlık GRAVE, kapak "EXCEPT ONE GRAVE" (cümle) → cevap kapakta.
    const a = oneriKontrol({ baslikDe: "Abraham Was Promised the Whole Land. He Never Owned a GRAVE", kapaklar: [{ de: "HE NEVER OWNED IT" }, { de: "EXCEPT ONE GRAVE" }] }, o);
    dogru(a.uyarilar.some((u) => u.kod === "kapak_cevap" && /GRAVE/.test(u.mesaj)), JSON.stringify(a.uyarilar));
    // Soru bloğu tuhaflığı adlandırır, cevabı vermez.
    const b = oneriKontrol({ baslikDe: "Why a GOAT? The Hebrew Words Behind Genesis 37", kapaklar: [{ de: "WHY A GOAT?" }, { de: "THE DETAIL READERS MISS" }] }, o);
    dogru(!b.uyarilar.some((u) => u.kod === "kapak_cevap"), JSON.stringify(b.uyarilar));
    // "X means Y" cevabı kapakta tekrar.
    const c = oneriKontrol({ baslikDe: "Gloria significa PESO: la palabra hebrea", kapaklar: [{ de: "GLORIA SIGNIFICA PESO" }, { de: "LA PALABRA HEBREA" }] }, o);
    dogru(c.uyarilar.some((u) => u.kod === "kapak_cevap"), JSON.stringify(c.uyarilar));
    const d = oneriKontrol({ baslikDe: "Eve Was Never Made From a RIB. The Hebrew Word Means SIDE", kapaklar: [{ de: "RIB OR SIDE?" }, { de: "MOST CHRISTIANS MISS THIS" }] }, o);
    dogru(!d.uyarilar.some((u) => u.kod === "kapak_cevap"), "soru bloğu serbest: " + JSON.stringify(d.uyarilar));
  });

  await test("otorite bloğu profilden kurulur ve GRUP 1'i kapsar", () => {
    const blok = otoriteBloku({ bilinmiyor: false, kapaliKodlar: { A2: "önceki video A2" }, son: [{ baslik: "Doctor Warns: x", kod: "A2" }] }, K);
    dogru(/A2 — tekil Doctor çerçevesi/.test(blok) && /BU VİDEODA KAPALI/.test(blok) && /GRUP 1/.test(blok) && /A1 — .*HER ZAMAN YASAK/.test(blok), blok);
  });

  await test("başlık promptu otorite bloğunu ve iddia tavanını taşır; 4 kelime tavanı kanal aralığını ezmez", async () => {
    const { VARSAYILAN } = await import("../yt-extension/lib/promptlar.js");
    const p = VARSAYILAN.baslik.metin;
    dogru(p.includes("{baslikOtoriteBloku}"));
    dogru(p.includes("İDDİA TAVANI"));
    dogru(!p.includes("maks 4 kelime"));
  });
}
