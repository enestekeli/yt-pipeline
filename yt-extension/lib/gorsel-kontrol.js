// Görsel promptlarının Flow'a gitmeden önceki kural kontrolü — MOTOR. Saf fonksiyonlar.
//
// Neden: 2026-09-14 üretiminde 112 promptun hepsi aynı hataları taşıyordu ve operatör tek tek
// okuyunca yakalandı; onay kapısı hiçbir şey söylemiyordu ve onaydan sonra Flow kredisi harcanıyor.
//
// İKİ KATMAN:
// - ŞABLON kuralları (bu dosyada): görsel prompt şablonunun kendi sözleşmesinden çıkar ve her
//   kanalda aynıdır — yer tutucu parantezi kalmaz, çocuk çizilmez (şablonun CONTENT RULES'u),
//   sahne tipi / ekran metni açıksa satır onları taşır.
// - KANAL kuralları (ayarlar.json → format.gorselKurallari): stil kelimeleri, yasak figürler,
//   kısıtlı renkler. Fotoğraf kullanan bir kanalda "realistic" yasak değildir; o yüzden burada yok.
//
// format.gorselKurallari şeması:
// { yasakDesenler: [{ kod, desen, mesaj }], uyariDesenler: [{ kod, desen, mesaj }], kisitliRenkler: [..],
//   kapaliSablonKurallari: ["cocuk"] }
// Desenler tırnak içindeki ekran metnine uygulanmaz (yazılacak cümle kural değil içeriktir).
// kapaliSablonKurallari: kanal kendi görsel prompt override'ında şablon kuralını bilinçli olarak
// değiştirdiyse (ör. anlatının gerektirdiği yerde çocuk figürü) o şablon kuralı bu kanalda çalışmaz.
// Yalnız aşağıdaki listede adı geçen kodlar kapatılabilir; "parantez" gibi parse güvenliği kapanmaz.

const tirnaksiz = (p) => p.replace(/"[^"]*"/g, "");

// Kanal profilinden kapatılabilen şablon kuralları. Liste bilinçli dar tutuluyor.
export const KAPATILABILIR_SABLON_KURALLARI = Object.freeze(["cocuk"]);

const SABLON_KURALLARI = [
  { kod: "parantez", seviye: "yasak", mesaj: "şablon parantezi { } [ ] kalmış",
    test: (p) => /[{}[\]]/.test(tirnaksiz(p)) },
  { kod: "cocuk", seviye: "yasak", mesaj: "çocuk figürü",
    test: (p) => /\b(?:child|children|kid|kids|infant|baby|toddler)\b/i.test(tirnaksiz(p)) },
  { kod: "kisitli_renk_capa", seviye: "yasak", mesaj: "stil cümlesinde kısıtlı renk",
    test: (p, o) => !!o.kisitliRenk && o.kisitliRenk.test(stilCumlesi(p)) },
  { kod: "sahne_tipi_yok", seviye: "uyari", mesaj: "sahne tipi harfi yok",
    test: (p, o) => !!o.sahneTipleriAktif && !/\(\s*[A-Z]\s*\)/.test(p.slice(0, 80)) },
  { kod: "ekran_metni_yok", seviye: "uyari", mesaj: "ekran metni yok",
    test: (p, o) => !!o.ekranMetniAktif && !/\b(?:lettering|text)\s+reads\b/i.test(p) },
  { kod: "vurgu_yok", seviye: "uyari", mesaj: "ekran metninde vurgu kelimesi yok",
    test: (p, o) => !!o.ekranMetniAktif && /\b(?:lettering|text)\s+reads\b/i.test(p) && !/\bwith the word\s+"/i.test(p) },
];

// Son cümle: şablonda her satır aynı stil cümlesiyle bitiyor. Tırnak içindeki noktalar sayılmaz.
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

const derle = (desen) => { try { return desen ? new RegExp(desen, "i") : null; } catch (e) { return null; } };
const kacis = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function secenekler(format = {}) {
  const k = format.gorselKurallari && typeof format.gorselKurallari === "object" ? format.gorselKurallari : {};
  const renkler = (Array.isArray(k.kisitliRenkler) ? k.kisitliRenkler : []).filter(Boolean);
  const desenler = (liste, seviye) => (Array.isArray(liste) ? liste : [])
    .map((x) => ({ kod: String(x.kod || "kanal_kurali"), seviye, mesaj: x.mesaj || x.kod || "kanal kuralı", re: derle(x.desen) }))
    .filter((x) => x.re);
  const kapali = (Array.isArray(k.kapaliSablonKurallari) ? k.kapaliSablonKurallari : [])
    .map((x) => String(x)).filter((x) => KAPATILABILIR_SABLON_KURALLARI.includes(x));
  return {
    sahneTipleriAktif: !!format.sahneTipleriAktif,
    ekranMetniAktif: !!format.ekranMetniAktif,
    kisitliRenk: renkler.length ? new RegExp(`\\b(?:${renkler.map(kacis).join("|")})\\b`, "i") : null,
    kanalKurallari: [...desenler(k.yasakDesenler, "yasak"), ...desenler(k.uyariDesenler, "uyari")],
    kapaliSablonKurallari: kapali,
  };
}

export function promptKontrol(prompt, o = {}) {
  const p = String(prompt || "");
  const kapali = Array.isArray(o.kapaliSablonKurallari) ? o.kapaliSablonKurallari : [];
  const sonuc = SABLON_KURALLARI.filter((k) => !kapali.includes(k.kod) && k.test(p, o)).map(({ kod, seviye, mesaj }) => ({ kod, seviye, mesaj }));
  for (const k of o.kanalKurallari || []) {
    if (k.re.test(tirnaksiz(p))) sonuc.push({ kod: k.kod, seviye: k.seviye, mesaj: k.mesaj });
  }
  return sonuc;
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
  return {
    toplam: Math.ceil(liste.length / adim),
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
