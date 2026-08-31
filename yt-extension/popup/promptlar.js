// Prompt editörü sayfası: format verileri + tüm prompt şablonlarını düzenle/kaydet/sıfırla.
import * as promptlar from "../lib/promptlar.js";
import { VARSAYILAN as FORMAT_VARSAYILAN } from "../lib/format.js";

const ayarlariAl = async () => (await chrome.storage.local.get("ayarlar")).ayarlar || {};
const ayarPatch = async (yama) => chrome.runtime.sendMessage({ tip: "ayarPatch", yama });
const durumGoster = (el, metin) => { if (metin) el.textContent = metin; el.classList.add("gor"); setTimeout(() => el.classList.remove("gor"), 1600); };

// --- Format verileri ---
async function formatYukle() {
  const a = await ayarlariAl();
  const f = Object.assign({}, FORMAT_VARSAYILAN, a.format || {});
  document.getElementById("fDil").value = f.dil;
  document.getElementById("fGorsel").value = f.gorselAdet;
  document.getElementById("fGorselOtomatik").checked = Number(f.kelimeBasinaKare) > 0;
  document.getElementById("fKelimeBasinaKare").value = Number(f.kelimeBasinaKare) > 0
    ? f.kelimeBasinaKare
    : FORMAT_VARSAYILAN.kelimeBasinaKare;
  document.getElementById("fKelimeMin").value = f.kelimeMin;
  document.getElementById("fKelimeMax").value = f.kelimeMax;
}

document.getElementById("formatKaydet").addEventListener("click", async () => {
  await ayarPatch({ format: {
    dil: document.getElementById("fDil").value.trim() || FORMAT_VARSAYILAN.dil,
    gorselAdet: parseInt(document.getElementById("fGorsel").value, 10) || FORMAT_VARSAYILAN.gorselAdet,
    kelimeBasinaKare: document.getElementById("fGorselOtomatik").checked
      ? (parseInt(document.getElementById("fKelimeBasinaKare").value, 10) || FORMAT_VARSAYILAN.kelimeBasinaKare)
      : 0,
    kelimeMin: parseInt(document.getElementById("fKelimeMin").value, 10) || FORMAT_VARSAYILAN.kelimeMin,
    kelimeMax: parseInt(document.getElementById("fKelimeMax").value, 10) || FORMAT_VARSAYILAN.kelimeMax
  } });
  durumGoster(document.getElementById("formatDurum"), "kaydedildi ✓");
});

// --- Promptlar ---
async function promptlariYukle() {
  const hepsi = await promptlar.hepsi();
  const liste = document.getElementById("liste");
  liste.innerHTML = "";

  // Çalışma sırasına göre diz (sira: 1, 1↻, 2, 3, 4, 5, 6)
  const anahtarlar = Object.keys(hepsi).sort((a, b) => {
    const na = parseFloat(hepsi[a].sira) || 0, nb = parseFloat(hepsi[b].sira) || 0;
    return na !== nb ? na - nb : String(hepsi[a].sira).length - String(hepsi[b].sira).length;
  });

  for (const k of anahtarlar) {
    const p = hepsi[k];
    const kart = document.createElement("div");
    kart.className = "kart";

    const h = document.createElement("h2");
    h.textContent = p.ad;
    const rozet = document.createElement("span");
    rozet.className = "rozet";
    rozet.textContent = "özel";
    rozet.style.display = p.ozel ? "" : "none";
    h.appendChild(rozet);
    kart.appendChild(h);

    // Sıra / hedef (Claude|Gemini) / ne zaman çalışır
    const meta = document.createElement("div");
    meta.className = "kart-meta";
    if (p.sira) { const s = document.createElement("span"); s.className = "sira"; s.textContent = "Adım " + p.sira; meta.appendChild(s); }
    if (p.hedef) { const hd = document.createElement("span"); hd.className = p.hedef === "Gemini" ? "gemini" : "claude"; hd.textContent = p.hedef; meta.appendChild(hd); }
    if (p.nezaman) { const nz = document.createElement("span"); nz.className = "nezaman"; nz.textContent = p.nezaman; meta.appendChild(nz); }
    kart.appendChild(meta);

    if (p.aciklama) {
      const ac = document.createElement("p");
      ac.className = "ac";
      ac.textContent = p.aciklama;
      kart.appendChild(ac);
    }

    if (p.yerTutucular && p.yerTutucular.length) {
      const yt = document.createElement("div");
      yt.className = "yt";
      p.yerTutucular.forEach((t) => { const s = document.createElement("span"); s.textContent = t; yt.appendChild(s); });
      kart.appendChild(yt);
    }

    const ta = document.createElement("textarea");
    ta.value = p.metin;
    ta.spellcheck = false;
    kart.appendChild(ta);

    const satir = document.createElement("div");
    satir.className = "satir";
    const kaydet = document.createElement("button");
    kaydet.className = "birincil";
    kaydet.textContent = "Kaydet";
    const sifirla = document.createElement("button");
    sifirla.className = "sade";
    sifirla.textContent = "Varsayılana dön";
    const durum = document.createElement("span");
    durum.className = "durum";
    satir.append(kaydet, sifirla, durum);
    kart.appendChild(satir);
    liste.appendChild(kart);

    kaydet.addEventListener("click", async () => {
      const deger = ta.value;
      if (!deger.trim() || deger === p.varsayilan) {
        await ayarPatch({ promptlar: { [k]: null } }); // null → varsayılanı kullan
        rozet.style.display = "none";
      } else {
        await ayarPatch({ promptlar: { [k]: deger } });
        rozet.style.display = "";
      }
      durumGoster(durum, "kaydedildi ✓");
    });

    sifirla.addEventListener("click", async () => {
      await ayarPatch({ promptlar: { [k]: null } });
      ta.value = p.varsayilan;
      rozet.style.display = "none";
      durumGoster(durum, "varsayılana döndü ✓");
    });
  }
}

document.getElementById("kapat").addEventListener("click", (e) => { e.preventDefault(); window.close(); });

formatYukle();
promptlariYukle();
