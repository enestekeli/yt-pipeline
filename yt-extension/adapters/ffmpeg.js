// Yerel yardımcı (ffmpeg-helper) ile ses işleri: yerel test seslendirmesi, parçalı ses
// birleştirme. FFmpeg MONTAJ yolu 2026-10-15'te kaldırıldı (tek motor CapCut); ffmpeg/ffprobe
// yardımcıda ölçüm ve birleştirme için kalıyor. Sağlık kontrolü yardımcı istemcisinden gelir.
import { cfg, api as istemciApi, blobYukle as istemciBlobYukle, saglik as istemciSaglik } from "./helper-istemci.js";

const api = (c, yol, secenekler, timeoutMs) => istemciApi(c, yol, secenekler, timeoutMs, "ffmpeg");

export const saglik = istemciSaglik;

// Parçalı seslendirme (eleven_v4 hazırlığı): parçalar yardımcıya yüklenir, tek mp3 + ölçülen süreler döner.
export async function sesParcaYukle(id, sira, blob) {
  const c = await cfg();
  return istemciBlobYukle(c, `/ses/parca?id=${encodeURIComponent(id)}&sira=${Number(sira)}`, blob, 120000, "ses");
}
export async function sesBirlestir(id, adet) {
  const c = await cfg();
  const r = await istemciApi(c, "/ses/birlestir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, adet }) }, 5 * 60 * 1000, "ses");
  if (!r || !r.ok || !r.sesB64 || !Array.isArray(r.sureler)) throw new Error("ffmpeg: ses birleştirme eksik döndü");
  const ham = atob(r.sesB64);
  const bayt = new Uint8Array(ham.length);
  for (let i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
  return { blob: new Blob([bayt], { type: "audio/mpeg" }), sureler: r.sureler.map(Number), toplam: r.toplam };
}

export async function yerelSes(metin, sesAdi) {
  const c = await cfg();
  const r = await api(c, "/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ metin, ses: sesAdi }),
  }, 10 * 60 * 1000);
  if (!r || !r.ok) throw new Error("ffmpeg: yerel TTS başarısız — " + ((r && r.hata) || "bilinmeyen"));
  if (!r.sesB64 || !r.srt) throw new Error("ffmpeg: yerel TTS eksik döndü (ses/srt yok)");
  // base64 → Blob. Ayrı bir .mp3 isteği YAPILMIYOR: indirme yöneticileri (IDM vb.) o isteği
  // kapıyor ve ses eklentiye hiç ulaşmıyordu.
  const ham = atob(r.sesB64);
  const bayt = new Uint8Array(ham.length);
  for (let i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
  const blob = new Blob([bayt], { type: "audio/mpeg" });
  if (!blob.size) throw new Error("ffmpeg: yerel TTS boş ses döndü");
  return { blob, url: r.url, srt: r.srt, sure: r.sure, kelime: r.kelime };
}
