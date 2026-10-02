// lib/sayfa-istek.js — uzun Claude/Gemini cevapları kısa çağrılarla yoklanır.
//
// Canlı vaka (2026-10-02): 201 karelik görsel prompt listesi tek executeScript içinde
// bekleniyordu; çağrı 5 dakikayı geçince Chrome arka plan işçisini kapattı, adım baştan
// başladı ve Claude'a aynı istek ikinci kez gitti (akış kaydında hatasız iki satır).
//
// Testler GERÇEK sayfa işlevlerini (sayfadaClaudeGonder) sahte bir sayfa ortamında koşar:
// executeScript taklidi işlevi doğrudan çağırır, window/document/fetch sahte.

import { test, grup, esit, dogru } from "./yardimci.js";
import { istekAnahtari, sayfadaIstekDurumu, uzunSayfaIstegi } from "../yt-extension/lib/sayfa-istek.js";
import { sayfadaClaudeGonder } from "../yt-extension/adapters/claude.js";

function sayfaKur({ cevapGecikmeMs = 30, metin = "merhaba" } = {}) {
  const eski = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, chrome: globalThis.chrome };
  globalThis.window = {};
  globalThis.document = { cookie: "lastActiveOrg=org-1; anthropic-device-id=dev-1" };
  let fetchSayisi = 0;
  globalThis.fetch = async () => {
    fetchSayisi++;
    await new Promise((r) => setTimeout(r, cevapGecikmeMs));
    const sse = `data: ${JSON.stringify({ type: "content_block_delta", delta: { text: metin } })}\n` +
      `data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" } })}\n`;
    return { status: 200, ok: true, text: async () => sse };
  };
  let cagri = 0;
  globalThis.chrome = {
    scripting: {
      // Gerçek API: işlevi sayfada çalıştırır, sonucu bekler. Burada doğrudan çağırıyoruz.
      async executeScript({ func, args }) { cagri++; return [{ result: await func(...args) }]; },
    },
  };
  return {
    geriAl: () => Object.assign(globalThis, eski),
    fetchSayisi: () => fetchSayisi,
    cagri: () => cagri,
  };
}

const GIRDI = ["görev metni", "proje-1", "claude-sonnet-5", null, null, "auto", "medium", false];

export default async function calistir() {
  grup("sayfa-istek — uzun cevap kısa yoklamalarla");

  await test("istek sayfada başlar, kısa yoklamalarla tamamlanır; tek çağrı cevabı beklemez", async () => {
    const s = sayfaKur({ cevapGecikmeMs: 40 });
    try {
      const anahtar = istekAnahtari(["claude", ...GIRDI]);
      const r = await uzunSayfaIstegi({ tabId: 1, func: sayfadaClaudeGonder, args: [...GIRDI, 0], anahtar, aralikMs: 10 });
      esit([r.ok, r.metin], [true, "merhaba"]);
      dogru(s.cagri() >= 3, "başlatma + en az bir 'sürüyor' + bitti yoklaması olmalı");
      esit(s.fetchSayisi(), 1);
      esit(sayfadaIstekDurumu(anahtar).durum, "yok", "okunan sonuç sayfadan silinmeli");
    } finally { s.geriAl(); }
  });

  await test("işçi ölüp adım yeniden başlarsa aynı anahtar süren isteğe bağlanır, ikinci istek gitmez", async () => {
    const s = sayfaKur({ cevapGecikmeMs: 60 });
    try {
      const anahtar = istekAnahtari(["claude", ...GIRDI]);
      // İlk işçi: isteği başlatır, sonra "ölür" (yoklamayı hiç yapmaz).
      const ilk = sayfadaClaudeGonder(...GIRDI, 0, anahtar);
      esit(ilk, { basladi: true });
      // Yeni işçi aynı adımı baştan çalıştırır: aynı girdiler → aynı anahtar.
      const r = await uzunSayfaIstegi({ tabId: 1, func: sayfadaClaudeGonder, args: [...GIRDI, 0], anahtar: istekAnahtari(["claude", ...GIRDI]), aralikMs: 10 });
      esit(r.metin, "merhaba");
      esit(s.fetchSayisi(), 1, "Claude'a ikinci istek gitmemeli");
    } finally { s.geriAl(); }
  });

  await test("okunmuş sonuç önbellek değildir: bilerek tekrarlanan istek sağlayıcıya yeniden gider", async () => {
    const s = sayfaKur({ cevapGecikmeMs: 5 });
    try {
      const anahtar = istekAnahtari(["claude", ...GIRDI]);
      await uzunSayfaIstegi({ tabId: 1, func: sayfadaClaudeGonder, args: [...GIRDI, 0], anahtar, aralikMs: 5 });
      await uzunSayfaIstegi({ tabId: 1, func: sayfadaClaudeGonder, args: [...GIRDI, 0], anahtar, aralikMs: 5 });
      esit(s.fetchSayisi(), 2, "kısa çıkan senaryoyu yeniden istemek eski cevabı döndürmemeli");
    } finally { s.geriAl(); }
  });

  await test("sekme yenilenip kayıt kaybolursa açık hata döner (oturum/kredi sınıfına düşmez)", async () => {
    const s = sayfaKur({ cevapGecikmeMs: 50 });
    try {
      const anahtar = istekAnahtari(["claude", ...GIRDI]);
      const soz = uzunSayfaIstegi({ tabId: 1, func: sayfadaClaudeGonder, args: [...GIRDI, 0], anahtar, aralikMs: 10 });
      await new Promise((r) => setTimeout(r, 5));
      globalThis.window = {}; // sayfa yenilendi: bellek gitti
      const r = await soz;
      esit(r.ok, false);
      dogru(/kayboldu/.test(r.hata) && !/oturum|BELIRSIZ/i.test(r.hata), r.hata);
    } finally { s.geriAl(); }
  });

  await test("anahtar girdilerden türer: farklı mesaj ya da sohbet farklı anahtar verir", () => {
    const a = istekAnahtari(["claude", ...GIRDI]);
    esit(a, istekAnahtari(["claude", ...GIRDI]), "aynı girdi aynı anahtar");
    dogru(a !== istekAnahtari(["claude", "başka metin", ...GIRDI.slice(1)]), "mesaj değişince anahtar değişmeli");
    dogru(a !== istekAnahtari(["claude", ...GIRDI.slice(0, 3), "conv-1", "p-1", ...GIRDI.slice(5)]), "sohbet değişince anahtar değişmeli");
    dogru(a !== istekAnahtari(["gemini", ...GIRDI]), "sağlayıcı anahtara girmeli");
  });

  await test("adapterlar Claude/Gemini cevabını tek uzun çağrıda beklemez", async () => {
    const fs = await import("node:fs");
    for (const dosya of ["claude.js", "gemini.js"]) {
      const src = fs.readFileSync("yt-extension/adapters/" + dosya, "utf8");
      const bas = src.indexOf(dosya === "claude.js" ? "async function gonder(" : "export async function gonder(");
      const govde = src.slice(bas, src.indexOf("\n}", bas));
      dogru(govde.includes("uzunSayfaIstegi({") && govde.includes("istekAnahtari("), dosya + ": gonder yoklamalı yolu kullanmalı");
      dogru(!govde.includes("chrome.scripting.executeScript"), dosya + ": gonder cevabı tek executeScript'te beklememeli");
    }
  });
}
