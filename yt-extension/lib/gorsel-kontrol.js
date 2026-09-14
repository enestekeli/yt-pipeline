// Görsel promptlarının Flow'a gitmeden önceki kural kontrolü. Saf fonksiyonlar.
//
// Neden: 2026-09-14 üretiminde 112 promptun hepsi aynı hataları taşıyordu — ham {…} parantez,
// "hyper-detailed illustration", stil cümlesinde kısıtlı turuncu-kırmızı, anlatıcıyı doktor figürü
// olarak çizen kareler. Hepsi operatör tek tek okuyunca yakalandı; onay kapısı hiçbir şey
// söylemiyordu ve onaydan sonra Flow kredisi harcanıyor.
//
// "yasak": onay kapısı durur, operatör açıkça "yine de" demeden Flow'a geçilmez.
// "uyari": gösterilir, onayı durdurmaz.

const KURALLAR = [
  { kod: "parantez", seviye: "yasak", mesaj: "şablon parantezi { } [ ] kalmış",
    test: (p) => /[{}[\]]/.test(p.replace(/"[^"]*"/g, "")) },
  { kod: "stil_kelimesi", seviye: "yasak", mesaj: "stil kelimesi (hyper-detailed / realistic / cinematic / photo…)",
    test: (p) => /\b(?:hyper[- ]?detailed|photo[- ]?realistic|photograph(?:ic|y)?|realistic|cinematic|3d render|[48]k|engraving)\b/i.test(p.replace(/"[^"]*"/g, "")) },
  { kod: "anlatici_figuru", seviye: "yasak", mesaj: "anlatıcı/doktor sunucu figürü",
    test: (p) => /\b(?:doctor|physician|narrator|presenter)\s+(?:figure|character|stands?|standing|points?|pointing|gestur\w*)\b/i.test(p) },
  { kod: "cocuk", seviye: "yasak", mesaj: "çocuk figürü",
    test: (p) => /\b(?:child|children|kid|kids|infant|baby|toddler)\b/i.test(p.replace(/"[^"]*"/g, "")) },
  { kod: "kisitli_renk_capa", seviye: "yasak", mesaj: "stil cümlesinde kısıtlı renk",
    test: (p, o) => !!o.kisitliRenk && o.kisitliRenk.test(stilCumlesi(p)) },
  { kod: "sahne_tipi_yok", seviye: "uyari", mesaj: "sahne tipi harfi yok",
    test: (p, o) => !!o.sahneTipleriAktif && !/\(\s*[A-Z]\s*\)/.test(p.slice(0, 80)) },
  { kod: "ekran_metni_yok", seviye: "uyari", mesaj: "ekran metni yok",
    test: (p, o) => !!o.ekranMetniAktif && !/\b(?:lettering|text)\s+reads\b/i.test(p) },
  { kod: "vurgu_yok", seviye: "uyari", mesaj: "ekran metninde vurgu kelimesi yok",
    test: (p, o) => !!o.ekranMetniAktif && /\b(?:lettering|text)\s+reads\b/i.test(p) && !/\bwith the word\s+"/i.test(p) },
  { kod: "hekim_esyasi", seviye: "uyari", mesaj: "önlük/steteskop (doktor çağrışımı)",
    test: (p) => /\b(?:white coat|lab coat|stethoscope)\b/i.test(p) },
];

// Son cümle: şablonda her satır aynı stil cümlesiyle bitiyor ("… shot straight-on in 16:9.").
// Tırnak içindeki ekran metnindeki noktalar cümle sonu sayılmaz.
export function stilCumlesi(prompt) {
  const s = String(prompt || "").trim().replace(/\.\s*$/, "");
  let tirnakta = false, son = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') tirnakta = !tirnakta;
    else if (!tirnakta && c === "." && /\s/.test(s[i + 1] || "")) son = i;
  }
  return son < 0 ? s : s.slice(son + 1).trim();
}

export function promptKontrol(prompt, secenekler = {}) {
  const p = String(prompt || "");
  return KURALLAR.filter((k) => k.test(p, secenekler)).map(({ kod, seviye, mesaj }) => ({ kod, seviye, mesaj }));
}

// Kanal biçiminden seçenekler. Kısıtlı renk kanal görsel stilinde "RARE" / "sparingly" diye işaretli
// renkten türetilmez — belgelenmemiş bir çıkarım olurdu; kanal ayarında açıkça listelenir.
export function secenekler(format = {}) {
  const renkler = Array.isArray(format.gorselKisitliRenkler) ? format.gorselKisitliRenkler.filter(Boolean) : [];
  const kacis = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    sahneTipleriAktif: !!format.sahneTipleriAktif,
    ekranMetniAktif: !!format.ekranMetniAktif,
    kisitliRenk: renkler.length ? new RegExp(`\\b(?:${renkler.map(kacis).join("|")})\\b`, "i") : null,
  };
}

// Tüm kuyruk. carpan: x2 kuyrukta aynı prompt iki kez durur; kare numarası benzersiz prompta göre.
export function topluKontrol(promptlar, format = {}, carpan = 1) {
  const o = secenekler(format);
  const adim = Math.max(1, Number(carpan) || 1);
  const liste = Array.isArray(promptlar) ? promptlar : [];
  const kareler = [];
  const ozet = {};
  for (let i = 0; i < liste.length; i += adim) {
    const sorunlar = promptKontrol(liste[i], o);
    if (!sorunlar.length) continue;
    kareler.push({ kare: i / adim + 1, sorunlar: sorunlar.map((s) => s.kod) });
    for (const s of sorunlar) {
      const k = ozet[s.kod] || (ozet[s.kod] = { seviye: s.seviye, mesaj: s.mesaj, adet: 0 });
      k.adet++;
    }
  }
  const toplam = Math.ceil(liste.length / adim);
  return {
    toplam,
    sorunlu: kareler.length,
    engel: Object.values(ozet).some((k) => k.seviye === "yasak"),
    ozet,
    // Dashboard ve log için ilk 40 kare yeter; hepsini job'a yazmak storage'ı şişirir.
    kareler: kareler.slice(0, 40),
  };
}

export function ozetMetni(sonuc) {
  if (!sonuc || !sonuc.sorunlu) return "görsel prompt kontrolü temiz";
  const parcalar = Object.values(sonuc.ozet)
    .sort((a, b) => (a.seviye === b.seviye ? b.adet - a.adet : a.seviye === "yasak" ? -1 : 1))
    .map((k) => `${k.seviye === "yasak" ? "⛔" : "⚠"} ${k.mesaj}: ${k.adet}`);
  const ornek = sonuc.kareler.slice(0, 8).map((k) => k.kare).join(", ");
  return `${sonuc.sorunlu}/${sonuc.toplam} karede sorun — ${parcalar.join(" · ")} (ör. kare ${ornek})`;
}
