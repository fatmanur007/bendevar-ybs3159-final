/* =====================================================================
   CRM ölçüleri (backend/lib/crm-metrik.js) · P16
   ---------------------------------------------------------------------
   Saf hesaplama: veri tabanına dokunmaz. Girdi backend/lib/crm-veri.js'ten gelen olgulardır.
   Tanımların tamamı: docs/kpi-tanimlari.md. Aynı sonuçlar testte ham tablolardan ayrı SQL ile doğrulanır.

   Ortak kurallar
   - Geçerli kiralama: tamamlandı, ödemesi alındı, indirim ve iadeden sonra net tutarı > 0.
     İptal ve tam iade hiçbir gelir ölçüsüne girmez; kısmi iade netten düşer.
   - Dönem, fiilî iade gününün (completedAt) Türkiye tarihidir.
   - Payda 0 ise null ("hesaplanamıyor"); gerçek sıfır 0'dır. Tutarlar kuruş, tam sayı.
   ===================================================================== */

import { grup as kategoriGrubu } from "./crm-esya.js";
import { gunEkle, gunFarki } from "./tarih.js";

const SAAT = 3600 * 1000;
export const gunBasiMs = (gun) => Date.parse(`${gun}T00:00:00+03:00`);
const oran1 = (pay, payda) => (payda === 0 ? null : Math.round((pay * 1000) / payda) / 10); // yüzde, 1 ondalık
const ortalama = (dizi) => (dizi.length ? dizi.reduce((t, x) => t + x, 0) / dizi.length : null);
const saat1 = (ms) => (ms === null ? null : Math.round((ms / SAAT) * 10) / 10);
const topla = (dizi, alan) => dizi.reduce((t, x) => t + x[alan], 0);
const aySonu = (ay) => gunEkle(sonrakiAy(ay) + "-01", -1);
export function sonrakiAy(ay) {
  const [y, m] = ay.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}
export function ayListesi(bas, bit) {
  const sonuc = [];
  for (let a = bas.slice(0, 7); a <= bit.slice(0, 7); a = sonrakiAy(a)) sonuc.push(a);
  return sonuc;
}

/** Her kiracının bütün kanallardaki ilk geçerli kiralama günü. */
export function ilkKiralamaGunleri(kiralamalar) {
  const ilk = new Map();
  for (const k of kiralamalar) {
    if (!k.valid) continue;
    const o = ilk.get(k.renterId);
    if (!o || k.day < o) ilk.set(k.renterId, k.day);
  }
  return ilk;
}

export const donemSec = (kiralamalar, { bas, bit, kanal = "all" }) =>
  kiralamalar.filter((k) => k.valid && k.day >= bas && k.day <= bit && (kanal === "all" || k.channel === kanal));

/* =========================== KPI =========================== */

export function donemOlculeri(veri, { bas, bit, kanal = "all" }) {
  const secili = donemSec(veri.rentals, { bas, bit, kanal });
  const ilk = ilkKiralamaGunleri(veri.rentals);
  const sayac = new Map();
  for (const k of secili) sayac.set(k.renterId, (sayac.get(k.renterId) ?? 0) + 1);
  const aktif = sayac.size;
  const yeni = [...sayac.keys()].filter((id) => ilk.get(id) >= bas).length;
  const tekrar = [...sayac.values()].filter((n) => n >= 2).length;
  // Aktif eşya sahibi: dönemde eşyası en az bir GEÇERLİ kiralamada kullanılan benzersiz kişi (kiralayanla aynı dönem kuralı)
  const sahipler = new Set(secili.map((k) => k.ownerId).filter((x) => x !== null && x !== undefined));

  const basMs = gunBasiMs(bas);
  const sonMs = gunBasiMs(gunEkle(bit, 1));
  const talepler = veri.tickets.filter((t) => kanal === "all" || t.channel === kanal);
  const icinde = (iso) => iso && Date.parse(iso) >= basMs && Date.parse(iso) < sonMs;
  const acik = talepler.filter((t) => Date.parse(t.createdAt) < sonMs && (!t.resolvedAt || Date.parse(t.resolvedAt) >= sonMs)).length;
  const cozum = talepler.filter((t) => icinde(t.resolvedAt)).map((t) => Date.parse(t.resolvedAt) - Date.parse(t.createdAt));
  const yanit = talepler.filter((t) => icinde(t.firstResponseAt)).map((t) => Date.parse(t.firstResponseAt) - Date.parse(t.createdAt));

  const net = topla(secili, "net");
  return {
    grossKurus: topla(secili, "gross"),
    discountKurus: topla(secili, "discount"),
    refundKurus: topla(secili, "refund"),
    netVolumeKurus: net,
    commissionKurus: topla(secili, "commission"),
    ownerEarningKurus: net - topla(secili, "commission"),
    validRentals: secili.length,
    activeRenters: aktif,
    activeOwners: sahipler.size,
    newRenters: yeni,
    repeatRenters: tekrar,
    repeatRate: oran1(tekrar, aktif),
    avgRentalKurus: secili.length ? Math.round(net / secili.length) : null,
    openTickets: acik,
    avgResolutionHours: saat1(ortalama(cozum)),
    avgFirstResponseHours: saat1(ortalama(yanit)),
  };
}

/** Önceki eş uzunluktaki dönem; veri kapsamından önce başlıyorsa null (karşılaştırma uydurulmaz). */
export function oncekiDonem({ bas, bit }, kapsam) {
  const n = gunFarki(bas, bit) + 1;
  const o = { bas: gunEkle(bas, -n), bit: gunEkle(bas, -1) };
  return o.bas >= kapsam.bas ? o : null;
}

/** ≤14 gün: günlük · ≤100 gün: haftalık (dönem başından 7'şer gün) · daha uzun: aylık. Yarım kalan dilim işaretlenir. */
export function dilimler(bas, bit) {
  const n = gunFarki(bas, bit) + 1;
  const sonuc = [];
  if (n > 100) {
    for (const ay of ayListesi(bas, bit)) {
      const a = ay + "-01";
      const s = aySonu(ay);
      sonuc.push({ key: ay, start: a < bas ? bas : a, end: s > bit ? bit : s, partial: a < bas || s > bit });
    }
    return { granularity: "month", buckets: sonuc };
  }
  const adim = n <= 14 ? 1 : 7;
  for (let a = bas; a <= bit; a = gunEkle(a, adim)) {
    const s = gunEkle(a, adim - 1);
    sonuc.push({ key: a, start: a, end: s > bit ? bit : s, partial: s > bit });
  }
  return { granularity: adim === 1 ? "day" : "week", buckets: sonuc };
}

/** Dilim başına hacim, komisyon, kiralama ve yeni/mevcut kiralayan (dilim içinde benzersiz). */
export function zamanSerisi(veri, { bas, bit, kanal = "all" }) {
  const { granularity, buckets } = dilimler(bas, bit);
  const secili = donemSec(veri.rentals, { bas, bit, kanal });
  const ilk = ilkKiralamaGunleri(veri.rentals);
  return {
    granularity,
    points: buckets.map((d) => {
      const k = secili.filter((x) => x.day >= d.start && x.day <= d.end);
      const kisiler = new Set(k.map((x) => x.renterId));
      const yeni = [...kisiler].filter((id) => ilk.get(id) >= d.start).length; // ilk kiralaması bu dilimde
      return { ...d, netVolumeKurus: topla(k, "net"), commissionKurus: topla(k, "commission"), rentals: k.length, newRenters: yeni, returningRenters: kisiler.size - yeni };
    }),
  };
}

export function kirilim(veri, f) {
  const secili = donemSec(veri.rentals, f);
  const grup = (al) => {
    const m = new Map();
    for (const k of secili) for (const x of al(k)) {
      const o = m.get(x.key) ?? { key: x.key, label: x.label, rentals: 0, netVolumeKurus: 0, commissionKurus: 0 };
      o.rentals += 1;
      o.netVolumeKurus += x.net;
      o.commissionKurus += x.commission;
      m.set(x.key, o);
    }
    return [...m.values()].sort((a, b) => b.netVolumeKurus - a.netVolumeKurus || String(a.label).localeCompare(String(b.label), "tr"));
  };
  return {
    // Çok kalemli sentetik kiralama birden çok kategoriye girebilir: tutar kalemden, adet kategori başına kalemden sayılır
    categories: grup((k) => k.items.map((i) => ({ key: kategoriGrubu(i.category), label: kategoriGrubu(i.category), net: i.net, commission: i.commission }))),
    channels: grup((k) => [{ key: k.channel, label: k.channel, net: k.net, commission: k.commission }]),
    topListings: grup((k) => k.items.map((i) => ({ key: i.listingId, label: i.title, net: i.net, commission: i.commission }))).slice(0, 8),
  };
}

/** Kiralama tutarı dağılımı: dönemin geçerli kiralamaları, net tutara göre sabit aralıklar (TL). Sınır alt dahil, üst hariç. */
export const TUTAR_ARALIKLARI = Object.freeze([[0, 150], [150, 300], [300, 500], [500, 1000], [1000, null]]);
export function tutarDagilimi(veri, f) {
  const secili = donemSec(veri.rentals, f);
  return TUTAR_ARALIKLARI.map(([alt, ust]) => {
    const k = secili.filter((x) => x.net >= alt * 100 && (ust === null || x.net < ust * 100));
    return { minTl: alt, maxTl: ust, rentals: k.length, netVolumeKurus: topla(k, "net") };
  });
}

/** Destek talebi durum dağılımı: dönemde AÇILAN taleplerin bugünkü durumu (kanal süzgeci uygulanır). */
export const TALEP_DURUMLARI = Object.freeze(["open", "in_progress", "waiting_user", "resolved", "closed"]);
export function talepDurumDagilimi(veri, { bas, bit, kanal = "all" }) {
  const basMs = gunBasiMs(bas);
  const sonMs = gunBasiMs(gunEkle(bit, 1));
  const t = veri.tickets.filter((x) => (kanal === "all" || x.channel === kanal) && Date.parse(x.createdAt) >= basMs && Date.parse(x.createdAt) < sonMs);
  return TALEP_DURUMLARI.map((d) => ({ status: d, tickets: t.filter((x) => x.status === d).length }));
}

/* =========================== RFM =========================== */

export const RFM_DONEM_GUN = 365;
/** P18-E2: seçilebilir gözlem pencereleri. Varsayılan 365 gündür; müşteri listesi ve kampanya hedeflemesi bunu kullanır. */
export const RFM_PENCERELER = Object.freeze([90, 180, 365]);
/** Sabit eşikler: eşit değer her zaman eşit puan alır, puan başka müşterilere göre kaymaz. */
export const RFM_ESIK = Object.freeze({
  recencyMaxDays: [[14, 5], [30, 4], [60, 3], [120, 2]], // ≤14 gün → 5 … >120 → 1
  frequencyMin: [[8, 5], [5, 4], [3, 3], [2, 2]], // ≥8 → 5 … 1 → 1
  monetaryMinKurus: [[270000, 5], [160000, 4], [90000, 3], [40000, 2]], // ≥2.700 TL → 5 … <400 TL → 1
});
export const rPuani = (gun) => RFM_ESIK.recencyMaxDays.find(([e]) => gun <= e)?.[1] ?? 1;
export const fPuani = (n) => RFM_ESIK.frequencyMin.find(([e]) => n >= e)?.[1] ?? 1;
export const mPuani = (kurus) => RFM_ESIK.monetaryMinKurus.find(([e]) => kurus >= e)?.[1] ?? 1;

export const RFM_SEGMENTLER = Object.freeze([
  { code: "champions", label: "Şampiyonlar", r: [5, 5], f: [4, 5], strategy: "Yeni ilanları önce göster; memnun oldukları sahipleri yorumla öne çıkarmalarını iste.", goal: "Sıklığı koru" },
  { code: "loyal", label: "Sadık müşteriler", r: [3, 4], f: [4, 5], strategy: "Sık kiraladıkları kategoride yakın semtteki seçenekleri öner.", goal: "Yeniden yakınlaştır" },
  { code: "potential", label: "Potansiyel sadıklar", r: [4, 5], f: [2, 3], strategy: "Son kiraladıkları eşyayı tamamlayan ilanları göster (çadır → uyku tulumu).", goal: "3. kiralamaya taşı" },
  { code: "new", label: "Yeni müşteriler", r: [5, 5], f: [1, 1], strategy: "Teslim ve iade adımlarını anlat; ilk 30 günde ikinci kiralamaya yönlendir.", goal: "2. kiralama" },
  { code: "promising", label: "Umut vadedenler", r: [4, 4], f: [1, 1], strategy: "Semtlerindeki düşük fiyatlı ve depozitosuz ilanları öne çıkar.", goal: "2. kiralama" },
  { code: "needs_attention", label: "İlgi bekleyenler", r: [3, 3], f: [3, 3], strategy: "Mevsime uygun kategori önerisiyle hatırlat.", goal: "30 gün içinde dönüş" },
  { code: "about_to_sleep", label: "Uyumak üzere olanlar", r: [3, 3], f: [1, 2], strategy: "Favorilerindeki ilanların müsait günlerini hatırlat.", goal: "Uykuya geçmeden dönüş" },
  { code: "hibernating", label: "Uykudakiler", r: [1, 2], f: [1, 2], strategy: "Düşük maliyetli, yalnız izinli kanaldan mevsimlik hatırlatma; ısrar etme.", goal: "Seçici geri kazanım" },
  { code: "at_risk", label: "Risk altındakiler", r: [1, 2], f: [3, 4], strategy: "Son kiralamada destek kaydı ya da geç iade var mı bak; önce sorunu çöz.", goal: "Ayrılma nedenini bul" },
  { code: "cant_lose", label: "Kaybetmemeliyiz", r: [1, 2], f: [5, 5], strategy: "Operasyon ekibi geçmişini inceleyip kişisel olarak ilgilensin.", goal: "Birebir geri kazanım" },
]);
export const rfmSegmenti = (r, f) => RFM_SEGMENTLER.find((s) => r >= s.r[0] && r <= s.r[1] && f >= s.f[0] && f <= s.f[1]) ?? null;

/**
 * referans gününe göre her kiralayanın R, F, M değeri ve puanı. Hiç geçerli kiralaması olmayan listede yoktur.
 * P18-E2: pencere yalnız F ve M'yi sınırlar. R, referansa kadarki BÜTÜN geçmişteki son kiralamadır; pencereyle değişmez.
 * Pencerede kiralaması olmayan kişi listede kalır: F = 0 kiralama (puan 1), M = 0 TL (puan 1).
 */
export function rfmHesapla(kiralamalar, referans, pencere = RFM_DONEM_GUN) {
  const basla = gunEkle(referans, -(pencere - 1));
  const m = new Map();
  for (const k of kiralamalar) {
    if (!k.valid || k.day > referans) continue;
    const o = m.get(k.renterId) ?? { customerId: k.renterId, lastDay: k.day, frequency: 0, monetaryKurus: 0 };
    if (k.day > o.lastDay) o.lastDay = k.day;
    if (k.day >= basla) {
      o.frequency += 1;
      o.monetaryKurus += k.net;
    }
    m.set(k.renterId, o);
  }
  for (const o of m.values()) {
    o.recencyDays = gunFarki(o.lastDay, referans);
    o.r = rPuani(o.recencyDays);
    o.f = fPuani(o.frequency);
    o.m = mPuani(o.monetaryKurus);
    o.segment = rfmSegmenti(o.r, o.f).code;
  }
  return m;
}

export function rfmOzeti(rfm, musteriSayisi) {
  const tum = [...rfm.values()];
  const ozet = (liste) => ({
    customers: liste.length,
    monetaryKurus: topla(liste, "monetaryKurus"),
    avgRecencyDays: liste.length ? Math.round(ortalama(liste.map((x) => x.recencyDays))) : null,
    avgFrequency: liste.length ? Math.round(ortalama(liste.map((x) => x.frequency)) * 10) / 10 : null,
    avgMonetaryKurus: liste.length ? Math.round(ortalama(liste.map((x) => x.monetaryKurus))) : null,
  });
  const matrix = [];
  for (let r = 5; r >= 1; r--) for (let f = 1; f <= 5; f++) {
    matrix.push({ r, f, segment: rfmSegmenti(r, f).code, ...ozet(tum.filter((x) => x.r === r && x.f === f)) });
  }
  return {
    total: tum.length,
    neverRented: musteriSayisi - tum.length,
    matrix,
    segments: RFM_SEGMENTLER.map((s) => {
      const o = ozet(tum.filter((x) => x.segment === s.code));
      return { ...s, ...o, share: oran1(o.customers, tum.length) };
    }),
    monetary: [5, 4, 3, 2, 1].map((p) => ({ score: p, customers: tum.filter((x) => x.m === p).length })),
  };
}

/* =========================== Kohort =========================== */

/**
 * İlk geçerli kiralamanın ayına göre kohort. Hücre: o ayda en az bir geçerli kiralaması olan kohort üyesi.
 * Gözlenemeyen (referanstan sonraki) aylar hücre olarak HİÇ dönmez; referans ayı bitmemişse partial: true.
 */
export function kohortHesapla(kiralamalar, kapsam) {
  const gecerli = kiralamalar.filter((k) => k.valid && k.day <= kapsam.bit);
  const ilk = ilkKiralamaGunleri(gecerli);
  const aylar = new Map(); // ay → Set(müşteri)
  for (const k of gecerli) {
    const a = k.day.slice(0, 7);
    if (!aylar.has(a)) aylar.set(a, new Set());
    aylar.get(a).add(k.renterId);
  }
  const uyeler = new Map();
  for (const [id, g] of ilk) {
    const a = g.slice(0, 7);
    if (!uyeler.has(a)) uyeler.set(a, []);
    uyeler.get(a).push(id);
  }
  if (!uyeler.size) return { cohorts: [], maxOffset: -1 };
  const ilkAy = [...uyeler.keys()].sort()[0];
  const tumAylar = ayListesi(ilkAy + "-01", kapsam.bit);
  const yarim = (ay) => aySonu(ay) > kapsam.bit || (ay + "-01" < kapsam.bas && ay === kapsam.bas.slice(0, 7));
  const cohorts = tumAylar.map((ay, i) => {
    const liste = uyeler.get(ay) ?? [];
    return {
      month: ay, size: liste.length, partial: yarim(ay),
      cells: tumAylar.slice(i).map((a, n) => {
        const donen = liste.filter((id) => aylar.get(a)?.has(id)).length;
        return { offset: n, month: a, customers: donen, rate: oran1(donen, liste.length), partial: yarim(a) };
      }),
    };
  });
  return { cohorts, maxOffset: tumAylar.length - 1 };
}

/* =========================== Kampanya atfı =========================== */

export const ATIF_GUN = 14;

/** Bir müşterinin bir kanaldaki izni, verilen anda. Kayıt yoksa izin YOKTUR. */
export function izinIndeksi(izinler) {
  const m = new Map();
  for (const z of izinler) {
    const a = `${z.customerId}|${z.channel}`;
    if (!m.has(a)) m.set(a, []);
    m.get(a).push(z);
  }
  for (const l of m.values()) l.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id - b.id));
  return (musteri, kanal, an) => {
    let son = null;
    for (const z of m.get(`${musteri}|${kanal}`) ?? []) if (z.createdAt <= an) son = z;
    return Boolean(son?.granted);
  };
}

/**
 * Son tıklama atfı. Bir kiralama yalnız BİR kampanyaya yazılır: oluşturulduğu andan önceki en son tıklama,
 * en çok 14 gün önce. Tıklamadan önce (ya da aynı anda) başlatılmış kiralama dönüşüm değildir.
 * Gönderim anında izni olmayan kişiye giden ileti erişime de atfa da girmez; ayrıca sayılır.
 */
export function kampanyaPerformansi({ campaigns, events, consents, rentals }) {
  const izinli = izinIndeksi(consents);
  const kanalOf = new Map(campaigns.map((c) => [c.id, c.channel]));
  const erisim = new Map(campaigns.map((c) => [c.id, new Set()]));
  const izinsiz = new Map(campaigns.map((c) => [c.id, 0]));
  for (const e of events) {
    if (e.kind !== "sent") continue;
    if (izinli(e.customerId, kanalOf.get(e.campaignId), e.at)) erisim.get(e.campaignId).add(e.customerId);
    else izinsiz.set(e.campaignId, izinsiz.get(e.campaignId) + 1);
  }
  const tik = new Map(campaigns.map((c) => [c.id, new Set()]));
  const musteriTik = new Map();
  for (const e of events) {
    if (e.kind !== "click" || !erisim.get(e.campaignId).has(e.customerId)) continue;
    tik.get(e.campaignId).add(e.customerId);
    if (!musteriTik.has(e.customerId)) musteriTik.set(e.customerId, []);
    musteriTik.get(e.customerId).push(e);
  }
  const atif = new Map(); // kiralama → { campaignId, clickAt }
  for (const k of rentals) {
    if (!k.valid) continue;
    let son = null;
    for (const e of musteriTik.get(k.renterId) ?? []) {
      const fark = Date.parse(k.createdAt) - Date.parse(e.at);
      if (fark > 0 && fark <= ATIF_GUN * 24 * SAAT && (!son || e.at > son.at || (e.at === son.at && e.id > son.id))) son = e;
    }
    if (son) atif.set(k.id, { campaignId: son.campaignId, clickAt: son.at, rental: k });
  }
  return {
    attribution: atif,
    campaigns: campaigns.map((c) => {
      const donusum = [...atif.values()].filter((a) => a.campaignId === c.id);
      const kisi = new Set(donusum.map((a) => a.rental.renterId));
      const iddia = events.filter((e) => e.kind === "conversion" && e.campaignId === c.id);
      return {
        ...c,
        reach: erisim.get(c.id).size, blockedWithoutConsent: izinsiz.get(c.id),
        engaged: tik.get(c.id).size, engagementRate: oran1(tik.get(c.id).size, erisim.get(c.id).size),
        conversions: donusum.length, convertingCustomers: kisi.size, conversionRate: oran1(kisi.size, erisim.get(c.id).size),
        attributedNetKurus: donusum.reduce((t, a) => t + a.rental.net, 0),
        attributedCommissionKurus: donusum.reduce((t, a) => t + a.rental.commission, 0),
        sourceClaims: iddia.length, rejectedClaims: iddia.filter((e) => atif.get(e.rentalId)?.campaignId !== c.id).length,
      };
    }),
  };
}

/** Oran için %95 Wilson aralığı. */
export function wilson(k, n) {
  if (!n) return null;
  const z = 1.96;
  const p = k / n;
  const b = 1 + (z * z) / n;
  const o = p + (z * z) / (2 * n);
  const s = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { rate: p, low: Math.max(0, (o - s) / b), high: Math.min(1, (o + s) / b) };
}

/** Sentetik performans tahmini: aynı kanaldaki geçmiş sentetik oranların izinli kitleye uygulanması. Gönderim yapmaz, ROI üretmez. */
export function kampanyaSimulasyonu({ audience, permitted, channel, performance, avgRentalKurus, commissionBp }) {
  const ayni = performance.filter((c) => c.channel === channel);
  const n = topla(ayni, "reach");
  const tik = wilson(topla(ayni, "engaged"), n);
  const don = wilson(topla(ayni, "convertingCustomers"), n);
  const aralik = (o) => (o ? { low: Math.floor(permitted * o.low), expected: Math.round(permitted * o.rate), high: Math.ceil(permitted * o.high) } : null);
  const donusum = aralik(don);
  const tutar = donusum && avgRentalKurus !== null ? Object.fromEntries(Object.entries(donusum).map(([k, v]) => [k, v * avgRentalKurus])) : null;
  return {
    audience, permitted, excludedWithoutConsent: audience - permitted,
    basis: { campaigns: ayni.length, reach: n },
    engaged: aralik(tik), converting: donusum, netVolumeKurus: tutar,
    commissionKurus: tutar ? Object.fromEntries(Object.entries(tutar).map(([k, v]) => [k, Math.floor((v * commissionBp + 5000) / 10000)])) : null,
  };
}

/* =========================== P18-E: segment karşılaştırması, pasifleşme, geliştirme =========================== */

export const DONUS_GUN = 30;
export const KARSILASTIRMA_SEGMENTLERI = Object.freeze(["champions", "at_risk"]);

/**
 * P18-E3 · Segment karşılaştırması (sınıf görevi). Bir sentetik kampanya için:
 * - Segment, kampanya başlangıcından bir gün önceki RFM'dir (365 gün): teklif sonradan segmenti değiştirmez.
 * - Teklif alan: kampanyanın gönderimini, gönderim anında izinli olarak alan segment üyesi.
 *   Teklif almayan: bu kampanyadan hiç gönderim almamış segment üyesi. İzinsiz gönderim alanlar iki gruba da girmez.
 * - 30 günlük dönüş: kampanya başlangıcından itibaren 30 gün içinde (başlangıç dahil) OLUŞTURULMUŞ ve geçerli olan en az bir kiralama.
 * - Dönen başına maliyet: teklif başına maliyet × teklif alan kişi ÷ teklif alan gruptan dönen kişi.
 *   Maliyet girilmemişse null ("hesaplanamaz"); planlanan bütçe harcama sayılmaz.
 * Gruplar rastgele ayrılmadığı için fark kampanyanın ETKİSİ değildir; yalnız karşılaştırmadır.
 */
export function segmentKarsilastirmasi({ rentals, campaign, events, consents, kapsamBit, teklifMaliyetiKurus = null, segmentler = KARSILASTIRMA_SEGMENTLERI }) {
  const ref = gunEkle(campaign.start, -1);
  const rfm = rfmHesapla(rentals, ref);
  const izinli = izinIndeksi(consents);
  const alan = new Set();
  const izinsiz = new Set();
  for (const e of events) {
    if (e.kind !== "sent" || e.campaignId !== campaign.id) continue;
    (izinli(e.customerId, campaign.channel, e.at) ? alan : izinsiz).add(e.customerId);
  }
  const pencereBit = gunEkle(campaign.start, DONUS_GUN - 1);
  const donen = new Set(rentals.filter((r) => r.valid && r.createdAt && trGun(r.createdAt) >= campaign.start && trGun(r.createdAt) <= pencereBit).map((r) => r.renterId));
  const grup = (liste) => {
    const d = liste.filter((id) => donen.has(id)).length;
    const w = wilson(d, liste.length);
    return { customers: liste.length, returned: d, rate: oran1(d, liste.length), low: w ? Math.round(w.low * 1000) / 10 : null, high: w ? Math.round(w.high * 1000) / 10 : null };
  };
  return {
    asOf: ref, window: { start: campaign.start, end: pencereBit, days: DONUS_GUN, complete: pencereBit <= kapsamBit },
    segments: segmentler.map((kod) => {
      const uye = [...rfm.values()].filter((x) => x.segment === kod).map((x) => x.customerId);
      const a = grup(uye.filter((id) => alan.has(id)));
      const b = grup(uye.filter((id) => !alan.has(id) && !izinsiz.has(id)));
      const maliyet = teklifMaliyetiKurus === null ? null : teklifMaliyetiKurus * a.customers;
      return {
        code: kod, label: RFM_SEGMENTLER.find((s) => s.code === kod).label, members: uye.length, excludedWithoutConsent: uye.filter((id) => izinsiz.has(id)).length,
        offered: a, notOffered: b,
        differencePoints: a.rate === null || b.rate === null ? null : Math.round((a.rate - b.rate) * 10) / 10,
        costKurus: maliyet,
        costPerReturnerKurus: maliyet === null || !a.returned ? null : Math.round(maliyet / a.returned),
        costReason: maliyet === null ? "Maliyet girilmedi" : !a.returned ? "Teklif alan gruptan dönen yok" : null,
      };
    }),
  };
}
const trGun = (iso) => new Date(Date.parse(iso) + 3 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * P18-E4 · Pasifleşme sinyali. RFM'nin YERİNE değil, yanında; tahmin değil, kuraldır.
 * Beklenen aralık:
 *   - kişisel: en az 3 geçerli kiralaması olan kişinin kendi ortalama aralığı (ilk–son gün ÷ (kiralama − 1));
 *   - yoksa kategori: son kiralamasının kategorisinde, ardışık iki geçerli kiralama arasındaki günlerin ortancası
 *     (en az 5 aralık varsa; yoksa ölçülemez).
 * Durum: son kiralamadan bu yana geçen gün ≤ 1,5 × beklenen → "within"; ≤ 2 × → "late"; daha fazla → "signal".
 * Beklenen aralık hesaplanamıyorsa "unmeasured". Aralık en az 7 gün kabul edilir (çok sık kiralayanda gürültüyü önler).
 */
export const PASIF_KURAL = Object.freeze({ kisiselEnAz: 3, kategoriEnAzAralik: 5, gec: 1.5, sinyal: 2, enKisaAralik: 7 });
export function pasiflesmeSinyali(kiralamalar, referans) {
  const kisi = new Map();
  for (const k of kiralamalar) {
    if (!k.valid || k.day > referans) continue;
    if (!kisi.has(k.renterId)) kisi.set(k.renterId, []);
    kisi.get(k.renterId).push(k);
  }
  const anaKategori = (k) => k.items[0]?.category ?? null;
  const kategoriAralik = new Map();
  for (const l of kisi.values()) {
    l.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id));
    for (let i = 1; i < l.length; i++) {
      const c = anaKategori(l[i]);
      if (!kategoriAralik.has(c)) kategoriAralik.set(c, []);
      kategoriAralik.get(c).push(gunFarki(l[i - 1].day, l[i].day));
    }
  }
  const ortanca = (d) => {
    const x = [...d].sort((a, b) => a - b);
    const m = x.length >> 1;
    return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2;
  };
  const categories = [...kategoriAralik].filter(([c]) => c !== null).map(([c, d]) => ({ category: c, gaps: d.length, medianDays: d.length >= PASIF_KURAL.kategoriEnAzAralik ? ortanca(d) : null }))
    .sort((a, b) => a.category.localeCompare(b.category, "tr"));
  const katBeklenen = new Map(categories.map((c) => [c.category, c.medianDays]));
  const customers = [...kisi].map(([id, l]) => {
    const son = l.at(-1);
    const gecen = gunFarki(son.day, referans);
    const kisisel = l.length >= PASIF_KURAL.kisiselEnAz ? Math.round((gunFarki(l[0].day, son.day) / (l.length - 1)) * 10) / 10 : null;
    const kategori = anaKategori(son);
    const ham = kisisel ?? katBeklenen.get(kategori) ?? null;
    const beklenen = ham === null ? null : Math.max(ham, PASIF_KURAL.enKisaAralik);
    const oran = beklenen === null ? null : Math.round((gecen / beklenen) * 100) / 100;
    const state = oran === null ? "unmeasured" : oran <= PASIF_KURAL.gec ? "within" : oran <= PASIF_KURAL.sinyal ? "late" : "signal";
    return { customerId: id, validRentals: l.length, lastDay: son.day, daysSinceLast: gecen, category: kategori, basis: kisisel !== null ? "personal" : ham !== null ? "category" : null, expectedDays: beklenen, ratio: oran, state };
  });
  const say = (st) => customers.filter((c) => c.state === st).length;
  return { asOf: referans, rule: PASIF_KURAL, categories, customers, summary: { total: customers.length, within: say("within"), late: say("late"), signal: say("signal"), unmeasured: say("unmeasured") } };
}

/**
 * P18-E5 · Geliştirme ölçüleri (dönemin geçerli kiralamaları, iade günü kuralı).
 * Çok kalemli kiralama oranı = en az 2 eşyalı geçerli kiralama ÷ geçerli kiralama.
 * Tamamlayıcı eşya önerisinin kabulü (yalnız sentetik):
 *   Öneri gösterim kaydı tutulmaz. Varsayım: TAMAMLAYICI kuralındaki bir eşya türünü içeren her geçerli kiralama bir öneri fırsatıdır.
 *   Kabul: aynı kiralamada o türün tamamlayıcılarından biri de vardır. Oran = kabul ÷ fırsat.
 *   Eşya türü, sentetik ilan başlığının " · " öncesidir ("Uyku tulumu · Elif 2" → "Uyku tulumu").
 */
export const TAMAMLAYICI = Object.freeze({
  "4 kişilik çadır": ["Uyku tulumu", "Şişme yatak", "Kamp masası", "Katlanır kamp sandalyesi"],
  "Uyku tulumu": ["4 kişilik çadır", "Şişme yatak"],
  "Şişme yatak": ["4 kişilik çadır", "Uyku tulumu"],
  "Kamp masası": ["Katlanır kamp sandalyesi", "4 kişilik çadır"],
  "Katlanır kamp sandalyesi": ["Kamp masası", "4 kişilik çadır"],
  "Akülü matkap": ["Katlanır merdiven"],
  "Darbeli matkap": ["Katlanır merdiven"],
  "Şarjlı vidalama": ["Katlanır merdiven"],
  "Katlanır merdiven": ["Akülü matkap", "Darbeli matkap", "Şarjlı vidalama"],
  "Fotoğraf tripodu": ["Ring light"],
  "Ring light": ["Fotoğraf tripodu"],
  "Taşınabilir projeksiyon": ["Taşınabilir hoparlör"],
  "Taşınabilir hoparlör": ["Taşınabilir projeksiyon"],
  "Halı yıkama makinesi": ["Elektrikli süpürge"],
  "Elektrikli süpürge": ["Halı yıkama makinesi"],
});
export const esyaTuru = (baslik) => String(baslik ?? "").split(" · ")[0].trim();
export function gelistirmeOlculeri(veri, f, kaynak) {
  const secili = donemSec(veri.rentals, f);
  const cok = secili.filter((k) => k.items.length >= 2).length;
  let firsat = 0;
  let kabul = 0;
  const ciftler = new Map();
  // Birleşik görünümde de yalnız ders kiralamalarından hesaplanır: sitede tamamlayıcı öneri gösterilmiyor
  const oneriVar = kaynak === "synthetic" || (kaynak === "all" && veri.rentals.some((r) => r.source === "synthetic"));
  if (oneriVar) {
    for (const k of secili) {
      if (kaynak === "all" && k.source !== "synthetic") continue;
      const turler = k.items.map((i) => esyaTuru(i.title));
      const adaylar = turler.filter((t) => TAMAMLAYICI[t]);
      if (!adaylar.length) continue;
      firsat += 1;
      const eslesen = adaylar.flatMap((t) => TAMAMLAYICI[t].filter((u) => turler.includes(u)).map((u) => [t, u].sort((a, b) => a.localeCompare(b, "tr")).join(" + ")));
      if (eslesen.length) {
        kabul += 1;
        for (const c of new Set(eslesen)) ciftler.set(c, (ciftler.get(c) ?? 0) + 1);
      }
    }
  }
  return {
    multiItem: { rentals: secili.length, multiItemRentals: cok, rate: oran1(cok, secili.length) },
    complement: oneriVar
      ? { opportunities: firsat, accepted: kabul, rate: oran1(kabul, firsat), pairs: [...ciftler].map(([pair, rentals]) => ({ pair, rentals })).sort((a, b) => b.rentals - a.rentals || a.pair.localeCompare(b.pair, "tr")), reason: null }
      : { opportunities: null, accepted: null, rate: null, pairs: [], reason: "Web sitesinde tamamlayıcı öneri gösterilmiyor ve öneri kaydı tutulmuyor; ölçü yalnız sentetik veride hesaplanır." },
  };
}

