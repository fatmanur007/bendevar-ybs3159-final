/* =====================================================================
   Yönetim analitiği (backend/lib/analitik.js) · P11
   ---------------------------------------------------------------------
   Ders 11 CRM kuralları (BR05–BR10) ile 8 KPI ve 5 grafik. Tek hesaplama
   katmanı: gerçek kayıtlar da sentetik demo veri seti de önce aynı "olgu"
   biçimine çevrilir, sonra burada hesaplanır. Toplam ya da KPI saklanmaz.

   Olgu biçimi
     kiralama: { id, renterId, ownerId, completedAt, channel, netKurus, commissionKurus, gecerli,
                 kalemler: [{ category, listingId, listingTitle, netKurus, commissionKurus }] }
               (Ders 11'de bir kiralama aynı sahibin birden çok eşyasını içerebilir; BendeVar'da tek kalem.)
     talep:    { id, createdAt, resolvedAt, channel }   (channel: ilgili kiralamanın kanalı ya da null)

   Kurallar
   - Geçerli kiralama: tamamlanmış ve net kiralama tutarı > 0 (tam iade / iptal hariç;
     kısmi iade netten düşer). Dönem, fiilî iade zamanının (completedAt) Türkiye günüdür.
   - Net platform geliri yalnız komisyondur; depozito ve net kiralama hacmi ayrıdır.
   - Aktif müşteri: dönemde geçerli kiralaması olan benzersiz kiracı. Yeni: tüm
     kanallardaki ilk geçerli kiralaması dönemde olan aktif. Tekrar oranı (P16): seçili
     dönemde (ve kanalda) ≥ 2 geçerli kiralaması olan / aktif; önceki dönemler paya girmez.
   - Açık talep: dönem sonunda açılmış ve henüz çözülmemiş. Çözüm süresi: dönemde
     çözülen taleplerin ortalaması (saat).
   - Kanal seçiliyse talepler yalnız ilgili kiralama üzerinden o kanala bağlıysa sayılır.
   - Önceki dönem eş uzunluktadır; veri kapsamının dışına taşarsa karşılaştırma yok.
   - Payda 0 ise değer null ("Hesaplanamıyor"); gerçek sıfır 0'dır.
   ===================================================================== */

import { bugunTR, gunEkle, gunFarki } from "./tarih.js";

const trGunBasiMs = (gun) => Date.parse(`${gun}T00:00:00+03:00`);
const SAAT = 3600 * 1000;

export const KPI_TANIMLARI = Object.freeze([
  { kod: "netRevenue", ad: "Net platform geliri", birim: "kurus", aciklama: "Geçerli kiralamaların komisyonu. Kiralama hacmi ve depozito değildir." },
  { kod: "validRentals", ad: "Geçerli kiralama", birim: "adet", aciklama: "Dönemde tamamlanan, net tutarı sıfırdan büyük kiralama." },
  { kod: "activeCustomers", ad: "Aktif müşteri", birim: "adet", aciklama: "Dönemde geçerli kiralaması olan benzersiz kiracı." },
  { kod: "newCustomers", ad: "Yeni müşteri", birim: "adet", aciklama: "İlk geçerli kiralaması bu dönemde olan aktif kiracı." },
  { kod: "aov", ad: "Ortalama kiralama tutarı", birim: "kurus", aciklama: "Net kiralama hacmi ÷ geçerli kiralama. Komisyon değildir." },
  { kod: "repeatRate", ad: "Tekrar kiralama oranı", birim: "yuzde", aciklama: "Dönemde en az 2 geçerli kiralaması olanlar ÷ dönemde en az 1 geçerli kiralaması olanlar." },
  { kod: "openTickets", ad: "Açık destek talebi", birim: "adet", aciklama: "Dönem sonunda açık olan talepler." },
  { kod: "avgResolutionHours", ad: "Ortalama çözüm süresi", birim: "saat", aciklama: "Dönemde çözülen taleplerin açılıştan çözüme ortalaması." },
]);

/** completedAt (ISO) → Türkiye günü. */
export const trGun = (iso) => bugunTR(new Date(iso));

/** [bas, bit] gün aralığındaki "YYYY-MM" ayları. */
export function aylar(bas, bit) {
  const sonuc = [];
  let [y, m] = bas.slice(0, 7).split("-").map(Number);
  const [sy, sm] = bit.slice(0, 7).split("-").map(Number);
  while (y < sy || (y === sy && m <= sm)) {
    sonuc.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return sonuc;
}

const oran = (pay, payda) => (payda === 0 ? null : pay / payda);

/** Seçili dönem için 8 KPI (karşılaştırmasız). */
function kpiDonem(veri, { bas, bit, kanal }) {
  const kanalUyar = (k) => kanal === "all" || k.channel === kanal;
  const donemde = (g) => g >= bas && g <= bit;

  // Dönem sonuna dek tüm kanallardaki geçerli kiralamalar (ilk/tekrar hesabı kanal filtresiz)
  const ilkGun = new Map();
  for (const k of veri.kiralamalar) {
    if (!k.gecerli) continue;
    const g = trGun(k.completedAt);
    if (g > bit) continue;
    const once = ilkGun.get(k.renterId);
    if (!once || g < once) ilkGun.set(k.renterId, g);
  }

  const secili = veri.kiralamalar.filter((k) => k.gecerli && kanalUyar(k) && donemde(trGun(k.completedAt)));
  const aktif = new Set(secili.map((k) => k.renterId));
  const yeni = [...aktif].filter((id) => donemde(ilkGun.get(id)));
  const donemSayisi = new Map();
  for (const k of secili) donemSayisi.set(k.renterId, (donemSayisi.get(k.renterId) ?? 0) + 1);
  const tekrar = [...aktif].filter((id) => donemSayisi.get(id) >= 2);
  const gelir = secili.reduce((t, k) => t + k.commissionKurus, 0);
  const hacim = secili.reduce((t, k) => t + k.netKurus, 0);

  const sonMs = trGunBasiMs(gunEkle(bit, 1));
  const basMs = trGunBasiMs(bas);
  const talepler = veri.talepler.filter((t) => kanal === "all" || t.channel === kanal);
  const acik = talepler.filter((t) => Date.parse(t.createdAt) < sonMs && (!t.resolvedAt || Date.parse(t.resolvedAt) >= sonMs)).length;
  const cozulen = talepler.filter((t) => t.resolvedAt && Date.parse(t.resolvedAt) >= basMs && Date.parse(t.resolvedAt) < sonMs);
  const sureToplam = cozulen.reduce((t, x) => t + (Date.parse(x.resolvedAt) - Date.parse(x.createdAt)), 0);

  const aovHam = oran(hacim, secili.length);
  const tekrarHam = oran(tekrar.length * 100, aktif.size);
  const sureHam = oran(sureToplam, cozulen.length * SAAT);
  return {
    netRevenue: gelir,
    validRentals: secili.length,
    activeCustomers: aktif.size,
    newCustomers: yeni.length,
    aov: aovHam === null ? null : Math.round(aovHam),
    repeatRate: tekrarHam === null ? null : Math.round(tekrarHam * 10) / 10,
    openTickets: acik,
    avgResolutionHours: sureHam === null ? null : Math.round(sureHam * 10) / 10,
    _netVolume: hacim,
    _secili: secili,
    _ilkGun: ilkGun,
  };
}

/**
 * 8 KPI + önceki dönem + 5 grafik.
 * @param veri   { kiralamalar, talepler }
 * @param filtre { bas, bit, kanal = "all" }
 * @param kapsam { bas, bit } veri kapsamı: önceki dönem bunun dışına taşarsa karşılaştırma yapılmaz
 */
export function analitikHesapla(veri, { bas, bit, kanal = "all" }, kapsam) {
  const simdi = kpiDonem(veri, { bas, bit, kanal });
  const uzunluk = gunFarki(bas, bit) + 1;
  const oncekiBit = gunEkle(bas, -1);
  const oncekiBas = gunEkle(bas, -uzunluk);
  const karsilastirilir = !kapsam || oncekiBas >= kapsam.bas;
  const once = karsilastirilir ? kpiDonem(veri, { bas: oncekiBas, bit: oncekiBit, kanal }) : null;

  const kpis = KPI_TANIMLARI.map((t) => {
    const deger = simdi[t.kod];
    const onceki = once ? once[t.kod] : null;
    const fark = deger !== null && onceki !== null ? Math.round((deger - onceki) * 10) / 10 : null;
    const yuzde = fark !== null && onceki ? Math.round((fark / Math.abs(onceki)) * 1000) / 10 : null;
    return { code: t.kod, label: t.ad, unit: t.birim, description: t.aciklama, value: deger, previous: onceki, change: fark, changePct: yuzde };
  });

  // Grafikler aynı seçili kümeden türetilir
  const ayListe = aylar(bas, bit);
  const ayOf = (k) => trGun(k.completedAt).slice(0, 7);
  const aylik = new Map(ayListe.map((a) => [a, { month: a, revenueKurus: 0, rentals: 0, kiracilar: new Set() }]));
  for (const k of simdi._secili) {
    const a = aylik.get(ayOf(k));
    if (!a) continue;
    a.revenueKurus += k.commissionKurus;
    a.rentals += 1;
    a.kiracilar.add(k.renterId);
  }
  const kategori = new Map();
  const ilan = new Map();
  for (const k of simdi._secili) {
    for (const x of k.kalemler) {
      kategori.set(x.category, (kategori.get(x.category) ?? 0) + x.netKurus);
      const i = ilan.get(x.listingId) ?? { listingId: x.listingId, title: x.listingTitle, commissionKurus: 0 };
      i.commissionKurus += x.commissionKurus;
      ilan.set(x.listingId, i);
    }
  }
  const ilkGun = simdi._ilkGun;
  const charts = {
    monthlyRevenue: [...aylik.values()].map((a) => ({ month: a.month, valueKurus: a.revenueKurus })),
    monthlyRentals: [...aylik.values()].map((a) => ({ month: a.month, value: a.rentals })),
    categoryVolume: [...kategori.entries()]
      .map(([category, valueKurus]) => ({ category, valueKurus }))
      .sort((x, y) => y.valueKurus - x.valueKurus || x.category.localeCompare(y.category, "tr")),
    newVsExisting: [...aylik.values()].map((a) => {
      let yeni = 0;
      for (const id of a.kiracilar) if (ilkGun.get(id)?.slice(0, 7) === a.month) yeni += 1;
      return { month: a.month, new: yeni, existing: a.kiracilar.size - yeni };
    }),
    topListings: [...ilan.values()]
      .sort((x, y) => y.commissionKurus - x.commissionKurus || x.listingId - y.listingId)
      .slice(0, 5),
  };
  return {
    period: { start: bas, end: bit, channel: kanal },
    previousPeriod: karsilastirilir ? { start: oncekiBas, end: oncekiBit } : null,
    netVolumeKurus: simdi._netVolume,
    kpis,
    charts,
  };
}

/** Grafikten ayrıntıya geçiş: aynı filtrelerle geçerli kiralamalar. */
export function ayrintiListesi(veri, { bas, bit, kanal = "all", ay = null, kategori = null, ilan = null }) {
  return veri.kiralamalar
    .filter((k) => k.gecerli && (kanal === "all" || k.channel === kanal))
    .filter((k) => {
      const g = trGun(k.completedAt);
      return g >= bas && g <= bit && (!ay || g.slice(0, 7) === ay)
        && (!kategori || k.kalemler.some((x) => x.category === kategori))
        && (!ilan || k.kalemler.some((x) => x.listingId === ilan));
    })
    .sort((x, y) => (x.completedAt < y.completedAt ? 1 : x.completedAt > y.completedAt ? -1 : y.id - x.id));
}

/* ---------- Gerçek kayıtlardan olgular ---------- */

/**
 * BendeVar kayıtlarını olgu biçimine çevirir.
 * Geçerli: tamamlanmış, ödemesi alınmış (demo onayıyla ödemesiz kesinleşenler hariç)
 * ve iadeler düşüldükten sonra net kiralama tutarı > 0. Kanal: tümü "web".
 * Net hacim = (ara toplam − indirim) − başarılı iadelerin kiralama payı (komisyon + sahip payı geri alımı).
 * Komisyon = kiralama komisyonu − başarılı iadelerdeki komisyon geri alımı. Depozito hiçbir yerde yok.
 */
export function gercekOlgular(db) {
  // 0047: karta iade edilen pay ile bütçeye dönen kupon payı birlikte. Göç yoksa yalnız iadeler sayılır.
  const iade = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'view' AND name = 'rental_reversals'").get()
    ? "SELECT rental_id, rent_kurus AS kira, commission_kurus AS komisyon FROM rental_reversals"
    : `SELECT p.rental_id, sum(f.commission_reversal_kurus + f.owner_reversal_kurus) AS kira, sum(f.commission_reversal_kurus) AS komisyon
         FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE f.status = 'succeeded' GROUP BY p.rental_id`;
  const kiralamalar = db.prepare(`
    SELECT r.id, r.renter_id, r.owner_id, r.status, r.payment_status, r.payment_waived, r.return_actual_at,
           r.subtotal_kurus - r.discount_kurus AS brut, r.commission_kurus,
           coalesce(pc.name, c.name) AS category, l.id AS listing_id, l.title,
           coalesce(x.kira, 0) AS iade_kira, coalesce(x.komisyon, 0) AS iade_komisyon
      FROM rentals r
      LEFT JOIN (${iade}) x ON x.rental_id = r.id
      JOIN listings l ON l.id = r.listing_id
      JOIN categories c ON c.id = l.category_id
      LEFT JOIN categories pc ON pc.id = c.parent_id
     WHERE r.status = 'completed' AND r.return_actual_at IS NOT NULL
     ORDER BY r.id`).all();
  const talepler = db.prepare(`SELECT id, created_at, resolved_at, rental_id FROM support_tickets ORDER BY id`).all();
  return {
    kiralamalar: kiralamalar.map((r) => {
      const net = Math.max(0, r.brut - r.iade_kira);
      const odendi = !r.payment_waived && ["paid", "partially_refunded"].includes(r.payment_status);
      const komisyon = Math.max(0, r.commission_kurus - r.iade_komisyon);
      return {
        id: r.id,
        renterId: r.renter_id,
        ownerId: r.owner_id,
        completedAt: r.return_actual_at,
        channel: "web",
        netKurus: net,
        commissionKurus: komisyon,
        gecerli: odendi && net > 0,
        kalemler: [{ category: r.category, listingId: r.listing_id, listingTitle: r.title, netKurus: net, commissionKurus: komisyon }],
      };
    }),
    talepler: talepler.map((t) => ({ id: t.id, createdAt: t.created_at, resolvedAt: t.resolved_at, channel: t.rental_id ? "web" : null })),
  };
}
