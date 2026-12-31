/* =====================================================================
   BendeVar 2.0 — Yorum analizi (backend/lib/yorum-analiz.js) · 2026-12-23
   ---------------------------------------------------------------------
   Profildeki "Kiracılar ne söylüyor?" bölümü. Yalnız yayımlanmış yorum metinlerinden,
   kelime kökleriyle hesaplanır; dış hizmet ya da yapay zekâ kullanılmaz, puan uydurulmaz.

   Yöntem: yorum tümcelere (nokta, virgül, "ama", "sadece"…) bölünür. Tümcede konunun bir kökü
   geçiyorsa konu o yorumda anılmış sayılır. Anılma puanı = (yorumun yıldızı + tümcenin tonu) / 2;
   ton olumluysa 5, küçük bir kusursa 3,5, olumsuzsa 2. Konu puanı anılmaların ortalamasıdır.
   En az EN_AZ yorumda geçmeyen konu gösterilmez.
   ===================================================================== */

export const EN_AZ = 2;

const KONULAR = {
  // Kiracıların eşya sahibi hakkında yazdıkları
  renter_to_owner: [
    ["communication", "İletişim", /iletişim|cevap|yanıt|mesaj|haber ver|ilgili|sorduğum|güler yüz|anlattı|gösterdi|yardımcı/],
    ["on_time", "Zamanında teslim", /zaman|dakik|saat|gecik|geç (?:geldi|getirdi|kaldı)|bekle/],
    ["accuracy", "İlanın doğruluğu", /ilandaki|ilanda|açıklama|fotoğraftaki|eksik|parça|temiz|yıpran|çalışıyor|çalışmıyor|bozuk|iyi durumda/],
  ],
  // Eşya sahiplerinin kiracı hakkında yazdıkları
  owner_to_renter: [
    ["communication", "İletişim", /iletişim|cevap|yanıt|mesaj|haber ver|ilgili|güler yüz/],
    ["on_time", "Zamanında iade", /zaman|dakik|saat|gecik|geç (?:geldi|getirdi|kaldı)|bekle/],
    ["care", "Eşyaya özen", /temiz|özen|kirlen|aldığı gibi|hasar|çizik|kırık|sorunsuz|eksik/],
  ],
};

const OLUMSUZ = /gecik|geç (?:geldi|getirdi|kaldı)|eksik(?!siz)|yıpran|kirlen|kirli|bozuk|çalışmıyor|çizik|kırık|hasarlı|kötü|ilgisiz|cevap vermedi|yanıt vermedi|gelmedi|beklet|yanlış|sorunlu/;
const HAFIF = /küçük|biraz|hafif|ufak|sonradan/;

const tumceler = (metin) => metin.toLocaleLowerCase("tr").split(/[.!?;,]+|\s(?:ama|fakat|ancak|sadece|yalnız|yine de)\s/).map((x) => x.trim()).filter(Boolean);

/** yorumlar: [{ rating, body }], yon: renter_to_owner | owner_to_renter → [{ key, label, score, mentions }] */
export function yorumKonulari(yorumlar, yon) {
  return KONULAR[yon].map(([key, label, kok]) => {
    const puanlar = [];
    for (const y of yorumlar) {
      if (!y.body) continue;
      const gecen = tumceler(y.body).filter((t) => kok.test(t));
      if (!gecen.length) continue;
      const kusur = gecen.find((t) => OLUMSUZ.test(t));
      const ton = !kusur ? 5 : HAFIF.test(kusur) ? 3.5 : 2;
      puanlar.push((y.rating + ton) / 2);
    }
    if (puanlar.length < EN_AZ) return null;
    return { key, label, score: Math.round((puanlar.reduce((a, b) => a + b, 0) / puanlar.length) * 10) / 10, mentions: puanlar.length };
  }).filter(Boolean);
}
