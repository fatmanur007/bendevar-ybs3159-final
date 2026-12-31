/* P09 · Ödeme, komisyon, depozito, iade ve hak ediş (TEST simülasyonu).
   Deterministik senaryolar: başarı, başarısızlık + yeniden deneme, idempotency, imzalı / tekrarlı /
   sıra dışı webhook, gecikmeli sonuç (timeout), hold bitişinden sonra gelen ödeme, mükerrer ödeme,
   ücretsiz / geç / sahip / sistem iptali iadesi, depozito blokesi ve kesintisi, hak ediş, mutabakat. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { ODEME, depozitoAcilisMs, kdvAyir, oranla } from "../lib/odeme.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeBaslat, odemeYap, startTestServer, webhookGonder, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0);
const SAAT = 3600 * 1000;
const anahtar = () => randomBytes(16).toString("base64url");
const ONAY = { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." };

describe("ödeme (P09, TEST simülasyonu)", () => {
  let s;
  let sahip;
  let mert;
  let kerem;
  let yonetici;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);

  before(async () => {
    assert.ok(ILAN, "depozitolu demo ilan bulunamadı");
    s = await startTestServer();
    sahip = s.agent();
    assert.equal((await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    mert = s.agent();
    assert.equal((await mert.login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    kerem = await yeniKullanici(s, "kerem.odeme@ornek.test", undefined, "Kerem Test");
    yonetici = s.agent();
    assert.equal((await yonetici.login("yonetici@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    // Testler kendi günlerini kullansın: demo kapalı günleri bu ilandan kaldır
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
  });
  after(() => s.close());

  const db = () => s.db;
  const kiralama = (id) => db().prepare("SELECT * FROM rentals WHERE id = ?").get(id);
  const odemeler = (id) => db().prepare("SELECT * FROM payments WHERE rental_id = ? ORDER BY id").all(id);
  const defter = (id) => Object.fromEntries(db().prepare("SELECT kind, SUM(amount_kurus) AS n FROM ledger_entries WHERE rental_id = ? GROUP BY kind").all(id).map((x) => [x.kind, x.n]));
  const depozito = (id) => db().prepare("SELECT * FROM deposits WHERE rental_id = ?").get(id);
  const hakEdis = (id) => db().prepare("SELECT * FROM payouts WHERE rental_id = ?").get(id);
  const iadeler = (id) => db().prepare("SELECT f.* FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ? ORDER BY f.id").all(id);
  const simOturum = (token) => db().prepare("SELECT * FROM sim_checkouts WHERE token = ?").get(token);
  const ayrinti = async (a, id) => (await a.get(`/api/rentals/${id}`)).json?.rental;
  const isle = (ileriMs = 0) => s.app.odeme.isleriCalistir(Date.now() + ileriMs);

  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  const onayla = async (a, bas, bit) => {
    const id = await talepEt(a, bas, bit);
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, ONAY)).status, 200);
    return id;
  };
  const kesinlestir = async (a, bas, bit) => {
    const id = await onayla(a, bas, bit);
    const o = await odemeYap(a, id);
    assert.equal(o.dogrulama.json.rental.status, "confirmed", o.dogrulama.text);
    return id;
  };
  /** Teslim ve iade: iki taraf; sahibin iadesi isteğe bağlı hasarlı. */
  const kirala = async (a, id) => {
    assert.equal((await sahip.post(`/api/rentals/${id}/handover`, {})).status, 200);
    assert.equal((await a.post(`/api/rentals/${id}/handover`, {})).json.rental.status, "in_progress");
  };

  /* ---------------- Başarı: doğru komisyon, bakiye ve depozito ayrımı ---------------- */
  it("başarılı ödeme: tarayıcı dönüşü tek başına yetmez; sunucu sorgusu doğrular; tek ödeme, doğru komisyon ve depozito ayrımı", async () => {
    const id = await onayla(mert, T(1), T(3));
    const r = kiralama(id);
    const once = await ayrinti(mert, id);
    assert.equal(once.payment.enabled, true);
    assert.equal(once.payment.test, true);
    assert.equal(once.payment.deposit.mode, "with_payment", "yakın tarihli kiralamada bloke ödemeyle");
    assert.equal(once.payment.policy.lateCancelRefundBp, 5000);

    const { yanit, token } = await odemeBaslat(mert, id);
    assert.equal(yanit.status, 200, yanit.text);
    assert.match(yanit.json.paymentPageUrl, /^\/odeme-test\.html\?token=sim_tok_/);
    // Barındırılan TEST sayfası: tutarlar sunucudan, kart alanı yok
    const sayfa = (await s.agent().get(`/api/sandbox/checkout/${token}`)).json.checkout;
    assert.equal(sayfa.merchant, "BendeVar (TEST)");
    assert.equal(sayfa.chargeKurus, r.total_kurus);
    assert.equal(sayfa.preauthKurus, r.deposit_kurus);
    assert.ok(!/cardNumber|cardHolder|cvc|cvv|expir(y|e)Month/i.test(JSON.stringify(sayfa)), "kart alanı yok");

    assert.equal((await mert.post(`/api/sandbox/checkout/${token}/complete`, { scenario: "success" })).status, 200);
    // Sağlayıcı başarılı dedi ama henüz kimse sorgulamadı: kiralama kesinleşmedi
    assert.equal(kiralama(id).status, "approved", "dönüş/sonuç doğrulanmadan kesinleşmez");
    assert.equal(kiralama(id).payment_status, "unpaid");

    const v = await mert.post(`/api/rentals/${id}/payment/verify`, {});
    assert.equal(v.status, 200, v.text);
    const k = v.json.rental;
    assert.equal(k.status, "confirmed");
    assert.equal(k.paymentStatus, "paid");
    assert.equal(k.payment.paidKurus, r.total_kurus, "kiracı yalnız kira toplamını öder");
    assert.equal(k.payment.deposit.status, "held");
    assert.equal(k.payment.deposit.coversReturn, true);
    assert.ok(!k.actions.includes("pay"));

    const p = odemeler(id);
    assert.equal(p.length, 1);
    assert.equal(p[0].accepted, 1);
    assert.equal(p[0].charge_kurus, r.total_kurus);
    assert.equal(p[0].preauth_kurus, r.deposit_kurus);

    // Komisyon %10 (kuruş, yarım yukarı), sahip %90; KDV komisyonun içinden ayrı kayıt; ücret ayrı
    const komisyon = oranla(r.subtotal_kurus, 1000);
    assert.equal(r.commission_kurus, komisyon);
    const d = defter(id);
    assert.equal(d.rent_charged, r.total_kurus);
    assert.equal(d.commission, komisyon);
    assert.equal(d.owner_share, r.total_kurus - komisyon);
    assert.equal(d.commission + d.owner_share, d.rent_charged);
    assert.equal(d.commission_vat, kdvAyir(komisyon, 2000));
    assert.equal(d.provider_fee, oranla(r.total_kurus, 250) + 25);
    assert.equal(d.deposit_held, r.deposit_kurus, "depozito ayrı kayıt; kiraya karışmaz");
    const h = hakEdis(id);
    assert.equal(h.status, "pending");
    assert.equal(h.amount_kurus, r.total_kurus - komisyon);
    // Sahip görür: komisyon ve payı; kiracı görmez
    const sd = await ayrinti(sahip, id);
    assert.equal(sd.payment.payout.amountKurus, h.amount_kurus);
    assert.equal(k.payment.payout, null);
    assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:confirmed`).n, 1);
  });

  /* ---------------- Başarısızlık ve yeniden deneme ---------------- */
  it("başarısız ödeme (kart reddi, 3DS, depozito reddi) kiralamayı değiştirmez; yeni denemeyle tamamlanır", async () => {
    const id = await onayla(mert, T(3), T(4));
    for (const senaryo of ["card_declined", "3ds_failed", "deposit_declined"]) {
      const o = await odemeYap(mert, id, { senaryo });
      const k = o.dogrulama.json.rental;
      assert.equal(k.status, "approved", senaryo);
      assert.equal(k.paymentStatus, "unpaid");
      assert.ok(k.actions.includes("pay"), "yeniden denenebilir");
      assert.equal(k.payment.lastAttempt.status, "failed");
      assert.ok(k.payment.lastAttempt.failureLabel.length > 5);
    }
    assert.deepEqual(odemeler(id).map((p) => p.failure_code), ["CARD_DECLINED", "THREEDS_FAILED", "DEPOSIT_DECLINED"]);
    assert.deepEqual(defter(id), {}, "başarısız denemede defter kaydı yok");
    const o = await odemeYap(mert, id);
    assert.equal(o.dogrulama.json.rental.status, "confirmed");
    assert.equal(odemeler(id).filter((p) => p.accepted).length, 1);
  });

  /* ---------------- Idempotency ve tutar doğrulama ---------------- */
  it("aynı istek anahtarı aynı niyeti döner; başka kiralamada 409; tutar uyuşmazsa 409; yeni deneme eskisini kapatır", async () => {
    const a = await onayla(mert, T(5), T(6));
    const b = await onayla(mert, T(7), T(8));
    const ak = anahtar();
    const [x, y] = await Promise.all([odemeBaslat(mert, a, { anahtar: ak }), odemeBaslat(mert, a, { anahtar: ak })]);
    assert.equal(x.yanit.json.payment.id, y.yanit.json.payment.id);
    assert.equal([x, y].filter((r) => r.yanit.json.replay).length, 1);
    assert.equal(odemeler(a).length, 1);
    const baska = await odemeBaslat(mert, b, { anahtar: ak });
    assert.equal(baska.yanit.status, 409);
    assert.equal(baska.yanit.json.error.code, "IDEMPOTENCY_CONFLICT");
    const yanlis = await odemeBaslat(mert, a, { tutar: 1 });
    assert.equal(yanlis.yanit.json.error.code, "PRICE_CHANGED");
    const yanlisDepozito = await odemeBaslat(mert, a, { depozito: 0 });
    assert.equal(yanlisDepozito.yanit.json.error.code, "PRICE_CHANGED");
    // Yeni deneme: eski niyet SUPERSEDED, sağlayıcıdaki oturumu kapanır; eski sekmeden ödenemez
    const yeni = await odemeBaslat(mert, a);
    assert.notEqual(yeni.token, x.token);
    assert.equal(odemeler(a)[0].failure_code, "SUPERSEDED");
    assert.equal(simOturum(x.token).status, "expired");
    const eski = await mert.post(`/api/sandbox/checkout/${x.token}/complete`, { scenario: "success" });
    assert.equal(eski.status, 409);
    // Taraf olmayan ve sahip ödeme başlatamaz
    assert.equal((await odemeBaslat(kerem, a, { tutar: 1, depozito: 1 })).yanit.status, 404);
    assert.equal((await odemeBaslat(sahip, a)).yanit.json.error.code, "WRONG_PARTY");
  });

  /* ---------------- Webhook: imza, tekrar, sıra dışı ---------------- */
  it("webhook: imzasız/yanlış/eski imza reddedilir; geçerli olay sorguyla uygulanır; tekrar ve sıra dışı olay zararsız", async () => {
    const id = await onayla(kerem, T(9), T(10));
    const { token } = await odemeBaslat(kerem, id);
    const olay = (tur, durum) => ({ eventId: `evt_${randomBytes(8).toString("hex")}`, eventType: tur, token, conversationId: "x", status: durum, occurredAt: new Date().toISOString() });

    const imzasiz = await fetch(`${s.base}/api/payments/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(olay("checkout.completed", "succeeded")) });
    assert.equal(imzasiz.status, 401);
    assert.equal((await webhookGonder(s, olay("checkout.completed", "succeeded"), { gizli: "x".repeat(64) })).status, 401, "yanlış anahtar");
    assert.equal((await webhookGonder(s, olay("checkout.completed", "succeeded"), { t: Date.now() - 10 * 60 * 1000 })).status, 401, "eski zaman damgası");
    assert.equal(db().prepare("SELECT count(*) AS n FROM payment_events").get().n, 0, "reddedilen olay kaydedilmez");

    // Olay "başarılı" diyor ama sağlayıcıda ödeme henüz yok: hiçbir şey değişmez
    const erken = await webhookGonder(s, olay("checkout.completed", "succeeded"));
    assert.equal(erken.status, 200);
    assert.equal(erken.json.outcome, "no_change");
    assert.equal(kiralama(id).status, "approved");

    await kerem.post(`/api/sandbox/checkout/${token}/complete`, { scenario: "success" });
    const basari = olay("checkout.completed", "succeeded");
    const w = await webhookGonder(s, { ...basari, cardNumber: "4111111111111111" });
    assert.equal(w.json.outcome, "applied");
    assert.equal(kiralama(id).status, "confirmed", "verify çağrılmadan webhook + sorgu ile kesinleşti");
    const kayit = db().prepare("SELECT payload_json FROM payment_events WHERE event_id = ?").get(basari.eventId);
    assert.ok(!/4111|cardNumber/.test(kayit.payload_json), "olay kaydında yalnız gereken alanlar");

    // Aynı olay tekrar: duplicate; ikinci defter / bildirim yok
    const tekrar = await webhookGonder(s, { ...basari, cardNumber: "4111111111111111" });
    assert.equal(tekrar.json.duplicate, true);
    // Sıra dışı: eski "failed" olayı sonradan gelir; sağlayıcı kaydı esas alınır
    const eski = await webhookGonder(s, { ...olay("checkout.completed", "failed"), occurredAt: new Date(Date.now() - 60000).toISOString() });
    assert.equal(eski.json.outcome, "no_change");
    assert.equal(kiralama(id).status, "confirmed");
    assert.equal(kiralama(id).payment_status, "paid");
    assert.equal(db().prepare("SELECT count(*) AS n FROM ledger_entries WHERE rental_id = ? AND kind = 'rent_charged'").get(id).n, 1);
    // Bilinmeyen belirteç: kaydedilir, uygulanmaz
    const bilinmeyen = await webhookGonder(s, { ...olay("checkout.completed", "succeeded"), token: "sim_tok_bilinmeyen" });
    assert.equal(bilinmeyen.json.outcome, "unknown_payment");
  });

  /* ---------------- Gecikmeli sonuç (timeout) ---------------- */
  it("banka yanıtı gecikirse 'işleniyor' görünür, kesinleşmez; sonuç gelince iş/olay uygular", async () => {
    const id = await onayla(kerem, T(11), T(12));
    const o = await odemeYap(kerem, id, { senaryo: "delayed" });
    const k = o.dogrulama.json.rental;
    assert.equal(k.status, "approved");
    assert.equal(k.payment.lastAttempt.status, "processing");
    assert.equal(simOturum(o.token).status, "processing");
    // Sağlayıcıda sonuç görünür olur; zamanlayıcı işi sorgulayıp uygular
    db().prepare("UPDATE sim_checkouts SET result_visible_at = ? WHERE token = ?").run(new Date(Date.now() - 1000).toISOString(), o.token);
    await isle();
    assert.equal(kiralama(id).status, "confirmed");
  });

  /* ---------------- Hold bitti, ödeme sonra geldi ---------------- */
  it("hold süresi dolduktan sonra gelen ödeme kabul edilmez: tamamı iade, bloke çözülür, günler açık kalır", async () => {
    const id = await onayla(mert, T(13), T(14));
    const o = await odemeYap(mert, id, { senaryo: "delayed" });
    db().prepare("UPDATE rentals SET hold_expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), id);
    zamanAsimlariniIsle(db());
    assert.equal(kiralama(id).status, "expired");
    db().prepare("UPDATE sim_checkouts SET result_visible_at = ? WHERE token = ?").run(new Date(Date.now() - 1000).toISOString(), o.token);
    await isle();
    const p = odemeler(id)[0];
    assert.equal(p.status, "paid", "sağlayıcıdaki gerçek kaydedilir");
    assert.equal(p.accepted, 0);
    const f = iadeler(id);
    assert.equal(f.length, 1);
    assert.equal(f[0].reason, "late_payment");
    assert.equal(f[0].status, "succeeded");
    assert.equal(f[0].amount_kurus, p.charge_kurus);
    assert.equal(kiralama(id).status, "expired");
    assert.equal(kiralama(id).payment_status, "refunded");
    assert.equal(simOturum(o.token).refunded_kurus, p.charge_kurus);
    assert.equal(simOturum(o.token).preauth_status, "released");
    const d = defter(id);
    assert.equal(d.refund, d.rent_charged);
    assert.equal(d.commission - d.commission_reversal, 0);
    assert.equal(d.owner_share - d.owner_share_reversal, 0);
    assert.equal(hakEdis(id), undefined, "kabul edilmeyen ödemeye hak ediş yok");
    assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:payment:${p.id}:unaccepted`).n, 1);
  });

  /* ---------------- Mükerrer ödeme ---------------- */
  it("mükerrer ödeme: iki deneme de tahsil edilirse yalnız biri kabul edilir, diğeri tamamen iade edilir", async () => {
    const id = await onayla(kerem, T(15), T(16));
    const ilk = await odemeYap(kerem, id, { senaryo: "delayed" }); // banka yanıtı bekleniyor
    const ikinci = await odemeYap(kerem, id); // kullanıcı yeniden denedi ve başarılı oldu
    assert.equal(ikinci.dogrulama.json.rental.status, "confirmed");
    db().prepare("UPDATE sim_checkouts SET result_visible_at = ? WHERE token = ?").run(new Date(Date.now() - 1000).toISOString(), ilk.token);
    await isle();
    const p = odemeler(id);
    assert.deepEqual(p.map((x) => [x.status, x.accepted]), [["paid", 0], ["paid", 1]]);
    const f = iadeler(id);
    assert.equal(f.length, 1);
    assert.equal(f[0].reason, "duplicate");
    assert.equal(f[0].payment_id, p[0].id);
    assert.equal(kiralama(id).payment_status, "paid", "kabul edilen ödeme etkilenmez");
    assert.equal(depozito(id).status, "held");
    assert.equal(simOturum(ilk.token).preauth_status, "released", "mükerrer blokesi çözülür");
  });

  /* ---------------- İptal iadeleri ---------------- */
  it("ücretsiz iptal tam iade; sahip iptali tam iade; hak ediş iptal, bloke çözülür", async () => {
    const a = await kesinlestir(mert, T(17), T(19));
    const c = await mert.post(`/api/rentals/${a}/cancel`, {});
    assert.equal(c.status, 200, c.text);
    assert.equal(c.json.cancellation.refundReason, "renter_cancel");
    assert.equal(c.json.cancellation.refundKurus, kiralama(a).total_kurus);
    assert.equal(c.json.rental.paymentStatus, "refunded");
    assert.equal(c.json.rental.payment.refunds[0].status, "succeeded");
    assert.equal(hakEdis(a).status, "cancelled");
    assert.equal(depozito(a).status, "released");
    const d = defter(a);
    assert.equal(d.rent_charged - d.refund, 0);
    assert.equal(d.deposit_held, d.deposit_released);
    // Tekrar iptal: ikinci iade yok
    assert.equal((await mert.post(`/api/rentals/${a}/cancel`, {})).json.replay, true);
    assert.equal(iadeler(a).length, 1);

    const b = await kesinlestir(kerem, T(20), T(21));
    const so = await sahip.post(`/api/rentals/${b}/cancel`, { reason: "Eşya arızalandı, veremiyorum." });
    assert.equal(so.json.cancellation.refundReason, "owner_cancel");
    assert.equal(iadeler(b)[0].amount_kurus, kiralama(b).total_kurus);
    assert.equal(kiralama(b).payment_status, "refunded");
  });

  it("geç iptal: kira bedelinin %50'si iade; kalan yarıdan komisyon; sahip payı ve hak ediş buna göre", async () => {
    const id = await kesinlestir(mert, T(0), T(1)); // alış bugün: ücretsiz iptal süresi geçti
    const r = kiralama(id);
    const c = await mert.post(`/api/rentals/${id}/cancel`, { reason: "Planım değişti." });
    assert.equal(c.json.rental.cancellation.late, true);
    const iade = oranla(r.total_kurus, ODEME.gecIptalIadeBp);
    assert.equal(c.json.cancellation.refundKurus, iade);
    assert.equal(c.json.rental.paymentStatus, "partially_refunded");
    const kalan = r.total_kurus - iade;
    const komisyon = oranla(kalan, 1000);
    const d = defter(id);
    assert.equal(d.refund, iade);
    assert.equal(d.commission - d.commission_reversal, komisyon, "net komisyon kalan tutar üzerinden");
    assert.equal(d.owner_share - d.owner_share_reversal, kalan - komisyon);
    const h = hakEdis(id);
    assert.equal(h.amount_kurus, kalan - komisyon);
    assert.equal(h.status, "paid", "iade tamamlandı, teslim/iade yok: kalan pay hemen aktarılır (TEST)");
    assert.equal(depozito(id).status, "released");
  });

  it("teslim gerçekleşmezse sistem iptali tam iade yapar (iş tekrar güvenli)", async () => {
    const id = await kesinlestir(kerem, T(22), T(23));
    const ileri = Date.parse(`${T(23)}T12:00:00+03:00`);
    zamanAsimlariniIsle(db(), ileri);
    zamanAsimlariniIsle(db(), ileri);
    await isle();
    await isle();
    assert.equal(kiralama(id).status, "cancelled");
    const f = iadeler(id);
    assert.equal(f.length, 1);
    assert.equal(f[0].reason, "system_cancel");
    assert.equal(f[0].amount_kurus, kiralama(id).total_kurus);
    assert.equal(kiralama(id).payment_status, "refunded");
  });

  /* ---------------- Depozito: teslimden önce ayrı adım ---------------- */
  it("ileri tarihli kiralamada bloke ödemede alınmaz; teslimden önce ayrı adım; bloke yoksa teslim onaylanamaz", async () => {
    const id = await onayla(mert, T(40), T(41));
    const once = await ayrinti(mert, id);
    assert.equal(once.payment.deposit.mode, "before_handover");
    const o = await odemeYap(mert, id);
    assert.equal(odemeler(id)[0].preauth_kurus, 0, "bu ödemede bloke yok");
    const k = o.dogrulama.json.rental;
    assert.equal(k.status, "confirmed");
    assert.equal(k.payment.deposit.status, "not_held");
    assert.ok(!k.actions.includes("payDeposit"), "bloke penceresi henüz açılmadı");
    assert.equal((await odemeBaslat(mert, id, { purpose: "deposit" })).yanit.json.error.code, "TOO_EARLY");
    assert.ok(Date.parse(k.payment.deposit.availableFrom) === depozitoAcilisMs(kiralama(id)));
    // Kiralamayı bugüne taşı (yalnız test): bloke penceresi açılır, teslim blokesiz onaylanamaz
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(1), id);
    const simdi = await ayrinti(mert, id);
    assert.ok(simdi.actions.includes("payDeposit"));
    assert.ok(!simdi.actions.includes("confirmHandover"), "bloke alınmadan teslim eylemi yok");
    const engel = await sahip.post(`/api/rentals/${id}/handover`, {});
    assert.equal(engel.status, 409);
    assert.equal(engel.json.error.code, "DEPOSIT_REQUIRED");
    // Bloke ayrı adımda: tahsilat yok, yalnız ön provizyon
    const dp = await odemeYap(mert, id, { purpose: "deposit" });
    assert.equal(dp.dogrulama.json.rental.payment.deposit.status, "held");
    assert.equal(odemeler(id)[1].charge_kurus, 0);
    assert.equal(defter(id).rent_charged, kiralama(id).total_kurus, "ikinci kira tahsilatı yok");
    assert.equal(defter(id).deposit_held, kiralama(id).deposit_kurus);
    await kirala(mert, id);
    await sahip.post(`/api/rentals/${id}/return`, {});
    assert.equal((await mert.post(`/api/rentals/${id}/return`, {})).json.rental.status, "completed");
  });

  /* ---------------- Hasar kesintisi: iki taraf anlaşırsa ---------------- */
  it("kiracının Kabul et / Kabul etmiyorum pencereleri, erişebildikleri bir metin yardımcısı kullanır", () => {
    const js = readFileSync(new URL("../../website/js/kiralama.js", import.meta.url), "utf8").replaceAll("\r\n", "\n");
    const kesinti = js.slice(js.indexOf("  function kesintiCiz() {"), js.indexOf("\n  }\n", js.indexOf("  function kesintiCiz() {")));
    assert.match(kesinti, /govde: \[p\(/);
    // Yardımcı başka bir işlevin içinde kalırsa düğmeler hiçbir şey yapmaz (27 Aralık hatası)
    assert.match(js, /^ {2}(function p\(|const p = )/m, "p() dosya düzeyinde tanımlı");
  });

  it("kesinti: sahip hasar bildirimiyle önerir; kiracı kabul ederse kısmi tahsil, kalan bloke çözülür, hak edişe eklenir", async () => {
    const id = await kesinlestir(kerem, T(0), T(1));
    await kirala(kerem, id);
    assert.equal((await sahip.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: 5000, note: "Gövdede çatlak var, onarım bedeli." })).json.error.code, "INVALID_STATE", "iade aşaması değil");
    const hasar = await sahip.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "Gövdede belirgin bir çatlak oluşmuş." });
    assert.equal(hasar.json.rental.disputeStatus, "open");
    assert.ok(hasar.json.rental.actions.includes("proposeClaim"));
    const d0 = depozito(id);
    assert.equal((await sahip.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: d0.amount_kurus + 1, note: "Fazla tutar denemesi yapılıyor." })).status, 400);
    assert.equal((await kerem.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: 5000, note: "Kiracı öneremez bunu." })).json.error.code, "WRONG_PARTY");
    const tutar = Math.floor(d0.amount_kurus / 3);
    const t = await sahip.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: tutar, note: "Gövdede çatlak var, onarım bedeli." });
    assert.equal(t.status, 201, t.text);
    assert.equal(t.json.rental.payment.claim.status, "proposed");
    assert.equal((await sahip.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: tutar, note: "İkinci teklif denemesi." })).json.error.code, "CLAIM_EXISTS");
    // Bağlı bildirim yanıt beklerken geri çekilemez
    const rapor = t.json.rental.damageReports[0];
    assert.equal((await sahip.post(`/api/rentals/${id}/damage/${rapor.id}/withdraw`, {})).status, 409);
    await kerem.post(`/api/rentals/${id}/return`, {});
    assert.equal(kiralama(id).status, "completed");
    await isle();
    assert.equal(hakEdis(id).status, "on_hold", "teklif yanıt beklerken hak ediş tutulur");
    const k = await kerem.post(`/api/rentals/${id}/deposit-claim/respond`, { decision: "accept" });
    assert.equal(k.status, 200, k.text);
    assert.equal(k.json.rental.payment.claim.status, "accepted");
    assert.equal(k.json.rental.disputeStatus, "resolved");
    const d = depozito(id);
    assert.equal(d.status, "partially_captured");
    assert.equal(d.captured_kurus, tutar);
    const h = hakEdis(id);
    assert.equal(h.deposit_capture_kurus, tutar);
    assert.equal(h.amount_kurus, h.rent_share_kurus + tutar, "kesinti komisyonsuz sahibe");
    const dd = defter(id);
    assert.equal(dd.deposit_captured, tutar);
    assert.equal(dd.deposit_released, d.amount_kurus - tutar);
    // 48 saat dolmadan aktarılmaz; dolunca serbest + aktarıldı (TEST)
    await isle(47 * SAAT);
    assert.equal(hakEdis(id).status, "pending");
    await isle(49 * SAAT);
    assert.equal(hakEdis(id).status, "paid");
    assert.equal(defter(id).payout_paid, h.amount_kurus);
    assert.equal((await kerem.post(`/api/rentals/${id}/deposit-claim/respond`, { decision: "reject" })).status, 409);
  });

  it("kiracı reddederse uyuşmazlık açık kalır, bloke ve hak ediş tutulur (personel kararı P11)", async () => {
    const id = await kesinlestir(mert, T(18), T(19)); // bloke ödemede alınır; sonra bugüne taşınır (yalnız test)
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(1), id);
    await kirala(mert, id);
    await sahip.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "Parça eksik teslim edildi, kayıp." });
    await mert.post(`/api/rentals/${id}/return`, {});
    await sahip.post(`/api/rentals/${id}/deposit-claim`, { amountKurus: 1000, note: "Kayıp parçanın bedeli." });
    const r = await mert.post(`/api/rentals/${id}/deposit-claim/respond`, { decision: "reject" });
    assert.equal(r.json.rental.payment.claim.status, "rejected");
    assert.equal(r.json.rental.disputeStatus, "open");
    await isle(72 * SAAT);
    assert.equal(depozito(id).status, "held", "otomatik kesinti ya da serbest bırakma yok");
    assert.equal(hakEdis(id).status, "on_hold");
    assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:claim_rejected`).n, 0);
    assert.equal(db().prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:deposit.claim_rejected`).n, 1);
    // Bloke 25 günü aşarsa süresi dolar (sağlayıcı kaldırır), iki taraf bilgilendirilir
    await isle((ODEME.blokeGun + 1) * 24 * SAAT);
    assert.equal(depozito(id).status, "expired");
  });

  /* ---------------- Sorunsuz tamamlanma: hak ediş ve bloke ---------------- */
  it("sorunsuz iade: 48 saat sonra bloke çözülür, hak ediş serbest bırakılır ve aktarılır; bakiye = sahip payı", async () => {
    const id = await kesinlestir(kerem, T(20), T(21));
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(1), id);
    await kirala(kerem, id);
    await sahip.post(`/api/rentals/${id}/return`, {});
    await kerem.post(`/api/rentals/${id}/return`, {});
    await isle();
    assert.equal(depozito(id).status, "held");
    assert.equal(hakEdis(id).status, "pending");
    assert.ok(hakEdis(id).available_at);
    await isle(49 * SAAT);
    assert.equal(depozito(id).status, "released");
    const h = hakEdis(id);
    assert.equal(h.status, "paid");
    const r = kiralama(id);
    const d = defter(id);
    assert.equal(h.amount_kurus, r.owner_earning_kurus);
    assert.equal(d.payout_released, r.owner_earning_kurus);
    assert.equal(d.deposit_held, d.deposit_released, "depozito sahibe geçmez");
    const k = (await sahip.get("/api/owner/earnings")).json;
    assert.equal(k.paymentsLive, false);
    assert.equal(k.paymentMode, "simulation");
    assert.ok(k.groups.paid.ownerEarningKurus >= h.amount_kurus);
  });

  /* ---------------- Mutabakat ---------------- */
  it("mutabakat: personel görür; kayıtlar sağlayıcıyla eşleşir; fark raporlanır", async () => {
    assert.equal((await mert.get("/api/admin/payments/reconciliation")).status, 403);
    const r = await yonetici.get("/api/admin/payments/reconciliation");
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.reconciliation.test, true);
    assert.deepEqual(r.json.reconciliation.mismatches, []);
    assert.ok(r.json.reconciliation.checked >= 10);
    const t = r.json.reconciliation.totals;
    assert.equal(t.commissionKurus + t.ownerShareKurus, t.chargedKurus - t.refundedKurus + (r.json.reconciliation.ledger.deposit_captured ?? 0));
    // Sağlayıcı tarafında beklenmeyen iade: fark olarak çıkar
    const bir = db().prepare("SELECT token FROM sim_checkouts WHERE status = 'succeeded' AND refunded_kurus = 0 LIMIT 1").get();
    db().prepare("UPDATE sim_checkouts SET refunded_kurus = 1 WHERE token = ?").run(bir.token);
    const f = (await yonetici.get("/api/admin/payments/reconciliation")).json.reconciliation.mismatches;
    assert.ok(f.some((x) => x.field === "refunded" && x.provider === 1));
    db().prepare("UPDATE sim_checkouts SET refunded_kurus = 0 WHERE token = ?").run(bir.token);
  });
});
