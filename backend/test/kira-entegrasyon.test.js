/* Site → CRM kiralama entegrasyonu: müşterinin sitedeki işlemi CRM müşterisine, kiralama listesine ve göstergelere nasıl yansır?
   Dokuz senaryo gerçek HTTP uçlarıyla yürür. Veri geçici, ödeme TEST simülasyonu; göstergeler rentals tablosundan ayrıca hesaplanır. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const T = (n) => gunEkle(bugunTR(), n);
const anahtar = () => randomBytes(16).toString("base64url");

describe("site kiralaması CRM'e kendiliğinden düşer", () => {
  let s, yonetici, elif, ilanlar;
  const al = async (yol) => { const r = await yonetici.get("/api/crm" + yol); assert.equal(r.status, 200, `${yol}: ${r.text}`); return r.json; };
  const satir = (id) => s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(id);
  const musteri = async (eposta) => (await al("/customers?scope=live&q=" + encodeURIComponent(eposta))).customers;
  const govde = async (ilan, bas, bit, ad) => ({ listingId: ilan, start: bas, end: bit, requestKey: anahtar(), renterName: ad,
    expectedTotalKurus: (await s.agent().get(`/api/listings/${ilan}/quote?start=${bas}&end=${bit}`)).json.quote.totalKurus });
  const kirala = async (kisi, ilan, bas, bit, ad = "Elif Arı") => { const r = await kisi.post("/api/rentals", await govde(ilan, bas, bit, ad)); assert.equal(r.status, 201, r.text); return r.json.rental.id; };
  const crmKira = (id) => al(`/rentals/${id}`);
  const gec = async (id, to, ek = {}) => { const r = await yonetici.post(`/api/crm/rentals/${id}/status`, { to, expectedStage: (await crmKira(id)).rental.stage, ...ek }); assert.equal(r.status, 200, r.text); return r.json; };
  /** Ekranın okuduğu veri (Genel Bakış ve Analitik) ile ham tablodan hesaplanan değer. */
  const gosterge = async () => {
    const d = (await al("/desk?source=web")).rentals;
    const ekran = { toplam: d.length, aktif: d.filter((r) => r.status === "in_progress").length, tamam: d.filter((r) => r.valid).length, net: d.filter((r) => r.valid).reduce((t, r) => t + r.net, 0), iptal: d.filter((r) => r.status === "cancelled").length };
    const ham = { ...s.db.prepare(`SELECT count(*) AS toplam, sum(status = 'in_progress') AS aktif, sum(status = 'cancelled') AS iptal,
        sum(status = 'completed' AND payment_waived = 0 AND payment_status IN ('paid', 'partially_refunded') AND net > 0) AS tamam,
        sum(CASE WHEN status = 'completed' AND payment_waived = 0 AND payment_status IN ('paid', 'partially_refunded') THEN net ELSE 0 END) AS net
      FROM (SELECT r.*, r.subtotal_kurus - r.discount_kurus - coalesce((SELECT sum(x.commission_reversal_kurus + x.owner_reversal_kurus) FROM refunds x JOIN payments p ON p.id = x.payment_id WHERE p.rental_id = r.id AND x.status = 'succeeded'), 0) AS net FROM rentals r)`).get() };
    assert.deepEqual({ ...ekran }, { toplam: ham.toplam, aktif: ham.aktif ?? 0, tamam: ham.tamam ?? 0, net: ham.net ?? 0, iptal: ham.iptal ?? 0 });
    return ekran;
  };

  before(async () => {
    s = await startTestServer();
    yonetici = s.agent();
    assert.equal((await yonetici.login("yonetici@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    ilanlar = s.db.prepare("SELECT id FROM listings WHERE status = 'published' AND min_days = 1 AND deposit_kurus > 0 ORDER BY id LIMIT 6").all().map((x) => x.id);
    assert.ok(ilanlar.length >= 4);
  });
  after(() => s.close());

  it("1 · yeni müşteri kiralar: müşteri ve kiralama elle giriş olmadan CRM'dedir", async () => {
    assert.equal((await musteri("elif.ari@ornek.test")).length, 0);
    elif = await yeniKullanici(s, "elif.ari@ornek.test", undefined, "Elif Arı");
    const once = await gosterge();
    const id = await kirala(elif, ilanlar[0], T(20), T(23));
    const [m, ...fazla] = await musteri("elif.ari@ornek.test");
    assert.deepEqual([m.name, fazla.length], ["Elif Arı", 0]);
    const { rental: r, detail: d } = await crmKira(id);
    const h = satir(id);
    assert.deepEqual([r.reference, r.renter.id, r.renter.email, r.start, r.end, r.stage, r.requestSource, r.createdAt], ["#" + id, m.id, "elif.ari@ornek.test", T(20), T(23), "new", "web", h.created_at]);
    assert.deepEqual([d.quantity, d.days, d.subtotalKurus, d.discountKurus, d.feeKurus, d.totalKurus, d.deposit.amountKurus], [1, 3, h.subtotal_kurus, h.discount_kurus, h.service_fee_kurus, h.total_kurus, h.deposit_kurus]);
    assert.ok(d.category);
    assert.deepEqual([d.payment.method, d.refund, d.closed, d.delivery.label, d.return.label], [null, null, null, "Ödemeden sonra teslim edilecek", "Henüz teslim edilmedi"]);
    assert.deepEqual(await gosterge(), { ...once, toplam: once.toplam + 1 }, "bekleyen talep gelire ve aktif sayıya girmez");
  });

  it("2 ve 3 · aynı müşteri başka ürünler kiralar: yeni müşteri açılmaz, her kiralama doğru ürüne bağlıdır", async () => {
    const sayi = s.db.prepare("SELECT count(*) AS n FROM crm_customers").get().n;
    const kayit = [[ilanlar[1], await kirala(elif, ilanlar[1], T(30), T(32))], [ilanlar[2], await kirala(elif, ilanlar[2], T(30), T(31))]];
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM crm_customers").get().n, sayi);
    const [m] = await musteri("elif.ari@ornek.test");
    const g = await al(`/customers/${m.id}/rentals`);
    assert.equal(g.total, 3);
    for (const [ilan, id] of kayit) {
      const r = g.rentals.find((x) => x.id === id);
      assert.deepEqual([r.title, r.role], [s.db.prepare("SELECT title FROM listings WHERE id = ?").get(ilan).title, "renter"]);
      assert.equal((await al("/desk?source=web")).rentals.find((x) => x.id === id).items[0][0], ilan);
    }
  });

  it("4 · ödeme başarısız: sebep görünür, gelir ve aktif sayı değişmez; sonraki başarılı ödeme işlenir", async () => {
    const once = await gosterge();
    const id = await kirala(elif, ilanlar[3], T(2), T(4));
    await gec(id, "approved", { pickupTime: "10:00", returnTime: "18:00" });
    await odemeYap(elif, id, { senaryo: "card_declined" });
    const a = await crmKira(id);
    assert.deepEqual([a.rental.status, a.rental.valid, a.detail.payment.method, a.detail.payment.paidAt], ["approved", false, null, null]);
    assert.match(a.detail.payment.lastFailure, /Kart reddedildi/);
    assert.deepEqual(await gosterge(), { ...once, toplam: once.toplam + 1 });
    await odemeYap(elif, id);
    const b = await crmKira(id);
    assert.deepEqual([b.rental.status, b.detail.payment.method, b.detail.payment.lastFailure, b.detail.delivery.label], ["confirmed", "Kart (TEST ödeme)", null, "Teslim bekliyor"]);
    assert.ok(b.detail.payment.paidAt);
    assert.equal((await gosterge()).net, once.net, "ödendi ama tamamlanmadı: gelire henüz girmez");
  });

  it("5 ve 6 · iptal, para iadesi ve ürün iadesi: kayıt, müşteri geçmişi ve göstergeler birlikte güncellenir", async () => {
    const once = await gosterge();
    // Kiracı ödediği kiralamayı sitede iptal eder
    const iptal = await kirala(elif, ilanlar[0], T(60), T(62));
    await gec(iptal, "approved"); await odemeYap(elif, iptal);
    const y = await elif.post(`/api/rentals/${iptal}/cancel`, { reason: "Planım değişti, gelemiyorum." });
    assert.equal(y.status, 200, y.text);
    await s.app.odeme.isleriCalistir();
    const c = await crmKira(iptal);
    assert.deepEqual([c.rental.stage, c.rental.valid, c.detail.closed.by, c.detail.refund.status, c.detail.refund.amountKurus, c.detail.delivery.label], ["cancelled", false, "renter", "succeeded", satir(iptal).total_kurus, "Teslim edilmeden kapandı"]);
    assert.ok(c.detail.closed.at);
    assert.deepEqual(await gosterge(), { ...once, toplam: once.toplam + 1, iptal: once.iptal + 1 }, "iptal edilen gelire ve aktife girmez");

    // Teslim, süre ve ürün iadesi
    const id = await kirala(elif, ilanlar[1], T(70), T(72));
    await gec(id, "approved"); await odemeYap(elif, id);
    s.db.prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(2), id); // teslim yalnız alış günü yapılabilir
    if (s.db.prepare("SELECT status FROM deposits WHERE rental_id = ?").get(id)?.status === "not_held") await odemeYap(elif, id, { purpose: "deposit" });
    const [m0] = await musteri("elif.ari@ornek.test");
    const teslim = await gec(id, "active");
    assert.deepEqual([teslim.detail.delivery.label, teslim.detail.return.label], ["Teslim edildi", "Eşya kiracıda"]);
    assert.match(teslim.detail.deposit.statusLabel, /bloke/i);
    assert.equal((await gosterge()).aktif, once.aktif + 1);
    assert.equal((await gec(id, "returning")).detail.return.label, "İade bekleniyor");
    const son = await gec(id, "completed");
    assert.deepEqual([son.detail.return.label, son.rental.valid], ["İade edildi", true]);
    const net = satir(id).subtotal_kurus - satir(id).discount_kurus;
    const g = await gosterge();
    assert.deepEqual([g.aktif, g.tamam, g.net], [once.aktif, once.tamam + 1, once.net + net]);
    // CRM listeleri aynı gündeki işlemleri saate göre dizer: dakika, kaydın Türkiye saatidir
    const dk = (iso) => { const [s1, d1] = new Date(iso).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number); return (s1 % 24) * 60 + d1; };
    assert.deepEqual((await al("/desk?source=web")).rentals.find((r) => r.id === id).min, [dk(satir(id).created_at), dk(satir(id).return_actual_at)]);
    const kart = (await al(`/customers/${m0.id}`)).customer;
    assert.deepEqual([kart.rentals, kart.netSpendKurus], [1, net], "müşterinin harcamasına yalnız tamamlanan girer");
    const zaman = (await al(`/customers/${m0.id}/timeline`)).events.map((e) => e.text).join("\n");
    assert.match(zaman, /İptal/); assert.match(zaman, /Tamamlandı/);
  });

  it("7 · aynı istek iki kez gelirse tek kayıt oluşur", async () => {
    const g = await govde(ilanlar[2], T(80), T(82), "Elif Arı");
    const once = (await gosterge()).toplam;
    const [a, b] = await Promise.all([elif.post("/api/rentals", g), elif.post("/api/rentals", g)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.json.rental.id, b.json.rental.id);
    assert.equal((await gosterge()).toplam, once + 1);
    assert.equal((await musteri("elif.ari@ornek.test")).length, 1);
  });

  it("8 · kayıt yarıda kalırsa hiçbir şey yazılmaz; kopan müşteri eşlemesi kaydedilir ve yeniden denenir", async () => {
    // Kiralama ve durum geçmişi aynı işlemdedir: biri yazılamazsa ikisi de geri alınır, aynı istek sonra tek kayıt açar
    const g = await govde(ilanlar[0], T(84), T(86), "Elif Arı");
    const say = () => s.db.prepare("SELECT count(*) AS n FROM rentals").get().n;
    const once = say();
    s.db.exec("CREATE TEMP TRIGGER bozuk_olay BEFORE INSERT ON main.rental_status_events BEGIN SELECT RAISE(ABORT, 'deneme hatasi'); END");
    assert.ok((await elif.post("/api/rentals", g)).status >= 400);
    s.db.exec("DROP TRIGGER bozuk_olay");
    assert.equal(say(), once);
    assert.equal((await elif.post("/api/rentals", g)).status, 201);
    assert.equal(say(), once + 1);

    // Müşteri kaydı kaybolan hesap: kiralamaları CRM'de görünmez, denetim bunu söyler
    const can = await yeniKullanici(s, "can.kopuk@ornek.test", undefined, "Can Kopuk");
    const id = await kirala(can, ilanlar[3], T(90), T(92), "Can Kopuk");
    const uid = satir(id).renter_id;
    const denetim = async () => (await al("/system")).quality.find((q) => q.code === "BV09").status;
    const olay = () => s.db.prepare("SELECT action FROM audit_events WHERE target_type = 'user' AND target_id = ? AND action LIKE 'crm.sync%' ORDER BY id").all(uid).map((x) => x.action);
    assert.equal(await denetim(), "pass");
    s.db.prepare("DELETE FROM crm_customers WHERE user_id = ?").run(uid);
    assert.equal(await denetim(), "fail");
    assert.equal((await yonetici.get(`/api/crm/rentals/${id}`)).status, 404);

    s.db.exec("CREATE TEMP TRIGGER bozuk_musteri BEFORE INSERT ON main.crm_customers BEGIN SELECT RAISE(ABORT, 'deneme hatasi'); END");
    assert.deepEqual(s.app.crmEsleme.calistir(), { repaired: 0, failed: 1 });
    assert.deepEqual(s.app.crmEsleme.calistir(), { repaired: 0, failed: 1 });
    assert.deepEqual(olay(), ["crm.sync_failed"], "aynı hata her turda yeniden yazılmaz");
    s.db.exec("DROP TRIGGER bozuk_musteri");
    assert.deepEqual(s.app.crmEsleme.calistir(), { repaired: 1, failed: 0 });
    assert.deepEqual(s.app.crmEsleme.calistir(), { repaired: 0, failed: 0 });
    assert.deepEqual(olay(), ["crm.sync_failed", "crm.sync_repaired"]);
    assert.equal(await denetim(), "pass");
    assert.equal((await crmKira(id)).rental.renter.name, "Can Kopuk");
    assert.equal((await musteri("can.kopuk@ornek.test")).length, 1);
  });

  it("9 · genel bakış, finans ve analitik aynı kayıtlardan aynı sonucu verir", async () => {
    const g = await gosterge();
    const bas = s.db.prepare("SELECT min(date(created_at)) AS g FROM rentals").get().g;
    const aralik = `?source=web&start=${bas}&end=${T(0)}`;
    const f = await al("/finance" + aralik);
    assert.equal(f.reconciliation.matched, true, "ödeme defteriyle uyuşur");
    const l = await al("/rentals?source=web");
    assert.deepEqual([l.total, l.totals.valid, l.totals.netKurus], [g.toplam, g.tamam, g.net]);
    const d = (await al("/desk?source=web")).rentals.filter((r) => r.valid);
    assert.equal(d.reduce((t, r) => t + r.items.reduce((x, i) => x + i[2], 0), 0), g.net, "kategori kırılımının toplamı net hacimdir");
    const kisi = new Map(); for (const r of d) kisi.set(r.renter, (kisi.get(r.renter) ?? 0) + 1);
    const ham = s.db.prepare("SELECT count(*) AS n FROM (SELECT renter_id FROM rentals WHERE status = 'completed' AND payment_waived = 0 AND payment_status IN ('paid', 'partially_refunded') GROUP BY renter_id HAVING count(*) > 1)").get().n;
    assert.equal([...kisi.values()].filter((n) => n > 1).length, ham, "tekrar kiralayan sayısı");
    for (const q of (await al("/system")).quality.filter((x) => x.code.startsWith("BV"))) assert.notEqual(q.status, "fail", q.code);
  });

  it("kiralama ayrıntısını yalnız ekip okur; kart ve sağlayıcı kimliği yanıtta yoktur", async () => {
    const id = s.db.prepare("SELECT rental_id AS id FROM payments WHERE accepted = 1 ORDER BY id DESC LIMIT 1").get().id;
    assert.equal((await s.agent().get(`/api/crm/rentals/${id}`)).status, 401);
    assert.equal((await elif.get(`/api/crm/rentals/${id}`)).status, 403);
    const metin = (await yonetici.get(`/api/crm/rentals/${id}`)).text;
    for (const p of s.db.prepare("SELECT provider_token, provider_payment_id, conversation_id FROM payments WHERE rental_id = ?").all(id)) for (const x of Object.values(p).filter(Boolean)) assert.ok(!metin.includes(x));
  });
});
