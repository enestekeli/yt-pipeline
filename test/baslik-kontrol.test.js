// Başlık/kapak kural kontrolü — gerçek kanal verisiyle (kanalmd/Konu ve Teaser Takibi.md §7.3).

import { test, grup, esit, dogru } from "./yardimci.js";
import { kalipKodu, videoKodu, sonVideolar, a2Durumu, oneriKontrol, otoriteBloku } from "../yt-extension/lib/baslik-kontrol.js";

export default async function calistir() {
  grup("başlık kontrolü — kalıp kodları (§7.3)");

  await test("ledger'daki yayınlanmış başlıklar doğru kodlanır", () => {
    esit(kalipKodu("Cardiologist Warns: If Your Grip Feels Weaker Than Before, Your Heart May Be Involved"), "A1");
    esit(kalipKodu("Cardiologist Reveals: Why Some Heart Attack Patients Survive and Others Don't"), "A1");
    esit(kalipKodu("Doctor Warns: This Sleeping Position Can Make Heartburn Worse After 60!"), "A2");
    esit(kalipKodu("Doctor Reveals: Why Your Tongue Looks Different Every Morning After 60"), "A2");
    // Sonda duran çerçeve de A2 (V7 varyantı).
    esit(kalipKodu("Over 60? The Best Side to Sleep On for Nighttime Heartburn — Doctor Explains Why"), "A2");
    esit(kalipKodu("Doctors Warn: This Habit Raises Blood Pressure"), "B");
    esit(kalipKodu("I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You."), "-");
    esit(kalipKodu("What Your Doctor Does in the Second Reading That You Skip at Home"), "-", "'your doctor does' otorite çerçevesi değil");
  });

  await test("bir varyantı A2 olan video A2 sayılır", () => {
    esit(videoKodu(["The One Body Part You Check Least.", "Doctor Reveals: Why Your Tongue Looks Different"]), "A2");
    esit(videoKodu(["Doctor Warns: x", "Cardiologist Warns: y"]), "A1");
  });

  grup("başlık kontrolü — A2 üst sınırı");

  await test("ledger'daki 2026-09-13 kararı yeniden üretilir: A2 kapalı", () => {
    const yayinlanan = [
      "Doctor Warns: This Sleeping Position Can Make Heartburn Worse After 60!",
      "I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You.",
      "The Eye Number That Predicts Falls Better Than Your Vision Chart Ever Could",
      "The Secret Backup Roads Inside Your Body That Decide Who Survives",
      "Cardiologist Warns: This Common Grocery Store Habit Is Silently Testing Your Heart After 60!",
    ];
    const joblar = [
      { id: "v6", durum: "TAMAM", baslik_paketleri: [{ baslik: "I Looked at 1000 Tongues Over 20 Years. Here Is What Yours Is Telling You." }, { baslik: "Doctor Reveals: Why Your Tongue Looks Different Every Morning After 60" }] },
    ];
    const son = sonVideolar(yayinlanan, joblar);
    esit(son.length, 4, "yalnız son dört video");
    esit(son.map((v) => v.kod).join(","), "A2,A2,-,-");
    const d = a2Durumu(son);
    dogru(d.kapali, "A2 kapalı olmalı");
    esit(d.sebep, "önceki video A2");
  });

  await test("taranmamış yeni tamamlanmış iş en yeni video sayılır", () => {
    const joblar = [{ id: "v8", durum: "TAMAM", olusturuldu: 9, baslik_paketleri: [{ baslik: "Doctor Explains: Blood Pressure Twice" }] }];
    const son = sonVideolar(["Old Title"], joblar);
    esit(son[0].kod, "A2");
    esit(son[1].baslik, "Old Title");
  });

  await test("son dört videoda A2 yoksa açık; geçmiş yoksa bilinmiyor ve kapatmaz", () => {
    const acik = a2Durumu(sonVideolar(["A plain title", "Another plain one"], []));
    dogru(!acik.kapali);
    const yok = a2Durumu([]);
    dogru(yok.bilinmiyor && !yok.kapali, "geçmiş yokken yasak uydurulmaz");
    esit(otoriteBloku(yok), "", "bilinmeyen durumda prompta blok girmez");
  });

  grup("başlık kontrolü — öneri denetimi");

  const kanal = { kapakKelimeMin: 6, kapakKelimeMax: 8, a2Kapali: true, a2Sebep: "önceki video A2" };

  await test("2026-09-14 seçimleri yakalanır", () => {
    const a = oneriKontrol({ baslikDe: "Doctor Reveals: Why Your SECOND Blood Pressure Reading Is the One That Matters After 60!", kapaklar: [{ de: "TRUST THE SECOND" }] }, kanal);
    dogru(a.uyarilar.some((u) => u.seviye === "yasak" && /A2/.test(u.mesaj)), "A2 kapalıyken A2 yasak");
    dogru(a.uyarilar.some((u) => /3 kelime/.test(u.mesaj)), "3 kelimelik kapak");
    const b = oneriKontrol({ baslikDe: "Your Blood Pressure Cuff Could Be Reading WRONG!", kapaklar: [{ de: "YOUR CUFF IS" }] }, kanal);
    dogru(b.uyarilar.some((u) => /yarım/.test(u.mesaj)), "yarım cümle yakalanmalı");
    const c = oneriKontrol({ baslikDe: "What Your Doctor Does in the Second Reading That You Skip at Home", kapaklar: [{ de: "CHECK YOUR BLOOD PRESSURE" }, { de: "TWICE AT HOME" }] }, kanal);
    esit(c.uyarilar.length, 0, "düzeltilmiş öneri temiz: " + JSON.stringify(c.uyarilar));
    esit(c.kapakKelime, 7);
  });

  await test("A1 ve kapak yasakları her zaman yakalanır", () => {
    const r = oneriKontrol({ baslikDe: "Cardiologist Warns: x", kapaklar: [{ de: "THIS HABIT" }, { de: "CURES YOUR HEART FAST" }] }, { ...kanal, a2Kapali: false });
    dogru(r.uyarilar.some((u) => /A1/.test(u.mesaj)));
    dogru(r.uyarilar.some((u) => /tedavi/.test(u.mesaj)));
  });

  await test("başlık promptu otorite bloğunu ve iddia tavanını taşır; 4 kelime tavanı kanal aralığını ezmez", async () => {
    const { VARSAYILAN } = await import("../yt-extension/lib/promptlar.js");
    const p = VARSAYILAN.baslik.metin;
    dogru(p.includes("{baslikOtoriteBloku}"), "otorite bloğu yer tutucusu");
    dogru(p.includes("İDDİA TAVANI"), "iddia tavanı kuralı");
    dogru(!p.includes("maks 4 kelime"), "format satırı kanal kelime aralığıyla çelişmemeli");
  });

  await test("otorite bloğu kapalı durumu ve GRUP 1'i açıkça söyler", () => {
    const blok = otoriteBloku(a2Durumu([{ baslik: "Doctor Warns: x", kod: "A2" }]));
    dogru(/A2 BU VİDEODA KAPALI/.test(blok) && /GRUP 1/.test(blok));
  });
}
