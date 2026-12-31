/* P16 · CRM 3.0: ölçülerin ham tablolardan ayrı SQL ile doğrulanması, RFM, kohort, kampanya atfı,
   sentetik/web ayrımı, rol matrisi, müşteri düzenleme, ekip iptali ve hizmet geçmişi. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { migrateDown, migrateUp } from "../../database/migrate.js";
import { openDatabase } from "../../database/database.js";
import { sentetikIlerlet } from "../../database/crm-canli.js";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import {
  RFM_SEGMENTLER, dilimler, donemOlculeri, fPuani, izinIndeksi, kampanyaPerformansi, kohortHesapla, mPuani, rPuani, rfmHesapla, rfmSegmenti, wilson,
} from "../lib/crm-metrik.js";
import { AKTIF_GUN, YENI_GUN, kiralamaAraligi, testAdresi, yasamDurumu } from "../lib/crm-veri.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { loadConfig } from "../config.js";
import { DERS_NO } from "../lib/crm-veri.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const kira = (o) => ({ id: 1, renterId: 1, ownerId: 99, channel: "web", valid: true, gross: 10000, discount: 0, refund: 0, net: 10000, commission: 1000, items: [], createdAt: o.day + "T09:00:00.000Z", ...o });

describe("CRM ölçüleri (saf hesap)", () => {
  it("25 R-F birleşiminin her biri tam bir segmente düşer; 10 segmentin hepsi kullanılır", () => {
    const gorulen = new Set();
    for (let r = 1; r <= 5; r++) for (let f = 1; f <= 5; f++) {
      const uyan = RFM_SEGMENTLER.filter((s) => r >= s.r[0] && r <= s.r[1] && f >= s.f[0] && f <= s.f[1]);
      assert.equal(uyan.length, 1, `R${r} F${f}`);
      assert.equal(rfmSegmenti(r, f).code, uyan[0].code);
      gorulen.add(uyan[0].code);
    }
    assert.equal(gorulen.size, 10);
    const bekle = { "5-4": "champions", "3-5": "loyal", "4-3": "potential", "5-1": "new", "4-1": "promising", "3-3": "needs_attention", "3-2": "about_to_sleep", "2-1": "hibernating", "1-4": "at_risk", "2-5": "cant_lose" };
    for (const [k, v] of Object.entries(bekle)) assert.equal(rfmSegmenti(...k.split("-").map(Number)).code, v, k);
  });

  it("RFM eşikleri sınırda tek yönlü; eşit değer eşit puan; 365 gün penceresi dışındaki sıklığa girmez", () => {
    assert.deepEqual([0, 14, 15, 30, 31, 60, 61, 120, 121].map(rPuani), [5, 5, 4, 4, 3, 3, 2, 2, 1]);
    assert.deepEqual([1, 2, 3, 4, 5, 7, 8].map(fPuani), [1, 2, 3, 3, 4, 4, 5]);
    assert.deepEqual([39999, 40000, 90000, 160000, 270000].map(mPuani), [1, 2, 3, 4, 5]);
    const m = rfmHesapla([kira({ day: "2025-10-31" }), kira({ day: "2025-11-01" }), kira({ day: "2026-10-31" }), kira({ day: "2026-11-01" }), kira({ day: "2026-10-30", valid: false })], "2026-10-31").get(1);
    assert.deepEqual([m.recencyDays, m.frequency, m.monetaryKurus], [0, 2, 20000]);
  });

  it("tekrar oranı yalnız seçili dönemdeki kiralamaları sayar", () => {
    const veri = { tickets: [], rentals: [kira({ renterId: 1, day: "2026-09-10" }), kira({ renterId: 1, day: "2026-10-10" }), kira({ renterId: 2, day: "2026-10-02" }), kira({ renterId: 2, day: "2026-10-20" })] };
    const o = donemOlculeri(veri, { bas: "2026-10-01", bit: "2026-10-31" });
    assert.deepEqual([o.activeRenters, o.repeatRenters, o.repeatRate, o.newRenters], [2, 1, 50, 1]);
    const bos = donemOlculeri(veri, { bas: "2026-01-01", bit: "2026-01-31" });
    assert.deepEqual([bos.validRentals, bos.netVolumeKurus, bos.repeatRate, bos.avgRentalKurus, bos.avgResolutionHours], [0, 0, null, null, null], "gerçek sıfır 0, hesaplanamayan null");
  });

  it("kohort: gözlenemeyen ay hücre üretmez, yarım ay işaretli, boş kohortta oran null", () => {
    const { cohorts } = kohortHesapla([kira({ renterId: 1, day: "2026-01-05" }), kira({ renterId: 1, day: "2026-01-25" }), kira({ renterId: 2, day: "2026-01-06" }), kira({ renterId: 1, day: "2026-03-02" })], { bas: "2026-01-01", bit: "2026-03-15" });
    assert.deepEqual(cohorts.map((c) => [c.month, c.size, c.cells.length, c.partial]), [["2026-01", 2, 3, false], ["2026-02", 0, 2, false], ["2026-03", 0, 1, true]]);
    assert.deepEqual(cohorts[0].cells.map((h) => [h.customers, h.rate, h.partial]), [[2, 100, false], [0, 0, false], [1, 50, true]]);
    assert.equal(cohorts[1].cells[0].rate, null);
  });

  it("atıf: tıklamadan önceki, 14 günü aşan ya da izinsiz dönüşüm sayılmaz; bir kiralama tek kampanyaya gider", () => {
    const at = (g, s = "10") => `2026-03-${g}T${s}:00:00.000Z`;
    const campaigns = [{ id: 1, channel: "email" }, { id: 2, channel: "email" }];
    const consents = [1, 2, 3, 4].map((c) => ({ id: c, customerId: c, channel: "email", granted: true, createdAt: "2026-01-01T00:00:00.000Z" }));
    consents.push({ id: 9, customerId: 4, channel: "email", granted: false, createdAt: "2026-02-01T00:00:00.000Z" }); // sonradan geri aldı
    const e = (id, campaignId, customerId, kind, zaman, rentalId = null) => ({ id, campaignId, customerId, kind, at: zaman, rentalId });
    const events = [
      ...[1, 2, 3, 4].map((c) => e(c, 1, c, "sent", at("01"))), ...[1, 2, 3, 4].map((c) => e(10 + c, 1, c, "click", at("02"))),
      e(20, 2, 1, "sent", at("03")), e(21, 2, 1, "click", at("04")), e(30, 1, 2, "conversion", at("05"), 102),
    ];
    const k = (id, renterId, createdAt) => ({ ...kira({ day: "2026-04-01" }), id, renterId, createdAt });
    const r = kampanyaPerformansi({ campaigns, events, consents, rentals: [k(101, 1, at("05")), k(102, 2, at("01")), k(103, 3, at("20")), k(104, 4, at("05"))] });
    assert.deepEqual([...r.attribution].map(([id, a]) => [id, a.campaignId]), [[101, 2]], "son tıklama kazanır");
    const [a] = r.campaigns;
    assert.deepEqual([a.reach, a.blockedWithoutConsent, a.conversions, a.sourceClaims, a.rejectedClaims], [3, 1, 0, 1, 1]);
    assert.equal(izinIndeksi(consents)(5, "email", at("01")), false, "kayıt yoksa izin yok");
  });

  it("kiralama aralığı (C4): ilk–son süre ÷ (kiralama − 1); tek ya da hiç kiralamada hesaplanmaz", () => {
    assert.equal(kiralamaAraligi({ firstRentalDay: null, lastRentalDay: null, validRentals: 0 }), null);
    assert.equal(kiralamaAraligi({ firstRentalDay: "2026-03-01", lastRentalDay: "2026-03-01", validRentals: 1 }), null);
    assert.equal(kiralamaAraligi({ firstRentalDay: "2026-03-01", lastRentalDay: "2026-03-11", validRentals: 2 }), 10);
    // 1 Mart, 4 Mart, 31 Mart: aralıklar 3 ve 27 gün, ortalama 15
    assert.equal(kiralamaAraligi({ firstRentalDay: "2026-03-01", lastRentalDay: "2026-03-31", validRentals: 3 }), 15);
    assert.equal(kiralamaAraligi({ firstRentalDay: "2026-01-01", lastRentalDay: "2026-01-11", validRentals: 4 }), 3.3);
    // Ay ve yaz saati sınırını aşan aralık gün olarak doğru (UTC günleri)
    assert.equal(kiralamaAraligi({ firstRentalDay: "2026-02-27", lastRentalDay: "2026-03-29", validRentals: 2 }), 30);
  });

  it("yaşam durumu sınırları: 90. gün aktif, 91. gün pasif; 30 gün yeni; sahiplik de aktiflik sayılır", () => {
    const ref = "2026-12-21", once = (g) => gunEkle(ref, -g);
    const t = (o) => yasamDurumu({ validRentals: 0, validRentedOut: 0, rentedCount: 0, rentedOutCount: 0, listingCount: 0, lastRentalDay: null, lastOwnerDay: null, createdAt: "2026-01-01T09:00:00.000Z", ...o }, ref);
    assert.equal(AKTIF_GUN, 90); assert.equal(YENI_GUN, 30);
    assert.equal(t({ validRentals: 1, lastRentalDay: once(89) }).lifecycle, "active", "90 günlük pencerenin ilk günü");
    assert.equal(t({ validRentals: 1, lastRentalDay: once(90) }).lifecycle, "passive");
    assert.deepEqual([t({ validRentedOut: 1, lastOwnerDay: once(5) }).lifecycle, t({ validRentedOut: 1, lastOwnerDay: once(5) }).activeOwner], ["active", true]);
    assert.equal(t({ createdAt: once(10) + "T09:00:00.000Z" }).lifecycle, "new");
    assert.equal(t({ rentedCount: 2 }).lifecycle, "not_completed");
    assert.equal(t({ listingCount: 1 }).lifecycle, "not_completed");
    assert.equal(t({}).lifecycle, "no_activity");
  });

  it("dilimler dönemi boşluksuz ve çakışmasız böler", () => {
    for (const [a, b, g] of [["2026-10-01", "2026-10-07", "day"], ["2026-08-03", "2026-10-31", "week"], ["2026-01-15", "2026-10-31", "month"]]) {
      const d = dilimler(a, b);
      assert.equal(d.granularity, g);
      assert.equal(d.buckets[0].start, a);
      assert.equal(d.buckets.at(-1).end, b);
      for (let i = 1; i < d.buckets.length; i++) assert.equal(d.buckets[i].start, gunEkle(d.buckets[i - 1].end, 1));
    }
    assert.equal(wilson(0, 0), null);
    assert.ok(testAdresi("a@demo.bendevar.test") && testAdresi("a@example.com") && !testAdresi("a@gercek.com.tr"));
  });
});

describe("CRM uçları (P16)", () => {
  let s, yonetici, operasyon, pazarlama;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);
  const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0);
  const giris = async (e) => {
    const a = s.agent();
    assert.equal((await a.login(e, DEMO_PAROLA)).status, 200);
    return a;
  };
  const al = async (a, yol, durum = 200) => {
    const r = await a.get("/api/crm" + yol);
    assert.equal(r.status, durum, `${yol}: ${r.text.slice(0, 300)}`);
    return r.json;
  };
  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  const musteriNo = (email) => s.db.prepare("SELECT k.id FROM crm_customers k JOIN users u ON u.id = k.user_id WHERE u.email = ?").get(email).id;

  before(async () => {
    s = await startTestServer();
    const once = JSON.stringify(["users", "listings", "rentals", "payments", "notifications", "dev_mail_outbox", "contact_email_jobs"].map((t) => s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n));
    assert.equal(sentetikYukle(s.db, s.config).loaded, true);
    assert.equal(sentetikYukle(s.db, s.config).loaded, false, "ikinci yükleme bir şey yapmaz");
    assert.equal(JSON.stringify(["users", "listings", "rentals", "payments", "notifications", "dev_mail_outbox", "contact_email_jobs"].map((t) => s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n)), once, "sentetik yük site tablolarına dokunmaz");
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
  });
  after(() => s.close());

  it("rol matrisi sunucuda: girişsiz 401, müşteri 403, her rol yalnız kendi uçları", async () => {
    const musteri = await giris("mert@demo.bendevar.test");
    const E = { admin: 200, ops: 200, marketing: 403 };
    const A = { admin: 200, ops: 403, marketing: 200 };
    const H = { admin: 200, ops: 200, marketing: 200 };
    const kurallar = [
      ["/session", H], ["/changes", H], ["/notifications", H], ["/dashboard", H], ["/operations", E], ["/customers", E], ["/customers/1", E], ["/customers/1/timeline", E], ["/customers/1/rentals", E], ["/customers/1/support", E],
      ["/customers/1/listings", E], ["/customers/1/campaigns", E], ["/rentals", H], ["/listings", H], ["/items", H], ["/indicators?module=customers", H], ["/indicators?module=items", H], ["/indicators?module=support", E], ["/inspections", E], ["/demand", E], ["/refunds", E], ["/customers/operations", E], ["/indicators?module=analytics", A], ["/finance", { admin: 200, ops: 403, marketing: 403 }], ["/service", E], ["/service/tickets", E], ["/service/history?ticket=1", E],
      ["/analytics", A], ["/rfm", A], ["/cohorts", A], ["/campaigns/performance", A], ["/system", { admin: 200, ops: 403, marketing: 403 }],
    ];
    for (const [yol, b] of kurallar) {
      assert.equal((await s.agent().get("/api/crm" + yol)).status, 401, yol);
      assert.equal((await musteri.get("/api/crm" + yol)).status, 403, yol);
      for (const [rol, a] of [["admin", yonetici], ["ops", operasyon], ["marketing", pazarlama]]) assert.equal((await a.get("/api/crm" + yol)).status, b[rol], `${rol} ${yol}`);
    }
    assert.equal((await pazarlama.post("/api/crm/customers", { displayName: "Yetkisiz Kayıt" })).status, 403);
    assert.equal((await pazarlama.post("/api/crm/rentals/1/cancel", { reason: "Yetkisiz iptal denemesi", expectedStatus: "pending" })).status, 403);
    assert.equal((await yonetici.post("/api/crm/customers", { displayName: "Belirteçsiz" }, { withCsrf: false })).status, 403);
    const p = await pazarlama.get("/api/crm/dashboard?source=synthetic");
    assert.doesNotMatch(p.text, /@|"renter"|"email"/, "pazarlama toplu sayı görür, kişi görmez");
    // Sayfa da yalnız ekip hesabına açılır (G05)
    const kimlik = { headers: { cookie: `${s.config.cookie.name}=${yonetici.cookie}` } };
    const sayfa = await fetch(s.base + "/crm/", kimlik);
    assert.equal(sayfa.status, 200);
    assert.match(sayfa.headers.get("x-robots-tag") ?? "", /noindex/);
    assert.equal((await fetch(s.base + "/crm", { ...kimlik, redirect: "manual" })).headers.get("location"), "/crm/");
    // Sayfanın ve modüllerin istediği her dosya sunuluyor; satır içi olay ya da dış adres yok
    const html = (await sayfa.text()) + (await (await fetch(s.base + "/crm/yonetim", kimlik)).text()); // pano + ayrıntılı yönetim
    assert.doesNotMatch(html, /\son[a-z]+=|(?:src|href)="https?:/);
    const sira = [...html.matchAll(/(?:src|href)="(\/(?:js|css|assets)\/[^"]+)"/g)].map((m) => m[1]);
    const gorulen = new Set();
    while (sira.length) {
      const yol = sira.pop();
      if (gorulen.has(yol)) continue;
      gorulen.add(yol);
      const d = await fetch(s.base + yol);
      assert.equal(d.status, 200, yol);
      if (yol.endsWith(".js")) for (const m of (await d.text()).matchAll(/from "\.\/([a-z-]+\.js)"/g)) sira.push("/js/" + m[1]);
    }
    for (const ad of ["crm-pano.js", "crm.js", "crm-cekirdek.js", "crm-genel.js", "crm-musteri.js", "crm-kira.js", "crm-hizmet.js", "crm-analitik.js", "crm-sistem.js", "crm-grafik.js"]) assert.ok(gorulen.has("/js/" + ad), ad);
  });

  /* ---------- Bağımsız doğrulama: görünümler ve crm-metrik.js KULLANILMADAN, ham tablolardan ---------- */
  const KALEM = `WITH k AS (
      SELECT r.id, r.renter_customer_id AS kisi, r.channel, date(r.completed_at, '+3 hours') AS gun, i.days * i.daily_price_kurus AS brut, i.discount_kurus AS ind, i.refund_kurus AS iade,
             i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus AS net
        FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id WHERE r.status = 'completed'),
    kr AS (SELECT id, kisi, channel, gun, sum(brut) AS brut, sum(ind) AS ind, sum(iade) AS iade, sum(net) AS net, sum(CAST(round(net / 10.0) AS INTEGER)) AS kom FROM k GROUP BY id HAVING sum(net) > 0)`;
  const D = { bas: "2026-10-01", bit: "2026-10-31" };

  it("KPI'lar (Ekim 2026, sentetik) ham tablolardan ayrı SQL ile aynı; dönemsel tekrar oranı %21,5 (veri seti sürüm 2)", async () => {
    for (const [a, b, kanal] of [[D.bas, D.bit, "all"], ["2026-03-10", "2026-07-22", "all"], [D.bas, D.bit, "app"]]) {
      const f = kanal === "all" ? "" : ` AND channel = '${kanal}'`;
      const x = s.db.prepare(`${KALEM} SELECT count(*) AS adet, count(DISTINCT kisi) AS aktif, coalesce(sum(brut),0) AS brut, coalesce(sum(ind),0) AS ind, coalesce(sum(iade),0) AS iade, coalesce(sum(net),0) AS net, coalesce(sum(kom),0) AS kom FROM kr WHERE gun BETWEEN ? AND ?${f}`).get(a, b);
      const tekrar = s.db.prepare(`${KALEM} SELECT count(*) AS n FROM (SELECT kisi FROM kr WHERE gun BETWEEN ? AND ?${f} GROUP BY kisi HAVING count(*) >= 2)`).get(a, b).n;
      const yeni = s.db.prepare(`${KALEM} SELECT count(*) AS n FROM (SELECT DISTINCT kisi FROM kr WHERE gun BETWEEN ?1 AND ?2${f}) d WHERE (SELECT min(gun) FROM kr WHERE kisi = d.kisi) >= ?1`).get(a, b).n;
      const q = `source=synthetic&start=${a}&end=${b}&channel=${kanal}`;
      const g = (await al(yonetici, `/dashboard?${q}`)).metrics;
      const fin = (await al(yonetici, `/finance?${q}`)).metrics;
      const an = (await al(yonetici, `/analytics?${q}`)).metrics;
      assert.deepEqual([g.validRentals.value, g.activeRenters.value, g.netVolumeKurus.value, g.commissionKurus.value, g.newRenters.value], [x.adet, x.aktif, x.net, x.kom, yeni]);
      assert.deepEqual([fin.grossKurus.value, fin.discountKurus.value, fin.refundKurus.value, fin.ownerEarningKurus.value], [x.brut, x.ind, x.iade, x.net - x.kom]);
      assert.equal(x.brut - x.ind - x.iade, x.net);
      assert.equal(an.repeatRate.value, Math.round((tekrar * 1000) / x.aktif) / 10);
      assert.equal(an.avgRentalKurus.value, Math.round(x.net / x.adet));
      if (a === D.bas && kanal === "all") assert.equal(an.repeatRate.value, 21.5, "Ekim içinde 2+ geçerli kiralayan ÷ aktif kiralayan; kümülatif değil (sürüm 1'de %35,1)");
      if (kanal === "all") {
        const t = s.db.prepare("SELECT count(*) AS n, avg((julianday(resolved_at) - julianday(created_at)) * 24) AS saat FROM crm_syn_tickets WHERE date(resolved_at, '+3 hours') BETWEEN ? AND ?").get(a, b);
        assert.ok(Math.abs(an.avgResolutionHours.value - t.saat) <= 0.051);
        const y = s.db.prepare("SELECT avg((julianday(first_response_at) - julianday(created_at)) * 24) AS saat FROM crm_syn_tickets WHERE date(first_response_at, '+3 hours') BETWEEN ? AND ?").get(a, b);
        assert.ok(Math.abs(an.avgFirstResponseHours.value - y.saat) <= 0.051, "sürüm 2: ilk yanıt anı kayıtlı, ayrı SQL ile aynı");
        const acik = s.db.prepare("SELECT count(*) AS n FROM crm_syn_tickets WHERE date(created_at, '+3 hours') <= ?1 AND (resolved_at IS NULL OR date(resolved_at, '+3 hours') > ?1)").get(b).n;
        assert.equal(g.openTickets.value, acik);
      }
    }
    const d = await al(yonetici, "/dashboard?source=synthetic");
    assert.deepEqual([d.period.start, d.period.end], ["2026-08-03", "2026-10-31"], "varsayılan dönem veri kapsamının sonu, bugün değil");
    for (const a of ["netVolumeKurus", "commissionKurus"]) assert.equal(d.series.points.reduce((t, p) => t + p[a], 0), d.metrics[a].value, "grafik aynı kümeden");
    for (const y of ["start=2026-10-05&end=2026-10-01", "start=2026-02-31&end=2026-03-05", "start=2020-01-01&end=2026-10-01"]) await al(yonetici, `/dashboard?source=synthetic&${y}`, 400);
  });

  it("yönetici paneli (P18-B): 10 gösterge, aktif eşya sahibi ve iki dağılım ayrı SQL ile aynı; önceki dönem aynı formülle", async () => {
    const KO = KALEM.replace("SELECT r.id, r.renter_customer_id AS kisi,", "SELECT r.id, r.renter_customer_id AS kisi, r.owner_customer_id AS sahip,")
      .replace("kr AS (SELECT id, kisi, channel,", "kr AS (SELECT id, kisi, sahip, channel,");
    const ADLAR = ["netVolumeKurus", "commissionKurus", "validRentals", "activeRenters", "newRenters", "activeOwners", "avgRentalKurus", "repeatRate", "openTickets", "avgResolutionHours"];
    for (const [a, b, kanal] of [[D.bas, D.bit, "all"], ["2026-03-10", "2026-07-22", "web"]]) {
      const f = kanal === "all" ? "" : ` AND channel = '${kanal}'`;
      const q = `source=synthetic&start=${a}&end=${b}&channel=${kanal}`;
      const v = await al(yonetici, `/dashboard?${q}`);
      const an = (await al(yonetici, `/analytics?${q}`)).metrics;
      assert.deepEqual(Object.keys(v.metrics), ADLAR, "10 gösterge, panel sırasıyla");
      const sahip = s.db.prepare(`${KO} SELECT count(DISTINCT sahip) AS n FROM kr WHERE gun BETWEEN ? AND ?${f}`).get(a, b).n;
      assert.ok(sahip > 0);
      assert.equal(v.metrics.activeOwners.value, sahip, "aktif eşya sahibi: dönemde eşyası geçerli kiralamada kullanılan benzersiz kişi");
      for (const k of ["avgRentalKurus", "repeatRate", "avgResolutionHours"]) assert.equal(v.metrics[k].value, an[k].value, `${k}: panel ile analitik aynı hesap`);
      // Önceki dönem: aynı uç, önceki eş uzunluktaki aralıkla çağrılınca bugünkü değeri "previous" olarak verir
      if (v.previousPeriod) {
        const o = (await al(yonetici, `/dashboard?source=synthetic&start=${v.previousPeriod.start}&end=${v.previousPeriod.end}&channel=${kanal}`)).metrics;
        for (const k of ADLAR) assert.equal(v.metrics[k].previous, o[k].value, `${k} önceki dönem`);
      }
      // Grafik 5: tutar aralıkları, alt dahil üst hariç; toplamı geçerli kiralama
      const ar = [[0, 150], [150, 300], [300, 500], [500, 1000], [1000, null]];
      const sql = ar.map(([x, y]) => s.db.prepare(`${KALEM} SELECT count(*) AS n FROM kr WHERE gun BETWEEN ? AND ?${f} AND net >= ? AND (? IS NULL OR net < ?)`).get(a, b, x * 100, y === null ? null : y * 100, y === null ? null : y * 100).n);
      assert.deepEqual(v.distributions.rentalAmount.map((x) => x.rentals), sql);
      assert.equal(sql.reduce((t, n) => t + n, 0), v.metrics.validRentals.value);
      // Grafik 4: dönemde açılan talepler, bugünkü duruma göre
      const td = s.db.prepare(`SELECT status, count(*) AS n FROM crm_syn_tickets WHERE dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1)
                                 AND date(created_at, '+3 hours') BETWEEN ? AND ?${kanal === "all" ? "" : " AND 0"} GROUP BY status`).all(a, b);
      if (kanal === "all") assert.deepEqual(v.distributions.ticketStatus.filter((x) => x.tickets).map((x) => [x.status, x.tickets]).sort(), td.map((x) => [x.status, x.n]).sort());
    }
  });

  it("RFM ve kohort ham tablolardan ayrı SQL ile aynı", async () => {
    const r = await al(pazarlama, "/rfm?source=synthetic");
    const sat = s.db.prepare(`${KALEM}, p AS (SELECT kisi, CAST(julianday('2026-10-31') - julianday(max(gun)) AS INTEGER) AS r, count(*) AS f, sum(net) AS m FROM kr GROUP BY kisi)
      SELECT CASE WHEN r<=14 THEN 5 WHEN r<=30 THEN 4 WHEN r<=60 THEN 3 WHEN r<=120 THEN 2 ELSE 1 END AS rp, CASE WHEN f>=8 THEN 5 WHEN f>=5 THEN 4 WHEN f>=3 THEN 3 WHEN f=2 THEN 2 ELSE 1 END AS fp, count(*) AS n, sum(m) AS m FROM p GROUP BY 1, 2`).all();
    const harita = new Map(sat.map((x) => [`${x.rp}-${x.fp}`, x]));
    assert.equal(r.matrix.length, 25);
    for (const h of r.matrix) assert.deepEqual([h.customers, h.monetaryKurus], [harita.get(`${h.r}-${h.f}`)?.n ?? 0, harita.get(`${h.r}-${h.f}`)?.m ?? 0], `R${h.r}F${h.f}`);
    assert.equal(r.segments.reduce((t, x) => t + x.customers, 0), r.total);
    assert.equal(r.total + r.neverRented, 800);
    assert.equal(r.monetary.reduce((t, x) => t + x.customers, 0), r.total);
    const liste = await al(operasyon, "/customers?source=synthetic&r=5&f=5");
    assert.equal(liste.total, harita.get("5-5")?.n ?? 0, "matris hücresi ile müşteri listesi aynı");
    await al(pazarlama, "/rfm?source=synthetic&asOf=2027-01-01", 400);

    const k = await al(pazarlama, "/cohorts?source=synthetic");
    const koh = s.db.prepare(`${KALEM}, i AS (SELECT kisi, substr(min(gun),1,7) AS ay FROM kr GROUP BY kisi)
      SELECT i.ay AS kohort, substr(kr.gun,1,7) AS ay, count(DISTINCT kr.kisi) AS n FROM kr JOIN i USING (kisi) GROUP BY 1, 2`).all();
    const km = new Map(koh.map((x) => [`${x.kohort}|${x.ay}`, x.n]));
    assert.equal(k.cohorts.length, 10);
    for (const c of k.cohorts) {
      assert.equal(c.size, km.get(`${c.month}|${c.month}`) ?? 0);
      for (const h of c.cells) assert.equal(h.customers, km.get(`${c.month}|${h.month}`) ?? 0, `${c.month}+${h.offset}`);
      assert.equal(c.cells.length, 11 - Number(c.month.slice(5)), "gelecek ay hücresi yok");
    }
  });

  it("kampanya performansı bağımsız SQL ile aynı; ROI hesaplanmaz; kaynak iddiasındaki hatalı dönüşümler elenir", async () => {
    const r = await al(pazarlama, "/campaigns/performance");
    assert.equal(r.roi, null);
    assert.match(r.roiReason, /harcama/);
    const sql = s.db.prepare(`WITH iz AS (
        SELECT e.campaign_id, e.customer_id FROM crm_syn_campaign_events e JOIN crm_syn_campaigns c ON c.id = e.campaign_id WHERE e.kind = 'sent'
         AND (SELECT granted FROM crm_syn_consents z WHERE z.customer_id = e.customer_id AND z.channel = c.channel AND z.created_at <= e.occurred_at ORDER BY z.created_at DESC, z.id DESC LIMIT 1) = 1),
      tk AS (SELECT e.id, e.campaign_id, e.customer_id, e.occurred_at FROM crm_syn_campaign_events e WHERE e.kind = 'click' AND EXISTS (SELECT 1 FROM iz WHERE iz.campaign_id = e.campaign_id AND iz.customer_id = e.customer_id)),
      gk AS (SELECT r.id, r.renter_customer_id AS kisi, r.created_at FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id WHERE r.status = 'completed' GROUP BY r.id HAVING sum(i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) > 0),
      at AS (SELECT gk.id, gk.kisi, (SELECT tk.campaign_id FROM tk WHERE tk.customer_id = gk.kisi AND julianday(tk.occurred_at) < julianday(gk.created_at) AND julianday(gk.created_at) - julianday(tk.occurred_at) <= 14.0000001 ORDER BY tk.occurred_at DESC, tk.id DESC LIMIT 1) AS kmp FROM gk)
      SELECT c.id, (SELECT count(DISTINCT customer_id) FROM iz WHERE campaign_id = c.id) AS erisim, (SELECT count(DISTINCT customer_id) FROM tk WHERE campaign_id = c.id) AS tik, (SELECT count(*) FROM at WHERE kmp = c.id) AS don FROM crm_syn_campaigns c ORDER BY c.id`).all();
    for (const x of sql) {
      const c = r.campaigns.find((y) => y.id === x.id);
      assert.deepEqual([c.reach, c.engaged, c.conversions], [x.erisim, x.tik, x.don], c.name);
      assert.ok(c.engaged <= c.reach && c.convertingCustomers <= c.conversions);
    }
    assert.ok(r.campaigns.reduce((t, c) => t + c.rejectedClaims, 0) >= 6, "tıklamadan önce başlayan 6 kiralama dönüşüm sayılmaz");
  });

  it("kampanya RFM hedefiyle oluşturulur; simülasyon kayıtlı, etiketli, iletisiz", async () => {
    const posta = s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox").get().n;
    const y = await pazarlama.post("/api/admin/campaigns", { name: "Sonbahar hatırlatması", channel: "email", segment: "all", start: T(3), end: T(20), budgetKurus: 250000, rfmSegment: "hibernating", audienceSource: "synthetic" });
    assert.equal(y.status, 201, y.text);
    const c = y.json.campaign;
    assert.equal(c.rfmSegment, "hibernating");
    const rfm = await al(pazarlama, "/rfm?source=synthetic");
    const pasif = s.db.prepare("SELECT count(*) AS n FROM crm_customers WHERE source = 'synthetic' AND status = 'inactive'").get().n;
    assert.ok(c.audience.segmentSize <= rfm.segments.find((x) => x.code === "hibernating").customers && c.audience.segmentSize >= rfm.segments.find((x) => x.code === "hibernating").customers - pasif);
    assert.ok(c.audience.reachable <= c.audience.segmentSize);
    const b = await pazarlama.post(`/api/crm/campaigns/${c.id}/simulations`);
    assert.equal(b.status, 201, b.text);
    const sim = b.json.simulations[0];
    assert.deepEqual([sim.synthetic, sim.roi, sim.audience, sim.permitted], [true, null, c.audience.segmentSize, c.audience.reachable]);
    assert.ok(sim.converting.low <= sim.converting.expected && sim.converting.expected <= sim.converting.high && sim.converting.high <= sim.permitted + 1);
    assert.equal((await yonetici.post(`/api/crm/campaigns/${c.id}/simulations`)).status, 403, "simülasyonu yalnız pazarlama çalıştırır");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox").get().n, posta, "hiç ileti üretilmez");
  });

  it("yeni web hesabı CRM'de görünür; kiralama talebi görünür; ekip iptali sitede görünür", async () => {
    const once = (await al(operasyon, "/changes")).stamp;
    assert.equal((await al(operasyon, "/changes")).stamp, once, "değişiklik yoksa damga aynı");
    const k = await yeniKullanici(s, "crm.yeni@ornek.test", undefined, "Nehir Yeni");
    assert.notEqual((await al(operasyon, "/changes")).stamp, once);
    const l = await al(operasyon, "/customers?q=nehir");
    assert.deepEqual([l.total, l.customers[0].source, l.customers[0].testRecord, l.customers[0].segment], [1, "web", "test", "none"]);
    const mid = l.customers[0].id;
    assert.equal((await al(operasyon, `/customers/${mid}/rentals`)).total, 0);

    const kid = await talepEt(k, T(60), T(62));
    const r = await al(operasyon, "/rentals?q=nehir");
    assert.deepEqual([r.total, r.rentals[0].id, r.rentals[0].status, r.rentals[0].valid], [1, kid, "pending", false]);
    assert.ok((await al(operasyon, "/operations")).requests.today >= 1);
    assert.equal((await operasyon.post(`/api/crm/rentals/${kid}/cancel`, { reason: "kısa", expectedStatus: "pending" })).status, 400);
    assert.equal((await operasyon.post(`/api/crm/rentals/${kid}/cancel`, { reason: "İlan sahibi ulaşılamıyor, yedek öneriliyor.", expectedStatus: "approved" })).json.error.code, "STALE");
    const i = await operasyon.post(`/api/crm/rentals/${kid}/cancel`, { reason: "İlan sahibi ulaşılamıyor, yedek öneriliyor.", expectedStatus: "pending" });
    assert.deepEqual([i.status, i.json.refundKurus], [200, 0], i.text);
    const site = (await k.get(`/api/rentals/${kid}`)).json.rental;
    assert.equal(site.status, "cancelled");
    assert.match(site.statusReason, /BendeVar ekibi iptal etti: İlan sahibi ulaşılamıyor/);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE type = 'rental.cancelled_by_staff' AND dedupe_key = ?").get(`rental:${kid}:cancelled`).n, 2, "iki tarafa birer bildirim");
    assert.deepEqual({ ...s.db.prepare("SELECT actor_kind, to_status FROM rental_status_events WHERE rental_id = ? ORDER BY id DESC LIMIT 1").get(kid) }, { actor_kind: "ops", to_status: "cancelled" });
    assert.ok((await al(operasyon, `/customers/${mid}/timeline`)).events.some((e) => e.kind === "rental" && /İptal/.test(e.text)));
  });

  it("ödemesi alınmış kiralama: operasyon iptal edemez, yönetici iptali tam iade üretir ve defterle uyuşur; başlamış kiralama iptal edilemez", async () => {
    const k = await yeniKullanici(s, "crm.odeyen@ornek.test", undefined, "Deren Ödeyen");
    const sahip = await giris("ayse@demo.bendevar.test");
    const kid = await talepEt(k, T(70), T(72));
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." })).status, 200);
    assert.equal((await odemeYap(k, kid)).dogrulama.json.rental.status, "confirmed");
    const g = { reason: "Eşya arızalandı, sahibi teslim edemiyor.", expectedStatus: "confirmed" };
    assert.equal((await operasyon.post(`/api/crm/rentals/${kid}/cancel`, g)).json.error.code, "ADMIN_REQUIRED");
    const i = await yonetici.post(`/api/crm/rentals/${kid}/cancel`, g);
    assert.equal(i.status, 200, i.text);
    const t = s.db.prepare("SELECT total_kurus, status, payment_status FROM rentals WHERE id = ?").get(kid);
    assert.deepEqual([i.json.refundKurus, t.status, t.payment_status], [t.total_kurus, "cancelled", "refunded"]);
    const f = await al(yonetici, "/finance?source=web");
    assert.equal(f.reconciliation.matched, true, JSON.stringify(f.reconciliation));
    const iptalNet = s.db.prepare("SELECT coalesce(sum(CASE kind WHEN 'rent_charged' THEN amount_kurus WHEN 'refund' THEN -amount_kurus ELSE 0 END),0) AS n FROM ledger_entries WHERE rental_id IN (SELECT id FROM rentals WHERE status = 'cancelled')").get().n;
    assert.equal(f.reconciliation.groups.cancelled.netKurus, iptalNet);
    assert.equal((await yonetici.post(`/api/crm/rentals/${kid}/cancel`, { ...g })).status, 409);
    const aktif = s.db.prepare("SELECT id FROM rentals WHERE status = 'in_progress' LIMIT 1").get();
    if (aktif) assert.equal((await yonetici.post(`/api/crm/rentals/${aktif.id}/cancel`, g)).json.error.code, "INVALID_TRANSITION");
  });

  it("web finansı: komisyon, hacim ve sahip payı ham kiralama ve iade tablolarından ayrı SQL ile aynı", async () => {
    const m = (await al(yonetici, `/finance?source=web&start=${T(-700)}&end=${bugun}`)).metrics;
    const x = s.db.prepare(`SELECT count(*) AS n, coalesce(sum(r.subtotal_kurus),0) AS brut, coalesce(sum(r.subtotal_kurus - r.discount_kurus - r.iade),0) AS net, coalesce(sum(r.commission_kurus - r.ki),0) AS kom FROM (
        SELECT r.*, coalesce((SELECT sum(f.commission_reversal_kurus + f.owner_reversal_kurus) FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = r.id AND f.status = 'succeeded'),0) AS iade,
               coalesce((SELECT sum(f.commission_reversal_kurus) FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = r.id AND f.status = 'succeeded'),0) AS ki FROM rentals r
         WHERE r.status = 'completed' AND r.payment_waived = 0 AND r.payment_status IN ('paid','partially_refunded') AND date(r.return_actual_at,'+3 hours') BETWEEN ? AND ?) r WHERE r.subtotal_kurus - r.discount_kurus - r.iade > 0`).get(T(-700), bugun);
    assert.deepEqual([m.validRentals.value, m.grossKurus.value, m.netVolumeKurus.value, m.commissionKurus.value, m.ownerEarningKurus.value], [x.n, x.brut, x.net, x.kom, x.net - x.kom]);
  });

  it("müşteri ekleme ve düzenleme kalıcı; sitede görünür; mükerrer ve bayat kayıt reddedilir; giriş bilgisi değişmez", async () => {
    const y = await operasyon.post("/api/crm/customers", { displayName: "  Fulya   Ekleme ", email: "Fulya.Crm@Ornek.test", district: "Beşiktaş", kind: "owner", note: "Telefonla arayıp ilan vermek istedi." });
    assert.equal(y.status, 201, y.text);
    const c = y.json.customer;
    assert.deepEqual([c.name, c.email, c.source, c.kind, y.json.notes.length, c.rentals, c.segment], ["Fulya Ekleme", "fulya.crm@ornek.test", "crm", "owner", 1, 0, "none"]);
    for (const e of ["fulya.crm@ornek.test", "mert@demo.bendevar.test"]) assert.equal((await operasyon.post("/api/crm/customers", { displayName: "İkinci Kayıt", email: e })).json.error.code, "CUSTOMER_EXISTS");
    const d = await operasyon.patch(`/api/crm/customers/${c.id}`, { editToken: c.editToken, district: "Şişli", status: "inactive" });
    assert.equal(d.status, 200, d.text);
    assert.equal((await al(yonetici, `/customers/${c.id}`)).customer.district, "Şişli");
    assert.equal((await operasyon.patch(`/api/crm/customers/${c.id}`, { editToken: c.editToken, district: "Fatih" })).json.error.code, "STALE");
    // Aynı kişi sonra siteye kaydolur: yeni müşteri açılmaz, kayıt hesaba bağlanır
    const n = s.db.prepare("SELECT count(*) AS n FROM crm_customers").get().n;
    await yeniKullanici(s, "fulya.crm@ornek.test", undefined, "Fulya E.");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM crm_customers").get().n, n);
    const b = await al(yonetici, `/customers/${c.id}`);
    assert.deepEqual([b.customer.hasAccount, b.customer.name, b.notes.length], [true, "Fulya E.", 1]);

    const mert = await giris("mert@demo.bendevar.test");
    const m = (await al(operasyon, `/customers/${musteriNo("mert@demo.bendevar.test")}`)).customer;
    for (const g of [{ email: "baska@ornek.test" }, { status: "inactive" }]) assert.equal((await operasyon.patch(`/api/crm/customers/${m.id}`, { editToken: m.editToken, ...g })).json.error.code, "ACCOUNT_FIELD");
    // Bilinmeyen alan (parola gibi) şemada düşer; parola özeti hiç değişmez
    const ozet = () => s.db.prepare("SELECT password_hash FROM users WHERE email = 'mert@demo.bendevar.test'").get().password_hash;
    const onceki = ozet();
    await operasyon.patch(`/api/crm/customers/${m.id}`, { editToken: m.editToken, password: "Yeni-bir-parola-denemesi-1" });
    assert.equal(ozet(), onceki);
    const w = await operasyon.patch(`/api/crm/customers/${m.id}`, { editToken: m.editToken, district: "Üsküdar", kind: "both" });
    assert.equal(w.status, 200, w.text);
    assert.match((await mert.get("/api/me")).text, /Üsküdar/, "sitedeki profil de değişti");
    const sonKayit = s.db.prepare("SELECT metadata_json FROM audit_events WHERE action = 'customer.updated' ORDER BY id DESC LIMIT 1").get().metadata_json;
    assert.doesNotMatch(sonKayit, /Üsküdar/, "denetim kaydında değer yok, alan adı var");
    const syn = (await al(operasyon, "/customers?source=synthetic")).customers[0];
    assert.equal((await operasyon.patch(`/api/crm/customers/${syn.id}`, { editToken: "1", district: "Ankara" })).json.error.code, "SYNTHETIC_READONLY");
    assert.equal((await operasyon.post(`/api/crm/customers/${syn.id}/notes`, { body: "Ders örneği için not." })).status, 201);
  });

  it("Customer 360 geçmişi son 10 ile sınırlı değil: bütün sayfalar kiralamaların tamamını verir; filtre ve sıralama", async () => {
    const en = s.db.prepare("SELECT renter_customer_id AS id, count(*) AS n FROM crm_syn_rentals GROUP BY 1 ORDER BY 2 DESC LIMIT 1").get();
    const gor = new Set();
    let sayfa = 1, o;
    do {
      o = await al(operasyon, `/customers/${en.id}/rentals?role=renter&page=${sayfa++}`);
      o.rentals.forEach((r) => gor.add(r.id));
    } while (sayfa <= o.pageCount);
    assert.equal(gor.size, en.n);
    assert.ok(en.n > 10, "en az iki sayfa");
    const m = (await al(yonetici, `/customers/${en.id}`)).customer;
    const net = s.db.prepare(`${KALEM} SELECT coalesce(sum(net),0) AS n, count(*) AS a, max(gun) AS son FROM kr WHERE kisi = ?`).get(en.id);
    assert.deepEqual([m.netSpendKurus, m.rentals, m.lastRentalDay], [net.n, net.a, net.son]);
    const l = await al(yonetici, "/customers?source=synthetic&sort=spend&dir=desc");
    assert.equal((await operasyon.get("/api/crm/customers?source=synthetic&sort=spend&dir=desc")).status, 403, "göremediği tutara göre sıralayamaz");
    assert.ok(!("netSpendKurus" in (await al(operasyon, `/customers/${en.id}`)).customer), "operasyon harcama tutarını almaz");
    assert.ok(l.customers.every((x, i, d) => !i || d[i - 1].netSpendKurus >= x.netSpendKurus));
    assert.equal(l.total, 800);
    const q = await al(operasyon, "/rentals?source=synthetic&status=cancelled&channel=app");
    assert.equal(q.total, s.db.prepare("SELECT count(*) AS n FROM crm_syn_rentals WHERE status = 'cancelled' AND decision = 'approved' AND channel = 'app'").get().n, "iptal yalnız onaydan sonrakidir");
    for (const d of ["rejected", "expired"]) {
      const r = await al(operasyon, `/rentals?source=synthetic&status=${d}&channel=app`);
      assert.equal(r.total, s.db.prepare("SELECT count(*) AS n FROM crm_syn_rentals WHERE decision = ? AND channel = 'app'").get(d).n, `${d} ayrı sayılır`);
    }
    assert.ok((await al(operasyon, "/rentals")).rentals.every((r) => r.source === "web"), "web listesine sentetik karışmaz");
    const cok = s.db.prepare("SELECT rental_id AS id, count(*) AS n FROM crm_syn_rental_items GROUP BY 1 HAVING count(*) > 1 LIMIT 1").get();
    assert.equal((await al(operasyon, `/rentals/synthetic/${cok.id}`)).items.length, cok.n, "çok kalemli kiralama kalemleriyle gelir");
  });

  /* ---------- P18-C: müşteri yönetimi ---------- */
  const tumu = async (a, yol) => {
    const l = [];
    for (let sayfa = 1, o; !o || sayfa <= o.pageCount; sayfa++) { o = await al(a, `${yol}${yol.includes("?") ? "&" : "?"}page=${sayfa}`); l.push(...o.customers); }
    return l;
  };
  const csvOku = (t) => t.replace(/^\uFEFF/, "").trim().split("\r\n").map((r) => r.split(";"));

  it("yeni müşterinin işlem geçmişi sıfır: yaşam durumu 'yeni', RFM yok, roller boş, zaman çizelgesinde yalnız kayıt", async () => {
    const y = await yonetici.post("/api/crm/customers", { displayName: "Sıfır Geçmiş", kind: "unknown" });
    assert.equal(y.status, 201, y.text);
    const c = y.json.customer;
    assert.deepEqual([c.lifecycle, c.activeRenter, c.activeOwner, c.isNew, c.segment, c.rfm, c.rentals, c.netSpendKurus, c.ownerEarningKurus, c.archived], ["new", false, false, true, "none", null, 0, 0, 0, false]);
    assert.deepEqual([c.firstRentalDay, c.rentalIntervalDays, y.json.roles.renter.firstValidDay, y.json.roles.renter.intervalDays], [null, null, null, null], "ilk kiralama ve aralık yok");
    for (const taraf of ["renter", "owner"]) for (const k of ["requests", "valid", "cancelled", "rejected", "expired", "ongoing"]) assert.equal(y.json.roles[taraf][k], 0, `${taraf}.${k}`);
    assert.deepEqual([y.json.roles.owner.listings, y.json.roles.owner.ownerEarningKurus, y.json.roles.owner.commissionKurus], [0, 0, 0]);
    const t = await al(operasyon, `/customers/${c.id}/timeline`);
    assert.deepEqual(t.events.map((e) => e.kind), ["account"]);
    for (const uc of ["rentals", "listings", "support"]) assert.equal((await al(operasyon, `/customers/${c.id}/${uc}`)).total, 0, uc);
    assert.deepEqual((await al(operasyon, `/customers/${c.id}/campaigns`)).events, []);
    // 30 gün sonra, hiç işlem olmadan: "hiç işlem yok"; yeni değil
    s.db.prepare("UPDATE crm_customers SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 40 * 864e5).toISOString(), c.id);
    assert.deepEqual([(await al(operasyon, `/customers/${c.id}`)).customer.lifecycle, (await al(operasyon, `/customers/${c.id}`)).customer.isNew], ["no_activity", false]);
  });

  it("yaşam durumu ve roller: kiralamamış ama kiraya vermiş kişi 'hiç işlem yok'tan ayrı; RFM segmentiyle karışmaz; filtreler doğru", async () => {
    const hepsi = await tumu(operasyon, "/customers?source=synthetic&archived=all");
    const ref = (await al(operasyon, `/customers/${hepsi[0].id}`)).roles.referenceDay;
    const sinir = gunEkle(ref, -89);
    const ham = new Map(s.db.prepare(`SELECT c.id,
        (SELECT max(date(r.completed_at, '+3 hours')) FROM crm_v_rentals r WHERE r.source = 'synthetic' AND r.renter_customer_id = c.id AND r.is_settled = 1 AND r.status = 'completed'
           AND (SELECT sum(net_kurus) FROM crm_v_rental_items i WHERE i.source = 'synthetic' AND i.rental_id = r.id) > 0) AS kiraci,
        (SELECT max(date(r.completed_at, '+3 hours')) FROM crm_v_rentals r WHERE r.source = 'synthetic' AND r.owner_customer_id = c.id AND r.is_settled = 1 AND r.status = 'completed'
           AND (SELECT sum(net_kurus) FROM crm_v_rental_items i WHERE i.source = 'synthetic' AND i.rental_id = r.id) > 0) AS sahip
       FROM crm_customers c WHERE c.source = 'synthetic' AND c.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1)`).all().map((x) => [x.id, x]));
    for (const m of hepsi) {
      const h = ham.get(m.id);
      assert.equal(m.activeRenter, Boolean(h.kiraci && h.kiraci >= sinir), `aktif kiracı ${m.code}`);
      assert.equal(m.activeOwner, Boolean(h.sahip && h.sahip >= sinir), `aktif sahip ${m.code}`);
      if (m.lifecycle === "no_activity") assert.ok(!h.kiraci && !h.sahip && m.listingCount === 0, "hiç işlem yok: ne kiralamış ne kiraya vermiş, ilanı da yok");
    }
    // Hiç kiralamamış ama eşyası kiralanmış kişiler var ve "hiç işlem yok" sayılmıyor
    const sahipOnly = hepsi.filter((m) => m.rentals === 0 && m.rentedOut > 0);
    assert.ok(sahipOnly.length > 0);
    assert.ok(sahipOnly.every((m) => ["active", "passive", "new"].includes(m.lifecycle) && m.segment === "none"), "RFM 'hiç kiralamadı' der, yaşam durumu yine aktif ya da pasif");
    assert.ok(hepsi.some((m) => m.lifecycle === "no_activity") && hepsi.some((m) => m.lifecycle === "passive") && hepsi.some((m) => m.activeOwner && m.activeRenter));
    // Filtreler: sunucu süzgeci, ham listeyle aynı küme
    for (const [f, kosul] of [["lifecycle=passive", (m) => m.lifecycle === "passive"], ["activity=owner", (m) => m.activeOwner], ["kind=owner", (m) => m.kind === "owner"], ["lifecycle=active&kind=both", (m) => m.lifecycle === "active" && m.kind === "both"]]) {
      const l = await tumu(operasyon, `/customers?source=synthetic&archived=all&${f}`);
      assert.deepEqual(l.map((m) => m.id).sort((a, b) => a - b), hepsi.filter(kosul).map((m) => m.id).sort((a, b) => a - b), f);
    }
    assert.equal((await operasyon.get("/api/crm/customers?lifecycle=uydurma")).status, 400);
  });

  it("ilk kiralama ve kiralama aralığı (C4): ayrı SQL ile aynı; liste, profil ve CSV aynı değeri verir", async () => {
    const hepsi = await tumu(operasyon, "/customers?source=synthetic&archived=all");
    const ham = new Map(s.db.prepare(`SELECT c.id, min(date(r.completed_at, '+3 hours')) AS ilk, max(date(r.completed_at, '+3 hours')) AS son, count(r.id) AS n
       FROM crm_customers c JOIN crm_v_rentals r ON r.source = 'synthetic' AND r.renter_customer_id = c.id AND r.is_settled = 1 AND r.status = 'completed'
        AND (SELECT sum(net_kurus) FROM crm_v_rental_items i WHERE i.source = 'synthetic' AND i.rental_id = r.id) > 0
       WHERE c.source = 'synthetic' GROUP BY c.id`).all().map((x) => [x.id, x]));
    let ikiVeUstu = 0;
    for (const m of hepsi) {
      const h = ham.get(m.id);
      assert.equal(m.firstRentalDay, h?.ilk ?? null, `ilk kiralama ${m.code}`);
      assert.equal(m.rentals, h?.n ?? 0, `kiralama sayısı ${m.code}`);
      const beklenen = h && h.n > 1 ? Math.round(((Date.parse(h.son) - Date.parse(h.ilk)) / 864e5 / (h.n - 1)) * 10) / 10 : null;
      assert.equal(m.rentalIntervalDays, beklenen, `aralık ${m.code}`);
      if (beklenen !== null) ikiVeUstu++;
    }
    assert.ok(ikiVeUstu > 100, "en az 100 müşteride aralık hesaplanır");
    // Profil ve liste aynı
    for (const m of hepsi.filter((x) => x.rentals > 1).slice(0, 15).concat(hepsi.filter((x) => x.rentals === 1).slice(0, 3))) {
      const p = await al(operasyon, `/customers/${m.id}`);
      assert.deepEqual([p.customer.firstRentalDay, p.customer.rentalIntervalDays, p.roles.renter.firstValidDay, p.roles.renter.intervalDays], [m.firstRentalDay, m.rentalIntervalDays, m.firstRentalDay, m.rentalIntervalDays]);
    }
    // CSV aynı
    const t = csvOku((await operasyon.get("/api/crm/customers/export.csv?source=synthetic&archived=all&sort=name")).text);
    const [ki, ai] = [t[0].indexOf("İlk kiralama"), t[0].indexOf("Ortalama kiralama aralığı (gün)")];
    assert.ok(ki > 0 && ai > 0);
    const kod = new Map(hepsi.map((m) => [m.code, m]));
    for (const r of t.slice(1)) {
      const m = kod.get(r[0]);
      assert.equal(r[ki], m.firstRentalDay ?? "");
      assert.equal(r[ai], m.rentalIntervalDays === null ? "" : String(m.rentalIntervalDays).replace(".", ","));
    }
  });

  it("arşiv: kayıt silinmez, hesap askıya alınmaz, ölçüler değişmez; listeden gizlenir, geri alınır; geçmiş kalır", async () => {
    const m = (await tumu(operasyon, "/customers?source=synthetic&lifecycle=active")).find((x) => x.rentals >= 2);
    const once = { kira: s.db.prepare("SELECT count(*) AS n FROM crm_syn_rentals").get().n, panel: JSON.stringify((await al(yonetici, "/dashboard?source=synthetic")).metrics), detay: (await al(operasyon, `/customers/${m.id}`)).roles };
    assert.equal((await operasyon.post(`/api/crm/customers/${m.id}/archive`, { reason: "kısa" })).status, 400);
    assert.equal((await pazarlama.post(`/api/crm/customers/${m.id}/archive`, { reason: "Pazarlama arşivleyemez." })).status, 403);
    const a = await operasyon.post(`/api/crm/customers/${m.id}/archive`, { reason: "Taşındı, artık hizmet bölgesinde değil." });
    assert.equal(a.status, 200, a.text);
    assert.deepEqual([a.json.customer.archived, a.json.archive.history.length], [true, 1]);
    assert.equal((await operasyon.post(`/api/crm/customers/${m.id}/archive`, { reason: "İkinci kez arşiv." })).json.error.code, "ARCHIVE_STATE");
    assert.ok(!(await tumu(operasyon, "/customers?source=synthetic")).some((x) => x.id === m.id), "varsayılan listede yok");
    assert.ok((await tumu(operasyon, "/customers?source=synthetic&archived=only")).some((x) => x.id === m.id));
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM crm_syn_rentals").get().n, once.kira, "kiralama silinmedi");
    assert.equal(JSON.stringify((await al(yonetici, "/dashboard?source=synthetic")).metrics), once.panel, "panel ölçüleri değişmedi");
    assert.deepEqual((await al(operasyon, `/customers/${m.id}`)).roles, once.detay, "360 özeti değişmedi");
    assert.ok((await al(operasyon, `/customers/${m.id}/timeline`)).events.some((e) => e.text.startsWith("CRM arşivine alındı")));
    assert.throws(() => s.db.prepare("DELETE FROM crm_customer_archive_events").run(), /silinemez/);
    assert.throws(() => s.db.prepare("UPDATE crm_customer_archive_events SET reason = 'değişti'").run(), /degistirilemez/);
    const g = await operasyon.post(`/api/crm/customers/${m.id}/unarchive`, { reason: "Yeniden İstanbul'da." });
    assert.deepEqual([g.json.customer.archived, g.json.archive.history.map((x) => x.action)], [false, ["unarchive", "archive"]]);
    // Web hesabı: arşiv askı değildir, askı da arşiv değildir
    const w = musteriNo("mert@demo.bendevar.test");
    await operasyon.post(`/api/crm/customers/${w}/archive`, { reason: "Arşiv ile askı ayrı mı denemesi." });
    assert.equal(s.db.prepare("SELECT u.status FROM users u JOIN crm_customers k ON k.user_id = u.id WHERE k.id = ?").get(w).status, "active", "arşiv hesabı askıya almaz");
    assert.equal((await s.agent().login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200, "arşivdeki müşteri giriş yapabilir");
    await operasyon.post(`/api/crm/customers/${w}/unarchive`, { reason: "Deneme bitti, geri alındı." });
  });

  it("CSV: yetkiye ve süzgece uygun; e-posta yalnız yöneticide; pazarlama alamaz; formül enjeksiyonu etkisiz; denetim kaydı kişisel veri içermez", async () => {
    assert.equal((await pazarlama.get("/api/crm/customers/export.csv")).status, 403);
    assert.equal((await s.agent().get("/api/crm/customers/export.csv")).status, 401);
    const y = await yonetici.get("/api/crm/customers/export.csv?scope=live&sort=name");
    assert.equal(y.status, 200);
    assert.match(y.headers.get("content-type"), /^text\/csv; charset=utf-8/);
    assert.match(y.headers.get("content-disposition"), /attachment; filename="bendevar-musteriler-web-\d{4}-\d{2}-\d{2}\.csv"/);
    const yt = csvOku(y.text);
    assert.ok(yt[0].includes("E-posta"));
    const liste = await tumu(yonetici, "/customers?scope=live&sort=name");
    assert.deepEqual(yt.slice(1).map((r) => r[0]), liste.map((m) => m.code), "liste ile aynı satırlar, aynı sırada");
    const o = csvOku((await operasyon.get("/api/crm/customers/export.csv?scope=live&sort=name")).text);
    assert.ok(!o[0].includes("E-posta") && !o.flat().some((h) => /@/.test(h)), "operasyon dosyasında e-posta yok");
    // Süzgeç: sentetik + pasif
    const f = csvOku((await operasyon.get("/api/crm/customers/export.csv?source=synthetic&lifecycle=passive")).text);
    const fl = await tumu(operasyon, "/customers?source=synthetic&lifecycle=passive");
    assert.equal(f.length - 1, fl.length);
    assert.ok(f.slice(1).every((r) => r[f[0].indexOf("Yaşam durumu")] === "Pasif müşteri" && r[f[0].indexOf("Kayıt yeri")] === "Sentetik"));
    // Web ve sentetik karışmaz
    assert.ok(!yt.slice(1).some((r) => r[yt[0].indexOf("Kayıt yeri")] === "Sentetik"));
    // Formül enjeksiyonu: = ile başlayan ad
    const z = await operasyon.post("/api/crm/customers", { displayName: "=HYPERLINK(1)" });
    const zt = csvOku((await operasyon.get("/api/crm/customers/export.csv?source=crm&q=HYPER")).text);
    assert.equal(zt[1][1], "'=HYPERLINK(1)");
    const d = s.db.prepare("SELECT metadata_json AS metadata FROM audit_events WHERE action = 'customer.exported' ORDER BY id DESC LIMIT 1").get();
    assert.ok(d && !/hyperlink|@/i.test(d.metadata), "denetim kaydında süzgeç değeri ya da e-posta yok");
    assert.equal(z.status, 201);
  });

  it("iki müşteri yalıtımı: A'nın profili, geçmişi ve notları B'nin kaydını göstermez", async () => {
    const [A, B] = s.db.prepare("SELECT renter_customer_id AS id FROM crm_syn_rentals WHERE status = 'completed' GROUP BY 1 HAVING count(*) >= 3 ORDER BY 1 LIMIT 2").all().map((x) => x.id);
    const kendi = new Set(s.db.prepare("SELECT id FROM crm_syn_rentals WHERE renter_customer_id = ?1 OR owner_customer_id = ?1").all(A).map((x) => x.id + DERS_NO));
    const gorulen = [];
    for (let sayfa = 1, o; !o || sayfa <= o.pageCount; sayfa++) {
      o = await al(operasyon, `/customers/${A}/rentals?page=${sayfa}`);
      gorulen.push(...o.rentals.map((r) => r.id));
    }
    assert.deepEqual(new Set(gorulen), kendi, "A'nın kiralama listesi tam olarak A'nınki");
    assert.equal((await operasyon.post(`/api/crm/customers/${B}/notes`, { body: "Yalnız B'ye ait ekip notu." })).status, 201);
    const olaylar = [];
    for (let sayfa = 1, o; !o || sayfa <= o.pageCount; sayfa++) {
      o = await al(operasyon, `/customers/${A}/timeline?page=${sayfa}`);
      olaylar.push(...o.events);
    }
    assert.ok(olaylar.length > 0);
    assert.ok(olaylar.filter((e) => e.ref?.type === "rental").every((e) => kendi.has(e.ref.id)), "geçmişte başkasının kiralaması yok");
    assert.ok(!olaylar.some((e) => String(e.text).includes("Yalnız B'ye ait")), "B'nin notu A'da görünmez");
    assert.ok(!(await al(operasyon, `/customers/${A}`)).notes.some((n) => n.body.includes("Yalnız B'ye ait")));
  });

  it("iade iki tarihle izlenir: tamamlandığı dönemin netinden bir kez düşer, iade ayında yalnız bilgi olarak görünür", async () => {
    const KR = `WITH n AS (SELECT r.id, date(r.completed_at, '+3 hours') AS gun, date(r.refunded_at, '+3 hours') AS iade, sum(i.refund_kurus) AS tutar,
                                  sum(i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) AS net
                             FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id
                            WHERE r.status = 'completed' AND r.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1) GROUP BY r.id)`;
    const x = s.db.prepare(`${KR} SELECT * FROM n WHERE tutar > 0 AND net > 0 AND substr(iade, 1, 7) > substr(gun, 1, 7) ORDER BY id LIMIT 1`).get()
      ?? s.db.prepare(`${KR} SELECT * FROM n WHERE tutar > 0 AND net > 0 ORDER BY id LIMIT 1`).get();
    const ay = (g) => [`${g.slice(0, 7)}-01`, gunEkle(`${gunEkle(`${g.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1)];
    const [bas, bit] = ay(x.gun);
    const f = await al(yonetici, `/finance?source=synthetic&start=${bas}&end=${bit}`);
    const satir = f.refunds.rows.find((r) => r.rentalId === x.id);
    assert.ok(satir.deductedInPeriod && satir.completedDay === x.gun && satir.refundDay === x.iade);
    const dusen = s.db.prepare(`${KR} SELECT coalesce(sum(tutar), 0) AS t FROM n WHERE net > 0 AND gun BETWEEN ? AND ?`).get(bas, bit).t;
    assert.equal(f.metrics.refundKurus.value, dusen, "netten düşen iade = tamamlandığı ayın iadeleri");
    assert.equal(f.refunds.deductedInPeriod.amountKurus, dusen);
    if (x.iade.slice(0, 7) > x.gun.slice(0, 7)) {
      assert.equal(satir.restates, true, "ay kapandıktan sonraki iade geçmiş ayı değiştirir");
      const [b2, e2] = ay(x.iade);
      const g = await al(yonetici, `/finance?source=synthetic&start=${b2}&end=${e2}`);
      assert.ok(g.refunds.occurredInPeriod.fromEarlierPeriods.count >= 1);
      const sonraki = s.db.prepare(`${KR} SELECT coalesce(sum(tutar), 0) AS t FROM n WHERE net > 0 AND gun BETWEEN ? AND ?`).get(b2, e2).t;
      assert.equal(g.metrics.refundKurus.value, sonraki, "iade ayının netinden ikinci kez düşülmez");
    }
  });

  it("yeniden açılan talep önceki çözümünü korur; ilk yanıt ve çözüm süresi ayrı ölçülür", async () => {
    const k = await yeniKullanici(s, "crm.destek@ornek.test", undefined, "Ilgaz Destek");
    const t = await k.post("/api/support/tickets", { category: "account", subject: "Bildirim ayarı", body: "Bildirimleri nasıl kapatabilirim acaba?" });
    assert.equal(t.status, 201, t.text);
    const tid = t.json.ticket.id;
    const yol = `/api/admin/support/tickets/${tid}`;
    assert.ok((await operasyon.post(`${yol}/messages`, { body: "Hesabım bölümünden kapatabilirsin.", internal: false })).status < 300);
    assert.equal((await operasyon.patch(yol, { status: "resolved" })).status, 200);
    const ilk = s.db.prepare("SELECT resolved_at FROM support_tickets WHERE id = ?").get(tid).resolved_at;
    assert.equal((await k.post(`/api/support/tickets/${tid}/reopen`)).status, 200);
    const h = (await al(operasyon, `/service/history?ticket=${tid}`)).events;
    assert.ok(h.some((e) => e.to === "resolved" && e.at === ilk), "ilk çözüm anı duruyor");
    assert.equal(h.at(-1).to, "open");
    const l = (await al(operasyon, "/service/tickets?q=bildirim")).tickets[0];
    assert.deepEqual([l.reopened, l.sla, l.resolvedAt], [1, "met", null]);
    const o = await al(operasyon, "/service");
    assert.ok(o.metrics.avgFirstResponseHours.value !== null);
    // Sürüm 2: sentetik talepte ilk yanıt anı var; hedef uyumu ham tablodan ayrı hesapla aynı
    const sy = await al(operasyon, "/service?source=synthetic");
    const ham = s.db.prepare(`SELECT sum(first_response_at <= strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+' || CASE priority WHEN 'high' THEN 24 WHEN 'normal' THEN 48 ELSE 72 END || ' hours')) AS met,
                                     count(first_response_at) + sum(first_response_at IS NULL AND status <> 'resolved') AS olculen FROM crm_syn_tickets WHERE date(created_at, '+3 hours') BETWEEN ? AND ?`).get(sy.period.start, sy.period.end);
    assert.equal(sy.firstResponseMeasured, true);
    assert.equal(sy.sla.rate, Math.round((ham.met * 1000) / ham.olculen) / 10, "sentetikte ilk yanıt hedefi ölçülür");
  });

  it("sistem: kalite denetimleri geçer; komisyon geçmişi korunur; üretimde sentetik kapalı; 0013 geri alınabilir", async () => {
    const r = await al(yonetici, "/system");
    assert.deepEqual(r.quality.filter((q) => !q.pass), []);
    assert.ok(r.quality.length >= 14);
    assert.equal(r.commission.currentBp, 1000);
    assert.ok(r.commission.history.some((h) => h.bp === 1200) || s.db.prepare("SELECT count(*) AS n FROM rentals WHERE commission_rate_bp = 1200").get().n === 0);
    assert.throws(() => sentetikYukle(s.db, { ...s.config, nodeEnv: "production" }), /üretimde/);
    assert.throws(() => s.db.prepare("UPDATE crm_customers SET display_name = 'X Y' WHERE source = 'synthetic'").run(), /sentetik/);

    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    const T0 = "2026-12-01T09:00:00.000Z";
    db.prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (1, 'a@ornek.test', '$argon2id$v=19$m=19456,t=2,p=1$AAAA$AAAA', ?, ?)").run(T0, T0);
    db.prepare("INSERT INTO campaigns (name, channel, consent_purpose, segment, start_date, end_date, created_at, updated_at) VALUES ('Korunan', 'email', 'marketing_email', 'all', '2026-12-01', '2026-12-31', ?, ?)").run(T0, T0);
    sentetikYukle(db, loadConfig({ NODE_ENV: "test", DATABASE_PATH: ":memory:" }));
    assert.deepEqual(migrateDown(db, { environment: "test", steps: 21 }), ["0047", "0046", "0045", "0044", "0043", "0042", "0041", "0040", "0025", "0024", "0023", "0022", "0021", "0020", "0019", "0018", "0017", "0016", "0015", "0014", "0013"]);
    assert.deepEqual([db.prepare("SELECT count(*) AS n FROM users").get().n, db.prepare("SELECT name FROM campaigns").get().name], [1, "Korunan"]);
    migrateUp(db, { environment: "test" });
    assert.equal(db.prepare("SELECT source FROM crm_customers WHERE user_id = 1").get().source, "web", "var olan hesap geri doldurulur");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.close();
  });
});

describe("Sentetik verinin günlük devamı", () => {
  const CANLI = { nodeEnv: "development", syntheticLive: true };
  const kur = () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "development" });
    sentetikYukle(db, CANLI);
    return db;
  };
  const an = (gun, saat) => new Date(`${gun}T${saat}:00+03:00`);
  // Ham tablolardan: gün aralığındaki geçerli kiralama sayısı ve net hacim
  const olc = (db, bas, bit) => ({ ...db.prepare(`SELECT count(*) AS n, coalesce(sum(net), 0) AS net FROM (SELECT sum(i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) AS net
      FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id WHERE r.status = 'completed' AND date(r.completed_at, '+3 hours') BETWEEN ? AND ? GROUP BY r.id HAVING net > 0)`).get(bas, bit) });
  const TABLOLAR = ["crm_customers", "crm_syn_listings", "crm_syn_rentals", "crm_syn_tickets", "crm_syn_interactions", "crm_syn_consents", "crm_syn_campaigns"];
  const icerik = (db) => JSON.stringify(TABLOLAR.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY external_ref`).all().map((x) => ({ ...x, id: 0, customer_id: 0, rental_id: 0, owner_customer_id: 0, renter_customer_id: 0 }))));

  it("gün ve saat ilerledikçe göstergeler değişir; Ekim aynı kalır; gelecek yazılmaz", () => {
    const db = kur();
    const site = () => ["users", "listings", "rentals", "payments", "notifications", "dev_mail_outbox", "contact_email_jobs"].map((t) => db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n).join();
    const [ekim, siteOnce] = [olc(db, "2026-10-01", "2026-10-31"), site()];
    const gorulen = [];
    for (const [g, s] of [["2026-12-18", "20:00"], ["2026-12-19", "20:00"], ["2026-12-20", "14:00"], ["2026-12-20", "20:30"]]) {
      assert.ok(sentetikIlerlet(db, CANLI, an(g, s)) > 0, `${g} ${s}`);
      gorulen.push(JSON.stringify(olc(db, "2026-11-01", g)));
      const simdi = an(g, s).toISOString();
      for (const [t, a] of [["crm_customers", "created_at"], ["crm_syn_rentals", "created_at"], ["crm_syn_rentals", "completed_at"], ["crm_syn_rentals", "refunded_at"], ["crm_syn_tickets", "resolved_at"], ["crm_syn_campaign_events", "occurred_at"]])
        assert.equal(db.prepare(`SELECT count(*) AS n FROM ${t} WHERE ${a} > ?`).get(simdi).n, 0, `${t}.${a} gelecekte`);
    }
    assert.equal(new Set(gorulen).size, 4, "her adımda farklı değer");
    assert.equal(sentetikIlerlet(db, CANLI, an("2026-12-20", "20:30")), 0, "aynı anda ikinci kez yazmaz");
    assert.deepEqual(olc(db, "2026-10-01", "2026-10-31"), ekim, "ders dönemi değişmez");
    assert.equal(site(), siteOnce, "site tablolarına dokunmaz");
    assert.equal(db.prepare("SELECT scope_end AS b FROM crm_datasets").get().b, "2026-12-20");
    assert.equal(sentetikYukle(db, CANLI).loaded, false, "yeniden yükleme devamı silmez");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    // Aynı eşya aynı anda iki kişide olamaz
    assert.equal(db.prepare(`SELECT count(*) AS n FROM crm_syn_rentals a JOIN crm_syn_rental_items x ON x.rental_id = a.id JOIN crm_syn_rental_items y ON y.listing_id = x.listing_id AND y.rental_id > x.rental_id JOIN crm_syn_rentals b ON b.id = y.rental_id
      WHERE a.created_at > '2026-11-01' AND b.created_at > '2026-11-01' AND a.status <> 'cancelled' AND b.status <> 'cancelled' AND a.status <> 'pending' AND b.status <> 'pending' AND a.start_date < b.end_date AND b.start_date < a.end_date`).get().n, 0);
    db.close();
  });

  it("adım adım ilerlemek ile bir kerede yetişmek aynı kayıtları verir", () => {
    const [a, b] = [kur(), kur()];
    for (const g of ["2026-11-02", "2026-11-20", "2026-12-07", "2026-12-20"]) sentetikIlerlet(a, CANLI, an(g, "13:15"));
    sentetikIlerlet(b, CANLI, an("2026-12-20", "13:15"));
    assert.equal(icerik(a), icerik(b));
    a.close();
    b.close();
  });

  it("yalnız development ortamında açık; saat geri alınırsa veri geri sarılmaz", () => {
    assert.deepEqual(["development", "test"].map((o) => loadConfig({ NODE_ENV: o }).syntheticLive), [true, false]);
    const db = kur();
    assert.equal(sentetikIlerlet(db, { syntheticLive: false }, an("2026-12-20", "12:00")), 0);
    sentetikIlerlet(db, CANLI, an("2026-12-20", "12:00"));
    const once = icerik(db);
    assert.equal(sentetikIlerlet(db, CANLI, an("2026-11-15", "12:00")), 0);
    assert.equal(icerik(db), once);
    db.close();
  });
});
