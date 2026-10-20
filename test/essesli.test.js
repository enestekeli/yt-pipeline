// Eşsesli kelime taraması (lib/essesli.js).
import { test, grup, esit, dogru } from "./yardimci.js";
import { essesliTara, essesliOzeti } from "../yt-extension/lib/essesli.js";

export default async function essesliTestleri() {
  grup("eşsesli kelime taraması — seslendirme öncesi uyarı");

  await test("bow/tear/wind geçen cümleler işaretlenir, aynı cümle bir kez, sık isim/fiil çiftleri alarm vermez", () => {
    const senaryo = "God set His bow in the cloud. A tear ran down her face.\n\nThe wind stopped. He gave a present and kept a record. The bow of the ship rose.";
    const r = essesliTara(senaryo, "English");
    esit(r.map((x) => x.kelime), ["bow", "tear", "wind", "bow"]);
    dogru(r[0].cumle.startsWith("God set His bow"), r[0].cumle);
    dogru(!r.some((x) => /present|record/.test(x.kelime)), "present/record listede değil");
    esit(essesliOzeti(r)[0], '"bow": God set His bow in the cloud.');
  });

  await test("İspanyolca senaryoda tarama yapılmaz; boş metin boş döner", () => {
    esit(essesliTara("El arco estaba en la nube.", "Spanish (neutral Latin American)"), []);
    esit(essesliTara("", "English"), []);
    esit(essesliTara("the bow", undefined).length, 1, "dil verilmezse İngilizce varsayılır");
  });
}
