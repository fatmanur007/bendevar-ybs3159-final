/* =====================================================================
   CRM göstergelerinin TEK hesabı (backend/lib/crm-gosterge.js)
   ---------------------------------------------------------------------
   Müşteri, kiralama, eşya, ilan ve destek sayılarını iki CRM ekranı da buradan alır (GET /api/crm/indicators);
   aynı gösterge farklı sayfada farklı çıkamaz. Sayılar her istekte veritabanı kayıtlarından hesaplanır, saklanmaz.

   Çift sayım yoktur: her kayıt tek bir kovaya girer.
     Kiralama  bekleyen + teslim bekleyen + aktif + tamamlanan + iptal = toplam        (geciken, aktifin içindedir)
     Eşya      kirada + bakımda + kiralamaya açık + pasif = toplam
     İlan      yayında + onay bekleyen + düzeltme istenen + reddedilen + askıda + pasif = toplam
     Destek    yanıt bekleyen + işlemde + çözümlenen + kapatılan = toplam              (açık = ilk ikisi)
   Eşya ve ilan ayrı sayılır: ilan yayın kaydıdır, eşya fiziksel üründür; bir eşyanın birden çok ilanı olabilir
   (lib/crm-esya.js). Silinen (deleted_at) ve kaldırılan kayıtlar hiçbirine girmez.
   Gelir yalnız geçerli kiralamadan gelir (tamamlanmış, ödemesi alınmış, net > 0); iade düşülmüştür.
   Dönem, bütün ekranlarda aynı kuralla uygulanır (Türkiye günü, iki uç dahil): kayıtlar açılış gününe, gelir ve "dönemde
   tamamlanan" iade gününe, çözüm sayısı ve süresi çözüm gününe göre. Müşteride dönem kayıt günüdür; kartların tamamı o
   günlerde kaydolan kişileri anlatır, müşteri listesiyle aynı kişilerdir.
   ===================================================================== */

import { konuUyar } from "./basvuru.js";
import { talepAsamasi } from "./destek-durum.js";
import { trGunu } from "./crm-veri.js";
import { grup, kategoriUyar } from "./crm-esya.js";
import { gunEkle, gunFarki } from "./tarih.js";

const BEKLEYEN = ["pending", "approved"];
const IPTAL = ["cancelled", "rejected", "expired"];
const saat1 = (l) => (l.length ? Math.round((l.reduce((t, x) => t + x, 0) / l.length / 3600000) * 10) / 10 : null);
const oran = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : null);
const say = (l, f) => l.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
const topla = (l, f) => l.reduce((t, x) => t + f(x), 0);

function dagilim(liste, al) {
  const m = new Map();
  for (const x of liste) for (const k of [al(x)].flat()) m.set(k ?? null, (m.get(k ?? null) ?? 0) + 1);
  return [...m].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key), "tr"));
}

/**
 * Günlük (dönem en çok 62 günse dönemin kendisi, değilse son 30 gün) ve aylık (son 12 ay) sayılar.
 * seriler: { ad: [gün | [gün, tutar], …] } — her seri aynı eksende toplanır; gün tek başınaysa 1 sayılır, boş gün 0 yazılır.
 */
export function egilim(seriler, { ilk, bas, bit }) {
  const kur = (anahtarlar, kes) => {
    const say_ = Object.fromEntries(Object.entries(seriler).map(([ad, gunler]) => {
      const m = new Map();
      for (const [g, n] of gunler) m.set(g.slice(0, kes), (m.get(g.slice(0, kes)) ?? 0) + n);
      return [ad, m];
    }));
    return anahtarlar.map((k) => ({ key: k, ...Object.fromEntries(Object.keys(seriler).map((ad) => [ad, say_[ad].get(k) ?? 0])) }));
  };
  const g0 = bas && gunFarki(bas, bit) < 62 ? bas : gunEkle(bit, -29);
  const gunler = [];
  for (let g = g0; g <= bit; g = gunEkle(g, 1)) gunler.push(g);
  const aylar = [];
  const enIlk = (bas ?? ilk ?? bit).slice(0, 7);
  for (let ay = bit.slice(0, 7); aylar.length < 12 && ay >= enIlk; ay = gunEkle(ay + "-01", -1).slice(0, 7)) aylar.unshift(ay);
  const icinde = (g) => (!bas || g >= bas) && g <= bit;
  seriler = Object.fromEntries(Object.entries(seriler).map(([ad, l]) => [ad, l.map((x) => (Array.isArray(x) ? x : [x, 1])).filter(([g]) => g && icinde(g))]));
  return { daily: kur(gunler, 10), monthly: kur(aylar, 7) };
}

/**
 * veri: kaynakAl(...).veri · musteriler: crm.musteriler() · ilanlar: ctx.crmIlanlar(...) · esyaListesi, kirada: ctx.crmEsyalar(...)
 * kategori: eşya kategorisi · konu: destek talebinin konusu (ikisi ayrı listelerdir)
 * tarihAlani: kiralamada dönemin uygulandığı gün (created | start | end | completed); liste süzgeciyle aynıdır
 */
export function gostergeler({ veri, musteriler, ilanlar, segmentler, esyaListesi, kirada, bugun, ilkGun, bas = null, bit = null, kategori = null, kanal = null, tarihAlani = "created", konu = null }) {
  const son = bit ?? bugun;
  const icinde = (g) => Boolean(g) && (!bas || g >= bas) && (!bit || g <= bit);
  const acilis = (x) => icinde(trGunu(x.createdAt));
  const eksen = { ilk: ilkGun, bas, bit: son };

  const customers = () => {
    const l = musteriler.filter(acilis);
    const secili = new Set(l.map((m) => m.id));
    const gecerli = veri.rentals.filter((r) => r.valid && (secili.has(r.renterId) || (!bas && !bit)));
    const kisi = new Map();
    for (const r of gecerli) if (r.renterId !== null) kisi.set(r.renterId, (kisi.get(r.renterId) ?? 0) + 1);
    const yeni = bas ? l : l.filter((m) => trGunu(m.createdAt) >= gunEkle(son, -29));
    const segment = [...segmentler.map((s) => ({ code: s.code, label: s.label })), { code: null, label: "Kiralaması yok" }]
      .map((s) => ({ ...s, count: say(l, (m) => (segmentler.some((x) => x.code === m.segment) ? m.segment : null) === s.code) }));
    return {
      total: l.length, new: yeni.length, newWindow: bas ? "period" : "last30",
      active: say(l, (m) => m.lifecycle === "active"), repeat: [...kisi.values()].filter((n) => n >= 2).length, renters: kisi.size,
      champions: segment.find((s) => s.code === "champions")?.count ?? 0, segments: segment,
      netSpendKurus: topla(gecerli, (r) => r.net), rentalsPerRenter: kisi.size ? Math.round((gecerli.length * 10) / kisi.size) / 10 : null,
      trend: egilim({ customers: l.map((m) => trGunu(m.createdAt)) }, eksen),
    };
  };

  const kiraUyar = (r) => (!kanal || r.channel === kanal) && (!kategori || r.items.some((i) => kategoriUyar(i.category, kategori)));
  const kiraGunu = { created: (r) => trGunu(r.createdAt), start: (r) => r.start, end: (r) => r.end, completed: (r) => r.day }[tarihAlani];
  const rentals = () => {
    const l = veri.rentals.filter((r) => (!bas && !bit ? true : icinde(kiraGunu(r))) && kiraUyar(r));
    const biten = veri.rentals.filter((r) => r.status === "completed" && icinde(r.day) && kiraUyar(r));
    const gecerli = biten.filter((r) => r.valid);
    const kalem = gecerli.flatMap((r) => r.items.filter((i) => kategoriUyar(i.category, kategori)));
    const d = (s) => say(l, (r) => r.status === s);
    return {
      total: l.length, pending: say(l, (r) => BEKLEYEN.includes(r.status)), upcoming: d("confirmed"), active: d("in_progress"),
      overdue: say(l, (r) => r.status === "in_progress" && r.end < bugun), completed: d("completed"), cancelled: say(l, (r) => IPTAL.includes(r.status)),
      cancelledParts: { cancelled: d("cancelled"), rejected: d("rejected"), expired: d("expired") },
      completedInPeriod: biten.length, paidRentals: gecerli.length, netVolumeKurus: topla(kalem, (i) => i.net), commissionKurus: topla(kalem, (i) => i.commission),
      categories: dagilim(l, (r) => [...new Set(r.items.map((i) => grup(i.category)))]),
      trend: egilim({ created: l.map((r) => trGunu(r.createdAt)), completed: biten.map((r) => r.day) }, eksen),
    };
  };

  const kayitlar = ilanlar.filter((x) => x.status !== "removed" && acilis(x) && kategoriUyar(x.category, kategori));
  const items = () => {
    const l = esyaListesi.filter((x) => acilis(x) && kategoriUyar(x.category, kategori));
    const d = (s) => say(l, (x) => x.state === s);
    const n = { rented: d("rented"), maintenance: d("maintenance"), available: d("available"), passive: d("passive") };
    // En çok kiralanan: dönemin geçerli kiralamaları, eşyanın bütün ilanlarından toplanır
    const kira = new Map();
    for (const r of veri.rentals) if (r.valid && icinde(r.day)) for (const i of r.items) kira.set(i.listingId, (kira.get(i.listingId) ?? 0) + 1);
    const top = esyaListesi.filter((x) => kategoriUyar(x.category, kategori)).map((x) => ({ id: x.id, title: x.title, category: x.category, listings: x.listings.length, rentals: topla(x.listings, (i) => kira.get(i.id) ?? 0) }));
    return {
      total: l.length, active: say(l, (x) => x.active), ...n, utilizationRate: oran(n.rented, n.rented + n.available + n.maintenance),
      listings: topla(l, (x) => x.listings.length), multiListed: say(l, (x) => x.listings.length > 1),
      categories: dagilim(l, (x) => x.category), top: top.filter((x) => x.rentals).sort((a, b) => b.rentals - a.rentals || a.id - b.id).slice(0, 5),
      trend: egilim({ created: l.map((x) => trGunu(x.createdAt)) }, eksen),
    };
  };

  const listings = () => {
    const d = (s) => say(kayitlar, (x) => !x.needsChanges && x.status === s);
    return {
      total: kayitlar.length, published: d("published"), pending: d("pending_review"), changes: say(kayitlar, (x) => x.needsChanges), rejected: d("rejected"),
      suspended: d("suspended"), passive: d("paused") + d("draft") + d("archived"), passiveParts: { paused: d("paused"), draft: d("draft"), archived: d("archived") },
      rented: say(kayitlar, (x) => kirada.has(x.id)),
      categories: dagilim(kayitlar, (x) => grup(x.category)), trend: egilim({ created: kayitlar.map((x) => trGunu(x.createdAt)) }, eksen),
    };
  };

  const support = () => {
    const l = veri.tickets.filter((t) => acilis(t) && (!konu || konuUyar(t.category, konu)));
    const cozulen = veri.tickets.filter((t) => t.resolvedAt && icinde(trGunu(t.resolvedAt)) && (!konu || konuUyar(t.category, konu)));
    const a = dagilim(l, talepAsamasi);
    const d = (...s) => topla(a.filter((x) => s.includes(x.key)), (x) => x.count);
    const waiting = d("new", "awaiting_reply");
    const processing = d("reviewing", "waiting_user");
    return {
      total: l.length, open: waiting + processing, waiting, processing, resolved: d("resolved"), closed: d("closed"), resolvedInPeriod: cozulen.length,
      avgResolutionHours: saat1(cozulen.map((t) => Date.parse(t.resolvedAt) - Date.parse(t.createdAt))),
      categories: dagilim(l, (t) => t.category), trend: egilim({ created: l.map((t) => trGunu(t.createdAt)), resolved: cozulen.map((t) => trGunu(t.resolvedAt)) }, eksen),
    };
  };

  /** Analitik ekranının eğilimleri. Kiralama ve gelir kanala ve kategoriye uyar; tanımlar modül kartlarıyla aynıdır. */
  const analytics = () => {
    const k = rentals();
    const biten = veri.rentals.filter((r) => r.valid && icinde(r.day) && kiraUyar(r));
    const kalem = biten.flatMap((r) => r.items.filter((i) => kategoriUyar(i.category, kategori)).map((i) => [r.day, i]));
    const istek = new Map();
    for (const r of veri.rentals) if (kiraUyar(r) && acilis(r)) for (const i of r.items) {
      const o = istek.get(i.listingId) ?? { requests: 0, completed: 0, lost: 0 };
      o.requests += 1;
      if (r.status === "completed") o.completed += 1;
      if (IPTAL.includes(r.status)) o.lost += 1;
      istek.set(i.listingId, o);
    }
    const performans = ilanlar.filter((x) => x.status !== "removed" && istek.has(x.id) && kategoriUyar(x.category, kategori)).map((x) => ({ id: x.id, title: x.title, category: grup(x.category), ...istek.get(x.id) }));
    return {
      rentals: { total: k.total, completed: k.completedInPeriod, trend: k.trend },
      revenue: { netVolumeKurus: k.netVolumeKurus, commissionKurus: k.commissionKurus, trend: egilim({ netVolumeKurus: kalem.map(([g, i]) => [g, i.net]), commissionKurus: kalem.map(([g, i]) => [g, i.commission]) }, eksen) },
      customers: { new: say(musteriler, acilis), trend: egilim({ customers: musteriler.filter(acilis).map((m) => trGunu(m.createdAt)) }, eksen) },
      listings: { new: kayitlar.length, trend: egilim({ created: kayitlar.map((x) => trGunu(x.createdAt)) }, eksen) },
      topItems: items().top,
      listingPerformance: performans.sort((a, b) => b.requests - a.requests || b.completed - a.completed || a.id - b.id).slice(0, 8).map((x) => ({ ...x, completionRate: oran(x.completed, x.completed + x.lost) })),
      support: (({ total, resolvedInPeriod, trend }) => ({ total, resolved: resolvedInPeriod, trend }))(support()),
    };
  };

  /** Dönem içindeki akış: Genel bakış kartlarının alt satırı. */
  const flows = () => {
    const k = rentals();
    return {
      customers: say(musteriler, acilis), rentals: k.total, completedRentals: k.completedInPeriod, paidRentals: k.paidRentals, netVolumeKurus: k.netVolumeKurus, commissionKurus: k.commissionKurus,
      items: say(esyaListesi, (x) => acilis(x) && kategoriUyar(x.category, kategori)), listings: kayitlar.length, tickets: say(veri.tickets, acilis), resolvedTickets: say(veri.tickets, (t) => t.resolvedAt && icinde(trGunu(t.resolvedAt))),
    };
  };
  return { customers, rentals, items, listings, support, analytics, flows };
}
