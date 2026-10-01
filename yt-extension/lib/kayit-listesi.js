// Sınırlı, yalnız-ekle kayıt listesi — akış kaydı (loglar) ve telemetri bunu kullanır.
//
// Eskiden her satır için liste depodan okunup (400 kayıt), eklenip, komple geri
// yazılıyordu: satır başına iki tam gidiş-dönüş. Tik 250 ms'de bir zincirlenirken ve
// Flow üretimi her karede birkaç satır yazarken bu, depoyu en çok döven yol oluyordu.
//
// Şimdi liste worker ömrü boyunca BELLEKTE tutulur; her ekleme yalnız yazar, okumaz.
// Aynı tik içinde arka arkaya gelen satırlar tek yazımda toplanır.
//
// Depo yine ASIL KAYNAK: dashboard "kaydı temizle" ile aynı anahtarı doğrudan yazıyor.
// Kendi yazımımız ile dışarıdan gelen yazımı ayırmak için her yazıma bir sürüm anahtarı
// eşlik eder (tek set çağrısında, atomik). onChanged olayında sürüm anahtarı YOKSA
// yazan biz değiliz → önbellek depodaki yeni değeri alır.
//
// Yazma hatasında (kota dolu vb.) önbellek düşürülür ve eklenen satırlar kuyruğa geri
// konur: depo gerçek, sonraki yazım yeniden okuyup onları da taşır.

const TEMIZLE = Symbol("temizle");

export function kayitListesi(KEY, LIMIT) {
  const SURUM_KEY = KEY + "Surum";
  let onbellek = null;
  // Önbelleğin hangi depo nesnesine ait olduğu. Üretimde hiç değişmez; testler her
  // senaryoda yeni bir chrome stub'ı kuruyor ve eski listenin oraya sızmaması gerekiyor.
  let sahip = null;
  let surum = 0;
  let kuyruk = Promise.resolve();
  let bekleyenler = [];
  let flushSozu = null;
  let dinleyiciKurulu = false;

  const depo = () => chrome.storage.local;

  function dinleyiciKur() {
    if (dinleyiciKurulu) return;
    const olay = typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged;
    if (!olay || typeof olay.addListener !== "function") return;
    dinleyiciKurulu = true;
    olay.addListener((changes, area) => {
      if (area !== "local" || !changes[KEY] || changes[SURUM_KEY]) return;
      // Dışarıdan yazıldı: önbellek depoyu izler. Kuyruktaki satırlar bundan sonraki
      // yazımla eklenir — temizlikten SONRA gelen satırlar oldukları için doğru sıra.
      const yeni = changes[KEY].newValue;
      onbellek = Array.isArray(yeni) ? yeni.slice() : [];
      sahip = depo();
    });
  }

  async function yukle() {
    const d = depo();
    if (onbellek && sahip === d) return onbellek;
    dinleyiciKur();
    const veri = await d.get([KEY, SURUM_KEY]);
    onbellek = Array.isArray(veri[KEY]) ? veri[KEY] : [];
    surum = Number(veri[SURUM_KEY]) || 0;
    sahip = d;
    return onbellek;
  }

  // Dönen söz, bu kaydı içeren yazım bittiğinde çözülür. Hiç REDDETMEZ: kayıt yazımı
  // üretimi düşürmemeli; hata durumunda satır kuyrukta kalır.
  function ekle(kayit) {
    bekleyenler.push(kayit);
    // Kuyruk sınırı yalnız kayıtlara: nöbetçi (temizlik) düşerse temizlik kaybolur.
    if (bekleyenler.length > LIMIT) {
      const kayitlar = bekleyenler.filter((k) => k !== TEMIZLE);
      if (kayitlar.length > LIMIT) {
        const atilacak = new Set(kayitlar.slice(0, kayitlar.length - LIMIT));
        bekleyenler = bekleyenler.filter((k) => !atilacak.has(k));
      }
    }
    if (!flushSozu) {
      flushSozu = kuyruk.then(async () => {
        // Önce bırak: bu yazım sürerken gelen satırlar kendi yazımını planlasın (kuyruk
        // sıralı olduğu için bizden SONRA koşar).
        flushSozu = null;
        const yeni = bekleyenler;
        bekleyenler = [];
        try {
          const liste = await yukle();
          // Temizlik de sıradaki bir işlem: kendinden önce eklenenleri siler, sonrakilere dokunmaz.
          for (const k of yeni) { if (k === TEMIZLE) liste.length = 0; else liste.push(k); }
          if (liste.length > LIMIT) liste.splice(0, liste.length - LIMIT);
          const yeniSurum = surum + 1;
          await depo().set({ [KEY]: liste, [SURUM_KEY]: yeniSurum });
          surum = yeniSurum;
        } catch (e) {
          onbellek = null;
          bekleyenler = yeni.concat(bekleyenler);
        }
      });
      kuyruk = flushSozu;
    }
    return flushSozu;
  }

  async function oku() {
    try { return (await yukle()).slice(); }
    catch (e) { return []; }
  }

  // Temizlik AYNI akışta sıralı bir işlem (nöbetçi değer). Ayrı bir kuyruk adımı olarak
  // yazıldığında temizle()'den SONRA eklenen satır, henüz koşmamış önceki yazıma katılıp
  // temizlikten önce yazılıyor ya da temizlik gövdesi bekleyenleri boşaltınca kayboluyordu.
  function temizle() {
    return ekle(TEMIZLE);
  }

  // Test kancası: önbelleği düşürür (depo asıl kaynak kalır).
  function _sifirla() { onbellek = null; sahip = null; bekleyenler = []; }

  return { ekle, oku, temizle, _sifirla };
}
