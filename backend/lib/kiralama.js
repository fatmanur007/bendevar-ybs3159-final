/* =====================================================================
   Kiralama kuralları (backend/lib/kiralama.js) · P06
   ---------------------------------------------------------------------
   Fiyat dökümü ve tarih denetimi TEK yerde: hem /quote hem talep ucu
   bunu kullanır; istemcinin gönderdiği fiyata hiçbir zaman güvenilmez.

   Para: tam sayı kuruş. Kira = günlük × gün. İndirim ve kiracıdan alınan
   hizmet bedeli şimdilik yok (0): onaylı bir iş kuralı olmadan uydurulmaz.
   Komisyon eşya sahibinin payından düşer (kurgusal %10, ayarla değişir);
   kiracının ödediği toplamı değiştirmez. Depozito gelir değildir, toplama
   girmez ve ayrı gösterilir.

   Müsaitlik: [başlangıç, bitiş). Günleri tutan kiralama (kesinleşmiş,
   kirada ya da süresi dolmamış ödeme hold'u) veya sahibin kapattığı
   günlerle kesişen aralık kiralanamaz. Bekleyen talepler takvimi
   kapatmaz: aynı günlere birden çok talep gelebilir, eşya sahibi birini
   onaylar (P08). Onay anında veri tabanı tetikleyicisi çakışmayı ayrıca
   engeller (0007_kiralama_akisi › rentals_calendar_*).
   ===================================================================== */

import { AppError, nowIso, validationError } from "./util.js";
import { ENGELLEYEN } from "./kiralama-akis.js";
import { gecerliTarih, gunFarki } from "./tarih.js";

export const EN_UZAK_GUN = 365; // bugünden en çok bu kadar gün sonrası için talep

/** Tarih alanlarını ve ilanın süre kurallarını denetler; sorun varsa 400 fırlatır. */
export function tarihleriDenetle(ilan, bas, bit, bugun) {
  const f = {};
  if (!bas) f.start = "Alış tarihini seç.";
  else if (!gecerliTarih(bas)) f.start = "Alış tarihi geçersiz.";
  else if (bas < bugun) f.start = "Alış tarihi bugünden önce olamaz.";
  else if (gunFarki(bugun, bas) > EN_UZAK_GUN) f.start = "En çok bir yıl sonrası için talep gönderebilirsin.";
  if (!bit) f.end = "İade tarihini seç.";
  else if (!gecerliTarih(bit)) f.end = "İade tarihi geçersiz.";
  if (!f.start && !f.end) {
    const gun = gunFarki(bas, bit);
    if (gun < 1) f.end = "İade, alıştan en az bir gün sonra olmalı.";
    else if (gun < ilan.min_days) f.end = `Bu eşya en az ${ilan.min_days} gün kiralanabilir.`;
    else if (gun > ilan.max_days) f.end = `Bu eşya en çok ${ilan.max_days} gün kiralanabilir.`;
  }
  if (Object.keys(f).length) throw validationError(f);
  return gunFarki(bas, bit);
}

/** Sunucunun hesapladığı fiyat dökümü. */
export function fiyatDokumu(ilan, gun, komisyonBp) {
  const gunluk = ilan.daily_price_kurus;
  const ara = gunluk * gun;
  const indirim = 0;
  const hizmet = 0;
  const komisyon = Math.floor(((ara - indirim) * komisyonBp + 5000) / 10000); // 0003 CHECK ile aynı yuvarlama
  return {
    days: gun,
    dailyPriceKurus: gunluk,
    subtotalKurus: ara,
    discountKurus: indirim,
    serviceFeeKurus: hizmet,
    totalKurus: ara - indirim + hizmet,
    depositKurus: ilan.deposit_kurus,
    currency: "TRY",
    // Yalnız kayıt için; kiracıya gösterilmez
    _komisyonBp: komisyonBp,
    _komisyon: komisyon,
    _sahipPayi: ara - indirim - komisyon,
  };
}

export const disFiyat = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("_")));

export function takvimSorgulari(db) {
  return {
    cakisma: db.prepare(`
      SELECT 1 FROM rentals r
       WHERE r.listing_id = :id AND ${ENGELLEYEN}
         AND r.start_date < :bit AND :bas < r.end_date
      UNION ALL
      SELECT 1 FROM availability_blocks b
       WHERE b.listing_id = :id AND b.start_date < :bit AND :bas < b.end_date
      LIMIT 1`),
    // Takvimde gösterilecek kapalı aralıklar: neden ya da kiracı bilgisi YOK
    kapali: db.prepare(`
      SELECT r.start_date AS s, r.end_date AS e FROM rentals r
       WHERE r.listing_id = :id AND ${ENGELLEYEN} AND r.end_date > :bas AND r.start_date < :bit
      UNION ALL
      SELECT start_date, end_date FROM availability_blocks
       WHERE listing_id = :id AND end_date > :bas AND start_date < :bit
      ORDER BY 1, 2`),
  };
}

/** Çakışan ya da bitişik aralıkları birleştirir. */
export function araliklariBirlestir(satirlar) {
  const sonuc = [];
  for (const { s, e } of satirlar) {
    const son = sonuc.at(-1);
    if (son && s <= son.end) {
      if (e > son.end) son.end = e;
    } else {
      sonuc.push({ start: s, end: e });
    }
  }
  return sonuc;
}

export function tarihlerDolu(sorgular, ilanId, bas, bit) {
  return Boolean(sorgular.cakisma.get({ id: ilanId, bas, bit, simdi: nowIso() }));
}

export const doluHatasi = () =>
  new AppError(409, "DATES_UNAVAILABLE", "Seçtiğin günlerin bir kısmında bu eşya müsait değil. Takvimden başka günler seç.");
