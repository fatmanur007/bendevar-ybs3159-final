/* =====================================================================
   Vitrin uçları (backend/routes/vitrin.js) · 2026-12-25
   ---------------------------------------------------------------------
   GET /api/vitrin/bugun        bugün teslim alınabilen ilanlar (ana sayfa)
   GET /api/konseptler          galeri konseptleri: uygun ilan sayısı ve ücret aralığı
   GET /api/galeri/esyalar      galeri sahnelerindeki eşyaların her birine uyan yayındaki ilan (yoksa null)
   GET /api/konseptler/:slug    konseptin ihtiyaçları ve her birine uyan ilanlar (?alis&iade)
   GET /api/plan/hesap          seçilen ilanların toplamı (?ilanlar=1,2&alis&iade)

   Plan bir rezervasyon değildir: hiçbir kayıt yazılmaz, gün tutulmaz. Her ilanın
   sahibi ayrıdır; talep her ilan için kendi sayfasından gönderilir.
   Hepsi salt okur; kiralanabilirlik backend/lib/secki.js'te hesaplanır.
   ===================================================================== */

import { disFiyat, fiyatDokumu } from "../lib/kiralama.js";
import { KONSEPTLER, SAHNE_ESYALARI } from "../lib/konsept.js";
import { kuralaUyar, seckiServisi } from "../lib/secki.js";
import { bugunTR, gecerliTarih, gunFarki } from "../lib/tarih.js";
import { notFound, validationError } from "../lib/util.js";

const SINIR = { rateLimit: { max: 120, timeWindow: 60 * 1000 } };
const VITRIN_ADEDI = 5;
const PLAN_SINIRI = 20;
const EN_UZAK_GUN = 365;
const tek = (v) => String((Array.isArray(v) ? v[0] : v) ?? "");

export async function vitrinRoutes(app, { ctx }) {
  const { db, config } = ctx;
  const secki = seckiServisi(db);

  /** ?alis&iade: ikisi birlikte ya da hiçbiri. Dönen: { bas, bit, gun } ya da hepsi null. */
  function gunler(q, zorunlu = false) {
    const bas = tek(q?.alis);
    const bit = tek(q?.iade);
    if (!bas && !bit && !zorunlu) return { bas: null, bit: null, gun: null };
    const f = {};
    const bugun = bugunTR();
    if (!gecerliTarih(bas) || bas < bugun || gunFarki(bugun, bas) > EN_UZAK_GUN) f.alis = "Alış günü bugün ya da sonrası olmalı (en çok bir yıl).";
    if (!gecerliTarih(bit) || (!f.alis && (bit <= bas || gunFarki(bas, bit) > EN_UZAK_GUN))) f.iade = "İade, alıştan en az bir gün sonra olmalı.";
    if (Object.keys(f).length) throw validationError(f);
    return { bas, bit, gun: gunFarki(bas, bit) };
  }
  /** Bir ihtiyaca uyan ilanlar: seçilen günlerde uygun olan önce, sonra puanı yüksek ve ücreti düşük olan. */
  function uyanlar(ilanlar, kural, t) {
    return ilanlar.filter((l) => kuralaUyar(kural, l))
      .map((l) => { const p = JSON.parse(l.puan); return { l, puan: p.n ? p.ort : 0, durum: secki.durum(l, t.bas, t.bit, t.gun) }; })
      .sort((a, b) => (b.durum?.ok ?? 0) - (a.durum?.ok ?? 0) || b.puan - a.puan || a.l.daily_price_kurus - b.l.daily_price_kurus || a.l.id - b.l.id);
  }
  /** Uygun ilan sayısı ve ücret aralığı. Tek ilanda aralık verilmez. */
  function aralik(ilanlar) {
    const f = ilanlar.map((l) => l.daily_price_kurus);
    return { count: f.length, minKurus: f.length ? Math.min(...f) : null, maxKurus: f.length > 1 ? Math.max(...f) : null };
  }

  app.get("/vitrin/bugun", { config: SINIR }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const bugun = bugunTR();
    const hepsi = secki.bugunMusait({ kisi: req.user?.id ?? null, bugun });
    // Çeşit için önce her kategoriden bir ilan, sonra kalanlar; sıra Keşfet'le aynı
    const gorulen = new Set();
    const ilk = hepsi.filter((l) => !gorulen.has(l.category_slug) && gorulen.add(l.category_slug));
    const secilen = [...ilk, ...hepsi.filter((l) => !ilk.includes(l))].slice(0, VITRIN_ADEDI);
    return {
      today: bugun,
      total: hepsi.length,
      items: secilen.map((l) => ({ ...secki.dis(l), freeUntil: l.doluyaKadar, week: l.serit })),
    };
  });

  app.get("/konseptler", { config: SINIR }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const t = gunler(req.query);
    const ilanlar = secki.kiralanabilir({ kisi: req.user?.id ?? null });
    const kapakta = new Set(); // aynı ilanın fotoğrafı iki konseptte birden durmasın
    return {
      concepts: KONSEPTLER.map((k) => {
        const hepsi = new Map();
        let dolan = 0;
        const adaylar = [];
        for (const n of k.needs) {
          const tum = uyanlar(ilanlar, n.kural, t);
          adaylar.push(...tum.map((x) => x.l));
          const u = tum.filter((x) => x.durum?.ok ?? true);
          if (u.length) dolan++;
          u.forEach((x) => hepsi.set(x.l.id, x.l));
        }
        // Konseptin fotoğrafı da gerçek bir ilandan gelir; uyan ilan yoksa fotoğraf yoktur
        const kapak = adaylar.find((l) => !kapakta.has(l.id)) ?? adaylar[0] ?? null;
        if (kapak) kapakta.add(kapak.id);
        const foto = kapak ? secki.dis(kapak).image : null;
        return { slug: k.slug, name: k.name, line: k.line, image: foto?.src ?? null, imageListingId: kapak?.id ?? null, ...aralik([...hepsi.values()]), needs: k.needs.length, filledNeeds: dolan };
      }),
    };
  });

  app.get("/galeri/esyalar", { config: SINIR }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const t = gunler({});
    // Önce Keşfet'teki ilanlar; sahnedeki eşya orada yoksa yayındaki öteki ilanlar (ayrıntı sayfaları açık, kiralanabilir)
    const hepsi = secki.kiralanabilir({ kisi: req.user?.id ?? null, kesfetDisi: true });
    const ilanlar = hepsi.filter((l) => !l.gizli), oteki = hepsi.filter((l) => l.gizli);
    return { items: Object.fromEntries(Object.entries(SAHNE_ESYALARI).map(([ad, kural]) => {
      const l = (uyanlar(ilanlar, kural, t)[0] ?? uyanlar(oteki, kural, t)[0])?.l;
      return [ad, l ? secki.dis(l) : null];
    })) };
  });

  app.get("/konseptler/:slug", { config: SINIR, schema: { params: { type: "object", properties: { slug: { type: "string", maxLength: 40 } } } } }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const k = KONSEPTLER.find((x) => x.slug === req.params.slug);
    if (!k) throw notFound("Bu konsept yok.");
    const t = gunler(req.query);
    const ilanlar = secki.kiralanabilir({ kisi: req.user?.id ?? null });
    return {
      concept: { slug: k.slug, name: k.name, line: k.line },
      dates: t.bas ? { start: t.bas, end: t.bit, days: t.gun } : null,
      needs: k.needs.map((n) => {
        const u = uyanlar(ilanlar, n.kural, t);
        const uygun = u.filter((x) => x.durum?.ok ?? true).map((x) => x.l);
        return { key: n.key, name: n.name, preselect: n.sec, ...aralik(uygun), items: u.slice(0, 12).map((x) => ({ ...secki.dis(x.l), status: x.durum })) };
      }),
    };
  });

  app.get("/plan/hesap", { config: SINIR }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const t = gunler(req.query, true);
    const ham = tek(req.query?.ilanlar).split(",").filter(Boolean).map(Number);
    if (!ham.length || ham.length > PLAN_SINIRI || !ham.every((n) => Number.isInteger(n) && n > 0) || new Set(ham).size !== ham.length) {
      throw validationError({ ilanlar: `Plana 1–${PLAN_SINIRI} farklı ilan ekle.` });
    }
    const hepsi = new Map(secki.kiralanabilir({ kisi: req.user?.id ?? null }).map((l) => [l.id, l]));
    const items = ham.map((id) => {
      const l = hepsi.get(id);
      if (!l) return { id, title: null, ok: false, reason: "Bu ilan artık kiralanamıyor", price: null };
      const d = secki.durum(l, t.bas, t.bit, t.gun);
      return { id, title: l.title, ok: d.ok, reason: d.reason, price: disFiyat(fiyatDokumu(l, t.gun, config.commissionRateBp)) };
    });
    // Toplama yalnız seçilen günlerde kiralanabilen ilanlar girer. Depozito toplama eklenmez, ayrı döner.
    const top = (alan) => items.reduce((a, x) => a + (x.ok ? x.price[alan] : 0), 0);
    return {
      dates: { start: t.bas, end: t.bit, days: t.gun },
      items,
      totals: {
        items: items.filter((x) => x.ok).length, excluded: items.filter((x) => !x.ok).length,
        dailyKurus: top("dailyPriceKurus"), rentalKurus: top("subtotalKurus"), discountKurus: top("discountKurus"),
        serviceFeeKurus: top("serviceFeeKurus"), payableKurus: top("totalKurus"), depositKurus: top("depositKurus"),
      },
    };
  });
}
