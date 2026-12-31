/* P11 · Yönetim alanı: rol matrisi, askıya alma, ilan kararı, uyuşmazlık kararı, kampanya,
   analitik (bağımsız hesapla karşılaştırma), sentetik veri kalitesi ve denetim kaydında hassas veri. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, it } from "node:test";
import { DEMO_DOSYA_ADI, demoKayitlariUret, icerikOzeti } from "../../database/analitik-demo.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0);
const SAAT = 3600 * 1000;
const anahtar = () => randomBytes(16).toString("base64url");
const ONAY = { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." };

describe("yönetim alanı (P11)", () => {
  let s;
  let sahip;
  let mert;
  let kerem;
  let yonetici;
  let operasyon;
  let pazarlama;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);

  before(async () => {
    assert.ok(ILAN, "depozitolu demo ilan bulunamadı");
    s = await startTestServer();
    const giris = async (e) => {
      const a = s.agent();
      assert.equal((await a.login(e, DEMO_PAROLA)).status, 200);
      return a;
    };
    sahip = await giris("ayse@demo.bendevar.test");
    mert = await giris("mert@demo.bendevar.test");
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
    kerem = await yeniKullanici(s, "kerem.yonetim@ornek.test", undefined, "Kerem Test");
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
  });
  after(() => s.close());

  const db = () => s.db;
  const id = (e) => db().prepare("SELECT id FROM users WHERE email = ?").get(e).id;
  const isle = (ileriMs = 0) => s.app.odeme.isleriCalistir(Date.now() + ileriMs);
  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  /** Kesinleşir, bugüne taşınır (yalnız test), teslim alınır; sahip iadeyi hasarlı onaylar. */
  const hasarliIade = async (a, bas, bit) => {
    const kid = await talepEt(a, bas, bit);
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, ONAY)).status, 200);
    const o = await odemeYap(a, kid);
    assert.equal(o.dogrulama.json.rental.status, "confirmed", o.dogrulama.text);
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(1), kid);
    assert.equal((await sahip.post(`/api/rentals/${kid}/handover`, {})).status, 200);
    assert.equal((await a.post(`/api/rentals/${kid}/handover`, {})).json.rental.status, "in_progress");
    await sahip.post(`/api/rentals/${kid}/return`, { condition: "damaged", note: "Gövdede belirgin bir çatlak oluşmuş." });
    assert.equal((await a.post(`/api/rentals/${kid}/return`, {})).json.rental.status, "completed");
    return kid;
  };

  /* ---------------- Rol matrisi ---------------- */
  it("rol matrisi: girişsiz 401, müşteri 403; her rol yalnız kendi alanına erişir", async () => {
    const anonim = s.agent();
    const kurallar = [
      // [yöntem, yol, gövde, { admin, ops, marketing }]
      ["get", "/api/admin/summary", undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["get", "/api/admin/users", undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["get", `/api/admin/users/${id("mert@demo.bendevar.test")}`, undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["get", "/api/admin/listings", undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["get", "/api/admin/rentals", undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["get", "/api/admin/finance?view=payouts", undefined, { admin: 200, ops: 403, marketing: 403 }],
      ["get", "/api/admin/disputes", undefined, { admin: 200, ops: 200, marketing: 403 }],
      ["post", "/api/admin/disputes/1/decision", { capturedKurus: 0, note: "Bu bir yetki denemesidir, karar değil." }, { admin: 404, ops: 403, marketing: 403 }],
      ["get", "/api/admin/campaigns", undefined, { admin: 200, ops: 403, marketing: 200 }],
      ["post", "/api/admin/campaigns", { name: "Yetki denemesi", channel: "in_app", segment: "all", start: T(1), end: T(5) }, { admin: 403, ops: 403, marketing: 201 }],
      ["get", "/api/admin/analytics", undefined, { admin: 200, ops: 403, marketing: 200 }],
      ["get", "/api/admin/audit-events", undefined, { admin: 200, ops: 403, marketing: 403 }],
      ["put", `/api/admin/users/${id("mert@demo.bendevar.test")}/roles/ops`, undefined, { admin: 200, ops: 403, marketing: 403 }],
    ];
    for (const [y, yol, govde, beklenen] of kurallar) {
      assert.equal((await anonim[y](yol, govde)).status, 401, `girişsiz ${yol}`);
      assert.equal((await kerem[y](yol, govde)).status, 403, `müşteri ${yol}`);
      for (const [rol, a] of [["admin", yonetici], ["ops", operasyon], ["marketing", pazarlama]]) {
        const r = await a[y](yol, govde);
        assert.equal(r.status, beklenen[rol], `${rol} ${y} ${yol}: ${r.text.slice(0, 160)}`);
      }
    }
    // Yetki geri alınır; yönetici kendine yetki veremez (API ve veri tabanı)
    assert.equal((await yonetici.del(`/api/admin/users/${id("mert@demo.bendevar.test")}/roles/ops`)).status, 200);
    assert.equal((await yonetici.put(`/api/admin/users/${id("yonetici@demo.bendevar.test")}/roles/marketing`)).json.error.code, "SELF_ROLE_CHANGE");
    const yid = id("yonetici@demo.bendevar.test");
    assert.throws(() => db().prepare("INSERT INTO user_roles (user_id, role, granted_by, granted_at) VALUES (?, 'marketing', ?, ?)").run(yid, yid, new Date().toISOString()), /CHECK/);
  });

  /* ---------------- Askıya alma ---------------- */
  it("askıya alma: oturum kapanır, giriş yapılamaz, bekleyen talep kapanır; ilanlar gizlenir; askı kaldırılınca geri gelir", async () => {
    const k = await yeniKullanici(s, "aski.kiraci@ornek.test", undefined, "Askı Kiracı");
    const kid = id("aski.kiraci@ornek.test");
    const talep = await talepEt(k, T(30), T(31));
    assert.equal((await operasyon.post(`/api/admin/users/${kid}/suspend`, { reason: "kısa" })).status, 400);
    const r = await operasyon.post(`/api/admin/users/${kid}/suspend`, { reason: "Platform dışı ödeme isteği, tekrarlayan şikâyet." });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.user.status, "suspended");
    assert.equal(r.json.closedRequests, 1);
    assert.equal(db().prepare("SELECT status, cancelled_by FROM rentals WHERE id = ?").get(talep).status, "cancelled");
    assert.equal((await k.get("/api/me")).status, 401, "oturum kapandı");
    assert.equal((await s.agent().login("aski.kiraci@ornek.test", "Uzun-ve-guvenli-parola-1")).status, 401, "giriş yapılamaz");
    assert.equal(r.json.moderation[0].action, "suspend");
    assert.ok(r.json.moderation[0].actor, "kimin yaptığı görünür");
    // Tekrar güvenli; geçmiş değiştirilemez
    assert.equal((await operasyon.post(`/api/admin/users/${kid}/suspend`, { reason: "İkinci kez denendi, tekrar güvenli." })).json.replay, true);
    assert.throws(() => db().prepare("UPDATE user_moderation_events SET reason = 'x' WHERE user_id = ?").run(kid), /degistirilemez/);
    assert.throws(() => db().prepare("DELETE FROM user_moderation_events WHERE user_id = ?").run(kid), /silinemez/);

    // Sınırlar: kendini ve (ops ise) personeli askıya alamaz; admin ops'u alabilir ve geri açar
    assert.equal((await operasyon.post(`/api/admin/users/${id("operasyon@demo.bendevar.test")}/suspend`, { reason: "Kendimi askıya almayı deniyorum." })).json.error.code, "SELF_MODERATION");
    assert.equal((await operasyon.post(`/api/admin/users/${id("pazarlama@demo.bendevar.test")}/suspend`, { reason: "Personel hesabını askıya alma denemesi." })).json.error.code, "STAFF_TARGET");
    assert.equal((await pazarlama.post(`/api/admin/users/${kid}/reinstate`, { reason: "Pazarlama askı kaldıramaz." })).status, 403);

    // Eşya sahibi askıda: ilanları aramadan ve ilan sayfasından çekilir
    const sahip7 = DEMO_ILANLAR.find((l) => l.sahip === 7 && l.durum === "published");
    const sid = db().prepare("SELECT owner_id FROM listings WHERE id = ?").get(sahip7.id).owner_id;
    const ara = async () => (await s.agent().get(`/api/listings?ids=${sahip7.id}`)).json.items.map((l) => l.id);
    assert.ok((await ara()).includes(sahip7.id));
    assert.equal((await yonetici.post(`/api/admin/users/${sid}/suspend`, { reason: "Sahte ilan şüphesi, inceleme sürüyor." })).status, 200);
    assert.ok(!(await ara()).includes(sahip7.id), "askıdaki sahibin ilanı aramada yok");
    assert.equal((await s.agent().get(`/api/listings/${sahip7.id}`)).status, 410);
    const liste = (await operasyon.get(`/api/admin/listings?q=${sahip7.id}`)).json.listings[0];
    assert.equal(liste.owner.suspended, true);
    assert.equal(liste.status, "published", "ilan durumu değişmez; askı kalkınca geri gelir");
    assert.equal((await yonetici.post(`/api/admin/users/${sid}/reinstate`, { reason: "İnceleme tamamlandı, sorun bulunmadı." })).status, 200);
    assert.ok((await ara()).includes(sahip7.id));

    const geri = await operasyon.post(`/api/admin/users/${kid}/reinstate`, { reason: "Kullanıcı kuralları kabul etti." });
    assert.equal(geri.json.user.status, "active");
    assert.equal((await s.agent().login("aski.kiraci@ornek.test", "Uzun-ve-guvenli-parola-1")).status, 200);
  });

  /* ---------------- İlan kararı ---------------- */
  it("ilan kararı: onay, ret ve askı gerekçeyle; geçmişe ve sahibin bildirimine düşer; geçersiz geçiş 409", async () => {
    const ilan = DEMO_ILANLAR.find((l) => l.sahip === 6 && l.durum === "published");
    // Sistem kuralına takılmış ilanı canlandır (sahip akışı P07'de testli)
    db().prepare("UPDATE listings SET status = 'pending_review', updated_at = ? WHERE id = ?").run(new Date().toISOString(), ilan.id);
    const kuyruk = (await operasyon.get("/api/admin/listings?status=pending_review")).json;
    assert.ok(kuyruk.listings.some((l) => l.id === ilan.id));
    assert.equal((await operasyon.get("/api/admin/summary")).json.queues.listingsPendingReview >= 1, true);

    assert.equal((await operasyon.post(`/api/admin/listings/${ilan.id}/decision`, { action: "reject", reason: "kısa" })).status, 400);
    assert.equal((await operasyon.post(`/api/admin/listings/${ilan.id}/decision`, { action: "reinstate", reason: "Askıda olmayan ilanı geri açma." })).json.error.code, "INVALID_TRANSITION");
    const onay = await operasyon.post(`/api/admin/listings/${ilan.id}/decision`, { action: "approve" });
    assert.equal(onay.status, 200, onay.text);
    assert.equal(onay.json.listing.status, "published");
    assert.equal(onay.json.history[0].actorKind, "staff");
    assert.equal(onay.json.history[0].actor, "BendeVar ekibi", "personel adı sahibe/ekrana sızmaz");
    const askı = await operasyon.post(`/api/admin/listings/${ilan.id}/decision`, { action: "suspend", reason: "Yasaklı eşya şüphesi; ek bilgi istendi." });
    assert.equal(askı.json.listing.status, "suspended");
    assert.equal(askı.json.listing.statusReason, "Yasaklı eşya şüphesi; ek bilgi istendi.");
    assert.equal((await s.agent().get(`/api/listings/${ilan.id}`)).status, 410, "askıdaki ilan kiralamaya kapalı (P07 davranışı)");
    assert.ok(!(await s.agent().get(`/api/listings?ids=${ilan.id}`)).json.items.length, "aramada yok");
    const sahipId = db().prepare("SELECT owner_id FROM listings WHERE id = ?").get(ilan.id).owner_id;
    const tipler = db().prepare("SELECT type FROM notifications WHERE user_id = ? AND type LIKE 'listing.%' ORDER BY id").all(sahipId).map((n) => n.type);
    assert.deepEqual(tipler.slice(-2), ["listing.approved", "listing.suspended"]);
    assert.equal((await yonetici.post(`/api/admin/listings/${ilan.id}/decision`, { action: "reinstate", reason: "Yönetici ilan kararı veremez." })).status, 403);
    const geri = await operasyon.post(`/api/admin/listings/${ilan.id}/decision`, { action: "reinstate", reason: "Sahip faturayı gösterdi, sorun yok." });
    assert.equal(geri.json.listing.status, "published");
    assert.equal(geri.json.listing.statusReason, null);
    // Ekip notu: yalnız ekipte görünür
    const n = await operasyon.post("/api/admin/notes", { targetType: "listing", targetId: ilan.id, body: "Sahiple telefonda görüşüldü." });
    assert.equal(n.status, 201);
    assert.doesNotMatch((await s.agent().get(`/api/listings/${ilan.id}`)).text, /telefonda görüşüldü/);
    assert.equal((await kerem.post("/api/admin/notes", { targetType: "listing", targetId: ilan.id, body: "Müşteri notu" })).status, 403);
  });

  /* ---------------- Uyuşmazlık kararı ---------------- */
  it("uyuşmazlık: kiracı reddedince ekip karar verir; yalnız yönetici, gerekçeyle, talep edilenden fazla değil; tahsil TEST yolundan", async () => {
    const kid = await hasarliIade(mert, T(15), T(16));
    await sahip.post(`/api/rentals/${kid}/deposit-claim`, { amountKurus: 1000, note: "Kırık parçanın onarım bedeli." });
    const once = await yonetici.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 500, note: "Kiracı henüz yanıt vermedi, beklemek gerekir." });
    assert.equal(once.json.error.code, "CLAIM_PENDING");
    assert.equal((await mert.post(`/api/rentals/${kid}/deposit-claim/respond`, { decision: "reject" })).json.rental.disputeStatus, "open");
    await isle(72 * SAAT);
    assert.equal(db().prepare("SELECT status FROM payouts WHERE rental_id = ?").get(kid).status, "on_hold");

    const liste = (await operasyon.get("/api/admin/disputes")).json.disputes;
    const u = liste.find((x) => x.rentalId === kid);
    assert.ok(u && u.readyForDecision && u.claim.status === "rejected");
    assert.equal((await operasyon.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 500, note: "Operasyon karar veremez, yalnız inceler." })).status, 403);
    assert.equal((await yonetici.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 1001, note: "Talep edilenden fazla kesinti denemesi." })).status, 400);
    assert.equal((await yonetici.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 500, note: "kısa not" })).status, 400);
    const ayr = (await operasyon.get(`/api/admin/rentals/${kid}`)).json;
    assert.equal(ayr.decisionLimitKurus, 1000);
    assert.equal(ayr.paymentsAreTest, true);
    assert.ok(ayr.damageReports.length >= 1);
    assert.ok(!("ledger" in ayr) && !("payout" in ayr) && !("commissionKurus" in ayr.rental.price), "operasyon defteri, hak edişi ve komisyonu almaz");
    assert.ok((await yonetici.get(`/api/admin/rentals/${kid}`)).json.ledger.length > 0);

    const k = await yonetici.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 600, note: "Fotoğraflar çatlağı gösteriyor; onarımın bir kısmı kabul edildi." });
    assert.equal(k.status, 200, k.text);
    assert.equal(k.json.rental.dispute, "resolved");
    assert.equal(k.json.decision.capturedKurus, 600);
    await isle();
    const d = db().prepare("SELECT status, captured_kurus FROM deposits WHERE rental_id = ?").get(kid);
    assert.deepEqual({ ...d }, { status: "partially_captured", captured_kurus: 600 });
    const h = db().prepare("SELECT deposit_capture_kurus, amount_kurus, rent_share_kurus FROM payouts WHERE rental_id = ?").get(kid);
    assert.equal(h.deposit_capture_kurus, 600);
    assert.equal(h.amount_kurus, h.rent_share_kurus + 600);
    for (const taraf of [id("mert@demo.bendevar.test"), id("ayse@demo.bendevar.test")]) {
      assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE user_id = ? AND type = 'dispute.resolved'").get(taraf).n, 1);
    }
    assert.equal((await yonetici.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 0, note: "İkinci karar denemesi yapılıyor burada." })).json.error.code, "ALREADY_DECIDED");
    assert.throws(() => db().prepare("UPDATE dispute_decisions SET captured_kurus = 0").run(), /degistirilemez/);

    // Teklif yoksa kesinti yalnız 0: depozito serbest bırakılır
    const kid2 = await hasarliIade(mert, T(17), T(18));
    assert.equal((await yonetici.post(`/api/admin/disputes/${kid2}/decision`, { capturedKurus: 100, note: "Teklif yok ama kesinti denemesi yapılıyor." })).status, 400);
    const sifir = await yonetici.post(`/api/admin/disputes/${kid2}/decision`, { capturedKurus: 0, note: "Sahip kesinti istemedi; hasar küçük, kayıt kapatıldı." });
    assert.equal(sifir.json.rental.dispute, "resolved");
    await isle(72 * SAAT);
    assert.equal(db().prepare("SELECT status FROM deposits WHERE rental_id = ?").get(kid2).status, "released");
  });

  /* ---------------- Kampanya ---------------- */
  it("kampanya: pazarlama kaydeder ve arşivler; hedef kitle yalnız sayı; izin olmadan erişilebilir sayılmaz; silinmez", async () => {
    assert.equal((await pazarlama.post("/api/admin/campaigns", { name: "Ters tarih", channel: "email", segment: "all", start: T(5), end: T(1) })).status, 400);
    const c = await pazarlama.post("/api/admin/campaigns", { name: "Bahar bakımı", channel: "email", segment: "all", start: T(1), end: T(20), budgetKurus: 150000 });
    assert.equal(c.status, 201, c.text);
    const k = c.json.campaign;
    assert.equal(k.status, "draft");
    assert.equal(k.consentPurpose, "marketing_email");
    assert.equal(k.sending, "none");
    assert.deepEqual(Object.keys(k.audience).sort(), ["reachable", "segmentSize", "suppressed"], "kişi listesi yok");
    // İzinli sayısı = son izin kaydı "verdi" olan etkin, personel olmayan hesaplar
    const beklenen = db().prepare(`SELECT count(*) AS n FROM users u WHERE u.status = 'active' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)
      AND (SELECT c.granted FROM consents c WHERE c.user_id = u.id AND c.purpose = 'marketing_email' ORDER BY c.id DESC LIMIT 1) = 1`).get().n;
    assert.equal(k.audience.reachable, beklenen);
    assert.ok(k.audience.segmentSize >= k.audience.reachable);
    assert.equal((await pazarlama.patch(`/api/admin/campaigns/${k.id}`, { status: "ended" })).json.error.code, "INVALID_TRANSITION");
    assert.equal((await pazarlama.patch(`/api/admin/campaigns/${k.id}`, { status: "active" })).json.campaign.status, "active");
    assert.equal((await pazarlama.patch(`/api/admin/campaigns/${k.id}`, { segment: "owners" })).json.error.code, "CAMPAIGN_LOCKED");
    assert.equal((await pazarlama.patch(`/api/admin/campaigns/${k.id}`, { status: "archived" })).json.campaign.status, "archived");
    assert.equal((await pazarlama.patch(`/api/admin/campaigns/${k.id}`, { name: "Arşivden sonra" })).json.error.code, "CAMPAIGN_ARCHIVED");
    assert.equal((await yonetici.patch(`/api/admin/campaigns/${k.id}`, { name: "Yönetici yazamaz" })).status, 403);
    assert.ok((await yonetici.get("/api/admin/campaigns?status=archived")).json.campaigns.some((x) => x.id === k.id));
    assert.throws(() => db().prepare("DELETE FROM campaigns WHERE id = ?").run(k.id), /arsivlenir/);
    // Pazarlama finans ve kişi kayıtlarına erişemez
    for (const yol of ["/api/admin/finance", `/api/admin/rentals/1`, `/api/admin/users/${id("mert@demo.bendevar.test")}`]) {
      assert.equal((await pazarlama.get(yol)).status, 403, yol);
    }
  });

  /* ---------------- Analitik: gerçek kayıtlar ---------------- */
  it("analitik (gerçek): KPI'lar bağımsız SQL hesabıyla aynı; sıfır paydada null; ayrıntıda kişi kimliği yok", async () => {
    const r = await yonetici.get(`/api/admin/analytics?start=${T(-29)}&end=${T(0)}`);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.synthetic, false);
    const kpi = Object.fromEntries(r.json.kpis.map((k) => [k.code, k.value]));
    const gecerli = `status = 'completed' AND payment_waived = 0 AND payment_status IN ('paid', 'partially_refunded')
                     AND date(return_actual_at, '+3 hours') BETWEEN ? AND ?`;
    const b = db().prepare(`SELECT count(*) AS n, coalesce(sum(commission_kurus), 0) AS komisyon, count(DISTINCT renter_id) AS kiraci,
                                   coalesce(sum(subtotal_kurus - discount_kurus), 0) AS hacim FROM rentals WHERE ${gecerli}`).get(T(-29), T(0));
    assert.ok(b.n >= 2, "testteki tamamlanan kiralamalar sayılmalı");
    assert.equal(db().prepare("SELECT count(*) AS n FROM refunds WHERE status = 'succeeded'").get().n, 0, "bu senaryoda iade yok");
    assert.equal(kpi.validRentals, b.n);
    assert.equal(kpi.netRevenue, b.komisyon, "yalnız komisyon; depozito kesintisi gelir değil");
    assert.equal(kpi.activeCustomers, b.kiraci);
    assert.equal(kpi.aov, Math.round(b.hacim / b.n));
    const acik = db().prepare("SELECT count(*) AS n FROM support_tickets WHERE resolved_at IS NULL").get().n;
    assert.equal(kpi.openTickets, acik);
    assert.equal(r.json.charts.monthlyRentals.reduce((t, x) => t + x.value, 0), b.n, "grafik aynı kümeden");
    assert.equal(r.json.charts.categoryVolume.reduce((t, x) => t + x.valueKurus, 0), b.hacim);

    // Veri yokken: sıfır gerçek 0, oranlar hesaplanamaz (null)
    const bos = Object.fromEntries((await yonetici.get(`/api/admin/analytics?start=${T(-400)}&end=${T(-380)}`)).json.kpis.map((k) => [k.code, k]));
    assert.equal(bos.validRentals.value, 0);
    assert.equal(bos.aov.value, null);
    assert.equal(bos.repeatRate.value, null);
    assert.equal(bos.avgResolutionHours.value, null);
    assert.equal(bos.validRentals.changePct, null);

    const ayr = await pazarlama.get(`/api/admin/analytics/rentals?start=${T(-29)}&end=${T(0)}`);
    assert.equal(ayr.json.total, b.n);
    assert.doesNotMatch(ayr.text, /renterId|ownerId|email|@/, "analitik ayrıntı kişisiz");
    assert.equal((await yonetici.get(`/api/admin/analytics?start=${T(0)}&end=${T(-5)}`)).status, 400);
  });

  /* ---------------- Analitik: sentetik demo veri seti ---------------- */
  it("analitik (demo): ayrı dosya, açık etiket; KPI'lar demo dosyasında bağımsız SQL ile aynı; 18 kalite testi geçer; deterministik", async () => {
    const r = await yonetici.get("/api/admin/analytics?source=demo");
    assert.equal(r.status, 200, r.text);
    assert.deepEqual((await pazarlama.get("/api/admin/analytics?source=demo")).json.kpis.map((k) => k.code), ["validRentals", "activeCustomers", "newCustomers", "aov", "repeatRate"], "komisyon geliri ve destek ölçüsü pazarlamaya gitmez");
    assert.equal(r.json.synthetic, true);
    assert.match(r.json.sourceLabel, /Sentetik/);
    assert.deepEqual(r.json.period, { start: "2026-10-01", end: "2026-10-31", channel: "all" });
    assert.deepEqual(r.json.previousPeriod, { start: "2026-08-31", end: "2026-09-30" });

    const dosya = path.join(path.dirname(s.config.databasePath), DEMO_DOSYA_ADI);
    const d = new DatabaseSync(dosya, { readOnly: true });
    try {
      const NET = "(ri.rental_days * ri.daily_price_at_rental - ri.discount_amount - ri.refund_amount)";
      const bagimsiz = (bas, bit, kanal = null) => d.prepare(`
        WITH g AS (
          SELECT r.rental_id, r.customer_id, sum(${NET}) AS net, sum((${NET} * 10 + 50) / 100) AS kom
            FROM rentals r JOIN rental_items ri ON ri.rental_id = r.rental_id
           WHERE r.rental_status = 'Completed' AND date(r.completed_at, '+3 hours') BETWEEN ? AND ? AND (? IS NULL OR r.rental_channel = ?)
           GROUP BY r.rental_id HAVING net > 0)
        SELECT count(*) AS n, sum(kom) AS kom, sum(net) AS net, count(DISTINCT customer_id) AS aktif FROM g`).get(bas, bit, kanal, kanal);
      const kpi = Object.fromEntries(r.json.kpis.map((k) => [k.code, k]));
      const b = bagimsiz("2026-10-01", "2026-10-31");
      assert.equal(kpi.validRentals.value, b.n);
      assert.equal(kpi.netRevenue.value, b.kom);
      assert.equal(kpi.activeCustomers.value, b.aktif);
      assert.equal(kpi.aov.value, Math.round(b.net / b.n));
      assert.equal(kpi.validRentals.previous, bagimsiz("2026-08-31", "2026-09-30").n, "önceki eş uzunlukta dönem");
      // Yeni müşteri: ilk geçerli kiralaması (tüm kanallar) dönemde olan aktifler
      const yeni = d.prepare(`
        WITH g AS (SELECT r.customer_id, date(r.completed_at, '+3 hours') AS gun FROM rentals r
                    WHERE r.rental_status = 'Completed' AND (SELECT sum(${NET}) FROM rental_items ri WHERE ri.rental_id = r.rental_id) > 0)
        SELECT count(*) AS n FROM (SELECT customer_id, min(gun) AS ilk FROM g WHERE gun <= '2026-10-31' GROUP BY customer_id)
         WHERE ilk BETWEEN '2026-10-01' AND '2026-10-31'`).get().n;
      assert.equal(kpi.newCustomers.value, yeni);
      // Açık talep ve çözüm süresi (saat)
      const t = d.prepare(`SELECT
          (SELECT count(*) FROM tickets WHERE created_at < '2026-10-31T21:00:00.000Z' AND (resolved_at IS NULL OR resolved_at >= '2026-10-31T21:00:00.000Z')) AS acik,
          (SELECT avg((julianday(resolved_at) - julianday(created_at)) * 24) FROM tickets
            WHERE resolved_at >= '2026-09-30T21:00:00.000Z' AND resolved_at < '2026-10-31T21:00:00.000Z') AS saat`).get();
      assert.equal(kpi.openTickets.value, t.acik);
      assert.ok(Math.abs(kpi.avgResolutionHours.value - t.saat) < 0.06, `${kpi.avgResolutionHours.value} ~ ${t.saat}`);
      // Kanal filtresi aynı kuralla
      const app = Object.fromEntries((await pazarlama.get("/api/admin/analytics?source=demo&channel=app")).json.kpis.map((k) => [k.code, k.value]));
      assert.equal(app.validRentals, bagimsiz("2026-10-01", "2026-10-31", "App").n);
    } finally {
      d.close();
    }
    // Kapsam dışına taşan önceki dönem: karşılaştırma yok
    const ocak = (await pazarlama.get("/api/admin/analytics?source=demo&start=2026-01-01&end=2026-01-31")).json;
    assert.equal(ocak.previousPeriod, null);
    assert.ok(ocak.kpis.every((k) => k.previous === null && k.changePct === null));
    assert.equal(ocak.charts.monthlyRevenue.length, 1);
    assert.equal(ocak.charts.topListings.length <= 5, true);

    const q = (await yonetici.get("/api/admin/analytics/quality")).json;
    assert.equal(q.tests.length, 18);
    assert.ok(q.tests.every((x) => x.pass), JSON.stringify(q.tests.filter((x) => !x.pass)));
    // DQ12: aynı seed → aynı içerik; farklı seed → farklı
    assert.equal(icerikOzeti(demoKayitlariUret()), q.meta.contentSha256);
    assert.notEqual(icerikOzeti(demoKayitlariUret(1)), q.meta.contentSha256);
    // Sentetik veri uygulama tablolarına yazılmadı
    assert.equal(db().prepare("SELECT count(*) AS n FROM profiles WHERE display_name LIKE '%sentetik%'").get().n, 0);
  });

  /* ---------------- Denetim kaydı ---------------- */
  it("denetim kaydı: yönetim işlemleri izlenebilir; kişisel ya da gizli veri içermez; filtrelenir", async () => {
    const r = await yonetici.get("/api/admin/audit-events?action=user.");
    assert.equal(r.status, 200);
    assert.ok(r.json.events.some((e) => e.action === "user.suspended" && e.actor && e.targetType === "user"));
    assert.ok(r.json.events.every((e) => e.action.startsWith("user.")));
    const karar = (await yonetici.get("/api/admin/audit-events?action=dispute.")).json.events;
    assert.ok(karar.some((e) => e.action === "dispute.decided" && e.metadata.capturedKurus === 600));
    const tumu = db().prepare("SELECT action, metadata_json FROM audit_events").all();
    assert.ok(tumu.length > 20);
    const ham = tumu.map((e) => e.metadata_json ?? "").join("\n");
    assert.doesNotMatch(ham, /@|argon2|parola|password|TR\d{2}\s?\d{4}|05\d{2}\s?\d{3}/i, "denetim kaydında e-posta, parola, IBAN, telefon yok");
    for (const e of tumu) assert.ok(!/(reason|note|body)"/.test(e.metadata_json ?? ""), `${e.action}: serbest metin denetime yazılmaz`);
    assert.equal((await operasyon.get("/api/admin/audit-events")).status, 403);
  });
});
