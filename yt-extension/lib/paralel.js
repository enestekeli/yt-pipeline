// Sınırlı eşzamanlılıkla iş havuzu.
//
// Neden var: hem Flow görsellerinin indirilmesi hem de yardımcıya dosya yüklenmesi tek tek
// (sıralı) yapılıyordu. İkisi de ağ/disk beklemesi; sıraya dizmenin hiçbir faydası yok, sadece
// süreleri topluyor. Ama sınırsız paralellik de istemiyoruz: karşı taraf oran limiti
// uygulayabilir ve 82 eşzamanlı istek iyi niyetli bir davranış değil.
//
// Sözleşme:
//   - Sonuçlar GİRDİ SIRASINI korur (indeks eşlemesi bozulmaz — görsel i, sahne i'ye gider).
//   - İlk hata havuzu durdurur: yeni iş alınmaz, çalışanlar biter, sonra hata fırlatılır.
//     Sıralı döngünün "ilk hatada dur" davranışı böylece korunur.
//   - Hiçbir promise sahipsiz kalmaz; hepsi Promise.all içinde beklenir.

export async function havuz(ogeler, limit, calistir) {
  const liste = Array.isArray(ogeler) ? ogeler : [];
  if (!liste.length) return [];
  const esZamanli = Math.max(1, Math.min(Number(limit) || 1, liste.length));
  const sonuc = new Array(liste.length);
  let sonraki = 0;
  let hata = null;

  const isci = async () => {
    // hata === null koşulu: bir iş patladıysa kalan işler hiç başlatılmaz.
    while (hata === null) {
      const i = sonraki++;
      if (i >= liste.length) return;
      try {
        sonuc[i] = await calistir(liste[i], i);
      } catch (e) {
        if (hata === null) hata = e; // ilk hata kazanır
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: esZamanli }, isci));
  if (hata) throw hata;
  return sonuc;
}
