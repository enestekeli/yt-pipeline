// Senaryo ifade kuralları taraması (lib/ifade-tarama.js).
import { test, grup, esit, dogru } from "./yardimci.js";
import { kurallariAyikla, senaryoTara } from "../yt-extension/lib/ifade-tarama.js";

const PROMPT = [
  "Some intro line.",
  "NO BRIDGE SENTENCE. Do not announce a deeper layer. Banned anywhere in the first 3 minutes: \"That is the first layer\", \"There is a deeper one\", \"Let us start at the beginning\", \"Let us start with...\". Measured on this channel 2026-10-14: retention fell.",
  "THE FIRST 3 MINUTES ARE SCENE AND PEOPLE. Dictionary work waits until after minute 3 (about word 450): \"Hold on to that word\".",
  "- Recurring channel phrases are allowed once each per video: \"Sit with that.\", \"Hold on to that word.\", \"And maybe the part that stays with me most is this.\" \"Hold on to that word.\" only after minute 3.",
].join("\n");

const kelimeler = (n) => Array.from({ length: n }, (_, i) => "w" + i).join(" ");

export default async function ifadeTaramaTestleri() {
  grup("senaryo ifade kuralları — kanal promptundan okunur");

  await test("kurallar kanalın senaryo promptundan ayıklanır: köprü listesi (önekli), imzalar, 3. dakika sınırı", () => {
    const k = kurallariAyikla(PROMPT);
    esit(k.kelimeSiniri, 450);
    esit(k.kopru.map((x) => x.ifade), ["That is the first layer", "There is a deeper one", "Let us start at the beginning", "Let us start with"]);
    esit(k.kopru[3].onek, true);
    esit(k.imza.map((x) => x.ifade), ["Sit with that", "Hold on to that word", "And maybe the part that stays with me most is this"]);
    esit(k.imza.map((x) => x.sadeceSonra3), [false, true, false]);
    esit(kurallariAyikla("").kopru.length, 0, "kural yoksa boş");
  });

  await test("ilk 3 dakikada köprü cümlesi, iki kez imza, erken 'Hold on to that word' yakalanır; aynı yerde önek tekrar sayılmaz; kurala uygun metin temiz", () => {
    const k = kurallariAyikla(PROMPT);
    const kotu = "Let us start at the beginning. " + kelimeler(100) + " Hold on to that word. " + kelimeler(500)
      + " Sit with that. " + kelimeler(50) + " sit with that.";
    const b = senaryoTara(kotu, k);
    esit(b.map((x) => x.tur), ["kopru", "imza_erken", "imza_tekrar"], JSON.stringify(b.map((x) => x.mesaj)));
    dogru(/Let us start at the beginning/.test(b[0].mesaj) && !b.some((x) => x.ifade === "Let us start with"), "önek aynı yerde ikinci kez sayılmamalı");
    const iyi = "An old shepherd stands barefoot. " + kelimeler(600) + " Hold on to that word. " + kelimeler(100) + " Sit with that. Let us start with the law.";
    esit(senaryoTara(iyi, k), [], "3. dakikadan sonra köprü öneki ve tek imza serbest");
  });
}
