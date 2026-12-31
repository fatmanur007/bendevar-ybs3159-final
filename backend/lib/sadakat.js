/* =====================================================================
   Sadakat puanı (backend/lib/sadakat.js) · 2026-12-26
   ---------------------------------------------------------------------
   Puan kayıtlardan hesaplanır, ayrı tablo yoktur; indirim ya da ödeme etkisi yoktur.
   Tamamlanan her kiralama (kiralayan ya da eşya sahibi olarak) 10, yazılan her değerlendirme 5 puan.
   Hesap sayfası, ilan kartı, ilan ayrıntısı ve kamusal profil aynı sonucu buradan alır:
   bir kişinin bütün ilanlarında aynı puan görünür. Değerlendirme puanı (yıldız) değildir.
   ===================================================================== */
import { PUAN, kiralamaSiniri } from "./kiralama-siniri.js";

const VARSAYILAN_SEVIYELER = Object.freeze([
  { ad: "Yeni komşu", alt: 0 },
  { ad: "Güvenilir komşu", alt: 50 },
  { ad: "Mahalle elçisi", alt: 150 },
]);

/** Eşikler yürürlükteki kural sürümünden gelir (kiralamaSiniri(db).seviyeler()); verilmezse varsayılan kullanılır. */
export function sadakatHesapla({ kiralama, degerlendirme }, SEVIYELER = VARSAYILAN_SEVIYELER) {
  const puan = kiralama * PUAN.kiralama + degerlendirme * PUAN.degerlendirme;
  let i = 0;
  while (i + 1 < SEVIYELER.length && puan >= SEVIYELER[i + 1].alt) i++;
  const sonraki = SEVIYELER[i + 1] ?? null;
  return { points: puan, level: SEVIYELER[i].ad, nextLevel: sonraki?.ad ?? null, pointsToNext: sonraki ? sonraki.alt - puan : 0,
           rules: { completedRental: PUAN.kiralama, review: PUAN.degerlendirme } };
}

/** Kişi numaralarını alır; kişi → { points, level } döner. Numara yanıta yazılmaz, yalnız eşlemek içindir. */
export function sadakatOkuyucu(db) {
  const st = db.prepare(`SELECT k.value AS id,
      (SELECT count(*) FROM rentals WHERE owner_id = k.value AND status = 'completed') +
      (SELECT count(*) FROM rentals WHERE renter_id = k.value AND status = 'completed') AS kiralama,
      (SELECT count(*) FROM reviews WHERE author_id = k.value AND deleted_at IS NULL) AS degerlendirme
    FROM json_each(?) k`);
  const sinir = kiralamaSiniri(db);
  return (kisiler) => {
    const seviyeler = sinir.seviyeler();
    return new Map(st.all(JSON.stringify([...new Set(kisiler)])).map((k) => {
      const { points, level } = sadakatHesapla(k, seviyeler);
      return [k.id, { points, level }];
    }));
  };
}
