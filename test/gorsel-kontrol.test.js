// Görsel prompt kontrolü — 2026-09-14 üretimindeki gerçek satırlarla.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { promptKontrol, topluKontrol, stilCumlesi, secenekler } from "../yt-extension/lib/gorsel-kontrol.js";

const CAPA = `A worn charcoal chalkboard illustrated in white, light-blue, and warm orange-red chalk under even warm classroom light, shot straight-on in 16:9.`;
const ESKI = [
  `Exam room establishing shot {wide establishing shot, high angle, small clinic room in view}. An older adult sits alone in a small exam room chair, paper crinkling on the table under one arm, a wall clock reading 9:14 drawn in the corner. lettering reads "IT IS 9:14 IN THE MORNING AND YOU ARE SITTING IN A SMALL ROOM" placed on the right in a vertical column. ${CAPA}`,
  `Correct sitting posture {hyper-detailed illustration, full figure}. An older adult sits with back fully supported against a chair, both feet flat on the floor, drawn in careful engraving-like hatching. lettering reads "SIT WITH YOUR BACK SUPPORTED AND BOTH FEET FLAT ON THE FLOOR" placed on the right in a vertical column. ${CAPA}`,
  `Narrator introduction {wide establishing shot, figure at chalkboard}. A doctor figure drawn in confident linework stands beside the board gesturing toward the viewer, a stethoscope sketched around the neck in white chalk. lettering reads "I AM DR ERNEST CLYDE AND I HAVE SPENT OVER TWO DECADES" placed on the left in a vertical column. ${CAPA}`,
];
const YENI = `Arm below heart (D) wide side view. A white chalk arm hangs below heart level beside a chair, a dotted light-blue line marks heart height. lettering reads "THE READING CAN CHANGE WHEN YOUR ARM HANGS DOWN" with the word "ARM" in light blue, placed on the right side of the board as short stacked lines. A worn charcoal chalkboard with white and light-blue chalk under flat, even classroom light, shot straight-on in 16:9.`;

const KANAL = JSON.parse(fs.readFileSync("test/fixtures/ornek-kanal/ayarlar.json", "utf8")).format;

export default async function calistir() {
  grup("görsel prompt kontrolü");

  await test("stil cümlesi tırnak içindeki noktaya takılmaz", () => {
    esit(stilCumlesi(`A. lettering reads "DR. CLYDE. HI" here. Last sentence here.`), "Last sentence here");
  });

  await test("bugünkü üç eski satırın hataları yakalanır", () => {
    const o = secenekler(KANAL);
    const kodlar = ESKI.map((p) => promptKontrol(p, o).map((s) => s.kod));
    dogru(kodlar[0].includes("parantez") && kodlar[0].includes("kisitli_renk_capa") && kodlar[0].includes("sahne_tipi_yok") && kodlar[0].includes("vurgu_yok"), "1: " + kodlar[0]);
    dogru(kodlar[1].includes("stil_kelimesi"), "2: " + kodlar[1]);
    dogru(kodlar[2].includes("anlatici_figuru") && kodlar[2].includes("hekim_esyasi"), "3: " + kodlar[2]);
  });

  await test("şablona uygun yeni satır temiz geçer", () => {
    esit(promptKontrol(YENI, secenekler(KANAL)).length, 0, JSON.stringify(promptKontrol(YENI, secenekler(KANAL))));
  });

  await test("tırnak içindeki ekran metni kuralları tetiklemez", () => {
    const p = YENI.replace("THE READING CAN CHANGE WHEN YOUR ARM HANGS DOWN", "A CHILD'S {CUFF} IS REALISTIC");
    esit(promptKontrol(p, secenekler(KANAL)).length, 0);
  });

  await test("tebeşir el/kol serbest; gerçek el, tebeşir tutan el, tahta önünde kişi yasak", () => {
    const o = secenekler(KANAL);
    const kod = (sahne) => promptKontrol(YENI.replace("A white chalk arm hangs below heart level beside a chair", sahne), o).map((s) => s.kod);
    for (const sahne of ["A real hand holds the cuff", "A hand holding a stick of chalk draws the arrow", "A man standing in front of the board", "A finger pointing at the board", "chalk mid-stroke over the heart"]) {
      dogru(kod(sahne).includes("gercek_el_kisi"), sahne);
    }
    for (const sahne of ["A white chalk hand grips a jar", "A chalk sketch of an older woman lifting two bags", "Two chalk feet flat on the floor"]) {
      dogru(!kod(sahne).includes("gercek_el_kisi"), sahne);
    }
  });

  await test("kısıtlı renk sahne içinde serbest, yalnız stil cümlesinde yasak", () => {
    const p = YENI.replace("a dotted light-blue line", "a few thin orange-red strokes on the inflamed wall and a dotted light-blue line");
    dogru(!promptKontrol(p, secenekler(KANAL)).some((s) => s.kod === "kisitli_renk_capa"));
  });

  await test("çocuk şablon kuralı yalnız profilde açıkça kapatılırsa susar; parantez kapatılamaz", () => {
    const p = `4. Jairus's house (A) wide shot. A mother holds her young child by the hand in a doorway. ${CAPA}`;
    dogru(promptKontrol(p, secenekler(KANAL)).some((s) => s.kod === "cocuk"), "Dr. Ernest profili: çocuk yakalanır");
    const acik = { ...KANAL, gorselKurallari: { ...KANAL.gorselKurallari, kapaliSablonKurallari: ["cocuk", "parantez"] } };
    const kodlar = promptKontrol(p + " {x}", secenekler(acik)).map((s) => s.kod);
    dogru(!kodlar.includes("cocuk"), "kapatılan kural susmalı: " + kodlar);
    dogru(kodlar.includes("parantez"), "parantez listede olsa da kapanmamalı: " + kodlar);
  });

  await test("kanal ayarı yoksa kanal kuralları uygulanmaz", () => {
    const kodlar = promptKontrol(ESKI[0], secenekler({})).map((s) => s.kod);
    dogru(!kodlar.includes("kisitli_renk_capa") && !kodlar.includes("sahne_tipi_yok"), String(kodlar));
    dogru(kodlar.includes("parantez"), "evrensel kural kalır");
  });

  await test("x2 kuyrukta kare numarası benzersiz prompta göre, engel yasakla açılır", () => {
    const kuyruk = [ESKI[0], ESKI[0], YENI, YENI, ESKI[2], ESKI[2]];
    const r = topluKontrol(kuyruk, KANAL, 2);
    esit(r.toplam, 3);
    esit(r.sorunlu, 2);
    esit(r.kareler.map((k) => k.kare).join(","), "1,3");
    dogru(r.engel);
    dogru(!topluKontrol([YENI, YENI], KANAL, 2).engel);
  });

  await test("onay kapısı kontrolü güncel kuyrukta yeniden yapar ve rağmen onayı ister", async () => {
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes("gorselKontrol.topluKontrol(j.gorsel_promptlar"), "onayda yeniden kontrol");
    dogru(bg.includes("!msg.kontrolRagmen"), "açık rağmen onayı");
  });
}
