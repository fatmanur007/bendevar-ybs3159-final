/* =====================================================================
   Teslim ve iade takvimi (backend/lib/crm-takvim.js) · P18-D1–D3
   ---------------------------------------------------------------------
   Kaynak, crm_v_rentals üzerinden okunan kiralamalardır (web ve sentetik ayrı); ikinci bir kiralama kaydı yoktur.
   Her kiralama iki olay verir: teslim (alış günü, start_date) ve iade (end_date). Günler Türkiye günüdür.
   Saat yalnız web kiralamasının planlanan teslim/iade anından gelir; yoksa olay "gün boyu"dur, saat uydurulmaz.
   Aktiflik:  iptal edilen, reddedilen ve süresi dolan kayıtlar aktif kiralama sayılmaz ve varsayılan görünümde yoktur.
              Durum süzgeciyle açıkça seçilirlerse "aktif değil" işaretiyle görünürler.
   Gecikme:   "Kirada" (in_progress) durumundaki kiralamanın iade günü bugünden önceyse iade gecikmiştir
              (Bugünün işleri ekranıyla aynı kural).
   ===================================================================== */

import { gunEkle } from "./tarih.js";

export const AKTIF_DURUMLAR = Object.freeze(["pending", "approved", "confirmed", "in_progress", "completed"]);
export const PASIF_DURUMLAR = Object.freeze(["cancelled", "rejected", "expired"]);
/** Takvimde tarih çakışması aranan durumlar: eşyanın gerçekten ayrıldığı kiralamalar (veri tabanı tetikleyicisiyle aynı küme). */
export const KESIN_DURUMLAR = Object.freeze(["confirmed", "in_progress", "completed"]);

export const TESLIM_TURLERI = Object.freeze({ renter_pickup: "Kiracı gelip alır", owner_delivery: "Sahibi getirir", undecided: "Kararlaştırılmadı" });
export const IADE_TURLERI = Object.freeze({ renter_return: "Kiracı geri getirir", owner_collect: "Sahibi gelip alır", undecided: "Kararlaştırılmadı" });
export const BELIRTILMEMIS = "unspecified";

const sade = (v) => String(v ?? "").toLocaleLowerCase("tr").trim();

/**
 * Süzgeçten geçen kiralamaların takvim olayları.
 * @param kiralamalar crm-veri biçimi (k.veri.rentals)
 * @param o.bas,o.bit  gösterilen aralık (Türkiye günleri, ikisi dahil)
 * @param o.bugun      Türkiye günü
 * @param o.ad         müşteri id → { id, name, code }
 * @param o.plan       web kiralama id → { pickup_planned_at, return_planned_at }
 * @param o.teslim     web kiralama id → { delivery, return } (en son kayıt; yoksa Belirtilmemiş)
 * @param o.suzgec     { status, category, owner, renter, delivery, return }
 */
export function takvimOlaylari(kiralamalar, { bas, bit, bugun, ad, plan = new Map(), teslim = new Map(), suzgec = {} }) {
  const hafta = gunEkle(bugun, 7);
  // Bugünün işleri ekranıyla aynı kural: kesinleşmiş kiralamanın teslimi ve kirada olanın iadesi, bugünden 7 gün içinde
  const yaklasanTeslim = (r) => r.status === "confirmed" && r.start >= bugun && r.start <= hafta;
  const yaklasanIade = (r) => r.status === "in_progress" && r.end >= bugun && r.end <= hafta;
  const kisiUyar = (id, aranan) => {
    if (!aranan) return true;
    const m = ad.get(id);
    const a = sade(aranan);
    return Boolean(m) && (sade(m.name).includes(a) || sade(m.code) === a || sade(m.code).replace("bv-m", "") === a.replace("bv-m", ""));
  };
  const secili = kiralamalar.filter((r) =>
    (suzgec.status ? r.status === suzgec.status : AKTIF_DURUMLAR.includes(r.status))
    && (!suzgec.category || r.items.some((i) => i.category === suzgec.category))
    && kisiUyar(r.ownerId, suzgec.owner) && kisiUyar(r.renterId, suzgec.renter)
    && (!suzgec.delivery || (teslim.get(r.id)?.delivery ?? BELIRTILMEMIS) === suzgec.delivery)
    && (!suzgec.return || (teslim.get(r.id)?.return ?? BELIRTILMEMIS) === suzgec.return));

  const olaylar = [];
  for (const r of secili) {
    const aktif = AKTIF_DURUMLAR.includes(r.status);
    const gecikti = r.status === "in_progress" && r.end < bugun;
    const p = plan.get(r.id);
    const t = teslim.get(r.id);
    const ortak = {
      rentalId: r.id, reference: r.reference, title: r.title, status: r.status, active: aktif,
      renter: ad.get(r.renterId) ?? null, owner: ad.get(r.ownerId) ?? null, categories: [...new Set(r.items.map((i) => i.category).filter(Boolean))],
      start: r.start, end: r.end, dispute: r.dispute ?? null,
      deliveryMethod: t?.delivery ?? BELIRTILMEMIS, returnMethod: t?.return ?? BELIRTILMEMIS,
    };
    if (r.start >= bas && r.start <= bit) {
      olaylar.push({
        ...ortak, kind: "pickup", day: r.start, at: p?.pickup_planned_at ?? null,
        upcoming: yaklasanTeslim(r), overdue: false,
      });
    }
    if (r.end >= bas && r.end <= bit) {
      olaylar.push({
        ...ortak, kind: "return", day: r.end, at: p?.return_planned_at ?? null,
        upcoming: yaklasanIade(r), overdue: gecikti,
      });
    }
  }
  // Gün içinde: saatli olaylar saat sırasıyla, gün boyu olanlar sonda; aynı anda teslim iadeden önce
  olaylar.sort((a, b) => a.day.localeCompare(b.day) || (a.at ? 0 : 1) - (b.at ? 0 : 1) || String(a.at ?? "").localeCompare(String(b.at ?? "")) || (a.kind === b.kind ? a.rentalId - b.rentalId : a.kind === "pickup" ? -1 : 1));

  // Gecikmiş iade, iade günü aralığın dışında kalsa da (geçmişte) özetten kaybolmasın
  const geciken = secili.filter((r) => r.status === "in_progress" && r.end < bugun);
  return {
    events: olaylar,
    summary: {
      rentals: new Set(olaylar.map((e) => e.rentalId)).size, // aralıkta teslimi ya da iadesi olan kiralama
      pickups: olaylar.filter((e) => e.kind === "pickup").length,
      returns: olaylar.filter((e) => e.kind === "return").length,
      // Gösterilen aralıktan bağımsız: her zaman bugünden itibaren 7 gün (süzgeçler uygulanır)
      upcomingPickups: secili.filter(yaklasanTeslim).length,
      upcomingReturns: secili.filter(yaklasanIade).length,
      overdueReturns: geciken.length,
      pending: secili.filter((r) => r.status === "pending").length,
      confirmed: secili.filter((r) => r.status === "confirmed").length,
    },
    overdue: geciken.map((r) => ({ rentalId: r.id, reference: r.reference, title: r.title, end: r.end, renter: ad.get(r.renterId) ?? null, daysLate: gunFarkiBasit(r.end, bugun) })),
  };
}

const gunFarkiBasit = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

/**
 * Kesinleşmiş kiralamalar arasında aynı eşyada tarih çakışması (yarı açık aralık: iade günü yeni teslim günü olabilir).
 * Web tarafında veri tabanı tetikleyicisi zaten engeller; bu denetim iki kaynağı da gösterir ve test eder.
 */
export function cakismalar(kiralamalar) {
  const esya = new Map();
  for (const r of kiralamalar) {
    if (!KESIN_DURUMLAR.includes(r.status)) continue;
    for (const i of r.items) {
      if (!esya.has(i.listingId)) esya.set(i.listingId, []);
      esya.get(i.listingId).push(r);
    }
  }
  const bulunan = [];
  for (const [listingId, l] of esya) {
    l.sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length && l[j].start < l[i].end; j++) bulunan.push({ listingId, rentals: [l[i].id, l[j].id] });
    }
  }
  return bulunan;
}
