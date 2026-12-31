/* Web sitesi ↔ CRM kiralama bağlantısı: form → veritabanı → CRM → kullanıcı ekranı.
   Yedi aşama, yetki, ödeme ve takvim kuralları, çift kayıt, eski ekran çakışması. Veri geçici; ödeme TEST simülasyonu. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { ASAMA_ADLARI, asama, ekipGecisleri } from "../lib/kiralama-akis.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
const anahtar = () => randomBytes(16).toString("base64url");
const bugun = bugunTR();
const T = (n) => gunEkle(bugun, n);

describe("site ve CRM aynı kiralamayı kullanır", () => {
  let s, sahip, deniz, ops, yonetici;
  before(async () => {
    s = await startTestServer();
    const gir = async (k) => { const a = s.agent(); assert.equal((await a.login(`${k}@demo.bendevar.test`, DEMO_PAROLA)).status, 200, k); return a; };
    [sahip, ops, yonetici] = [await gir("ayse"), await gir("operasyon"), await gir("yonetici")];
    deniz = await yeniKullanici(s, "deniz@ornek.test", undefined, "Deniz");
  });
  after(() => s.close());

  const db = () => s.db;
  const satir = (id) => db().prepare("SELECT * FROM rentals WHERE id = ?").get(id);
  const bildirimler = (id, tip) => db().prepare("SELECT count(*) AS n FROM notifications WHERE type = ? AND json_extract(payload_json, '$.rentalId') = ?").get(tip, id).n;
  const govde = async (bas, bit, ek = {}) => ({ listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), renterName: "Deniz Yıldız",
    expectedTotalKurus: (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote.totalKurus, ...ek });
  const talep = async (bas, bit) => { const r = await deniz.post("/api/rentals", await govde(bas, bit)); assert.equal(r.status, 201, r.text); return r.json.rental.id; };
  const crm = async (a, id) => (await a.get(`/api/crm/rentals/${id}`)).json;
  const gec = async (a, id, to, ek = {}) => a.post(`/api/crm/rentals/${id}/status`, { to, expectedStage: (await crm(a, id)).rental.stage, ...ek });
  const benimki = async (id) => (await deniz.get("/api/me/rentals")).json.rentals.find((r) => r.id === id);
  const kaydir = (id, bas, bit) => db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(bas, bit, id);

  it("form kaydı CRM'e bütün alanlarıyla düşer ve yeniden okununca durur", async () => {
    const id = await talep(T(20), T(23));
    const l = (await ops.get("/api/crm/rentals?source=all&sort=created&dir=desc")).json;
    const k = l.rentals.find((r) => r.id === id);
    assert.equal(k.reference, "#" + id);
    assert.deepEqual([k.renter.name, k.renter.email, k.title, k.start, k.end, k.stage, k.stageLabel], ["Deniz Yıldız", "deniz@ornek.test", ILAN.baslik ?? k.title, T(20), T(23), "new", "Yeni Talep"]);
    assert.equal(k.totalKurus, satir(id).total_kurus);
    assert.equal(k.createdAt, satir(id).created_at);
    assert.match(k.image, /^\//, "görsel kök adresle gelir");
    assert.ok(k.owner.name && k.renter.id && k.owner.id);
    // Sunucu verisinden süzülür: ad, e-posta, numara ve aşama
    for (const q of ["q=deniz@ornek.test", "q=Deniz%20Y%C4%B1ld%C4%B1z", "q=%23" + id, "stage=new&q=" + id]) assert.ok((await ops.get("/api/crm/rentals?source=all&" + q)).json.rentals.some((r) => r.id === id), q);
    assert.ok(!(await ops.get("/api/crm/rentals?source=all&stage=completed&q=" + id)).json.rentals.some((r) => r.id === id));
    assert.equal((await yonetici.get("/api/crm/desk?source=all")).json.rentals.find((r) => r.id === id).stage, "new");
    // Eşya sahibi tam adı ve e-postayı görmez
    const g = (await sahip.get("/api/owner/requests")).text;
    assert.ok(!g.includes("Yıldız") && !g.includes("deniz@ornek.test"));
  });

  it("aynı kiralama iki kez oluşmaz; eksik ad ve değişen fiyat kaydedilmez", async () => {
    const say = () => db().prepare("SELECT count(*) AS n FROM rentals").get().n;
    const once = say();
    const g = await govde(T(26), T(28));
    const [a, b] = await Promise.all([deniz.post("/api/rentals", g), deniz.post("/api/rentals", g)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.json.rental.id, b.json.rental.id);
    assert.equal((await deniz.post("/api/rentals", await govde(T(27), T(29)))).status, 409, "aynı günlere ikinci talep");
    assert.equal(say(), once + 1);
    for (const ad of ["Deniz", "", "12 34", "<b>a</b> c"]) {
      const r = await deniz.post("/api/rentals", await govde(T(32), T(33), { renterName: ad }));
      assert.equal(r.status, 400, ad); assert.ok(r.json.error.fields.renterName);
    }
    assert.equal((await deniz.post("/api/rentals", await govde(T(32), T(33), { expectedTotalKurus: 1 }))).status, 409);
    assert.equal(say(), once + 1);
  });

  it("yedi aşama CRM'den yürür; kullanıcı her adımı kendi ekranında görür", async () => {
    const id = await talep(T(40), T(43));
    assert.equal((await benimki(id)).stageLabel, "Yeni Talep");
    assert.equal((await gec(ops, id, "awaiting")).json.rental.stageLabel, "Onay Bekliyor");
    assert.equal((await benimki(id)).stageLabel, "Onay Bekliyor");
    assert.equal(bildirimler(id, "rental.in_review"), 1);

    const erken = await gec(yonetici, id, "active");
    assert.equal(erken.status, 409); assert.match(erken.json.error.message, /onaylanmalı/);
    const onay = await gec(yonetici, id, "approved", { pickupTime: "11:00", returnTime: "17:00" });
    assert.equal(onay.status, 200, onay.text);
    assert.equal((await benimki(id)).stageLabel, "Onaylandı");
    assert.equal((await deniz.get(`/api/rentals/${id}`)).json.rental.meeting.pickupTime, "11:00");
    assert.deepEqual([bildirimler(id, "rental.approved"), bildirimler(id, "rental.approved_by_staff")], [1, 1]);

    // Ödeme alınmadan başlatılamaz ve CRM ödeme uydurmaz
    const odemesiz = await gec(yonetici, id, "active");
    assert.equal(odemesiz.status, 409); assert.match(odemesiz.json.error.message, /ödemesi bekleniyor/);
    assert.equal(satir(id).payment_status, "unpaid");
    assert.equal((await odemeYap(deniz, id)).dogrulama.json.rental.status, "confirmed");
    assert.match((await gec(yonetici, id, "active")).json.error.message, /henüz gelmedi/);

    kaydir(id, T(0), T(3));
    if (satir(id).deposit_kurus > 0) {
      assert.match((await gec(yonetici, id, "active")).json.error.message, /Depozito/, "depozitosuz teslim ekip için de kapalı");
      await odemeYap(deniz, id, { purpose: "deposit" });
    }
    const basla = await gec(yonetici, id, "active");
    assert.equal(basla.status, 200, basla.text);
    assert.deepEqual([satir(id).status, (await benimki(id)).stageLabel], ["in_progress", "Devam Ediyor"]);

    assert.equal((await gec(ops, id, "returning")).status, 200);
    assert.equal((await benimki(id)).stageLabel, "İade Bekliyor");
    assert.equal(satir(id).status, "in_progress", "durum değişmez, yalnız ekip işareti yazılır");
    assert.equal(bildirimler(id, "rental.return_requested"), 2);
    assert.equal((await gec(ops, id, "active")).json.rental.stage, "active", "işaret geri alınabilir");
    assert.equal((await gec(yonetici, id, "completed")).json.rental.stageLabel, "Tamamlandı");
    assert.equal((await benimki(id)).stageLabel, "Tamamlandı");
    assert.equal(satir(id).payment_status, "paid");

    const gecmis = db().prepare("SELECT to_status, actor_kind FROM rental_status_events WHERE rental_id = ? AND axis = 'rental' ORDER BY id").all(id).map((x) => x.to_status + ":" + x.actor_kind);
    assert.deepEqual(gecmis, ["pending:renter", "approved:admin", "confirmed:system", "in_progress:admin", "completed:admin"]);
    assert.equal(db().prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.stage_changed' AND target_id = ?").get(id).n, 6);
    const kapali = await gec(yonetici, id, "cancelled", { reason: "Kapanmış kaydı iptal denemesi" });
    assert.equal(kapali.status, 409);
    assert.ok((await crm(yonetici, id)).transitions.every((x) => !x.allowed));
  });

  it("iptal gerekçe ister, iki tarafa bildirilir, ödenmiş tutar iade edilir", async () => {
    const id = await talep(T(50), T(52));
    assert.equal((await gec(ops, id, "cancelled", { reason: "kısa" })).status, 400);
    assert.equal(satir(id).status, "pending");
    assert.equal((await gec(ops, id, "cancelled", { reason: "Eşya bakıma alındığı için iptal edildi." })).status, 200);
    const k = await benimki(id);
    assert.equal(k.stageLabel, "İptal Edildi"); assert.match(k.statusReason, /bakıma alındığı/);
    assert.equal(bildirimler(id, "rental.cancelled_by_staff"), 2);

    const odenen = await talep(T(55), T(57));
    await gec(yonetici, odenen, "approved"); await odemeYap(deniz, odenen);
    assert.equal((await gec(ops, odenen, "cancelled", { reason: "Operasyon iptal denemesi yapıyor." })).status, 409, "ödenmişi yalnız yönetici iptal eder");
    assert.equal((await gec(yonetici, odenen, "cancelled", { reason: "Taraflarla görüşülerek iptal edildi." })).status, 200);
    assert.equal(db().prepare("SELECT sum(f.amount_kurus) AS n FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ?").get(odenen).n, satir(odenen).total_kurus);
  });

  it("yetki: kullanıcı ve yabancı erişemez; operasyon taraf adına onay ve teslim kaydedemez", async () => {
    const id = await talep(T(60), T(62));
    for (const [a, kod] of [[s.agent(), 401], [deniz, 403], [sahip, 403]]) {
      assert.equal((await a.get(`/api/crm/rentals/${id}`)).status, kod);
      assert.equal((await a.post(`/api/crm/rentals/${id}/status`, { to: "awaiting", expectedStage: "new" })).status === 200, false);
    }
    assert.equal((await gec(ops, id, "approved")).status, 409);
    assert.equal(satir(id).status, "pending");
    assert.equal((await ops.post(`/api/crm/rentals/${id}/status`, { to: "olmayan", expectedStage: "new" })).status, 400);
    assert.equal((await ops.post("/api/crm/rentals/999999/status", { to: "awaiting", expectedStage: "new" })).status, 404);
    // Kendi kiralamasının durumunu değiştiremez
    const r = { ...satir(id) };
    assert.ok(ekipGecisleri(r, { yonetici: true, taraf: true }).every((x) => !x.allowed));
  });

  it("eski ekrandan gelen istek reddedilir; çift tıklama tek kayıt yazar", async () => {
    const id = await talep(T(65), T(67));
    const iki = await Promise.all([1, 2].map(() => ops.post(`/api/crm/rentals/${id}/status`, { to: "awaiting", expectedStage: "new" })));
    assert.deepEqual(iki.map((r) => r.status), [200, 200]);
    assert.equal(db().prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.stage_changed' AND target_id = ?").get(id).n, 1);
    const eski = await yonetici.post(`/api/crm/rentals/${id}/status`, { to: "approved", expectedStage: "new" });
    assert.equal(eski.status, 409); assert.equal(eski.json.error.code, "STALE");
    // Site tarafındaki değişiklik CRM'e yansır ve CRM damgası değişir
    const damga = async () => (await ops.get("/api/crm/changes")).json.stamp;
    const once = await damga();
    assert.equal((await deniz.post(`/api/rentals/${id}/withdraw`, {})).status, 200);
    assert.notEqual(await damga(), once);
    assert.equal((await crm(ops, id)).rental.stageLabel, "İptal Edildi");
  });

  it("eşya sahibinin kendi onayı da CRM'e aynı aşamayla yansır; dolu günler ekip için de doludur", async () => {
    const a = await talep(T(70), T(72));
    const kerem = await yeniKullanici(s, "kerem2@ornek.test", undefined, "Kerem Test");
    const b = (await kerem.post("/api/rentals", await govde(T(71), T(73), { renterName: "Kerem Test" }))).json.rental.id;
    assert.equal((await sahip.post(`/api/rentals/${a}/approve`, { pickupTime: "10:00", returnTime: "18:00" })).status, 200);
    assert.equal((await crm(ops, a)).rental.stageLabel, "Onaylandı");
    const r = await gec(yonetici, b, "approved");
    assert.equal(r.status, 409); assert.equal(r.json.error.code, "DATES_UNAVAILABLE");
    assert.equal(satir(b).status, "pending");
  });

  it("aşama kuralı: iade günü gelince ya da bir taraf onaylayınca İade Bekliyor", () => {
    assert.equal(Object.keys(ASAMA_ADLARI).length, 7);
    const k = { status: "in_progress", end_date: T(3) };
    assert.equal(asama(k), "active");
    assert.equal(asama({ ...k, end_date: T(0) }), "returning");
    assert.equal(asama({ ...k, return_renter_at: "x" }), "returning");
    assert.deepEqual(["confirmed", "rejected", "expired"].map((status) => asama({ status })), ["approved", "cancelled", "cancelled"]);
  });
});
