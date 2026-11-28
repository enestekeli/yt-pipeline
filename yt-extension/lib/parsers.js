// Saf ayrıştırma fonksiyonları. Hiçbir chrome/DOM API'sine dokunmaz — hem eklenti hem
// testler BURAYI import eder. (Önceden mantık test dosyasına kopyalanmıştı; üretim kodu
// değişince testler yeşil kalabiliyordu.)

// --- Claude: görsel promptları ---------------------------------------------
// Numaralı satırları çıkarır. Ayrıştırma başarısızsa HATA verir; eskiden tüm cevap tek
// prompt sayılıp Flow'a anlamsız metin gidiyor ve kredi harcanıyordu.
// ÇAPA AYRACI. Prompt satırının sonunda "‖ metinden birebir kısa alıntı" durur; bu alıntı
// görselin senaryodaki YERİNİ söyler. Flow'a GİTMEZ — görsel üreticiye "şu cümleyi anlatıyor"
// demek anlamsız, üstelik prompta gereksiz metin sokar.
const CAPA_AYRACI = "‖";

// Numaralı satırları {prompt, capa} olarak çıkarır. İki dışa açık fonksiyon da bunu kullanır,
// böylece prompt listesiyle çapa listesi HER ZAMAN aynı indekste kalır (aynı filtre, aynı sıra).
function gorselSatirlari(metin) {
  return String(metin || "")
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => /^\d+[.)]/.test(s))
    .map((s) => s.replace(/^\d+[.)]\s*/, ""))
    .map((s) => {
      const i = s.indexOf(CAPA_AYRACI);
      return i < 0
        ? { prompt: s, capa: "" }
        : { prompt: s.slice(0, i).trim(), capa: s.slice(i + CAPA_AYRACI.length).trim() };
    })
    .map((x) => ({ ...x, prompt: sablonIsaretleriniTemizle(x.prompt) }))
    .filter((x) => x.prompt.length >= 20); // tek kelimelik/boş satır prompt değildir
}

// Model şablondaki yer tutucu işaretlerini bazen aynen kopyalıyor: "Exam room shot {wide
// establishing shot, high angle}." Parantezler Flow'a gidince kareye yazı olarak basılabiliyor.
// İçerik korunur, yalnız işaret kalkar. Tırnak içindeki ekran metnine dokunulmaz.
export function sablonIsaretleriniTemizle(prompt) {
  return String(prompt || "")
    .split('"')
    .map((parca, i) => i % 2 ? parca : parca
      .replace(/\s*\{([^{}"]*)\}/g, (_, ic) => ic.trim() ? ", " + ic.trim() : "")
      .replace(/\[([^\[\]"]*)\]/g, "$1")
      .replace(/,\s*([.,])/g, "$1"))
    .join('"')
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function gorselPromptlariAyristir(metin, beklenenAdet) {
  const satirlar = gorselSatirlari(metin);
  if (!satirlar.length) {
    throw new Error("claude: görsel promptları ayrıştırılamadı (numaralı satır bulunamadı)");
  }
  const altSinir = Math.ceil(Number(beklenenAdet || 0) * 0.8);
  if (beklenenAdet && satirlar.length < altSinir) {
    throw new Error(`claude: beklenen ${beklenenAdet} görsel promptundan yalnızca ${satirlar.length} tanesi geldi — cevap yarım kalmış olabilir`);
  }
  return satirlar.map((x) => x.prompt);
}

// Prompt listesiyle indeks indeks hizalı çapa listesi. Çapası olmayan satır için "" döner —
// dizi KISALTILMAZ, yoksa hizalama bozulur ve yanlış görsel yanlış cümleye bağlanır.
export function gorselCapalariAyristir(metin) {
  return gorselSatirlari(metin).map((x) => x.capa);
}

// Mevcut görsel promptlarını BOZMADAN yalnız zamanlama çapalarını yeniden yazdıran yol için.
// Modelden beklenen biçim: "1. senaryodan birebir kısa alıntı". Eski görsel formatını
// döndürürse ("1. prompt ‖ çapa") ayracı tanıyıp yine yalnız çapayı alırız.
export function gorselCapaListesiAyristir(metin, beklenenAdet) {
  const satirlar = String(metin || "")
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => /^\d+[.)]/.test(s))
    .map((s) => s.replace(/^\d+[.)]\s*/, "").trim())
    .map((s) => {
      const i = s.indexOf(CAPA_AYRACI);
      return (i >= 0 ? s.slice(i + CAPA_AYRACI.length) : s).trim();
    })
    .filter(Boolean);
  const beklenen = Number(beklenenAdet || 0);
  if (beklenen && satirlar.length < beklenen) {
    throw new Error(`çapa listesi eksik — ${beklenen} bekleniyordu, ${satirlar.length} geldi`);
  }
  return beklenen ? satirlar.slice(0, beklenen) : satirlar;
}

// --- Görsel promptları: kesilen cevaba DEVAM --------------------------------
//
// Kare sayısı rakiplerin görsel sıklığına yaklaştıkça (~10 sn/görsel, 140+ kare) tek sohbet
// cevabı yetmeyebiliyor. Kesilme hep SONDAN olur: son satır yarım kalır, kapanış ve CTA
// karesiz düşer — ki görsel promptunun "son çeyrek tabanı" kuralı tam bu hatadan çıktı.
// Ayrıştırıcı %80 altını reddettiği için kesik cevap bütün adımı düşürüyordu.
//
// Çözüm aynı sohbette "N+1'den devam et". Buradakiler saf fonksiyon; ağ çağrısı adapterda.

// Numaralı satırın numarasını ve çapa taşıyıp taşımadığını da veren ham okuma.
function numaraliSatirlar(metin) {
  return String(metin || "")
    .split("\n")
    .map((s) => s.trim())
    .map((s) => ({ s, m: s.match(/^(\d+)[.)]\s*/) }))
    .filter((x) => x.m)
    .map((x) => ({ no: Number(x.m[1]), satir: x.s, capaVar: x.s.includes(CAPA_AYRACI) }));
}

// Cevabın ne kadarının kullanılabilir olduğu. Çapası olmayan SON satır kesik sayılır: çapa
// satırın en sonunda durur, kesilen cevapta ilk kaybolan odur. Kesik satır birleştirmede
// atılır ve devam isteği o numaradan başlar — yarım prompt Flow'a gitmez.
export function gorselDevamDurumu(metin) {
  const satirlar = numaraliSatirlar(metin);
  let tam = satirlar;
  let kesikSon = false;
  // Liste hiç çapa kullanmıyorsa (çapasız eski/override prompt) çapa yokluğu kesiklik değildir.
  const capaKullaniliyor = satirlar.slice(0, -1).some((x) => x.capaVar);
  if (satirlar.length && capaKullaniliyor && !satirlar[satirlar.length - 1].capaVar) {
    tam = satirlar.slice(0, -1);
    kesikSon = true;
  }
  const son = tam[tam.length - 1];
  const sonCapa = son ? son.satir.slice(son.satir.indexOf(CAPA_AYRACI) + CAPA_AYRACI.length).trim() : "";
  return { tamSatir: tam.length, sonNumara: son ? son.no : 0, sonCapa, kesikSon };
}

// Önceki cevap + devam cevabı → tek numaralı liste metni. Devamdan yalnızca önceki listenin
// son TAM numarasından BÜYÜK numaralı satırlar alınır: model son birkaç satırı tekrar yazarsa
// ya da numarayı 1'den yeniden başlatırsa kopya kare oluşmaz, sıra bozulmaz.
export function gorselMetinBirlestir(onceki, devam) {
  const d = gorselDevamDurumu(onceki);
  const eski = numaraliSatirlar(onceki).slice(0, d.tamSatir).map((x) => x.satir);
  const yeni = numaraliSatirlar(devam).filter((x) => x.no > d.sonNumara).map((x) => x.satir);
  return [...eski, ...yeni].join("\n");
}

export function gorselDevamMesaji(tamSatir, kare, sonCapa) {
  const baslangic = tamSatir + 1;
  return `Your list stopped early: ${tamSatir} of ${kare} prompts are complete. ` +
    `Continue with prompts ${baslangic} to ${kare} ONLY, in exactly the same single-line format, style anchor and rules. ` +
    `Start at "${baslangic}." and do not repeat earlier prompts. ` +
    (sonCapa ? `Prompt ${tamSatir}'s sync anchor was "${sonCapa}" — every new anchor must come from LATER in the script than that, and the last prompt must cover the final sentence of the script. ` : "") +
    `Output only the numbered prompts.`;
}

// Kaç devam turu. İki tur, bir cevabın üç katı uzunluğu kapsar; daha fazlası takılan bir
// sohbeti sonsuza kadar döndürmek olur.
export const GORSEL_DEVAM_TUR = 2;


// --- Senaryoda bölüm başlığı avı ------------------------------------------
//
// Uzun-formda ölçülen sorun: 3400 kelimelik metinde Claude bölüm başlıklarını METNE yazıyor
// ("Özet ve Kapanış", "Bu Bilgiyi Neden Şimdi Paylaşıyorum") ve seslendirme onları da okuyor.
// İzleyici cümlenin ortasında "Özet ve Kapanış" duyuyor. Kısa metinlerde hiç olmuyor: model
// 3400 kelimeyi takip edebilmek için iskele kuruyor ve iskeleyi metinde bırakıyor.
//
// Ayırt edici işaret: GERÇEK başlık bir cümle bittikten SONRA gelir, kendi içinde noktalama
// taşımaz ve peşinden yeni bir cümle başlar. Özel ad (ör. "Amerikan Diş Hekimleri Birliği")
// cümlenin İÇİNDE geçtiği için yakalanmaz.
//
// Beş gerçek senaryo üzerinde ölçüldü: 30 dakikalık metinde 14 aday, dört kısa metinde SIFIR.
// Birkaç yanlış pozitif olabildiği için bu bir HATA değil UYARI: eşik 3.
const RE_BOLUM_BASLIGI = /[.!?]\s+((?:[A-ZÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ']*\s+){3,10}?)(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])/g;

export function bolumBasliklariBul(metin) {
  return [...String(metin || "").matchAll(RE_BOLUM_BASLIGI)].map((m) => m[1].trim());
}

// --- Flow: sonuçları isteğe eşleştirme -------------------------------------
// Orkestratör dönen URL'leri sırayla sahne indekslerine yazar. Flow sonuçları farklı sırada
// dönerse yanlış görsel yanlış sahneye bağlanır.
//
// Kural:
//   prompt echo'su hiç yok  → sıraya güvenilir (başka seçenek yok), "sira" bildirilir
//   echo var ve eşleşiyor   → gerçek eşleştirme, "prompt" bildirilir
//   echo var ama EŞLEŞMİYOR → HATA. Sıraya düşmek, elimizde daha iyi bilgi varken
//                             yanlış eşleme riskini sessizce kabul etmek olurdu.
export function flowSonuclariniEslestir(istenenPromptlar, kalemler) {
  const liste = istenenPromptlar || [];
  const gelen = kalemler || [];
  const echoVar = gelen.length > 0 && gelen.every((k) => typeof k.prompt === "string" && k.prompt.trim());
  if (!echoVar) {
    return { urller: gelen.map((k) => k.url), eslesme: "sira" };
  }
  const havuz = new Map();
  for (const k of gelen) {
    const anahtar = k.prompt.trim();
    if (!havuz.has(anahtar)) havuz.set(anahtar, []);
    havuz.get(anahtar).push(k.url);
  }
  const sirali = [];
  for (const p of liste) {
    // Aynı prompt x2 ile iki kez istenmiş olabilir; kuyruktan sırayla tüketilir.
    const kuyruk = havuz.get(String(p).trim());
    if (!kuyruk || !kuyruk.length) {
      throw new Error("flow: cevaptaki promptlar istekle eşleşmedi — görsel/sahne karışmasın diye durduruldu");
    }
    sirali.push(kuyruk.shift());
  }
  return { urller: sirali, eslesme: "prompt" };
}

// --- Altyazı: WebVTT → SRT -------------------------------------------------
// Hiç geçerli cue yoksa BOŞ string döner; çağıran "altyazı var" sanmasın.
export function vttToSrt(vtt) {
  const s = String(vtt || "").replace(/\r/g, "");
  if (srtIcerigiMi(s)) return srtNormalizeEt(s);
  const bloklar = s.split(/\n\n+/).filter((b) => b.includes("-->"));
  const parcalar = [];
  for (const b of bloklar) {
    const satirlar = b.split("\n").filter((l) => l.trim() !== "");
    const zi = satirlar.findIndex((l) => l.includes("-->"));
    if (zi < 0) continue;
    const zamanSatir = satirlar[zi]
      .replace(/\./g, ",")
      .replace(/\s+(align|position|line|size|vertical)[:=].*/i, "")
      .trim();
    const metin = satirlar.slice(zi + 1).join("\n").trim();
    if (!metin) continue;
    parcalar.push(zamanSatir + "\n" + metin);
  }
  if (!parcalar.length) return "";
  return parcalar.map((p, i) => (i + 1) + "\n" + p).join("\n\n") + "\n";
}

function srtIcerigiMi(s) {
  return /^\s*\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(String(s || ""));
}

function srtNormalizeEt(srt) {
  const cueler = srtCuelerAyistir(srt);
  return srtYaz(cueler);
}

function srtZaman(sn) {
  const msToplam = Math.max(0, Math.round(Number(sn || 0) * 1000));
  const ms = String(msToplam % 1000).padStart(3, "0");
  const toplamSn = Math.floor(msToplam / 1000);
  const ss = String(toplamSn % 60).padStart(2, "0");
  const toplamDk = Math.floor(toplamSn / 60);
  const dd = String(toplamDk % 60).padStart(2, "0");
  const hh = String(Math.floor(toplamDk / 60)).padStart(2, "0");
  return `${hh}:${dd}:${ss},${ms}`;
}

function srtYaz(cueler) {
  if (!Array.isArray(cueler) || !cueler.length) return "";
  return cueler.map((c, i) => `${i + 1}\n${srtZaman(c.start)} --> ${srtZaman(c.end)}\n${String(c.metin || "").trim()}`)
    .join("\n\n") + "\n";
}

// GenAIPro active_word modunda 10/1/1 mikro-SRT üretir. Render için tek kelimelik cue'lar
// fazla parçalıdır; bunları phrase cue'larına birleştirirken kelime zamanlarını ayrıca saklarız.
export function mikroSrtToNormalSrt(srt, { maxKarakter = 42, maxSure = 7 } = {}) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length) return "";
  const gruplar = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.metin.trim()) gruplar.push(cur);
    cur = null;
  };
  for (const c of cueler) {
    const metin = String(c.metin || "").trim();
    if (!metin) continue;
    if (!cur) cur = { start: c.start, end: c.end, metin };
    else {
      cur.end = c.end;
      cur.metin += " " + metin;
    }
    const sure = cur.end - cur.start;
    const cumleSonu = /[.!?…]["')\]]?$/.test(metin);
    if ((cumleSonu && sure >= 0.8) || cur.metin.length >= maxKarakter || sure >= maxSure) flush();
  }
  flush();
  return srtYaz(gruplar);
}

export function kelimeZamanlariSrtden(srt) {
  const cueler = srtCuelerAyistir(srt);
  const sonuc = [];
  for (const c of cueler) {
    const kelimeler = String(c.metin || "").trim().split(/\s+/).filter(Boolean);
    if (!kelimeler.length) continue;
    if (kelimeler.length === 1) {
      sonuc.push({ text: kelimeler[0], start: c.start, end: c.end });
      continue;
    }
    const agirliklar = kelimeler.map((k) => Math.max(1, k.replace(/[^\p{L}\p{N}]/gu, "").length || k.length));
    const toplam = agirliklar.reduce((a, b) => a + b, 0);
    let t = c.start;
    for (let i = 0; i < kelimeler.length; i++) {
      const pay = (c.end - c.start) * (agirliklar[i] / toplam);
      const end = i === kelimeler.length - 1 ? c.end : t + pay;
      sonuc.push({ text: kelimeler[i], start: Number(t.toFixed(3)), end: Number(end.toFixed(3)) });
      t = end;
    }
  }
  return kelimeZamanlariDogrula(sonuc) ? sonuc : null;
}

function kelimeZamanlariDogrula(liste) {
  if (!Array.isArray(liste) || !liste.length) return false;
  let onceki = -1;
  for (const k of liste) {
    if (!k || typeof k.text !== "string" || !k.text.trim()) return false;
    if (!Number.isFinite(k.start) || !Number.isFinite(k.end) || k.start < 0 || k.end <= k.start) return false;
    if (k.start < onceki - 0.001) return false;
    onceki = k.start;
  }
  return true;
}

// SRT içindeki cue sayısı — "altyazı gerçekten üretildi mi" kontrolü için.
export function srtCueSayisi(srt) {
  return (String(srt || "").match(/^\d+$/gm) || []).length;
}

// SRT cue'larından bölümlendirme için zaman çizelgesi: "MM:SS — söz".
// Tüm cue'lar gönderilirse istek şişer; ~10 saniyede bir örneklenir — bölüm sınırı
// bulmak için bu çözünürlük yeterli ve model gerçek zaman damgalarını görür.
// (gemini.js'ten taşındı: açıklama adımı artık iki sağlayıcıda da çalışıyor.)
export function zamanCizelgesiKur(srt, azamiSatir = 160) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length) return "";
  const toplam = cueler[cueler.length - 1].end;
  const adim = Math.max(10, toplam / azamiSatir);
  const bicim = (sn) => {
    const t = Math.max(0, Math.round(sn));
    const s = String(t % 60).padStart(2, "0");
    const d = Math.floor(t / 60);
    if (d < 60) return `${String(d).padStart(2, "0")}:${s}`;
    return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")}:${s}`;
  };
  const satirlar = [];
  let sonrakiZaman = 0;
  for (const c of cueler) {
    if (c.start < sonrakiZaman) continue;
    const soz = c.metin.replace(/\s+/g, " ").trim().slice(0, 110);
    if (soz) satirlar.push(`${bicim(c.start)} — ${soz}`);
    sonrakiZaman = c.start + adim;
  }
  return satirlar.join("\n");
}

// Shorts gövdesinin sonundaki kanal kapanışını ayıklar: modelin kendi yazdığı "full explanation /
// on the channel" benzeri son cümle ya da kanal cümlesinin kendisi. Sistem doğrusunu ekler.
export function shortsKapanisiAyikla(metin, kapanis) {
  const sade = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  let m = String(metin || "").trim();
  for (let i = 0; i < 2; i++) {
    const cumleler = m.match(/[^.!?]+[.!?]+["”']?|[^.!?]+$/g) || [m];
    const son = cumleler[cumleler.length - 1] || "";
    const sadeSon = sade(son);
    const kanalCumlesi = sadeSon === sade(kapanis) || /\b(full (explanation|video)|on (my|the|our) channel|subscribe)\b/.test(sadeSon);
    if (!kanalCumlesi || cumleler.length < 2) break;
    m = cumleler.slice(0, -1).join("").trim();
  }
  return m;
}

// ###SHORTS_N### blokları. Döner: [{ baslik, kaynak, metin, kelime }]. Metni boş blok atlanır.
export function shortsAyristir(metin) {
  const ham = String(metin || "");
  const sonuc = [];
  const re = /###\s*SHORTS_(\d+)\s*###([\s\S]*?)(?=###\s*SHORTS_\d+\s*###|###\s*BITIS\s*###|$)/gi;
  let m;
  while ((m = re.exec(ham))) {
    const blok = m[2];
    const alan = (ad) => { const x = blok.match(new RegExp("^\\s*" + ad + "\\s*:\\s*(.*)$", "im")); return x ? x[1].trim() : ""; };
    const i = blok.search(/^\s*METIN\s*:/im);
    const govde = i < 0 ? "" : blok.slice(i).replace(/^\s*METIN\s*:\s*/i, "").trim();
    if (!govde) continue;
    const temiz = govde.replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
    sonuc.push({
      baslik: alan("BASLIK").replace(/^["'“”]+|["'“”]+$/g, ""),
      kaynak: alan("KAYNAK").replace(/^["'“”]+|["'“”]+$/g, ""),
      metin: temiz,
      kelime: temiz.split(/\s+/).filter(Boolean).length,
      // Denetim cevabında dolu; yazım cevabında boş.
      karar: /DUZELT/i.test(alan("KARAR")) ? "duzeltildi" : /TEMIZ/i.test(alan("KARAR")) ? "temiz" : "",
      sorunlar: alan("SORUNLAR").replace(/^-$/, ""),
    });
  }
  return sonuc;
}

// BÖLÜM ZAMANLARINI KONUŞMANIN BAŞINA OTURT.
// Model bölüm damgasını zaman çizelgesindeki bir cue'nun başından veriyor; bu çoğu zaman bölümün
// ait olduğu paragrafın İÇİNDE, birkaç saniye ileride. İlk sürüm (2026-10-21 sabah) damgayı her
// zaman İLERİDEKİ paragraf başına çekiyordu: iki videoda 12 bölümün 6'sı bir sonraki paragrafa
// atladı. Ölçüm (aynı iki video, içerik Claude'un elle düzelttiği 12 damga): doğru başlangıç her
// zaman bir paragraf başı ve çoğu bir GEÇİŞ paragrafı ("Now come back to the mountain.", "So what
// does this mean for you right now?", "Ahora vuelve al versículo 7."). Başlık eşleşmesi denendi ve
// bırakıldı: başlık sonraki paragrafın içeriğini anlatıyor, bölüm ise ondan önceki geçişte başlıyor.
// Kural:
//   1. Damgadan en çok 15 sn önce başlayan geçiş paragrafı varsa en sonuncusu.
//   2. Yoksa damganın DÜŞTÜĞÜ paragrafın başı (45 sn'den eski değil).
//   3. O da yoksa damganın düştüğü cümlenin başı (12 sn içinde).
// Kanal çağrısı paragrafı ("send it to someone", "suscríbete") bölüm başı olmaz. İlk bölüm 00:00
// kalır; sıra bozulacaksa modelin damgası kalır. SAF.
const BOLUM_SATIRI = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/;
const GECIS_PARAGRAFI = /^(?:and |but |so |y |pero )?(?:now\b|so what\b|so here\b|turn back\b|come back\b|let us\b|let's\b|go back\b|back to\b|here is where\b|ahora\b|volvamos\b|vuelve\b|vuelvamos\b|regresemos\b|vamos a\b|mira\b|aquí es donde\b|y aquí\b|entonces\b|jetzt\b|kehren wir\b)/i;
const KANAL_CAGRISI_PARAGRAFI = /send it to someone|share it with|subscribe|take a second|env[ií]a(?:sela|lo)|comp[aá]rte(?:lo)?|suscr[ií]bete|t[oó]mate un segundo/i;
function bolumZamaniCoz(m) {
  return m[3] !== undefined ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
}
function bolumZamaniYaz(sn, saatli) {
  const t = Math.max(0, Math.floor(sn));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s2 = t % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s2).padStart(2, "0");
  return h || saatli ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function bolumleriOtur(bolumler, senaryo, cueler, kelimeZamanlari = null, secenekler = {}) {
  const geriPencere = Number(secenekler.geriPencere) || 45;
  const gecisPencere = Number(secenekler.gecisPencere) || 15;
  const cumlePencere = Number(secenekler.cumlePencere) || 12;
  // Damga tam saniye (aşağı yuvarlı): 05:51 damgası 05:51.9'da başlayan paragrafı kapsar.
  const pay = 1;
  const satirlar = String(bolumler || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const bos = { bolumler: satirlar.join("\n"), duzeltme: 0, kaydirmalar: [] };
  if (satirlar.length < 2) return bos;
  const metin = String(senaryo || "").replace(/\r\n/g, "\n").trim();
  if (!metin) return bos;
  const cues = Array.isArray(cueler) ? cueler : [];
  const kz = kelimeZamanlariDogrula(kelimeZamanlari) ? kelimeZamanlari : null;
  if (!cues.length && !kz) return bos;

  // Çapalar: her cümlenin ilk 8 kelimesi. Paragrafın ilk cümlesi paragraf başı.
  const capalar = [], bilgi = [];
  for (const p of metin.split(/\n[ \t]*\n/).map((x) => x.trim()).filter(Boolean)) {
    const cumleler = p.split(/(?<=[.!?…]["”')\]]?)\s+/).map((c) => c.trim()).filter(Boolean);
    const cagri = KANAL_CAGRISI_PARAGRAFI.test(p);
    cumleler.forEach((c, ci) => {
      if (c.split(/\s+/).length < 2) return;
      capalar.push(c.split(/\s+/).slice(0, 8).join(" "));
      bilgi.push({ paragraf: ci === 0, gecis: ci === 0 && GECIS_PARAGRAFI.test(c), cagri });
    });
  }
  if (!capalar.length) return bos;
  const { zamanlar } = capaSoylenmeZamanlari(capalar, cues, kz);
  const noktalar = zamanlar.map((t, i) => ({ t, ...bilgi[i] })).filter((x) => Number.isFinite(x.t));
  if (!noktalar.length) return bos;
  const sonuncu = (f) => noktalar.filter(f).sort((a, b) => b.t - a.t)[0] || null;

  const saatli = satirlar.some((x) => /^\d{1,2}:\d{2}:\d{2}\s/.test(x));
  const kaydirmalar = [];
  let oncekiSn = -Infinity;
  const yeniSatirlar = satirlar.map((satir, i) => {
    const m = satir.match(BOLUM_SATIRI);
    if (!m) return satir;
    const t = bolumZamaniCoz(m);
    if (i === 0 || t === 0) { oncekiSn = t; return satir; }
    const sonrasi = (x) => Math.floor(x.t) > Math.floor(oncekiSn);
    let secilen = sonuncu((x) => x.gecis && !x.cagri && x.t < t + pay && x.t >= t - gecisPencere && sonrasi(x));
    let neden = "geçiş";
    if (!secilen) { secilen = sonuncu((x) => x.paragraf && !x.cagri && x.t < t + pay && x.t >= t - geriPencere && sonrasi(x)); neden = "paragraf"; }
    if (!secilen) { secilen = sonuncu((x) => !x.cagri && x.t < t + pay && x.t >= t - cumlePencere && sonrasi(x)); neden = "cümle"; }
    let yeniSn = secilen ? secilen.t : t;
    if (Math.floor(yeniSn) <= Math.floor(oncekiSn)) yeniSn = t;   // sıra bozulmasın
    oncekiSn = yeniSn;
    if (Math.floor(yeniSn) === Math.floor(t)) return satir;
    kaydirmalar.push({ bolum: m[4], eski: bolumZamaniYaz(t, saatli), yeni: bolumZamaniYaz(yeniSn, saatli), fark: Math.round((yeniSn - t) * 10) / 10, neden });
    return bolumZamaniYaz(yeniSn, saatli) + " " + m[4];
  });
  return { bolumler: yeniSatirlar.join("\n"), duzeltme: kaydirmalar.length, kaydirmalar };
}

// ###ACIKLAMA### / ###KAYNAKCA### / ###BOLUMLER### bloklarını ayırır.
// Döner: { aciklama, kaynakca, bolumler }
export function aciklamaAyristir(metin) {
  const ham = String(metin || "");
  const aciklamaM = ham.match(/###\s*ACIKLAMA\s*###([\s\S]*?)(?=###\s*KAYNAKCA\s*###|###\s*BOLUMLER\s*###|###\s*BITIS\s*###|$)/i);
  const kaynakM = ham.match(/###\s*KAYNAKCA\s*###([\s\S]*?)(?=###\s*BOLUMLER\s*###|###\s*BITIS\s*###|$)/i);
  const bolumM = ham.match(/###\s*BOLUMLER\s*###([\s\S]*?)(?=###\s*BITIS\s*###|$)/i);
  const aciklama = aciklamaM ? aciklamaM[1].trim() : ham.trim().slice(0, 4000);
  // Yalnızca "MM:SS Ad" kalıbına uyan satırlar — model araya açıklama cümlesi karıştırabiliyor.
  const bolumler = bolumM
    ? bolumM[1].split("\n")
        .map((s) => s.trim().replace(/^[-*•\s]+/, ""))
        .filter((s) => /^\d{1,2}:\d{2}(:\d{2})?\s+\S/.test(s))
        .join("\n")
    : "";
  // Kaynak satırı: yıl taşıyan bir çalışma YA DA adıyla anılan bir eser/yazar (Rashi, the Talmud…).
  // Eski kural yıl şart koşuyordu: antik kaynaklarda yıl olmadığı için kaynakça hep boş çıkıyordu.
  // Başlık satırları (":" ile biten), NONE/YOK ve küçük harfle başlayan yorum satırları elenir.
  const kaynakca = kaynakM
    ? kaynakM[1].split(/\r?\n/)
        .map((x) => x.trim().replace(/^[-*•\s]+/, ""))
        .filter((x) => x.length >= 3 && x.length <= 200 && !/:\s*$/.test(x) && !/^(none|yok|n\/a|-)$/i.test(x)
          && (/(19|20)\d{2}/.test(x) || /^[\p{Lu}]/u.test(x)))
        .join("\n")
    : "";
  if (!aciklama) throw new Error("açıklama boş döndü");
  return { aciklama, kaynakca, bolumler };
}

// --- Başlık çevirisi (CapCut proje adı) ------------------------------------
// İstek ortak, adapterlar yalnız gönderir. Model "İşte çeviri:" ya da tırnaklı cevap
// verebiliyor; ilk anlamlı satır alınır, sargı tırnakları ve önek atılır.
export function baslikCeviriIstegi(baslik) {
  return "Aşağıdaki YouTube video başlığını Türkçeye çevir. Yalnızca çeviriyi TEK satır yaz; " +
    "tırnak, açıklama, seçenek ya da ek yazma.\n\n" + String(baslik || "").trim();
}

export function tekSatirBaslik(metin) {
  const satir = String(metin || "").split(/\r?\n/).map((s) => s.trim())
    // "İ" büyük harfi JS'in /i bayrağıyla "i"ye eşleşmiyor: karşılaştırma Türkçe küçük harfle.
    .find((s) => s && !/^(işte|türkçe(si)?|çeviri)[^:]*:$/.test(s.toLocaleLowerCase("tr"))) || "";
  return satir
    .replace(/^(Türkçe(si)?|TÜRKÇE(Sİ)?|türkçe(si)?|Çeviri|ÇEVİRİ|çeviri)\s*:\s*/, "")
    .replace(/^["'“”«»*]+|["'“”«»*]+$/g, "")
    .trim()
    .slice(0, 150);
}

export const BASLIK_HEDEF = 20;

// Model bazen değeri tırnağa sarar ya da madde imi / "1." numarasıyla yazar; yalnız bu SARGI atılır.
// Başlığın kendi tırnağı ("Fe" No Es "Creer", …Cortada": Por Qué) ve baştaki sayı (40 Años, 13 Cartas)
// başlığın parçasıdır. Eski temizlik ikisini de siliyordu: 'Fe" No Es "Creer"' ve 'Años. ¿Por Qué?'.
const BASLIK_SARGILARI = [['"', '"'], ["“", "”"], ["«", "»"], ["'", "'"]];
function baslikTemizle(s) {
  let t = String(s || "").trim().replace(/^(?:[-–—*•]+\s*|\d{1,2}[.)]\s+)/, "").trim();
  for (const [ac, kapa] of BASLIK_SARGILARI) {
    if (t.length < 2 || !t.startsWith(ac) || !t.endsWith(kapa)) continue;
    const ic = t.slice(ac.length, -kapa.length);
    // İçeride aynı tırnak varsa dıştakiler sargı değil, başlığın kendi tırnaklarıdır.
    if (!ic.includes(ac) && !ic.includes(kapa)) t = ic.trim();
    break;
  }
  return t;
}

// ###ONERI_N### bloklarından başlık önerileri çıkarır.
// Döner: [{ baslikDe, baslikEn, kapaklar:[{de,en}], kaynak:"proje"|"ozgun" }]
export function baslikOnerileriAyristir(metin) {
  const ham = String(metin || "");
  const oneriler = [];
  for (let i = 1; i <= BASLIK_HEDEF; i++) {
    const m = ham.match(new RegExp(`###\\s*ONERI_${i}\\s*###([\\s\\S]*?)(?=###\\s*ONERI_${i + 1}\\s*###|###\\s*BITIS\\s*###|$)`, "i"));
    if (!m) continue;
    const blok = m[1];
    // ETİKET TAKMA ADLARI. "_DE" bir DİL değil ALAN ADI: "kanalın dilindeki başlık" demek.
    // Kanal Almanca dışına çıkınca etiket yanıltıcı oluyordu, o yüzden promptlar artık
    // "_KANAL" kullanıyor. Eskisi de kabul ediliyor: operatörün Prompt Merkezi'nde
    // kaydettiği kendi şablonları hâlâ "_DE" yazıyor olabilir ve onları sessizce
    // ayrıştıramamak, başlık önerilerinin boş gelmesi demek.
    const al = (et) => {
      for (const aday of [et, et.replace(/_KANAL$/, "_DE")]) {
        const x = blok.match(new RegExp("^\\s*" + aday + "\\s*:\\s*(.+)$", "im"));
        if (x) return baslikTemizle(x[1]);
      }
      return "";
    };
    const baslikDe = al("BASLIK_KANAL");
    if (!baslikDe) continue;
    const kapaklar = [
      { de: al("KAPAK1_KANAL"), en: al("KAPAK1_EN") },
      { de: al("KAPAK2_KANAL"), en: al("KAPAK2_EN") }
    ].filter((k) => k.de);
    oneriler.push({
      baslikDe,
      baslikEn: al("BASLIK_EN"),
      kapaklar,
      // Kapak görselinin yazı dışındaki tek odak sahnesi (İngilizce). Kapak görsel şablonuna girer.
      kapakSahne: al("KAPAK_SAHNE_EN"),
      // 2026-11-27 kapak kalıpları (lib/kapak-kalip.js): model kalıbı ve ışığı seçer, kelime
      // kalıbında (K5/K6) orijinal dil kelimesini nikudlu verir. Eski cevaplarda bu satırlar yok → "".
      kapakKalip: al("KAPAK_KALIP"),
      kapakIsik: al("KAPAK_ISIK_EN"),
      kapakKelime: al("KAPAK_KELIME").replace(/^(?:YOK|NONE|-)$/i, ""),
      kapakOkunus: al("KAPAK_OKUNUS").replace(/^(?:YOK|NONE|-)$/i, ""),
      kapakAnlam: al("KAPAK_ANLAM").replace(/^(?:YOK|NONE|-)$/i, ""),
      kapakKanit: al("KAPAK_KANIT"),
      kaynak: /OZGUN|ÖZGÜN|OZGÜN/i.test(al("KAYNAK")) ? "ozgun" : "proje"
    });
  }
  // Biçim tutmadıysa (model blokları atladı) en azından başlık satırlarını kurtar: seçim
  // ekranı boş kalmasın — operatörün ilerlemek için 3 başlığa ihtiyacı var.
  // Kapak yazıları bu yolda gelmez, operatör elle yazabilir.
  //
  // DİKKAT: alan etiketi taşıyan satırlar başlık DEĞİLDİR. Eskiden bu ayrım yoktu ve
  // "KAPAK1_DE: Sadece bir" gibi satırlar seçim ekranına başlık olarak düşüyordu.
  // BASLIK_DE değeri gerçek bir aday; diğer etiketler (KAYNAK, BASLIK_EN, KAPAK*) atılır.
  if (oneriler.length < 3) {
    const ALAN_SATIRI = /^\s*(KAYNAK|BASLIK_(?:DE|KANAL)|BASLIK_EN|KAPAK\d+_(?:DE|KANAL)|KAPAK\d+_EN|KAPAK_SAHNE_EN|KAPAK_(?:KALIP|ISIK_EN|KELIME|OKUNUS|ANLAM|KANIT))\s*:\s*(.*)$/i;
    const adaylar = [];
    for (const satir of ham.split("\n")) {
      if (/^\s*###/.test(satir)) continue;
      const m = satir.match(ALAN_SATIRI);
      if (m) {
        if (/^BASLIK_(?:DE|KANAL)$/i.test(m[1])) adaylar.push(baslikTemizle(m[2]));
        continue;
      }
      adaylar.push(baslikTemizle(satir.replace(/^\d+[.)]\s*/, "")));
    }
    for (const s of adaylar) {
      if (oneriler.length >= BASLIK_HEDEF) break;
      if (s.length <= 15 || s.length >= 140) continue;
      if (!oneriler.some((o) => o.baslikDe === s)) {
        oneriler.push({ baslikDe: s, baslikEn: "", kapaklar: [], kaynak: "proje" });
      }
    }
  }
  return oneriler.slice(0, BASLIK_HEDEF);
}

export const SCENE_MIN_KLIP = 4.5;
// Klip üst sınırı ideal sürenin katı olarak. Onarımda biraz daha dar bir kat kullanılır:
// server son klibi SES süresine göre ölçer, extension ise altyazının bittiği ana göre.
// Aradaki sondaki sessizlik farkı server'ı reddettirmesin diye pay bırakılır.
export const SCENE_MAX_KAT = 2.5;
const ONARIM_MAX_KAT = 2.3;

// Scene Planner extension-side doğrulama: yapısal + duration kontrolü.
// Server authoritative validator olarak kalır; bu retry fırsatını kullanmak için erken filtre.
// sesSn extension'da bilinmediğinden son sahne için lastCue.end kullanılır (±birkaç yüz ms kabul edilebilir).
// Döner: { gecerli: bool, hata: string|null, tur: "yapisal"|"sure"|null }
//   tur === "sure" → plan onarılabilir (bkz. scenePlanDuzelt); "yapisal" → plan güvenilmez.
// minKlip: sahne başına alt sınır (sn). Varsayılan uzun-form değeri; Shorts işi daha kısa verir.
export function scenePlanDogrula(arr, cueler, gorselSayisi, minKlip = SCENE_MIN_KLIP) {
  if (!Array.isArray(cueler) || cueler.length === 0 || !Number.isInteger(gorselSayisi) || gorselSayisi < 1) {
    return { gecerli: false, hata: "invalid cues/image count", tur: "yapisal" };
  }
  const cueSayisi = cueler.length;
  if (!Array.isArray(arr) || arr.length !== gorselSayisi) {
    return { gecerli: false, hata: `array length ${Array.isArray(arr) ? arr.length : "null"} !== ${gorselSayisi}`, tur: "yapisal" };
  }

  // PASS 1 — yapısal kontrol: pair shape, integer, bounds, coverage, contiguity.
  // Duration için sonraki pair'e erişmeden önce tüm pair'lerin geçerli olduğu garantilenir.
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    if (!Array.isArray(p) || p.length !== 2) {
      return { gecerli: false, hata: `image ${i}: not a 2-element [cueStart,cueEnd] pair`, tur: "yapisal" };
    }
    const cs = p[0], ce = p[1];
    if (!Number.isInteger(cs) || !Number.isInteger(ce)) {
      return { gecerli: false, hata: `image ${i}: cueStart/cueEnd must be integers (got ${cs},${ce})`, tur: "yapisal" };
    }
    if (cs < 0 || ce > cueSayisi || cs >= ce) {
      return { gecerli: false, hata: `image ${i}: [${cs},${ce}] out of bounds or empty (valid cueStart: 0-${cueSayisi - 1}, cueEnd: 1-${cueSayisi})`, tur: "yapisal" };
    }
    if (i === 0 && cs !== 0) {
      return { gecerli: false, hata: `image 0 must start at cue 0 (got ${cs})`, tur: "yapisal" };
    }
    if (i === arr.length - 1 && ce !== cueSayisi) {
      return { gecerli: false, hata: `last image must have cueEnd=${cueSayisi} (got ${ce})`, tur: "yapisal" };
    }
    if (i > 0 && cs !== arr[i - 1][1]) {
      return { gecerli: false, hata: `gap/overlap between image ${i - 1} (cueEnd ${arr[i - 1][1]}) and image ${i} (cueStart ${cs})`, tur: "yapisal" };
    }
  }

  // PASS 2 — duration kontrolü: çok kısa klip titreme, çok uzun klip durağan görüntü yaratır.
  const idealSure = cueler[cueSayisi - 1].end / gorselSayisi;
  const MAX_KLIP = idealSure * SCENE_MAX_KAT;
  for (let i = 0; i < arr.length; i++) {
    const baslangic = i === 0 ? 0 : cueler[arr[i][0]].start;
    const bitis = i === arr.length - 1 ? cueler[cueSayisi - 1].end : cueler[arr[i + 1][0]].start;
    const sure = bitis - baslangic;
    if (sure < minKlip) {
      return { gecerli: false, hata: `image ${i}: duration ${sure.toFixed(1)}s < MIN ${minKlip}s`, tur: "sure" };
    }
    if (sure > MAX_KLIP) {
      return { gecerli: false, hata: `image ${i}: duration ${sure.toFixed(1)}s > MAX ${MAX_KLIP.toFixed(1)}s`, tur: "sure" };
    }
  }
  return { gecerli: true, hata: null, tur: null };
}

// Süre ihlallerini onarır: sahne SINIRLARINI en yakın uygun cue'ya kaydırır.
//
// Neden gerekli: 82 sahnelik bir planda tek bir sahnenin 0.3 saniye uzun olması, geri kalan
// 81 doğru eşleşmeyi de çöpe atıyordu. Claude'un içerik eşleştirmesi değerli; bozuk olan
// yalnızca zamanlama aritmetiği. Bu yüzden plan reddedilmek yerine düzeltilir.
//
// Yöntem V2a'daki sınır seçimiyle aynı: her sınır için, kalan kliplere yer bırakan uygun
// [minT, maxT] zaman aralığı hesaplanır ve o aralığa düşen cue'lardan Claude'un önerdiğine
// EN YAKIN olanı seçilir. Böylece hem süre garantisi sağlanır hem de niyet korunur.
//
// Döner: onarılmış [cueStart, cueEnd] dizisi | null (matematiksel olarak imkânsızsa).
export function scenePlanOnar(arr, cueler, gorselSayisi, minKlip = SCENE_MIN_KLIP) {
  const N = gorselSayisi;
  const C = cueler.length;
  if (!Array.isArray(arr) || arr.length !== N || C < N) return null;
  const toplam = cueler[C - 1].end;
  const MAX = (toplam / N) * ONARIM_MAX_KAT;
  // N klibin hepsi MIN kadar sürerse toplama sığmalı; MAX ile de toplam doldurulabilmeli.
  if (toplam < N * minKlip || toplam > N * MAX) return null;

  const zaman = (idx) => idx === 0 ? 0 : (idx === C ? toplam : cueler[idx].start);
  const hedef = Array.from({ length: N + 1 }, (_, k) => {
    if (k === 0) return 0;
    if (k === N) return C;
    const p = arr[k];
    return Array.isArray(p) && Number.isInteger(p[0]) ? Math.max(1, Math.min(C - 1, p[0])) : Math.round((k * C) / N);
  });

  // Bütün sınırları birlikte seç. Eski greedy onarım yerelde en yakın cue'yu seçiyordu;
  // 200+ sahneli işlerde erken bir sınır iyi görünürken kalan sahneleri süre aralığına
  // sığmaz hâle getirebiliyordu. DP, her sınırı çapa/LLM hedef cue'suna yakın tutarken
  // min/max süre kurallarını global olarak sağlar.
  const INF = 1e15;
  let onceki = new Map([[0, { maliyet: 0, prev: -1 }]]);
  const katmanlar = [onceki];
  for (let k = 1; k < N; k++) {
    const simdiki = new Map();
    const enAz = k;
    const enCok = C - (N - k);
    for (const [p, kayit] of onceki.entries()) {
      for (let j = Math.max(enAz, p + 1); j <= enCok; j++) {
        const sure = zaman(j) - zaman(p);
        if (sure < minKlip || sure > MAX) continue;
        const uzaklik = Math.abs(j - hedef[k]);
        const zamanUzakligi = Math.abs(zaman(j) - zaman(hedef[k])) / Math.max(1, toplam);
        const maliyet = kayit.maliyet + uzaklik + zamanUzakligi;
        const eski = simdiki.get(j);
        if (!eski || maliyet < eski.maliyet) simdiki.set(j, { maliyet, prev: p });
      }
    }
    if (!simdiki.size) return null;
    onceki = simdiki;
    katmanlar[k] = simdiki;
  }

  let sonPrev = -1, enIyi = INF;
  for (const [p, kayit] of onceki.entries()) {
    const sure = toplam - zaman(p);
    if (sure < minKlip || sure > MAX) continue;
    const maliyet = kayit.maliyet + Math.abs(C - hedef[N]);
    if (maliyet < enIyi) { enIyi = maliyet; sonPrev = p; }
  }
  if (sonPrev < 0) return null;

  const sinirlar = new Array(N + 1);
  sinirlar[0] = 0;
  sinirlar[N] = C;
  let cur = sonPrev;
  for (let k = N - 1; k >= 1; k--) {
    sinirlar[k] = cur;
    cur = katmanlar[k].get(cur).prev;
  }
  return Array.from({ length: N }, (_, i) => [sinirlar[i], sinirlar[i + 1]]);
}

// Doğrula → gerekiyorsa onar → yeniden doğrula. Scene planner'ın tek giriş noktası.
// Döner: { plan: [[cs,ce],...]|null, onarildi: bool, hata: string|null }
// --- Çapa tabanlı sahne planı ---------------------------------------------
//
// Görsel promptu her kare için senaryodan birebir kısa bir alıntı ("çapa") veriyor. Çapa
// SRT'de aranıp cue indeksine çevrilince, "hangi görsel hangi cümlede" sorusu TAHMİN
// olmaktan çıkıp ARAMA'ya dönüşüyor: LLM'e sormaya gerek kalmıyor ve hata saniye altına iniyor.
//
// Ölçülen sorun buydu: sahne planı görselleri yeniden sıralayamıyor, yalnızca sınır
// kaydırabiliyor. Prompt sırası bozuksa (ölçüldü: Walter portresi kendisinden önceki
// bölüme yazılmıştı) aşağıda düzeltilemiyordu. Çapa bunu hem düzeltilebilir hem GÖRÜNÜR
// kılıyor — bkz. capaSiralamaKontrol.

const capaNormal = (s) => String(s || "").toLocaleLowerCase("tr")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Cue metinlerini tek bir normalize dizgeye ekler ve her karakter konumunun hangi cue'ya
// ait olduğunu tutar. Çapa cue SINIRINI aşabilir ("...hatırlıyorum" bir cue'da bitip
// diğerinde başlayabilir), tek tek cue içinde aramak bu yüzden yetmiyor.
function cueDizgesi(cueler) {
  let metin = "";
  const sahip = [];
  for (let i = 0; i < cueler.length; i++) {
    const n = capaNormal(cueler[i].metin);
    if (!n) continue;
    if (metin) { metin += " "; sahip.push(i); }
    for (let k = 0; k < n.length; k++) sahip.push(i);
    metin += n;
  }
  return { metin, sahip };
}

// Çapayı dizgede arar. Tam alıntı tutmazsa SONDAN kelime atarak kısaltıp yeniden dener
// (model alıntıyı uzatmış ya da hafifçe değiştirmiş olabilir); 3 kelimenin altına inmez,
// çünkü kısa parçalar metinde birden çok yerde geçer.
//
// baslangic: aramanın başlayacağı karakter konumu. Yerleştirmede İLERİ-ARAMA şart:
// 24 dakikalık metinde "ikinci bulgu" ya da "bir hastam vardı" gibi kalıplar defalarca
// geçiyor ve indexOf ilk eşleşmeyi döndürüyor — kısaltılmış bir çapa, kareyi metnin çok
// gerisine bağlayabilir. Bir önceki çapanın ötesinden aramak bunu yapısal olarak engeller.
function capaAra(capa, dizge, baslangic = 0) {
  const tam = capaNormal(capa);
  if (!tam || !dizge.metin) return { cue: -1, konum: -1 };
  const kelimeler = tam.split(" ");
  // PENCERE KAYDIRILABİLİR: çapanın yalnızca SONU değil BAŞI da atılabilir.
  //
  // Çapa senaryodan birebir alıntı, altyazı ise TTS'in ürettiği VTT — ikisi aynı cümleyi
  // farklı yazabiliyor. En sık ayrışma sayılar: senaryoda "4:15", konuşmada "four fifteen";
  // "6 reasons" → "six reasons". Ölçüldü: 154 çapanın yalnızca 34'ü tutuyordu ve
  // tutmayanların hepsinde bozan kelime çapanın BAŞINDAYDI. Sondan kısaltan eski döngü o
  // kelimeyi hiçbir zaman atamıyor, dolayısıyla çapa yolu çöküp LLM devralıyordu — kodun
  // kendi ölçümüyle ±10-20 saniyelik sapma demek.
  //
  // Uzun pencere önce denenir (uzun eşleşme daha benzersizdir); 3 kelimenin altına
  // inilmez ve arama `baslangic`ten ileri yapılır, ikisi de yanlış yere bağlamayı önler.
  for (let uzunluk = kelimeler.length; uzunluk >= 3; uzunluk--) {
    for (let bas = 0; bas + uzunluk <= kelimeler.length; bas++) {
      const parca = kelimeler.slice(bas, bas + uzunluk).join(" ");
      const p = dizge.metin.indexOf(parca, baslangic);
      if (p >= 0) return { cue: dizge.sahip[p], konum: p };
    }
  }
  return { cue: -1, konum: -1 };
}

// Tek çapa → cue indeksi (kısıtsız arama). Sıra DENETİMİ bunu kullanır: kısıtsız aramadır ki
// geriye giden bir çapa gerçekten geriye gitmiş görünsün, ileri-arama onu gizlemesin.
export function capayiCueyeEsle(capa, cueler) {
  if (!Array.isArray(cueler) || !cueler.length) return -1;
  return capaAra(capa, cueDizgesi(cueler), 0).cue;
}

// Çapa sırası senaryo sırasıyla uyuşuyor mu? Uyuşmuyorsa görsel promptları YANLIŞ SIRADA
// yazılmış demektir; bunu sessizce düzeltmek yerine çağırana bildiriyoruz (onay ekranında
// uyarı çıkabilsin — 30 promptu gözle taramak operatörün işi olmamalı).
//
// TEKRAR EDEN CÜMLE geriye atıf DEĞİLDİR. Senaryo bir cümleyi bilerek yineleyebilir (ölçüldü:
// "y ella ató el cordón de grana" ayet alıntısında ve hemen ardından vurgu olarak). Kısıtsız
// arama ilk geçişi bulup kareyi "geriye gitmiş" sayıyordu; oysa yerleştirme (ileri-arama) onu
// doğru yere, ikinci geçişe koymuştu. Alıntının TAM HALİ önceki karenin ilerisinde de geçiyorsa
// sıra bozuk sayılmaz. Tam hal şartı bilerek: kısaltılmış 3 kelimelik parça ("de la ventana")
// ileride kolayca tesadüfen bulunur ve gerçek bir geriye atfı gizlerdi.
export function capaSiralamaKontrol(capalar, cueler) {
  const indeksler = (capalar || []).map((c) => capayiCueyeEsle(c, cueler));
  const dizge = cueDizgesi(Array.isArray(cueler) ? cueler : []);
  const bozuk = [];
  let enson = -1;
  let ensonKonum = 0;
  for (let i = 0; i < indeksler.length; i++) {
    if (indeksler[i] < 0) continue;
    if (indeksler[i] >= enson) {
      enson = indeksler[i];
      const tam = capaNormal(capalar[i]);
      const p = tam ? dizge.metin.indexOf(tam, ensonKonum) : -1;
      if (p >= 0) ensonKonum = p;
      continue;
    }
    const tam = capaNormal(capalar[i]);
    const ileride = tam ? dizge.metin.indexOf(tam, ensonKonum) : -1;
    if (ileride >= 0) {
      enson = dizge.sahip[ileride];
      ensonKonum = ileride;
      continue;
    }
    bozuk.push(i);
  }
  return { indeksler, bozuk, cozulen: indeksler.filter((x) => x >= 0).length };
}

// Çapalardan doğrudan plan kurar. Çapası çözülemeyen görsel, komşularının arasına eşit
// aralıkla serpiştirilir. Dönen plan yine scenePlanDogrula'dan geçirilir; geçmezse null
// döner ve çağıran LLM yoluna düşer.
// Sahne başlangıçlarını (cue indeksleri) süre kısıtlarına uyacak şekilde, hedef başlangıç
// zamanlarından toplam mutlak sapmayı en küçükleyerek seçer. Klip 0 zaman 0'dan başlar; son
// klip son cue'nun bitişinde biter. Üst sınır onarım katıyla (helper'dan dar) hesaplanır.
// Uygun çözüm yoksa null.
export function capaSureyeSigdir(hedefBas, cueler, N, minKlip = SCENE_MIN_KLIP) {
  const C = Array.isArray(cueler) ? cueler.length : 0;
  if (!Array.isArray(hedefBas) || hedefBas.length !== N || C < N || N < 1) return null;
  const S = cueler.map((c) => c.start);
  const T = cueler[C - 1].end;
  const MAX = (T / N) * ONARIM_MAX_KAT;
  const zaman = (k, i) => (k === 0 ? 0 : S[i]);
  const hedef = hedefBas.map((b, k) => (k === 0 ? 0 : S[Math.min(Math.max(b, 0), C - 1)]));
  let onceki = new Float64Array(C).fill(Infinity);
  onceki[0] = 0;
  const ebeveyn = [new Int32Array(C).fill(-1)];
  for (let k = 1; k < N; k++) {
    const simdiki = new Float64Array(C).fill(Infinity);
    const eb = new Int32Array(C).fill(-1);
    for (let i = k; i <= C - (N - k); i++) {
      let enIyi = Infinity, enIyiJ = -1;
      for (let j = i - 1; j >= k - 1; j--) {
        const sure = S[i] - zaman(k - 1, j);
        if (sure > MAX) break;
        if (sure < minKlip || onceki[j] === Infinity) continue;
        if (onceki[j] < enIyi) { enIyi = onceki[j]; enIyiJ = j; }
      }
      if (enIyiJ >= 0) { simdiki[i] = enIyi + Math.abs(S[i] - hedef[k]); eb[i] = enIyiJ; }
    }
    ebeveyn.push(eb);
    onceki = simdiki;
  }
  let son = -1, sonMaliyet = Infinity;
  for (let i = N - 1; i < C; i++) {
    const sure = T - zaman(N - 1, i);
    if (sure < minKlip || sure > MAX || onceki[i] === Infinity) continue;
    if (onceki[i] < sonMaliyet) { sonMaliyet = onceki[i]; son = i; }
  }
  if (son < 0) return null;
  const bas = new Array(N);
  bas[N - 1] = son;
  for (let k = N - 1; k >= 1; k--) bas[k - 1] = ebeveyn[k][bas[k]];
  if (bas[0] !== 0) return null;
  return bas.map((b, k) => [b, k === N - 1 ? C : bas[k + 1]]);
}

// Çapa yolu tutmadığında NEDENİNİ söyler. Montaj kaydı eskiden "çapa yok ya da çözülemedi"
// diyordu: iki farklı arızayı (çapa hiç kaydedilmemiş / çapa var ama metinde bulunmuyor —
// ör. görseller üretildikten sonra senaryo değişti) ayırt etmek imkânsızdı.
export function capaTeshis(capalar, cueler, gorselSayisi) {
  const liste = Array.isArray(capalar) ? capalar : [];
  if (!liste.length) return "çapa kaydı yok (görsel promptlarında ‖ alıntısı hiç saklanmamış)";
  if (liste.length !== gorselSayisi) return `çapa sayısı (${liste.length}) görsel sayısıyla (${gorselSayisi}) uyuşmuyor`;
  const dolu = liste.filter((c) => String(c || "").trim()).length;
  if (dolu < Math.ceil(gorselSayisi * 0.7)) return `çapaların çoğu boş (${dolu}/${gorselSayisi} dolu)`;
  const dizge = cueDizgesi(Array.isArray(cueler) ? cueler : []);
  let imlec = 0, cozulen = 0;
  for (const c of liste) {
    const r = capaAra(c, dizge, imlec);
    if (r.cue >= 0) { imlec = r.konum + 1; cozulen++; }
  }
  if (cozulen < Math.ceil(gorselSayisi * 0.7)) return `çapalar seslendirmede bulunamadı (${cozulen}/${gorselSayisi}) — görseller başka bir metin sürümünden üretilmiş olabilir`;
  return `çapalar bulundu (${cozulen}/${gorselSayisi}) ama süre kısıtları planı kurdurmadı${capaPlaniKur.sonHata ? " — " + capaPlaniKur.sonHata : ""}`;
}

// --- Kesin (kelime düzeyi) çapa planı: scenePlanVersion 2 ---------------------------------
//
// v1 planı yalnızca cue İNDEKSİ taşıyor: çapa satırın ortasında başlasa da kare o satırın
// BAŞINDA giriyor ve 4,5 sn alt sınır kısa sahneleri sonrakilerin üstüne itiyordu; kayma
// birikiyordu (Lot: draft'ta 37 kare elle çapaya çekildi). v2 her karenin başlangıcını SANİYE
// olarak taşır: çapanın satır içindeki konumundan (karakter oranıyla) hesaplanır. Alt sınır
// burada titreme koruması değil yalnızca sınır bütünlüğü için: KESIN_MIN_KLIP.
export const KESIN_MIN_KLIP = 1.0;

// Her cue'nun dizgedeki [ilk, son] karakter konumu.
function cueAraliklari(dizge, cueSayisi) {
  const bas = new Array(cueSayisi).fill(-1), son = new Array(cueSayisi).fill(-1);
  // Satırlar arasındaki ayraç boşluğu SONRAKİ satıra yazılı; başlangıç olarak sayılmaz.
  dizge.sahip.forEach((c, k) => { if (bas[c] < 0 && dizge.metin[k] !== " ") bas[c] = k; son[c] = k; });
  return { bas, son };
}

// Çapaların söylendiği HAM saniyeler (çözülemeyen null). İki kaynak:
//   - kelimeZamanlari ({text,start,end} listesi; GenAIPro mikro-SRT'den): kelime düzeyi, KESİN.
//   - yoksa cue'lar: çapanın satır içindeki karakter oranıyla doğrusal tahmin (±0,5 sn).
// Arama sıralı (capaAra ileri-arama): aynı cümle iki kez geçse de doğru geçiş seçilir.
// Yardımcıdaki draft denetimi (ffmpeg-helper/capcut/zamanlama.js) de BUNU kullanır — iki ayrı
// eşleştirici olunca biri çapayı bulup öteki bulamıyordu.
export function capaSoylenmeZamanlari(capalar, cueler, kelimeZamanlari = null) {
  const liste = Array.isArray(capalar) ? capalar : [];
  const kelimeli = kelimeZamanlariDogrula(kelimeZamanlari);
  const cues = Array.isArray(cueler) ? cueler : [];
  // Kelime listesi cue listesi gibi dizgeye çevrilir: her "cue" tek kelime, sahip = kelime indeksi.
  const dizge = kelimeli ? cueDizgesi(kelimeZamanlari.map((k) => ({ metin: k.text }))) : cueDizgesi(cues);
  const aralik = kelimeli ? null : cueAraliklari(dizge, cues.length);
  const zamanlar = new Array(liste.length).fill(null);
  let imlec = 0;
  for (let i = 0; i < liste.length; i++) {
    const r = capaAra(liste[i], dizge, imlec);
    if (r.cue < 0) continue;
    imlec = r.konum + 1;
    if (kelimeli) { zamanlar[i] = kelimeZamanlari[r.cue].start; continue; }
    const c = cues[r.cue];
    const uz = Math.max(1, aralik.son[r.cue] - aralik.bas[r.cue] + 1);
    const oran = Math.min(1, Math.max(0, (r.konum - aralik.bas[r.cue]) / uz));
    zamanlar[i] = c.start + (c.end - c.start) * oran;
  }
  return { zamanlar, kaynak: kelimeli ? "kelime" : "cue" };
}

// Çapaların söylendiği saniyeler → kare başlangıçları. Çözülemeyen çapa komşularının arasına
// eşit serpiştirilir; her kare en az minSure kalır (ileri + geri geçiş). Çoğunluk çözülmezse
// ya da kareler süreye sığmazsa null (çağıran v1 yoluna düşer).
export function capaKesinBaslangiclari(capalar, cueler, gorselSayisi, minSure = KESIN_MIN_KLIP, kelimeZamanlari = null) {
  const N = gorselSayisi;
  if (!Array.isArray(cueler) || !cueler.length || !Array.isArray(capalar) || capalar.length !== N || N < 1) return null;
  const sonKelime = kelimeZamanlariDogrula(kelimeZamanlari) ? kelimeZamanlari[kelimeZamanlari.length - 1].end : 0;
  const T = Math.max(cueler[cueler.length - 1].end, sonKelime);
  const { zamanlar, kaynak } = capaSoylenmeZamanlari(capalar, cueler, kelimeZamanlari);
  const zaman = zamanlar.slice();
  const cozulen = zaman.filter((t) => t != null).length;
  if (cozulen < Math.ceil(N * 0.7)) return null;
  zaman[0] = 0;
  // Çözülemeyenler: sol ve sağdaki bilinen zamanların arasına eşit aralıkla.
  for (let i = 1; i < N; i++) {
    if (zaman[i] != null) continue;
    let j = i;
    while (j < N && zaman[j] == null) j++;
    const sol = zaman[i - 1], sag = j < N ? zaman[j] : T;
    for (let k = i; k < j; k++) zaman[k] = sol + ((sag - sol) * (k - i + 1)) / (j - i + 1);
    i = j - 1;
  }
  for (let k = 1; k < N; k++) zaman[k] = Math.max(zaman[k], zaman[k - 1] + minSure);
  let ust = T;
  for (let k = N - 1; k >= 1; k--) { zaman[k] = Math.min(zaman[k], ust - minSure); ust = zaman[k]; }
  for (let k = 1; k < N; k++) if (!(zaman[k] >= zaman[k - 1] + minSure - 1e-6)) return null;
  if (T - zaman[N - 1] < minSure - 1e-6) return null;
  return { baslangiclar: zaman.map((t) => Math.round(t * 1000) / 1000), cozulen, kaynak };
}

export function capaPlaniKur(capalar, cueler, gorselSayisi, minKlip = SCENE_MIN_KLIP) {
  capaPlaniKur.sonHata = null;
  const N = gorselSayisi;
  if (!Array.isArray(cueler) || cueler.length < N || !Number.isInteger(N) || N < 1) return null;
  if (!Array.isArray(capalar) || capalar.length !== N) return null;

  // YERLEŞTİRME İLERİ-ARAMA ile: her çapa bir öncekinin bulunduğu konumdan SONRA aranır.
  // Sıra denetimi (capaSiralamaKontrol) kısıtsız arar, o ayrı iş — burada amaç doğru yeri
  // bulmak, orada hatayı görünür kılmak.
  const dizge = cueDizgesi(cueler);
  const ham = new Array(N).fill(-1);
  let imlec = 0;
  let cozulen = 0;
  for (let i = 0; i < N; i++) {
    const r = capaAra(capalar[i], dizge, imlec);
    if (r.cue >= 0) { ham[i] = r.cue; imlec = r.konum + 1; cozulen++; }
  }
  // Çoğunluk çözülmediyse çapa yoluna güvenme: yarısı tahminle dolan bir plan, LLM'in
  // bütünü görerek kurduğu plandan daha kötü.
  if (cozulen < Math.ceil(N * 0.7)) return null;

  // ÇÖZÜLEMEYENLERİ EŞİT SERPİŞTİR. Eskiden bir öncekinin hemen yanına (prev+1)
  // sıkıştırılıyorlardı; 45 karelik uzun-formda birkaç çözümsüz çapa arka arkaya minik
  // klipler doğurup TÜM planı süre kapısından reddettirirdi.
  const bas = new Array(N).fill(-1);
  bas[0] = 0;
  if (ham[N - 1] >= 0) bas[N - 1] = ham[N - 1];
  for (let i = 1; i < N - 1; i++) if (ham[i] >= 0) bas[i] = ham[i];
  let i = 0;
  while (i < N) {
    if (bas[i] >= 0) { i++; continue; }
    let j = i;
    while (j < N && bas[j] < 0) j++;             // [i, j) çözülemeyen blok
    const sol = bas[i - 1];                       // i >= 1 garanti (bas[0] = 0)
    const sag = j < N && bas[j] >= 0 ? bas[j] : cueler.length;
    const adim = (sag - sol) / (j - i + 1);
    for (let k = i; k < j; k++) bas[k] = Math.round(sol + adim * (k - i + 1));
    i = j;
  }

  // Monoton artan ve her görsele en az bir cue kalacak şekilde sıkıştır.
  for (let k = 1; k < N; k++) if (bas[k] <= bas[k - 1]) bas[k] = bas[k - 1] + 1;
  for (let k = N - 1; k >= 1; k--) {
    bas[k] = Math.min(bas[k], cueler.length - (N - k));
    if (bas[k] <= bas[k - 1]) bas[k] = bas[k - 1] + 1;
  }
  for (let k = 1; k < N; k++) if (bas[k] <= bas[k - 1]) return null;
  if (bas[N - 1] >= cueler.length) return null;

  // ÇAPALAR OLDUĞU GİBİ GEÇERLİYSE dokunma.
  const hamPlan = bas.map((sBas, k) => [sBas, k === N - 1 ? cueler.length : bas[k + 1]]);
  if (scenePlanDogrula(hamPlan, cueler, N, minKlip).gecerli) return { plan: hamPlan, onarildi: false, cozulen };

  // EN AZ KAYMAYLA SÜREYE SIĞDIR. Ölçülen vaka: 97 çapanın 97'si bulundu ama birkaç sahne
  // MIN/MAX süreyi tutmadığı için plan bütünüyle LLM tahminine bırakıldı. Burada süre
  // kısıtları KATI, çapaya uzaklık ise en küçüklenen maliyet: tutan her sahne yerinde kalır,
  // yalnızca ihlal zinciri gereken kadar kayar. Uygun çözüm varsa bulunur (dinamik programlama).
  const dp = capaSureyeSigdir(bas, cueler, N, minKlip);
  if (dp && scenePlanDogrula(dp, cueler, N, minKlip).gecerli) return { plan: dp, onarildi: true, cozulen };

  // YEREL ARALIK ONARIMI — birkaç sıkışık çift yüzünden TÜM çapa planı çöpe gitmesin.
  //
  // Ölçülen vaka: 77 çapanın 76'sı çözüldü, sıra kusursuzdu, ve yalnızca ÜÇ komşu çift
  // 4.5s'nin altındaydı (2.8s / 3.2s / 2.7s). Buna rağmen plan reddedilip LLM devraldı —
  // yani 74 doğru yerleşim, 3 sorun için feda edildi. LLM yolunun ölçülen sapması
  // ±10-20 saniye; takas açıkça zararlı.
  //
  // scenePlanOnar bunu kurtarmıyor çünkü sınırların TAMAMINI baştan türetiyor: doğru
  // yerleşimleri de yeniden hesaplıyor ve tek bir kısıt tutmayınca null dönüyor. Burada
  // yapılan çok daha küçük: yalnızca ihlal eden sınır, MIN'i sağlayan İLK cue'ya itilir.
  // Diğer bütün çapalar bulundukları yerde kalır.
  const sonBas = bas[N - 1];
  for (let k = 1; k < N; k++) {
    const gerekli = cueler[bas[k - 1]].start + minKlip;
    if (cueler[bas[k]].start >= gerekli) continue;
    let j = bas[k];
    while (j + 1 < cueler.length && cueler[j].start < gerekli) j++;
    // Sonraki çapaların yerini bozacak kadar iteceksek vazgeç: bozuk plandan
    // "kısmen kaydırılmış" plan üretmek, sessizce yanlış yere bağlamak olurdu.
    if (j >= cueler.length - (N - 1 - k) || (k < N - 1 && j >= bas[k + 1])) break;
    bas[k] = j;
  }
  // Son sahne de MIN'i tutmalı; tutmuyorsa yerel onarım yetmiyor demektir.
  if (bas[N - 1] !== sonBas && bas[N - 1] >= cueler.length) { capaPlaniKur.sonHata = "son sahne alt süreyi tutmuyor"; return null; }
  for (let k = 1; k < N; k++) if (bas[k] <= bas[k - 1]) { capaPlaniKur.sonHata = `sahne ${k} bir öncekiyle çakışıyor`; return null; }

  const plan = bas.map((sBas, k) => [sBas, k === N - 1 ? cueler.length : bas[k + 1]]);
  const d = scenePlanDuzelt(plan, cueler, N, minKlip);
  if (!d.plan) capaPlaniKur.sonHata = d.hata;
  return d.plan ? { plan: d.plan, onarildi: d.onarildi, cozulen } : null;
}

// Uzunluk uyuşmazlığını onarır: model N yerine fazla/eksik pair döndürdüğünde (ör. bir
// görseli yanlışlıkla ikiye bölmüş ya da iki görseli birleştirmiş) tüm planı çöpe atıp
// V2a'ya düşmek yerine pair'leri birleştirip/bölerek sayıyı N'e getirir.
//
// Gerçek vakada ölçüldü: 85 görsel için model 87 pair döndürdü, 2 düzeltme turu da aynı
// hatayı tekrarladı — plan komple reddedildi, oysa 85 eşleştirmenin büyük kısmı muhtemelen
// doğruydu. FAZLA'da en kısa süreli komşu çift birleştirilir (en az bilgi kaybı budur),
// EKSİK'te en uzun çift ortadan ikiye bölünür. Sonuç yine scenePlanDogrula'dan geçirilir;
// pair'ler zaten bozuksa (gap, sıra, tip) burada yakalanmaz — o zaten sonraki yapısal
// kontrolde reddedilir.
// Döner: [cueStart,cueEnd] dizisi (uzunluk === N) | null (temel pair biçimi bozuksa).
export function scenePlanUzunlukOnar(arr, cueler, gorselSayisi) {
  const N = gorselSayisi;
  if (!Array.isArray(arr) || !arr.length) return null;
  for (const p of arr) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])) return null;
  }
  const calisma = arr.map((p) => [p[0], p[1]]);

  while (calisma.length > N) {
    let enKisaIdx = 0, enKisaSure = Infinity;
    for (let i = 0; i < calisma.length - 1; i++) {
      const sure = calisma[i][1] - calisma[i][0];
      if (sure < enKisaSure) { enKisaSure = sure; enKisaIdx = i; }
    }
    calisma[enKisaIdx] = [calisma[enKisaIdx][0], calisma[enKisaIdx + 1][1]];
    calisma.splice(enKisaIdx + 1, 1);
  }

  while (calisma.length < N) {
    let enUzunIdx = -1, enUzunSure = -1;
    for (let i = 0; i < calisma.length; i++) {
      const sure = calisma[i][1] - calisma[i][0];
      if (sure >= 2 && sure > enUzunSure) { enUzunSure = sure; enUzunIdx = i; }
    }
    if (enUzunIdx < 0) return null; // bölünecek yeterince uzun (≥2 cue) çift yok
    const [a, c] = calisma[enUzunIdx];
    const orta = a + Math.round((c - a) / 2);
    calisma.splice(enUzunIdx, 1, [a, orta], [orta, c]);
  }
  return calisma;
}

export function scenePlanDuzelt(arr, cueler, gorselSayisi, minKlip = SCENE_MIN_KLIP) {
  const ilk = scenePlanDogrula(arr, cueler, gorselSayisi, minKlip);
  if (ilk.gecerli) return { plan: arr, onarildi: false, hata: null };

  if (Array.isArray(arr) && arr.length !== gorselSayisi) {
    const uzunlukOnarilmis = scenePlanUzunlukOnar(arr, cueler, gorselSayisi);
    if (uzunlukOnarilmis) {
      const tekrar = scenePlanDuzelt(uzunlukOnarilmis, cueler, gorselSayisi, minKlip);
      if (tekrar.plan) return { plan: tekrar.plan, onarildi: true, hata: null };
    }
    return { plan: null, onarildi: false, hata: ilk.hata };
  }

  // Yapısal bozukluk (gap, sıra hatası, bozuk tip) onarılmaz: plan zaten güvenilmez,
  // Claude'a düzeltme turu atılır. Yalnızca süre ihlalleri onarılabilir.
  if (ilk.tur !== "sure") return { plan: null, onarildi: false, hata: ilk.hata };
  const onarilmis = scenePlanOnar(arr, cueler, gorselSayisi, minKlip);
  if (!onarilmis) return { plan: null, onarildi: false, hata: ilk.hata + " — onarılamadı" };
  const son = scenePlanDogrula(onarilmis, cueler, gorselSayisi, minKlip);
  if (!son.gecerli) return { plan: null, onarildi: false, hata: `onarım sonrası hâlâ geçersiz: ${son.hata}` };
  return { plan: onarilmis, onarildi: true, hata: null };
}

// SRT cue'larını [{start, end, metin}] olarak ayrıştır.
// Scene Planner pre-check ve prompt oluşturma için kullanılır.
export function srtCuelerAyistir(srt) {
  const cueler = [];
  // CRLF normalize: Windows editöründe kaydedilmiş 05-altyazi.srt tek blok sayılıp 1 cue çıkıyordu.
  const bloklar = String(srt || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  const zamanRe = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})/;
  for (const blok of bloklar) {
    const satirlar = blok.trim().split(/\r?\n/);
    for (let j = 0; j < satirlar.length; j++) {
      const m = satirlar[j].match(zamanRe);
      if (!m) continue;
      const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
      const end   = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      const metin = satirlar.slice(j + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      if (end > start) cueler.push({ start, end, metin });
      break;
    }
  }
  return cueler;
}

// --- Mikro-SRT'de yapışık kelimeler ------------------------------------------------------
// GenAIPro'nun kelime başına cue'larında arada bir iki kelime tek cue'a yapışıyor
// ("Judahhas", "them.And", "elarca"; ölçüldü 2026-10-15, Keçi işi 4521 kelimede 1, ES işinde
// daha fazla). Çapa cümlesi tam o kelimeyle başlarsa eşleşme kaçıyor, altyazıda da
// "them.And" görünüyordu. Senaryo metni elimizde: cue'daki parça senaryoda kelime olarak
// yoksa ama senaryoda ARDIŞIK iki kelimeye bölünebiliyorsa bölünür; süre harf sayısına göre
// paylaştırılır. Senaryoda ardışık geçmeyen bölünmeler yapılmaz: "another" → "a"+"nother"
// gibi uydurma ayrımlar olmasın diye.
const kelimeNormalize = (k) => String(k || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function yapisikKelimeleriAyir(srt, metin) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length || !String(metin || "").trim()) return { srt: String(srt || ""), ayrilan: 0 };
  const sozler = String(metin).split(/\s+/).map(kelimeNormalize).filter(Boolean);
  const sozluk = new Set(sozler);
  const ardisik = new Set();
  for (let i = 0; i + 1 < sozler.length; i++) ardisik.add(sozler[i] + " " + sozler[i + 1]);
  const yeni = [];
  let ayrilan = 0;
  for (const c of cueler) {
    const ham = String(c.metin || "").trim();
    const norm = kelimeNormalize(ham);
    // Tek parçalı, senaryoda geçmeyen, bölünecek kadar uzun cue'lar aday.
    if (!ham || /\s/.test(ham) || norm.length < 3 || sozluk.has(norm)) { yeni.push(c); continue; }
    let bolum = null;
    // Harfler üzerinden tüm bölünme noktaları; ardışık çift şart.
    for (let i = 1; i < norm.length && !bolum; i++) {
      const a = norm.slice(0, i), b = norm.slice(i);
      if (ardisik.has(a + " " + b)) bolum = [a, b];
    }
    if (!bolum) { yeni.push(c); continue; }
    // Ham metinde bölme yeri: ilk parçanın harflerini ham metinde say (noktalama ilk parçada kalır).
    let harf = 0, kes = ham.length;
    for (let i = 0; i < ham.length; i++) {
      if (/[\p{L}\p{N}]/u.test(ham[i])) harf++;
      if (harf === bolum[0].length) {
        kes = i + 1;
        while (kes < ham.length && !/[\p{L}\p{N}]/u.test(ham[kes])) kes++;
        break;
      }
    }
    const sol = ham.slice(0, kes), sag = ham.slice(kes);
    if (!sol || !sag) { yeni.push(c); continue; }
    const orta = c.start + (c.end - c.start) * (bolum[0].length / (bolum[0].length + bolum[1].length));
    yeni.push({ start: c.start, end: Number(orta.toFixed(3)), metin: sol });
    yeni.push({ start: Number(orta.toFixed(3)), end: c.end, metin: sag });
    ayrilan++;
  }
  return { srt: ayrilan ? srtYaz(yeni) : String(srt || ""), ayrilan };
}

// --- Açıklama ↔ senaryo tutarlılığı ----------------------------------------------------
// Açıklama yazarı senaryodaki sayılarla çelişebiliyor (2026-10-15: senaryo "2 words" derken
// açıklama "four words are carried home" yazdı). Açıklamadaki her sayı (rakam ya da sayı
// kelimesi) ve her bölüm:ayet başvurusu senaryoda da geçmeli; geçmeyenler listelenir.
// Bu bir UYARIdır, engel değil: açıklama elle düzeltilebilir, video bekletilmez.
// Liste KANAL DİLİNE göre seçilir: İspanyolca "once" (11) İngilizce açıklamadaki "once" (bir kez)
// ile çakışıyor, Almanca "elf" İngilizce özel ad olabilir. Dil bilinmiyorsa İngilizce.
const SAYI_KELIMELERI_EN = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
};
const SAYI_KELIMELERI_ES = {
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11,
  doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100, mil: 1000,
};
const SAYI_KELIMELERI_DE = {
  eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12,
  zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, hundert: 100, tausend: 1000,
};

function sayiKelimeleri(dil) {
  const d = String(dil || "").toLowerCase();
  if (/^(es|spa|isp|castellano|español)/.test(d)) return SAYI_KELIMELERI_ES;
  if (/^(de|ger|alm|deutsch)/.test(d)) return SAYI_KELIMELERI_DE;
  return SAYI_KELIMELERI_EN;
}

function sayiKumesi(metin, dil) {
  const SAYI_KELIMELERI = sayiKelimeleri(dil);
  const kume = new Set();
  // Bölüm:ayet başvuruları ayrı denetleniyor; rakamları sayı sayılmasın ("1:22" → 1, 22 değil).
  const m = String(metin || "").toLowerCase().replace(/\b\d{1,3}:\d{1,3}(?:-\d{1,3})?\b/g, " ");
  for (const r of m.match(/\d+/g) || []) kume.add(Number(r));
  for (const k of m.match(/[\p{L}]+/gu) || []) if (SAYI_KELIMELERI[k] != null) kume.add(SAYI_KELIMELERI[k]);
  return kume;
}

// Senaryo sayıları seslendirme için yazıyla söyler ("chapter one, verse ten", "twenty-one"):
// ayet aramasından önce rakama çevrilir. Bileşik sayılar tireyle ("twenty-one") ya da yan yana
// ("veinte y uno" değil; İspanyolcada "veintiuno" tek kelime, tabloda yoksa çevrilmez).
const SIRA_SAYILARI_EN = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
function sayilariRakamla(metin, dil) {
  const tablo = { ...sayiKelimeleri(dil), ...(sayiKelimeleri(dil) === SAYI_KELIMELERI_EN ? SIRA_SAYILARI_EN : {}) };
  return String(metin || "").replace(/[\p{L}]+(?:-[\p{L}]+)?/gu, (k) => {
    const parca = k.toLowerCase().split("-");
    if (parca.every((x) => tablo[x] != null)) return String(parca.reduce((t, x) => t + tablo[x], 0));
    return k;
  });
}
// Açıklamadaki çeviri ve telif satırları sayı denetimine girmez ("Reina-Valera 1960", "© … 1988").
const TELIF_SATIRI = /©|copyright|reina[- ]valera|\bRVR\s*\d{0,4}\b|sociedades b[ií]blicas|\bKJV\b|king james|\bNVI\b|\bNIV\b|\bESV\b/i;

export function aciklamaTutarlilik(aciklama, senaryo, dil = "") {
  const a = String(aciklama || "").split(/\r?\n/).filter((l) => !TELIF_SATIRI.test(l)).join("\n");
  const s = String(senaryo || "");
  if (!a.trim() || !s.trim()) return { sayilar: [], ayetler: [] };
  const senaryoSayilar = sayiKumesi(s, dil);
  const sayilar = [...sayiKumesi(a, dil)].filter((n) => !senaryoSayilar.has(n)).sort((x, y) => x - y);
  // Bölüm:ayet başvuruları ("37:26", "1:22", "22:31-32"). Aralıklar başlangıç ayetiyle aranır.
  const ayetAl = (m) => new Set((m.match(/\b\d{1,3}:\d{1,3}\b/g) || []));
  // Senaryo ayetleri SESLENDİRME için yazıyla söyler ("chapter 13, verse 5", "capítulo 13, versículo 5",
  // "Kapitel 13, Vers 5", "13, verse 5"); bunlar da "13:5" sayılır (2026-10-18: her işte yanlış alarm).
  const senaryoAyetler = ayetAl(s);
  const sR = sayilariRakamla(s, dil);
  for (const m of sR.matchAll(/\b(?:chapter|cap[ií]tulo|kapitel|cap\.)?\s*(\d{1,3})\s*,?\s*(?:and\s+)?(?:verses?|vers[ií]culos?|vers|v\.)\s+(\d{1,3})(?:\s*(?:to|-|–|and|a|y|bis|und)\s*(\d{1,3}))?/gi)) {
    senaryoAyetler.add(m[1] + ":" + m[2]);
    // Aralığın tamamı ("verses 5 to 8" → 5, 6, 7, 8), uçları değil.
    if (m[3]) for (let v = Number(m[2]) + 1; v <= Number(m[3]) && v - Number(m[2]) <= 30; v++) senaryoAyetler.add(m[1] + ":" + v);
  }
  // "In the first chapter of Hebrews, at verse 10": bölüm numarası "verse N"in hemen önünde
  // (60 karakter içinde) bir sayıysa o da kabul edilir. Yanlış alarm, kaçırmadan pahalı: açıklama
  // her işte elle kontrol ediliyordu (2026-10-20: 4 işte 4 yanlış alarm).
  for (const m of sR.matchAll(/\b(?:verses?|vers[ií]culos?|vers)\s+(\d{1,3})/gi)) {
    const once = sR.slice(Math.max(0, m.index - 60), m.index);
    for (const c of once.match(/\b\d{1,3}\b/g) || []) senaryoAyetler.add(c + ":" + m[1]);
  }
  // 2026-10-26 ES yanlış alarmı: senaryo "Génesis capítulo 8, versículo 20 dice…" deyip 21. ayeti
  // okumaya devam ediyor, açıklama 8:21 yazıyor. Anılan ayetin bir yanındaki ayet kabul; bölüm ayetsiz
  // anılıyorsa ("capítulo 9 la escuchaba…") o bölümün ayetleri kabul (hangi ayet olduğu senaryodan
  // çıkmıyor, İncil metni elimizde yok). İki ayet öteye kayma ("13:5" dendi, "13:7" yazıldı) yakalanır.
  const yalnizBolum = new Set();
  for (const m of sR.matchAll(/\b(?:chapter|cap[ií]tulo|kapitel)\s+(\d{1,3})\b|\b(\d{1,3})\s+(?:chapter|cap[ií]tulo|kapitel)\b/gi)) {
    const sonra = sR.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (!/\b(?:verses?|vers[ií]culos?|vers)\s+\d|\bv\.\s*\d/i.test(sonra)) yalnizBolum.add(m[1] || m[2]);
  }
  const kabul = (x) => {
    const [b, v] = x.split(":").map(Number);
    return senaryoAyetler.has(x) || yalnizBolum.has(String(b)) || senaryoAyetler.has(`${b}:${v - 1}`) || senaryoAyetler.has(`${b}:${v + 1}`);
  };
  const ayetler = [...ayetAl(a)].filter((x) => !kabul(x));
  return { sayilar, ayetler };
}

// --- Parçalı seslendirme yardımcıları (eleven_v4: istek başına 10.000 karakter) -------------
// Metin paragraf sınırından, sınırı aşan tek paragraf cümle sınırından bölünür. Her parça
// ≤ azami karakter; parçalar birleştirilince metin (boşluk normalizasyonu dışında) aynıdır.
export function metniParcala(metin, azami = 9000) {
  const m = String(metin || "").replace(/\r\n/g, "\n").trim();
  if (!m) return [];
  if (m.length <= azami) return [m];
  const birimler = [];
  for (const p of m.split(/\n[ \t]*\n/).map((x) => x.trim()).filter(Boolean)) {
    if (p.length <= azami) { birimler.push(p); continue; }
    let cur = "";
    for (const c of p.split(/(?<=[.!?…]["”')\]]?)\s+/)) {
      if (cur && cur.length + 1 + c.length > azami) { birimler.push(cur); cur = c; }
      else cur = cur ? cur + " " + c : c;
    }
    if (cur) birimler.push(cur);
  }
  const parcalar = [];
  let cur = "";
  for (const b of birimler) {
    if (cur && cur.length + 2 + b.length > azami) { parcalar.push(cur); cur = b; }
    else cur = cur ? cur + "\n\n" + b : b;
  }
  if (cur) parcalar.push(cur);
  return parcalar;
}

// parcalar: [{ srt, offset }] — her parçanın cue'ları offset (sn) kadar kaydırılıp tek SRT'de
// yeniden numaralanır. Offset VTT sonundan değil, birleştirilen sesin ffprobe süresinden gelir.
export function srtBirlestir(parcalar) {
  const cueler = [];
  for (const p of parcalar || []) {
    const o = Number(p && p.offset) || 0;
    for (const c of srtCuelerAyistir(p && p.srt)) cueler.push({ start: Number((c.start + o).toFixed(3)), end: Number((c.end + o).toFixed(3)), metin: c.metin });
  }
  return srtYaz(cueler);
}

export function kelimeZamanlariKaydir(liste, ofsetSn) {
  const o = Number(ofsetSn) || 0;
  return (liste || []).map((k) => ({ ...k, start: Number((k.start + o).toFixed(3)), end: Number((k.end + o).toFixed(3)) }));
}
