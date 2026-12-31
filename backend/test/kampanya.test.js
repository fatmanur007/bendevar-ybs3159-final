/* Segment kampanyaları uçtan uca (0047): hazırlama → onay → kupon → sitede görme → ödemede kullanma → iptal ve iade →
   bütçe, mutabakat ve performans. Yalnız geçici veritabanı ve TEST ödeme simülasyonu kullanılır; hiçbir ileti gönderilmez. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { RFM_SEGMENTLER } from "../lib/crm-metrik.js";
import { gecIptalBol, kuponBol } from "../lib/kampanya.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer, yeniKullanici } from "./helpers.js";

const T = (n) => gunEkle(bugunTR(), n);
const anahtar = () => randomBytes(16).toString("base64url");
const ILANLAR = DEMO_ILANLAR.filter((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0 && l.gunlukKurus >= 10000);
const YOL = "/api/crm/campaigns/offers";
const oranla = (t, bp) => Math.floor((t * bp + 5000) / 10000);

describe("kupon para hesabı", () => {
  it("karttan çekilen + bütçe = kira; sahibin payı ve komisyon hiçbir tutarda değişmez", () => {
    for (let t = 300; t < 90000; t += 137) for (const d of [100, 200, Math.floor(t / 3), t - 100]) {
      if (d < 100 || t - d < 100) continue;
      const k = oranla(t, 1000);
      const b = kuponBol(t, k, d);
      assert.equal(b.kart, t - d);
      assert.equal(b.kartSahip + b.kartKomisyon, b.kart);
      assert.equal(b.butceSahip + b.butceKomisyon, d);
      assert.equal(b.kartSahip + b.butceSahip, t - k);
      for (const x of Object.values(b)) assert.ok(Number.isInteger(x) && x >= 0);
      const g = gecIptalBol(b, 5000, 1000);
      for (const [ad, x] of Object.entries(g)) assert.ok(Number.isInteger(x) && x >= 0, `${t}/${d} ${ad}=${x}`);
      assert.equal(g.iadeSahip + g.iadeKomisyon, g.iade);
      assert.equal(g.kuponIadeSahip + g.kuponIadeKomisyon, g.kuponIade);
      const kalan = t - g.iade - g.kuponIade;
      assert.ok(Math.abs(g.sahipKalan - (kalan - oranla(kalan, 1000))) <= 2);
      assert.equal(g.sahipKalan, t - k - g.iadeSahip - g.kuponIadeSahip);
    }
    assert.throws(() => kuponBol(20000, 2000, 20000), /uygun değil/);
  });
});

describe("segment kampanyası uçtan uca", () => {
  let s, admin, ops, paz, mert, ayse, uye;
  const db = () => s.db;
  const kisiNo = (e) => db().prepare("SELECT id FROM users WHERE email = ?").get(e).id;
  const al = async (a, yol, kod = 200) => { const r = await a.get(yol); assert.equal(r.status, kod, `${yol}: ${r.text.slice(0, 300)}`); return r.json; };
  const yap = async (a, yol, govde = {}, kod = 200) => { const r = await a.post(yol, govde); assert.equal(r.status, kod, `${yol}: ${r.text.slice(0, 300)}`); return r.json; };
  let sira = 0;
  /** Onaylanmış, ödeme bekleyen kiralama. Kira en az enAz kuruş olsun diye gün sayısı uzatılır. */
  async function onayli(kiraci, enAz = 60000) {
    const l = ILANLAR[sira % ILANLAR.length];
    const bas = 12 + Math.floor(sira / ILANLAR.length) * 8;
    sira += 1;
    db().prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(l.id);
    for (let n = 1; n <= 7; n += 1) {
      const q = (await kiraci.get(`/api/listings/${l.id}/quote?start=${T(bas)}&end=${T(bas + n)}`)).json?.quote;
      if (!q || q.totalKurus < enAz) continue;
      const id = (await yap(kiraci, "/api/rentals", { listingId: l.id, start: T(bas), end: T(bas + n), requestKey: anahtar(), expectedTotalKurus: q.totalKurus }, 201)).rental.id;
      await yap(ayse, `/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." });
      return db().prepare("SELECT * FROM rentals WHERE id = ?").get(id);
    }
    throw new Error("uygun tutarda kiralama kurulamadı: " + l.id);
  }
  const ac = (kiraci, r, couponId, tutar, k = anahtar()) => kiraci.post(`/api/rentals/${r.id}/payment/checkout`, {
    purpose: "rental", idempotencyKey: k, expectedChargeKurus: tutar, expectedDepositKurus: r.deposit_kurus, ...(couponId ? { couponId } : {}) });
  const token = (y) => new URL(y.json.paymentPageUrl, "http://yerel").searchParams.get("token");
  async function tamamla(kiraci, r, t, senaryo = "success") {
    await yap(kiraci, `/api/sandbox/checkout/${t}/complete`, { scenario: senaryo });
    return yap(kiraci, `/api/rentals/${r.id}/payment/verify`);
  }
  async function ode(kiraci, r, couponId = null, indirim = 0) {
    const y = await ac(kiraci, r, couponId, r.total_kurus - indirim);
    assert.equal(y.status, 200, y.text);
    return tamamla(kiraci, r, token(y));
  }
  async function bitir(kiraci, r) {
    db().prepare("UPDATE rentals SET start_date = ?, end_date = date(?, '+' || days || ' days') WHERE id = ?").run(T(0), T(0), r.id);
    if (db().prepare("SELECT status FROM deposits WHERE rental_id = ?").get(r.id)?.status === "not_held") { // uzak tarihli kiralamada depozito ayrı adımdır, kupon uygulanmaz
      const d = { purpose: "deposit", idempotencyKey: anahtar(), expectedChargeKurus: 0, expectedDepositKurus: r.deposit_kurus };
      assert.equal((await kiraci.post(`/api/rentals/${r.id}/payment/checkout`, { ...d, couponId: 1 })).json.error.code, "COUPON_NOT_ALLOWED");
      const y = await kiraci.post(`/api/rentals/${r.id}/payment/checkout`, d);
      assert.equal(y.status, 200, y.text);
      await tamamla(kiraci, r, token(y));
      assert.equal(db().prepare("SELECT amount_kurus FROM deposits WHERE rental_id = ? AND status = 'held'").get(r.id).amount_kurus, r.deposit_kurus);
    }
    await yap(ayse, `/api/rentals/${r.id}/handover`); await yap(kiraci, `/api/rentals/${r.id}/handover`);
    await yap(ayse, `/api/rentals/${r.id}/return`, { condition: "ok" });
    assert.equal((await yap(kiraci, `/api/rentals/${r.id}/return`)).rental.status, "completed");
  }
  const govde = (ek = {}) => ({
    name: "Deneme kampanyası", goal: "Tekrar kiralamayı artırmak", theme: "komsu", headline: "Komşuların yanında!", message: "Bir sonraki kiralamanda sana özel avantaj seni bekliyor.",
    perk: "none", rfmSegment: "new", minRentals: 0, couponKurus: 15000, minSpendKurus: 50000, validityDays: 21, maxUses: 10, budgetKurus: 150000, start: T(0), end: T(30), ...ek });
  const kampanya = async (ek, onay = {}) => {
    const { campaign: c } = await yap(paz, YOL, govde(ek), 201);
    await yap(paz, `${YOL}/${c.id}/submit`);
    return (await yap(admin, `${YOL}/${c.id}/approve`, { budgetKurus: c.budgetKurus, maxUses: c.maxUses, ...onay })).campaign;
  };
  const kuponu = async (kisi, ad) => (await al(kisi, "/api/me/coupons")).coupons.find((k) => k.name === ad);
  const satir = (r) => db().prepare("SELECT * FROM payments WHERE rental_id = ? ORDER BY id DESC LIMIT 1").get(r.id);
  const mutabik = async () => {
    const m = (await al(admin, "/api/admin/payments/reconciliation")).reconciliation;
    assert.deepEqual(m.mismatches, []);
    const f = await al(admin, "/api/crm/finance?source=web");
    assert.equal(f.reconciliation.matched, true, JSON.stringify(f.reconciliation.differences));
    return { m, f };
  };
  let SEG;
  /** Müşterinin şu anki segmenti; her tamamlanan kiralamayla gerçek RFM hesabında değişebilir. */
  async function segmentYenile() {
    const m = db().prepare("SELECT id FROM crm_customers WHERE user_id = ?").get(kisiNo("mert@demo.bendevar.test")).id;
    SEG = (await al(admin, "/api/crm/customers/" + m)).customer.segment;
  }
  beforeEach(segmentYenile);

  before(async () => {
    s = await startTestServer();
    [admin, ops, paz, mert, ayse, uye] = Array.from({ length: 6 }, () => s.agent());
    for (const [a, e] of [[admin, "yonetici"], [ops, "operasyon"], [paz, "pazarlama"], [mert, "mert"], [ayse, "ayse"]]) assert.equal((await a.login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).status, 200);
    const digerleri = db().prepare("SELECT email FROM users u WHERE status = 'active' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id) AND email NOT LIKE 'mert@%' AND email NOT LIKE 'ayse@%'").all();
    assert.equal((await uye.login(digerleri[0].email, DEMO_PAROLA)).status, 200);
    const r = await onayli(mert); // geçerli bir kiralama: müşteri RFM hesabına girer
    await ode(mert, r);
    await bitir(mert, r);
    await segmentYenile();
    assert.ok(RFM_SEGMENTLER.some((x) => x.code === SEG), "müşterinin segmenti gerçek RFM hesabından geldi: " + SEG);
  });
  after(() => s.close());

  it("dört hazır kampanya taslak olarak, istenen koşullarla gelir; kimseye kupon tanımlanmaz", async () => {
    const { campaigns } = await al(paz, YOL);
    const say = (ad) => { const c = campaigns.find((x) => x.name === ad); return [c.stage, c.rfmSegment, c.couponKurus, c.minSpendKurus, c.validityDays, c.perk, c.goal]; };
    assert.deepEqual(say("Mahallenin Yıldızları"), ["draft", "champions", 20000, 60000, 30, "early_access", "Müşteri sadakatini korumak"]);
    assert.deepEqual(say("Komşuluk Kazandırır"), ["draft", "potential", 15000, 50000, 21, "none", "Tekrar kiralama alışkanlığı oluşturmak"]);
    assert.deepEqual(say("Uzun Zaman Oldu"), ["draft", "hibernating", 17500, 50000, 14, "category_suggestions", "Pasif müşterileri yeniden kazanmak"]);
    assert.deepEqual(say("Senin Yerin Ayrı"), ["draft", "cant_lose", 30000, 75000, 30, "priority_support", "Geçmişte yüksek değer sağlayan müşterileri geri kazanmak"]);
    s.app.kampanya.calistir(Date.now() + 40 * 86400000);
    assert.equal(db().prepare("SELECT count(*) AS n FROM campaign_coupons").get().n, 0);
    assert.equal(campaigns.length, 4);
  });

  it("yetkiler API'de: pazarlama hazırlar, yalnız yönetici onaylar, operasyon ve müşteri giremez", async () => {
    const { campaign: c } = await yap(paz, YOL, govde({ name: "Yetki denemesi", rfmSegment: SEG }), 201);
    const S = { budgetKurus: 150000, maxUses: 10 }, G = { note: "Bu bir yetki denemesidir." };
    for (const a of [admin, ops, mert]) {
      assert.equal((await a.post(YOL, govde())).status, 403);
      assert.equal((await a.patch(`${YOL}/${c.id}`, { version: c.version, budgetKurus: 999900 })).status, 403);
      for (const i of ["submit", "duplicate", "withdraw", "archive"]) assert.equal((await a.post(`${YOL}/${c.id}/${i}`, {})).status, 403, i);
    }
    for (const a of [paz, ops, mert]) for (const [i, g] of [["approve", S], ["reject", G], ["pause", G], ["resume", {}], ["limits", { ...S, ...G }], ["complete", G]])
      assert.equal((await a.post(`${YOL}/${c.id}/${i}`, g)).status, 403, i);
    for (const [a, liste, kupon] of [[admin, 200, 200], [ops, 403, 403], [paz, 200, 200], [mert, 403, 403], [s.agent(), 401, 401]]) {
      assert.equal((await a.get(YOL)).status, liste);
      assert.equal((await a.get(`${YOL}/${c.id}`)).status, liste);
      assert.equal((await a.get("/api/crm/coupons?q=mert")).status, kupon);
    }
    for (const [a, d] of [[admin, 200], [ops, 200], [paz, 403], [mert, 403], [s.agent(), 401]]) assert.equal((await a.get("/api/crm/rentals/1/coupon")).status, d);
    // Onaysız hiçbir yoldan açılamaz: eski uç, taslaktan atlama ve doğrudan veritabanı yazımı
    assert.equal((await paz.patch(`/api/admin/campaigns/${c.id}`, { status: "active" })).json.error.code, "OFFER_CAMPAIGN");
    assert.equal((await admin.post(`${YOL}/${c.id}/approve`, S)).status, 409);
    assert.throws(() => db().prepare("UPDATE campaign_offers SET stage = 'active' WHERE campaign_id = ?").run(c.id));
    await yap(paz, `${YOL}/${c.id}/submit`);
    assert.throws(() => db().prepare("UPDATE campaign_offers SET stage = 'active', approved_by = ?, approved_at = 'x', approved_budget_kurus = 150000, approved_max_uses = 1 WHERE campaign_id = ?").run(kisiNo("pazarlama@demo.bendevar.test"), c.id), /yonetici/);
    assert.equal((await paz.patch(`${YOL}/${c.id}`, { version: 2, budgetKurus: 999900 })).json.error.code, "CAMPAIGN_LOCKED");
    // Yetersiz bütçe ve istenenden fazlası onaylanmaz
    assert.equal((await admin.post(`${YOL}/${c.id}/approve`, { budgetKurus: 14999, maxUses: 5 })).status, 400);
    assert.equal((await admin.post(`${YOL}/${c.id}/approve`, { budgetKurus: 150100, maxUses: 5 })).status, 400);
    // Gerekçeli ret, düzeltme, geri çekme, çoğaltma, arşiv
    assert.equal((await admin.post(`${YOL}/${c.id}/reject`, { note: "kısa" })).status, 400);
    assert.equal((await yap(admin, `${YOL}/${c.id}/reject`, { note: "Bütçe bu dönem için yüksek." })).campaign.stage, "rejected");
    const zil = async (a) => (await al(a, "/api/crm/notifications")).items.filter((x) => x.type === "campaign").map((x) => x.title);
    assert.deepEqual(await zil(paz), ["Kampanya reddedildi"]);
    let d = (await al(paz, `${YOL}/${c.id}`)).campaign;
    assert.equal(d.decisionNote, "Bütçe bu dönem için yüksek.");
    const y = await paz.patch(`${YOL}/${c.id}`, { version: d.version, budgetKurus: 45000, maxUses: 3 });
    assert.deepEqual([y.status, y.json.campaign.stage, y.json.campaign.budgetKurus], [200, "draft", 45000]);
    assert.equal((await paz.patch(`${YOL}/${c.id}`, { version: d.version, maxUses: 5 })).json.error.code, "STALE");
    await yap(paz, `${YOL}/${c.id}/submit`);
    assert.deepEqual(await zil(admin), ["Kampanya onay bekliyor"]);
    assert.equal((await yap(paz, `${YOL}/${c.id}/withdraw`)).campaign.stage, "draft");
    const k = (await yap(paz, `${YOL}/${c.id}/duplicate`, {}, 201)).campaign;
    assert.deepEqual([k.stage, k.name, k.couponKurus], ["draft", "Yetki denemesi (kopya)", 15000]);
    for (const id of [k.id, c.id]) assert.equal((await yap(paz, `${YOL}/${id}/archive`)).campaign.stage, "archived");
    assert.ok((await al(paz, `${YOL}/${c.id}`)).events.some((e) => e.action === "rejected" && e.note));
    for (const [alan, ek] of [["minSpendKurus", { minSpendKurus: 15000 }], ["budgetKurus", { budgetKurus: 100 }], ["end", { end: T(-1) }], ["message", { message: "Uykudakiler için özel bir kampanya." }]])
      assert.ok((await paz.post(YOL, govde(ek))).json.error.fields[alan], alan);
  });

  it("onay → kupon → sitede görme → ödemede kullanma: kart tutarı düşer, sahibin payı ve mutabakat aynı kalır", async () => {
    const AD = "Sana özel hediye";
    const c = await kampanya({ name: AD, rfmSegment: SEG, budgetKurus: 45000, maxUses: 3 });
    assert.equal(c.stage, "active");
    const mid = kisiNo("mert@demo.bendevar.test");
    const uygun = (await al(paz, `${YOL}/audience?rfmSegment=${SEG}`)).audience;
    assert.equal(c.assigned, uygun.reachable, "kupon yalnız uygun kitleye");
    // Girişte bir kez karşılanır; hiçbir müşteri yanıtında segment adı ya da kodu geçmez
    const oturum = await al(mert, "/api/auth/session");
    assert.equal(oturum.coupon.name, AD);
    await yap(mert, `/api/me/coupons/${oturum.coupon.id}/greeted`);
    assert.equal((await al(mert, "/api/auth/session")).coupon, null);
    const b = (await al(mert, "/api/me/notifications")).notifications.find((n) => n.type === "campaign.coupon");
    assert.deepEqual([b.data.title, b.data.amountKurus, b.role], [AD, 15000, "renter"]);
    const hesap = await mert.get("/api/me/coupons");
    for (const x of RFM_SEGMENTLER) assert.ok(!hesap.text.includes(`"${x.code}"`) && !hesap.text.includes(x.label), x.label);
    assert.ok(!/segment/i.test(hesap.text + JSON.stringify(oturum)));
    const k = hesap.json.coupons.find((x) => x.name === AD);
    assert.deepEqual([k.status, k.usable, k.amountKurus], ["active", true, 15000]);
    assert.equal(await kuponu(uye, AD), undefined, "uygun olmayan müşteri kuponu görmez");

    // Yetkisiz kullanım, en düşük tutar, depozito
    const ur = await onayli(uye);
    assert.equal((await ac(uye, ur, k.id, ur.total_kurus - 15000)).json.error.code, "COUPON_NOT_FOUND");
    const r = await onayli(mert);
    const secenek = (await al(mert, `/api/rentals/${r.id}/coupons`)).coupons.find((x) => x.id === k.id);
    assert.deepEqual([secenek.usable, secenek.chargeKurus], [true, r.total_kurus - 15000]);
    assert.equal((await ayse.get(`/api/rentals/${r.id}/coupons`)).status, 403);
    assert.equal((await ac(mert, r, k.id, r.total_kurus)).json.error.code, "PRICE_CHANGED", "tutarı istemci belirlemez");
    await ode(mert, r, k.id, 15000);

    const p = satir(r), h = db().prepare("SELECT * FROM payouts WHERE rental_id = ?").get(r.id);
    assert.equal(p.charge_kurus, r.total_kurus - 15000);
    assert.equal(p.preauth_kurus || r.deposit_kurus, r.deposit_kurus, "depozitoya indirim yok");
    assert.equal(h.rent_share_kurus, r.owner_earning_kurus, "sahibin hak edişi azalmaz");
    const x = db().prepare("SELECT * FROM campaign_redemptions WHERE rental_id = ?").get(r.id);
    assert.equal(p.owner_share_kurus + x.owner_part_kurus, r.owner_earning_kurus);
    assert.equal(p.commission_kurus + x.commission_part_kurus, r.commission_kurus);
    const odeme = (await al(mert, `/api/rentals/${r.id}`)).rental.payment;
    assert.deepEqual([odeme.paidKurus, odeme.coupon.amountKurus, odeme.coupon.name], [r.total_kurus - 15000, 15000, AD]);
    const sahip = (await al(ayse, `/api/rentals/${r.id}`)).rental;
    assert.deepEqual([sahip.payment.coupon, sahip.payment.payout.amountKurus], [{ amountKurus: 15000, reversedKurus: 0, returned: false }, r.owner_earning_kurus]);
    const { m } = await mutabik();
    assert.equal(m.totals.couponCostKurus, 15000);
    assert.equal(m.totals.chargedKurus - m.totals.refundedKurus + 15000, m.totals.commissionKurus + m.totals.ownerShareKurus);

    // İkinci kez kullanılamaz
    const r2 = await onayli(mert);
    assert.equal((await ac(mert, r2, k.id, r2.total_kurus - 15000)).json.error.code, "COUPON_USED");
    assert.equal((await kuponu(mert, AD)).status, "used");

    // Kiralama tamamlanınca performans gerçek kayıtlardan dolar
    await bitir(mert, r);
    const v = await al(paz, `${YOL}/${c.id}`);
    assert.deepEqual([v.performance.used, v.performance.validRentals, v.performance.volumeKurus, v.performance.discountCostKurus, v.performance.remainingBudgetKurus], [1, 1, r.total_kurus, 15000, 30000]);
    assert.equal(v.performance.useRate, Math.round(1000 / v.performance.assigned) / 10);
    assert.ok(v.performance.reached >= 1 && v.performance.transitions.length >= 1);
    assert.equal(v.performance.series.reduce((t, d) => t + d.spentKurus, 0), 15000);
    assert.ok(!JSON.stringify(v).includes("mert"), "pazarlama kişi bilgisi görmez");
    await mutabik();
    const f = (await al(admin, "/api/crm/finance?source=web")).coupons;
    assert.deepEqual([f.allTime.netCostKurus, f.campaigns[0].spentKurus], [15000, 15000]);
    // Operasyon yalnız kiralamadaki indirimi görür; kupon sorgusu Pazarlama panelindedir ve pazarlamaya e-posta gitmez
    const pk = await al(paz, `/api/crm/coupons?q=${k.code}`);
    assert.deepEqual([pk.coupons[0].code, pk.coupons[0].customer], [k.code, null]);
    for (const q of ["mert", "mert@demo.bendevar.test"]) assert.equal((await al(paz, "/api/crm/coupons?q=" + q)).coupons.length, 0, "pazarlama kişiyle arayamaz");
    assert.equal((await al(ops, `/api/crm/rentals/${r.id}/coupon`)).coupon.amountKurus, 15000);
    const ara = (await al(admin, `/api/crm/coupons?q=${k.code}`)).coupons[0];
    assert.deepEqual([ara.usable, ara.problem, ara.uses[0].rentalId], [false, "Bu kupon daha önce kullanıldı.", r.id]);
    assert.equal((await al(admin, `/api/crm/coupons?q=${r.id}`)).coupons[0].code, k.code);
    assert.equal(mid, ara.customer && kisiNo(ara.customer.email));
    const zorla = () => db().prepare("INSERT INTO campaign_coupons (campaign_id, user_id, code, amount_kurus, min_spend_kurus, assigned_segment, assigned_at, expires_at) VALUES (?, ?, 'BVIKINCI01', 15000, 50000, 'x', '2026-01-01', '2027-01-01')").run(c.id, mid);
    assert.throws(zorla, /UNIQUE/, "aynı kampanyadan ikinci kupon veritabanında da engelli");
  });

  it("aynı anda iki kiralamada kullanılamaz; yarım kalan ödeme kuponu ve bütçeyi bırakır", async () => {
    const AD = "Aynı anda deneme";
    const c = await kampanya({ name: AD, rfmSegment: SEG });
    const k = await kuponu(mert, AD);
    const [a, b] = [await onayli(mert), await onayli(mert)];
    const y = await Promise.all([ac(mert, a, k.id, a.total_kurus - 15000), ac(mert, b, k.id, b.total_kurus - 15000), ac(mert, a, k.id, a.total_kurus - 15000)]);
    assert.equal(db().prepare("SELECT count(*) AS n FROM campaign_redemptions WHERE coupon_id = ? AND status = 'reserved'").get(k.id).n, 1);
    assert.ok(y.some((x) => x.status === 409 && x.json.error.code === "COUPON_RESERVED"));
    const acik = db().prepare("SELECT x.rental_id, p.provider_token FROM campaign_redemptions x JOIN payments p ON p.id = x.payment_id WHERE x.coupon_id = ? AND x.status = 'reserved'").get(k.id);
    const r = acik.rental_id === a.id ? a : b;
    await tamamla(mert, r, acik.provider_token, "card_declined").catch(() => {});
    if (db().prepare("SELECT count(*) AS n FROM campaign_redemptions WHERE coupon_id = ? AND status = 'reserved'").get(k.id).n) { // senaryo adı farklıysa kuponsuz yeni deneme eskisini kapatır
      assert.equal((await ac(mert, r, null, r.total_kurus)).status, 200);
    }
    const s1 = (await al(paz, `${YOL}/${c.id}`)).campaign.budget;
    assert.deepEqual([s1.spentKurus, s1.reservedKurus, s1.remainingKurus], [0, 0, 150000]);
    assert.equal((await kuponu(mert, AD)).usable, true);
    // Yerine yenisi açılan kuponlu denemenin geç gelen başarısı: kupon hâlâ boşsa geçerli sayılır, tek ödeme kabul edilir
    const ilk = await ac(mert, r, k.id, r.total_kurus - 15000);
    assert.equal(ilk.status, 200, ilk.text);
    await tamamla(mert, r, token(ilk));
    assert.equal(db().prepare("SELECT count(*) AS n FROM payments WHERE rental_id = ? AND accepted = 1").get(r.id).n, 1);
    assert.equal(db().prepare("SELECT status FROM campaign_redemptions WHERE coupon_id = ? AND status <> 'released'").get(k.id).status, "applied");
    await mutabik();
  });

  it("sahip iptalinde tam iade: hak ve bütçe geri döner; geç iptalde %50 iade, sahibe kalan kiranın %90'ı", async () => {
    const AD = "İptal denemesi";
    const c = await kampanya({ name: AD, rfmSegment: SEG });
    const k = await kuponu(mert, AD);
    const r = await onayli(mert);
    await ode(mert, r, k.id, 15000);
    await yap(ayse, `/api/rentals/${r.id}/cancel`, { reason: "Eşya arızalandı, veremiyorum." });
    await s.app.odeme.isleriCalistir();
    assert.equal(db().prepare("SELECT amount_kurus FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ?").get(r.id).amount_kurus, r.total_kurus - 15000, "yalnız karttan çekilen iade edilir");
    assert.equal(db().prepare("SELECT status FROM payouts WHERE rental_id = ?").get(r.id).status, "cancelled");
    assert.equal((await kuponu(mert, AD)).usable, true, "hak geri verildi");
    assert.equal((await al(paz, `${YOL}/${c.id}`)).campaign.budget.remainingKurus, 150000);
    await mutabik();

    const r2 = await onayli(mert);
    await ode(mert, r2, k.id, 15000);
    db().prepare("UPDATE rentals SET start_date = ?, end_date = date(?, '+' || days || ' days') WHERE id = ?").run(T(0), T(0), r2.id); // ücretsiz iptal süresi geçti
    await yap(mert, `/api/rentals/${r2.id}/cancel`, { reason: "Planım değişti." });
    await s.app.odeme.isleriCalistir();
    const x = db().prepare("SELECT * FROM campaign_redemptions WHERE rental_id = ?").get(r2.id);
    const f = db().prepare("SELECT f.* FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ?").get(r2.id);
    assert.deepEqual([x.status, x.reversed_owner_kurus + x.reversed_commission_kurus, f.amount_kurus], ["partially_reversed", 7500, oranla(r2.total_kurus - 15000, 5000)]);
    const kalan = r2.total_kurus - f.amount_kurus - 7500;
    assert.ok(Math.abs(db().prepare("SELECT amount_kurus FROM payouts WHERE rental_id = ?").get(r2.id).amount_kurus - (kalan - oranla(kalan, 1000))) <= 1);
    assert.equal((await kuponu(mert, AD)).status, "used", "geç iptalde hak kullanılmış sayılır");
    assert.equal((await al(paz, `${YOL}/${c.id}`)).campaign.budget.spentKurus, 7500);
    await mutabik();
    const son = db().prepare("SELECT refund_kurus, net_kurus FROM crm_v_rental_items WHERE source = 'web' AND rental_id = ?").get(r2.id);
    assert.equal(son.net_kurus, kalan);
  });

  it("süresi dolmuş, bütçesi tükenmiş ve duraklatılmış kampanyada kupon kullanılamaz", async () => {
    const r = await onayli(mert);
    // Bütçe tek kullanımlık: ayrılan kupon bütçeyi doldurur
    const dolu = await kampanya({ name: "Tek hak", rfmSegment: SEG, budgetKurus: 15000, maxUses: 5 });
    const k = await kuponu(mert, "Tek hak");
    const baska = db().prepare("SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM campaign_coupons WHERE campaign_id = ?) AND id <> ? LIMIT 1").get(dolu.id, kisiNo("ayse@demo.bendevar.test"));
    db().prepare("INSERT INTO campaign_coupons (campaign_id, user_id, code, amount_kurus, min_spend_kurus, assigned_segment, assigned_at, expires_at) VALUES (?, ?, 'BVBASKASI1', 15000, 50000, 'test', ?, ?)").run(dolu.id, baska.id, new Date().toISOString(), new Date(Date.now() + 1e9).toISOString());
    const bk = db().prepare("SELECT id FROM campaign_coupons WHERE code = 'BVBASKASI1'").get().id;
    assert.equal((await ac(mert, r, k.id, r.total_kurus - 15000)).status, 200);
    const diger = db().prepare("SELECT id FROM rentals WHERE total_kurus >= 50000 AND id <> ? LIMIT 1").get(r.id).id;
    const odeme = satir({ id: diger });
    assert.throws(() => db().prepare("INSERT INTO campaign_redemptions (coupon_id, campaign_id, rental_id, payment_id, amount_kurus, owner_part_kurus, commission_part_kurus, created_at, updated_at) VALUES (?, ?, ?, ?, 15000, 15000, 0, ?, ?)")
      .run(bk, dolu.id, diger, odeme?.id ?? satir(r).id, new Date().toISOString(), new Date().toISOString()), /kullanilamaz|butcesi/);
    assert.equal((await admin.post(`${YOL}/${dolu.id}/limits`, { budgetKurus: 15000, maxUses: 0, note: "Sınır denemesi yapılıyor." })).status, 400);
    await tamamla(mert, r, db().prepare("SELECT provider_token AS t FROM payments WHERE rental_id = ? AND status = 'initiated'").get(r.id).t);
    const g = (await al(admin, `${YOL}/${dolu.id}`)).campaign.budget;
    assert.deepEqual([g.exhausted, g.remainingKurus], [true, 0]);
    assert.equal((await al(paz, "/api/crm/coupons?q=BVBASKASI1")).coupons[0].problem, "Bu kampanyanın kullanım hakkı doldu.");

    // Duraklatma ve sürdürme
    const d = await kampanya({ name: "Duraklayan", rfmSegment: SEG });
    const kd = await kuponu(mert, "Duraklayan");
    const r2 = await onayli(mert);
    await yap(admin, `${YOL}/${d.id}/pause`, { note: "Bütçe yeniden değerlendirilecek." });
    assert.equal((await ac(mert, r2, kd.id, r2.total_kurus - 15000)).json.error.code, "COUPON_PAUSED");
    await yap(admin, `${YOL}/${d.id}/resume`);
    // Süre dolumu: kuponun tarihi değiştirilemez; test veritabanında kilit kaldırılıp geçmişe alınır
    assert.throws(() => db().prepare("UPDATE campaign_coupons SET expires_at = '2030-01-01' WHERE id = ?").run(kd.id), /degistirilemez/);
    db().exec("DROP TRIGGER campaign_coupons_immutable");
    db().prepare("UPDATE campaign_coupons SET assigned_at = '2026-01-01T00:00:00.000Z', expires_at = '2026-01-15T00:00:00.000Z' WHERE id = ?").run(kd.id);
    assert.equal((await ac(mert, r2, kd.id, r2.total_kurus - 15000)).json.error.code, "COUPON_EXPIRED");
    assert.equal((await kuponu(mert, "Duraklayan")).status, "expired");
    // En düşük tutar
    await kampanya({ name: "Yüksek alt sınır", rfmSegment: SEG, minSpendKurus: 9000000 });
    const ky = await kuponu(mert, "Yüksek alt sınır");
    assert.equal((await ac(mert, r2, ky.id, r2.total_kurus - 15000)).json.error.code, "COUPON_MIN_SPEND");
    await mutabik();
  });

  it("planlanan kampanya günü gelince açılır, bitince kapanır; ek avantajlar gerçekten çalışır", async () => {
    const yakin = await kampanya({ name: "Yakında başlayacak", rfmSegment: SEG, start: T(3), end: T(10) });
    assert.equal(yakin.stage, "planned");
    assert.equal(await kuponu(mert, "Yakında başlayacak"), undefined);
    await kampanya({ name: "Erken erişim", rfmSegment: SEG, perk: "early_access" });
    assert.deepEqual((await al(mert, "/api/me/coupons")).upcoming.map((x) => x.name), ["Yakında başlayacak"]);
    s.app.kampanya.calistir(Date.now() + 3 * 86400000);
    assert.equal((await al(paz, `${YOL}/${yakin.id}`)).campaign.stage, "active");
    assert.ok(await kuponu(mert, "Yakında başlayacak"));
    s.app.kampanya.calistir(Date.now() + 11 * 86400000);
    assert.equal((await al(paz, `${YOL}/${yakin.id}`)).campaign.stage, "completed");
    assert.equal((await kuponu(mert, "Yakında başlayacak")).usable, true, "kampanya bitse de tanımlı kupon süresince geçerlidir");
    assert.equal((await paz.post(`${YOL}/${yakin.id}/archive`, {})).json.error.code, "OPEN_COUPONS");

    const talep = async () => { const y = await yap(mert, "/api/support/tickets", { category: "account", subject: "Hesap sorusu", body: "Hesabımla ilgili bir sorum var, yardımcı olur musunuz?" }, 201); return db().prepare("SELECT priority FROM support_tickets WHERE id = ?").get(y.ticket.id).priority; };
    assert.equal(await talep(), "normal");
    await kampanya({ name: "Öncelikli destek", rfmSegment: SEG, perk: "priority_support" });
    assert.equal(await talep(), "high");
    await kampanya({ name: "Öneriler", rfmSegment: SEG, perk: "category_suggestions" });
    const { suggestions } = await al(mert, "/api/me/coupons");
    assert.ok(suggestions.length > 0 && suggestions.length <= 3);
    const kat = db().prepare("SELECT coalesce(c.parent_id, c.id) AS k FROM listings l JOIN categories c ON c.id = l.category_id WHERE l.id = ?");
    const gecmis = new Set(db().prepare("SELECT DISTINCT listing_id AS id FROM rentals WHERE renter_id = ? AND status = 'completed'").all(kisiNo("mert@demo.bendevar.test")).map((x) => kat.get(x.id).k));
    for (const l of suggestions) assert.ok(gecmis.has(kat.get(l.id).k), l.title);
    // Kampanyadan hiçbir e-posta çıkmaz
    s.app.iletisimIsleri();
    assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE type LIKE 'campaign.%' AND email_state NOT IN ('skipped', 'pending')").get().n, 0);
  });

  it("hoş geldin kuponu: yeni üyeye doğrulama anında tanımlanır, eski üyeye gitmez, yalnız ilk kiralamada geçer", async () => {
    const eskiler = db().prepare("UPDATE users SET created_at = '2026-01-01T00:00:00.000Z'").run().changes;
    assert.ok(eskiler > 0);
    const once = await yeniKullanici(s, "onaydan-once@ornek.test"); // onay beklerken kaydolan da başlangıç gününden sonradır
    const { campaign: t } = await yap(paz, YOL, govde({ name: "Hoş geldin kuponu", rfmSegment: "signup", minRentals: 3, couponKurus: 10000, minSpendKurus: 35000 }), 201);
    assert.deepEqual([t.rfmSegment, t.rfmSegmentLabel, t.minRentals], ["signup", "Yeni kayıt olanlar", 0]);
    assert.deepEqual({ ...db().prepare("SELECT segment, rfm_segment FROM campaigns WHERE id = ?").get(t.id) }, { segment: "never_rented", rfm_segment: null });
    assert.equal((await al(paz, `${YOL}/audience?rfmSegment=signup&start=${T(0)}`)).audience.reachable, 1);
    await yap(paz, `${YOL}/${t.id}/submit`);
    const erken = await yeniKullanici(s, "onaysiz@ornek.test");
    assert.equal(await kuponu(erken, "Hoş geldin kuponu"), undefined, "yönetici onaylamadan kupon yok");
    await yap(admin, `${YOL}/${t.id}/approve`, { budgetKurus: t.budgetKurus, maxUses: t.maxUses });
    assert.ok(await kuponu(once, "Hoş geldin kuponu"));
    assert.ok(await kuponu(erken, "Hoş geldin kuponu"));
    assert.equal(await kuponu(mert, "Hoş geldin kuponu"), undefined);
    assert.equal(await kuponu(uye, "Hoş geldin kuponu"), undefined);

    const yeni = await yeniKullanici(s, "hosgeldin@ornek.test"); // dakikalık iş çalıştırılmadan
    const kart = (await al(yeni, "/api/auth/session")).coupon; // hesap sayfası açılmadan önce: ilk girişte karşılama kartı
    const k = await kuponu(yeni, "Hoş geldin kuponu");
    assert.equal(kart.id, k.id);
    assert.equal(k.usable, true);
    assert.equal((await al(yeni, "/api/me/notifications")).notifications.filter((n) => n.type === "campaign.coupon").length, 1);
    s.app.kampanya.calistir();
    assert.equal((await al(yeni, "/api/me/coupons")).coupons.length, 1, "ikinci kupon tanımlanmaz");
    assert.doesNotMatch(JSON.stringify(await al(yeni, "/api/me/coupons")), /signup|never_rented|Yeni kayıt olanlar/);

    const [r1, r2] = [await onayli(yeni), await onayli(yeni)];
    await ode(yeni, r1); // ilk kiralama kuponsuz ödendi
    assert.equal((await ac(yeni, r2, k.id, r2.total_kurus - 10000)).json.error.code, "COUPON_FIRST_RENTAL");
    const e1 = await onayli(erken);
    await ode(erken, e1, (await kuponu(erken, "Hoş geldin kuponu")).id, 10000);
    assert.equal(satir(e1).charge_kurus, e1.total_kurus - 10000);
    const c = (await al(paz, `${YOL}/${t.id}`)).campaign;
    assert.equal(c.assigned, 3);
    assert.equal(c.budget.uses, 1);
    const l = (await al(paz, "/api/admin/campaigns")).campaigns?.find((x) => x.id === t.id);
    if (l) assert.equal(l.rfmSegmentLabel, "Yeni kayıt olanlar");
    await mutabik();
  });
});
