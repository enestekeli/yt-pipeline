// Kaynak doğrulama istemcisi — ağ işi helper'da, karar orada.
//
// Uzantı tarafından doğrudan fetch etmiyoruz: hedefler MODELİN ürettiği URL'ler ve
// tarayıcı bağlamında hem CORS hem izin yüzeyi güvenilmez. Helper zaten ağ yapan taraf;
// ikinci bir ağ mimarisi kurmuyoruz, mevcut helper-istemci sözleşmesi kullanılıyor.

import { cfg, api } from "./helper-istemci.js";

export async function dogrula(adaylar) {
  const liste = Array.isArray(adaylar) ? adaylar : [];
  if (!liste.length) return [];
  const c = await cfg();
  // Yalnızca doğrulamaya YARAYAN alanlar gidiyor: başlık/özet/`supports` helper'a
  // gerekmiyor ve göndermek gereksiz veri taşımak olurdu.
  const yuk = liste.map((a) => ({ tempId: a.tempId, url: a.url || "", doi: a.doi || "", pmid: a.pmid || "" }));
  const j = await api(c, "/evidence/dogrula", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ adaylar: yuk }),
  }, 180000, "evidence");
  return Array.isArray(j.sonuclar) ? j.sonuclar : [];
}
