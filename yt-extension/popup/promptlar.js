// Prompt editörü sayfası: format verileri + tüm prompt şablonlarını düzenle/kaydet/sıfırla.
import * as promptlar from "../lib/promptlar.js";

const FORMAT_VARSAYILAN = { dil: "Almanca", kelimeMin: 3400, kelimeMax: 4000, gorselAdet: 45 };

const ayarlariAl = async () => (await chrome.storage.local.get("ayarlar")).ayarlar || {};
const ayarlariYaz = async (a) => chrome.storage.local.set({ ayarlar: a });
const durumGoster = (el, metin) => { if (metin) el.textContent = metin; el.classList.add("gor"); setTimeout(() => el.classList.remove("gor"), 1600); };

// --- Format verileri ---
async function formatYukle() {
  const a = await ayarlariAl();
  const f = Object.assign({}, FORMAT_VARSAYILAN, a.format || {});
  document.getElementById("fDil").value = f.dil;
  document.getElementById("fGorsel").value = f.gorselAdet;
  document.getElementById("fKelimeMin").value = f.kelimeMin;
  document.getElementById("fKelimeMax").value = f.kelimeMax;
}

document.getElementById("formatKaydet").addEventListener("click", async () => {
  const a = await ayarlariAl();
  a.format = Object.assign({}, a.format, {
    dil: document.getElementById("fDil").value.trim() || "Almanca",
    gorselAdet: parseInt(document.getElementById("fGorsel").value, 10) || 45,
    kelimeMin: parseInt(document.getElementById("fKelimeMin").value, 10) || 3400,
    kelimeMax: parseInt(document.getElementById("fKelimeMax").value, 10) || 4000
  });
  await ayarlariYaz(a);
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
      const a = await ayarlariAl();
      a.promptlar = a.promptlar || {};
      const deger = ta.value;
      if (!deger.trim() || deger === p.varsayilan) {
        delete a.promptlar[k]; // varsayılana eşit ya da boş → override tutma
        rozet.style.display = "none";
      } else {
        a.promptlar[k] = deger;
        rozet.style.display = "";
      }
      await ayarlariYaz(a);
      durumGoster(durum, "kaydedildi ✓");
    });

    sifirla.addEventListener("click", async () => {
      const a = await ayarlariAl();
      if (a.promptlar) delete a.promptlar[k];
      await ayarlariYaz(a);
      ta.value = p.varsayilan;
      rozet.style.display = "none";
      durumGoster(durum, "varsayılana döndü ✓");
    });
  }
}

document.getElementById("kapat").addEventListener("click", (e) => { e.preventDefault(); window.close(); });

formatYukle();
promptlariYukle();
