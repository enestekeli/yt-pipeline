// Yerel yardımcı sunucusuyla konuşan ortak istemci.
//
// İki render motoru da (ffmpeg, capcut) aynı sunucuya bağlanıyor: aynı port, aynı kısa ömürlü
// Bearer token, aynı 401-yenileme ve zaman aşımı davranışı. Her adaptörün kendi kopyasını
// tutması iki ayrı token önbelleği ve zamanla birbirinden ayrışan iki retry mantığı demekti —
// bu projede sözleşmeleri tek kaynağa çekmenin sebebi tam olarak bu.

import * as state from "../lib/state.js";

let yetkiToken = null;

export async function cfg() {
  const a = await state.ayarlar();
  return (a.ffmpeg) || {};
}

export function taban(c) {
  return "http://127.0.0.1:" + ((c && c.port) || 8765);
}

export async function zamanliFetch(url, secenekler, timeoutMs) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...(secenekler || {}), signal: controller.signal }); }
  finally { clearTimeout(t); }
}

async function tokenAl(c) {
  let r;
  try { r = await zamanliFetch(taban(c) + "/session", { method: "GET", cache: "no-store" }, 8000); }
  catch (e) { throw new Error("oturum: yardımcıya bağlanılamadı (server.js açık mı?)"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("yardımcı yetkilendirmesi başarısız: " + (j.hata || ("HTTP " + r.status)));
  yetkiToken = j.token;
  return yetkiToken;
}

// Token süresi dolduğunda (401) BİR kez yenileyip tekrar dener. İkinci 401 gerçek bir
// yetki sorunudur; sonsuz döngüye girmemek için orada durulur.
// etiket: hatanın hangi motordan geldiğini gösterir. İki motor aynı istemciyi paylaştığı için
// "HTTP 500" gibi bir mesajın kaynağı yoksa akış kaydından teşhis edilemiyor.
export async function api(c, yol, secenekler = {}, timeoutMs = 60000, etiket = "") {
  const on = etiket ? etiket + ": " : "";
  for (let deneme = 0; deneme < 2; deneme++) {
    const token = yetkiToken || await tokenAl(c);
    const headers = new Headers(secenekler.headers || {});
    headers.set("Authorization", "Bearer " + token);
    let r;
    try { r = await zamanliFetch(taban(c) + yol, { ...secenekler, headers }, timeoutMs); }
    catch (e) {
      if (e && e.name === "AbortError") throw new Error(on + "yardımcı isteği zaman aşımı (iş idempotent olarak tekrar kontrol edilecek)");
      // "oturum:" öneki sınıflandırma için ŞART (bkz. orkestra.hataSinifla) — etiket sonra gelir.
      throw new Error("oturum: " + on + "yardımcıya bağlantı koptu — " + String((e && e.message) || e));
    }
    if (r.status === 401 && deneme === 0) { yetkiToken = null; continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(on + (j.hata || ("HTTP " + r.status)));
    return j;
  }
  throw new Error(on + "yardımcı yetkilendirmesi yenilenemedi");
}

export async function ham(c, yol, secenekler = {}, timeoutMs = 60000, etiket = "") {
  const on = etiket ? etiket + ": " : "";
  for (let deneme = 0; deneme < 2; deneme++) {
    const token = yetkiToken || await tokenAl(c);
    const headers = new Headers(secenekler.headers || {});
    headers.set("Authorization", "Bearer " + token);
    let r;
    try { r = await zamanliFetch(taban(c) + yol, { ...secenekler, headers }, timeoutMs); }
    catch (e) {
      if (e && e.name === "AbortError") throw new Error(on + "yardımcı isteği zaman aşımı");
      throw new Error("oturum: " + on + "yardımcıya bağlantı koptu — " + String((e && e.message) || e));
    }
    if (r.status === 401 && deneme === 0) { yetkiToken = null; continue; }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(on + (j.hata || ("HTTP " + r.status)));
    }
    return r;
  }
  throw new Error(on + "yardımcı yetkilendirmesi yenilenemedi");
}

// Tek Blob gövdesi: toplu base64/JSON kopyası oluşmuyor.
export async function blobYukle(c, yol, blob, timeoutMs = 120000, etiket = "") {
  return api(c, yol, {
    method: "POST",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob,
  }, timeoutMs, etiket);
}

export async function saglik() {
  const c = await cfg();
  try {
    const r = await zamanliFetch(taban(c) + "/health", { method: "GET", cache: "no-store" }, 5000);
    if (!r.ok) return { ok: false, hata: "HTTP " + r.status };
    return await r.json();
  } catch (e) {
    return { ok: false, hata: "yardımcı kapalı (server.js açık mı?)" };
  }
}

// Test kancası: token önbelleğini sıfırlar.
export function _tokenSifirla() { yetkiToken = null; }
