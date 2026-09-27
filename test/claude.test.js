// Claude SSE akış ayrıştırıcısı — cevabın TAM olduğunu doğrulama.
//
// SSE hataları ve token kesintileri HTTP 200'DEN SONRA gelir; res.ok kontrolü onları göremez.
// Ayrıştırıcı bunları incelemediği sürece yarım kalmış bir senaryo tam metinden ayırt edilemiyor,
// başlık/görsel prompt adımlarını geçip seslendirmeye kadar ilerliyor ve KREDİ harcıyordu.
//
// sseMetin, sayfa bağlamına kaynak olarak gönderilen fonksiyonun içinde yaşadığı için import
// edilemez; helper testlerindeki gibi kaynaktan çıkarılıp değerlendirilir. Adı değişirse test
// "bulunamadı" diye patlar — sessiz geçmez.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";

const buDosya = path.dirname(fileURLToPath(import.meta.url));
const CLAUDE = path.join(buDosya, "..", "yt-extension", "adapters", "claude.js");

function govdeCikar(kaynak, isim) {
  const bas = kaynak.indexOf("function " + isim + "(");
  if (bas < 0) throw new Error("claude.js içinde bulunamadı: " + isim);
  let i = kaynak.indexOf("{", bas), derinlik = 0;
  for (; i < kaynak.length; i++) {
    if (kaynak[i] === "{") derinlik++;
    else if (kaynak[i] === "}") { derinlik--; if (derinlik === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error("gövde ayrıştırılamadı: " + isim);
}

// SSE gövdesi kurar: her satır "data: {json}".
const sse = (...nesneler) => nesneler.map((o) => "data: " + JSON.stringify(o)).join("\n") + "\ndata: [DONE]\n";

export default async function calistir() {
  const kaynak = fs.readFileSync(CLAUDE, "utf8");
  const sseMetin = new Function(`${govdeCikar(kaynak, "sseMetin")}\nreturn sseMetin;`)();

  grup("claude — SSE akış bütünlüğü");

  await test("normal akışta metin toplanır, uyarı üretilmez", () => {
    const r = sseMetin(sse(
      { type: "content_block_delta", delta: { text: "Merhaba " } },
      { type: "content_block_delta", delta: { text: "dünya" } },
      { type: "message_delta", delta: { stop_reason: "end_turn" } }
    ));
    esit(r.metin, "Merhaba dünya");
    esit(r.kirpildi, null, "normal bitiş kırpılma sayılmamalı");
    esit(r.hataTipi, null);
  });

  await test("stop_reason=max_tokens kırpılma olarak işaretlenir", () => {
    // Bu senaryonun tamamı gibi görünür ama yarımdır. En pahalı sessiz hata buydu.
    const r = sseMetin(sse(
      { type: "content_block_delta", delta: { text: "Uzun senaryonun başı" } },
      { type: "message_delta", delta: { stop_reason: "max_tokens" } }
    ));
    esit(r.kirpildi, "max_tokens", "kırpılma yakalanmalı");
    dogru(r.metin.length > 0, "kısmi metin yine de dönmeli (incelenebilsin)");
  });

  await test("akış içindeki error event'i yakalanır", () => {
    const r = sseMetin(sse(
      { type: "content_block_delta", delta: { text: "yarım" } },
      { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }
    ));
    esit(r.hataTipi, "overloaded_error");
    esit(r.hataMesaji, "Overloaded");
  });

  await test("rate limit hatası da error event'i olarak görünür", () => {
    const r = sseMetin(sse({ error: { type: "rate_limit_error", message: "too many requests" } }));
    esit(r.hataTipi, "rate_limit_error");
  });

  await test("Claude code execution meşgul hatası koduyla yakalanır", () => {
    const r = sseMetin(sse({
      type: "error",
      error: {
        type: "invalid_request_error",
        message: "Another response is already running in this conversation's code execution environment.",
        details: { error_code: "wiggle_container_in_use" }
      }
    }));
    esit(r.hataTipi, "invalid_request_error");
    esit(r.hataKodu, "wiggle_container_in_use");
  });

  await test("eski/alternatif SSE şekilleri hâlâ okunur", () => {
    esit(sseMetin(sse({ completion: "eski biçim" })).metin, "eski biçim");
    esit(sseMetin(sse({ content: [{ text: "dizi biçimi" }] })).metin, "dizi biçimi");
  });

  await test("stop_sequence normal bitiş sayılır", () => {
    const r = sseMetin(sse(
      { type: "content_block_delta", delta: { text: "tam metin" } },
      { type: "message_delta", delta: { stop_reason: "stop_sequence" } }
    ));
    esit(r.kirpildi, null, "durdurma dizisi kırpılma değildir");
  });

  await test("bozuk JSON satırları akışı bozmaz", () => {
    const ham = 'data: {bozuk\ndata: {"completion":"sağlam"}\ndata: [DONE]\n';
    esit(sseMetin(ham).metin, "sağlam");
  });

  await test("scene plan Claude Project UUID göndermeden çalışır", () => {
    dogru(kaynak.includes('projectContext: false'),
      "scenePlanOlustur project_uuid göndermemeli; bayat Claude projesi HTTP 404 üretir");
    dogru(kaynak.includes('opts.projectContext === false ? null'),
      "gonder() projectContext:false gelince projectUuid'yi null'a çekmeli");
  });
}
