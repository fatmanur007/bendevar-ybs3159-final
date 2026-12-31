/* P08 · Rezervasyon motoru: onay/ret, süreli hold, ödemeyle kesinleştirme (P09), iptal, teslim ve iade,
   eşzamanlılık, zaman aşımı işi, yetki, idempotency, adres gizliliği, kanıt ve hasar. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { eylemler, zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeBaslat, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

// Ayşe'nin (kullanıcı 1) elden teslimli, özel teslim adresi bağlı, kapalı günü olmayan ilanı
const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
const SAAT = 3600 * 1000;
const anahtar = () => randomBytes(16).toString("base64url");
const ONAY = { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Apartman girişinde buluşalım." };

describe("rezervasyon motoru (P08)", () => {
  let s;
  let sahip; // Ayşe
  let mert;
  let kerem;
  let yabanci; // taraf değil
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);

  before(async () => {
    assert.ok(ILAN, "uygun demo ilan bulunamadı");
    s = await startTestServer();
    sahip = s.agent();
    assert.equal((await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    mert = s.agent();
    assert.equal((await mert.login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    kerem = await yeniKullanici(s, "kerem@ornek.test", undefined, "Kerem Test");
    yabanci = await yeniKullanici(s, "yabanci@ornek.test", undefined, "Yabancı Kişi");
  });
  after(() => s.close());

  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  const durum = (id) => s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(id);
  const olaySay = (id, ek = "") => s.db.prepare(`SELECT count(*) AS n FROM rental_status_events WHERE rental_id = ? ${ek}`).get(id).n;
  const ayrinti = async (a, id) => (await a.get(`/api/rentals/${id}`)).json?.rental;
  /** Kiralamayı kesinleşmiş hâle getirir (onay + TEST simülasyonu ödemesi). */
  const kesinlestir = async (a, bas, bit) => {
    const id = await talepEt(a, bas, bit);
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, ONAY)).status, 200);
    const o = await odemeYap(a, id);
    assert.equal(o.dogrulama.json.rental.status, "confirmed", o.dogrulama.text);
    return id;
  };

  /* ---------------- Onay, hold, demo kesinleştirme ---------------- */
  it("sahip onaylar: 'Onaylandı · ödeme bekleniyor', süreli hold günleri kapatır, ödeme 'unpaid' kalır", async () => {
    const id = await talepEt(mert, T(30), T(32));
    const r = await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    assert.equal(r.status, 200, r.text);
    const k = r.json.rental;
    assert.equal(k.status, "approved");
    assert.equal(k.statusLabel, "Onaylandı · ödeme bekleniyor");
    assert.equal(k.paymentStatus, "unpaid");
    assert.equal(k.meeting.pickupTime, "10:00");
    assert.equal(k.meeting.returnTime, "18:30");
    const hold = Date.parse(k.deadlines.holdExpiresAt) - Date.now();
    assert.ok(hold > 11.9 * SAAT && hold <= 12 * SAAT, "hold 12 saat");
    // Takvim: hold süresince ilan sayfasında kapalı, başka kullanıcının talebi reddedilir
    const takvim = (await s.agent().get(`/api/listings/${ILAN.id}`)).json.calendar.unavailable;
    assert.ok(takvim.some((a) => a.start <= T(30) && a.end >= T(32)));
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(31)}&end=${T(33)}`));
    assert.equal(q.status, 409);
    // Kiracı ekranında ödeme eylemi var; sahibinkinde yok. Demo atlama kalktı (P09).
    assert.ok((await ayrinti(mert, id)).actions.includes("pay"));
    assert.ok(!(await ayrinti(sahip, id)).actions.includes("pay"));
    assert.equal((await mert.post(`/api/rentals/${id}/demo-confirm`, {})).status, 404, "demo uç kaldırıldı");
    // TEST ödemesi doğrulanınca kesinleşir
    const d = (await odemeYap(mert, id)).dogrulama;
    assert.equal(d.status, 200, d.text);
    assert.equal(d.json.rental.status, "confirmed");
    assert.equal(d.json.rental.paymentStatus, "paid");
    assert.equal(d.json.rental.paymentWaived, false);
    assert.equal(d.json.rental.paymentLabel, "Ödendi");
    assert.equal(d.json.rental.payment.test, true);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM payments WHERE rental_id = ? AND accepted = 1").get(id).n, 1, "tek kabul edilen ödeme");
    assert.equal(olaySay(id, "AND to_status = 'confirmed'"), 1);
  });

  it("eşzamanlı iki onay aynı günler için: yalnız biri başarılı, diğeri 409 DATES_UNAVAILABLE", async () => {
    const a = await talepEt(mert, T(40), T(43));
    const b = await talepEt(kerem, T(41), T(44));
    const [ra, rb] = await Promise.all([sahip.post(`/api/rentals/${a}/approve`, ONAY), sahip.post(`/api/rentals/${b}/approve`, ONAY)]);
    const kodlar = [ra.status, rb.status].sort();
    assert.deepEqual(kodlar, [200, 409]);
    assert.equal([ra, rb].find((r) => r.status === 409).json.error.code, "DATES_UNAVAILABLE");
    assert.equal([durum(a).status, durum(b).status].sort().join(), "approved,pending");
  });

  it("eşzamanlı onaylar farklı günler için: ikisi de başarılı", async () => {
    const a = await talepEt(mert, T(50), T(52));
    const b = await talepEt(kerem, T(52), T(54)); // [50,52) ile [52,54) çakışmaz
    const [ra, rb] = await Promise.all([sahip.post(`/api/rentals/${a}/approve`, ONAY), sahip.post(`/api/rentals/${b}/approve`, ONAY)]);
    assert.equal(ra.status, 200, ra.text);
    assert.equal(rb.status, 200, rb.text);
  });

  it("aynı günlere eşzamanlı talep + kesinleştirme yarışı: takvim tek kiralamaya izin verir", async () => {
    const a = await talepEt(mert, T(60), T(62));
    const b = await talepEt(kerem, T(60), T(62)); // bekleyen talepler günleri tutmaz: ikisi de kabul edilir
    assert.equal((await sahip.post(`/api/rentals/${a}/approve`, ONAY)).status, 200);
    assert.equal((await sahip.post(`/api/rentals/${b}/approve`, ONAY)).status, 409, "hold varken ikincisi onaylanamaz");
    const { token } = await odemeBaslat(mert, a);
    assert.equal((await mert.post(`/api/sandbox/checkout/${token}/complete`, { scenario: "success" })).status, 200);
    // Tarayıcı dönüşü iki kez eşzamanlı gelir: ikisi de aynı sonucu görür, tek geçiş yazılır
    const sonuclar = await Promise.all([mert.post(`/api/rentals/${a}/payment/verify`, {}), mert.post(`/api/rentals/${a}/payment/verify`, {})]);
    assert.deepEqual(sonuclar.map((r) => r.status), [200, 200]);
    assert.deepEqual(sonuclar.map((r) => r.json.rental.status), ["confirmed", "confirmed"]);
    assert.equal(olaySay(a, "AND to_status = 'confirmed'"), 1, "çift olay yok");
    // Kesinleşince aynı günlerdeki bekleyen talep sistemce reddedilir ve kiracısına bildirilir
    assert.equal(durum(b).status, "rejected");
    assert.match(durum(b).status_reason, /başka bir kiralama/);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${b}:rejected`).n, 1);
  });

  it("veri tabanı son savunma: çakışan hold ve geçersiz durum geçişi tetikleyiciyle reddedilir", async () => {
    const a = await talepEt(mert, T(70), T(72));
    const b = await talepEt(kerem, T(71), T(73));
    assert.equal((await sahip.post(`/api/rentals/${a}/approve`, ONAY)).status, 200);
    const t = new Date(Date.now() + SAAT).toISOString();
    assert.throws(() => s.db.prepare("UPDATE rentals SET status = 'approved', approved_at = ?, hold_expires_at = ? WHERE id = ?").run(t, t, b), /takvim cakismasi/);
    assert.throws(() => s.db.prepare("UPDATE rentals SET status = 'completed' WHERE id = ?").run(b), /gecersiz kiralama durum gecisi|CHECK/);
    assert.throws(() => s.db.prepare("UPDATE rentals SET status = 'pending' WHERE id = ?").run(a), /gecersiz kiralama durum gecisi/);
  });

  /* ---------------- Ret, geri çekme, iptal ---------------- */
  it("ret: yalnız bekleyen talep; tekrar 200 replay; kiracıya bildirim", async () => {
    const id = await talepEt(mert, T(80), T(81));
    const r = await sahip.post(`/api/rentals/${id}/reject`, { reason: "O hafta evde olmayacağım." });
    assert.equal(r.status, 200);
    assert.equal(r.json.rental.status, "rejected");
    assert.equal(r.json.rental.statusReason, "O hafta evde olmayacağım.");
    const t = await sahip.post(`/api/rentals/${id}/reject`, {});
    assert.equal(t.status, 200);
    assert.equal(t.json.replay, true);
    assert.equal(olaySay(id, "AND to_status = 'rejected'"), 1);
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, ONAY)).json.error.code, "INVALID_STATE");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:rejected`).n, 1);
  });

  it("iptal: kiracı 24 saatten önce ücretsiz; sahip gerekçe yazmalı; geri çekme yalnız bekleyen talepte", async () => {
    const a = await kesinlestir(mert, T(90), T(92));
    assert.equal((await mert.post(`/api/rentals/${a}/withdraw`, {})).json.error.code, "NOT_WITHDRAWABLE");
    const r = await mert.post(`/api/rentals/${a}/cancel`, {});
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.rental.cancellation.by, "renter");
    assert.equal(r.json.rental.cancellation.late, false);
    assert.equal(r.json.cancellation.refundKurus, durum(a).total_kurus, "ücretsiz iptal: tam iade");
    assert.equal((await mert.post(`/api/rentals/${a}/cancel`, {})).json.replay, true);
    // Günler yeniden açılır
    assert.equal((await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(90)}&end=${T(92)}`)).status, 200);

    const b = await kesinlestir(kerem, T(94), T(96));
    const eksik = await sahip.post(`/api/rentals/${b}/cancel`, {});
    assert.equal(eksik.status, 400);
    const ok = await sahip.post(`/api/rentals/${b}/cancel`, { reason: "Eşya arızalandı, kiralayamıyorum." });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.rental.cancellation.by, "owner");
    assert.equal(s.db.prepare("SELECT type FROM notifications WHERE dedupe_key = ?").get(`rental:${b}:cancelled`).type, "rental.cancelled_by_owner");
  });

  it("geç iptal: alıştan 24 saatten az kala kiracı iptali 'geç iptal' olarak kaydedilir", async () => {
    const id = await kesinlestir(mert, T(0), T(1));
    const r = await mert.post(`/api/rentals/${id}/cancel`, { reason: "Planım değişti." });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.rental.cancellation.late, true);
    assert.equal(durum(id).cancel_late, 1);
    assert.match(s.db.prepare("SELECT reason FROM rental_status_events WHERE rental_id = ? AND to_status = 'cancelled'").get(id).reason, /Geç iptal/);
  });

  /* ---------------- Zaman aşımı işi ---------------- */
  it("hold süresi dolunca günler açılır; iş tekrar çalışınca mükerrer olay/bildirim yok", async () => {
    const id = await talepEt(mert, T(100), T(102));
    await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    // Sorgular süresi geçmiş hold'u iş çalışmadan da müsait sayar
    s.db.prepare("UPDATE rentals SET hold_expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), id);
    assert.equal((await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(100)}&end=${T(102)}`)).status, 200);
    const ilk = zamanAsimlariniIsle(s.db);
    assert.ok(ilk.hold >= 1);
    const ikinci = zamanAsimlariniIsle(s.db);
    assert.equal(ikinci.hold, 0);
    assert.equal(durum(id).status, "expired");
    assert.equal(olaySay(id, "AND to_status = 'expired'"), 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:hold_expired`).n, 1);
    const d = (await odemeBaslat(mert, id)).yanit;
    assert.equal(d.json.error.code, "HOLD_EXPIRED");
  });

  it("sahip 24 saatte yanıt vermezse talep düşer; düşen talep onaylanamaz", async () => {
    const id = await talepEt(kerem, T(110), T(111));
    const r = durum(id);
    assert.ok(Date.parse(r.response_due_at) - Date.parse(r.created_at) <= 24 * SAAT);
    const sonuc = zamanAsimlariniIsle(s.db, Date.now() + 25 * SAAT);
    assert.ok(sonuc.talep >= 1);
    assert.equal(durum(id).status, "expired");
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, ONAY)).json.error.code, "EXPIRED");
  });

  /* ---------------- Teslim ve iade: çift taraf onayı ---------------- */
  it("teslim günü gelmeden teslim onaylanamaz", async () => {
    const id = await kesinlestir(mert, T(120), T(121));
    const r = await mert.post(`/api/rentals/${id}/handover`, {});
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, "TOO_EARLY");
  });

  it("dönem içinde teslim iki tarafça onaylanmazsa sistem iptal eder; günler açılır; iş tekrar güvenli", async () => {
    const id = await kesinlestir(mert, T(130), T(131));
    const ileri = Date.parse(`${T(131)}T12:00:00+03:00`); // iade günü geldi, teslim yok
    assert.ok(zamanAsimlariniIsle(s.db, ileri).teslimYok >= 1);
    assert.equal(zamanAsimlariniIsle(s.db, ileri).teslimYok, 0);
    const r = durum(id);
    assert.equal(r.status, "cancelled");
    assert.equal(r.cancelled_by, "system");
    assert.equal(r.cancel_late, 0, "sistem iptali kiracıya 'geç iptal' yazmaz");
    assert.equal(olaySay(id, "AND to_status = 'cancelled'"), 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:no_handover`).n, 1);
    assert.equal((await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(130)}&end=${T(131)}`)).status, 200, "günler yeniden müsait");
  });

  it("kanıt ve hasar penceresi iadeden sonra 48 saat açık kalır", () => {
    const iade = Date.parse(`${T(0)}T12:00:00+03:00`);
    const r = { status: "completed", start_date: T(-2), end_date: T(0), return_actual_at: new Date(iade).toISOString() };
    for (const rol of ["renter", "owner"]) {
      const ici = eylemler(r, rol, { simdiMs: iade + 47 * SAAT });
      assert.ok(ici.includes("addEvidence") && ici.includes("reportDamage"), `${rol}: 47. saatte açık`);
      const disi = eylemler(r, rol, { simdiMs: iade + 49 * SAAT });
      assert.ok(!disi.includes("addEvidence") && !disi.includes("reportDamage"), `${rol}: 49. saatte kapalı`);
    }
  });

  it("teslim ve iade iki tarafın onayıyla ilerler; geç iade kaydedilir; adres yalnız gereken aşamada kiracıya", async () => {
    const id = await talepEt(kerem, T(0), T(1));
    // Talep ve hold aşamasında özel adres yok
    assert.equal((await ayrinti(kerem, id)).pickupAddress, null);
    await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    assert.equal((await ayrinti(kerem, id)).pickupAddress, null, "ödeme/kesinleşme öncesi adres yok");
    assert.equal((await ayrinti(kerem, id)).meeting.note, ONAY.meetingNote);
    await odemeYap(kerem, id);
    const k = await ayrinti(kerem, id);
    assert.ok(k.pickupAddress?.line1, "kesinleşince kiracı teslim adresini görür");
    assert.equal((await ayrinti(sahip, id)).pickupAddress, null, "sahibe kendi adresi tekrar gönderilmez");
    assert.equal((await yabanci.get(`/api/rentals/${id}`)).status, 404, "taraf olmayan hiç göremez");
    assert.ok(!JSON.stringify((await s.agent().get(`/api/listings/${ILAN.id}`)).json).includes(k.pickupAddress.line1), "kamusal ilan sayfasında adres yok");

    // Teslim: önce sahip, sonra kiracı
    const t1 = await sahip.post(`/api/rentals/${id}/handover`, {});
    assert.equal(t1.json.rental.status, "confirmed");
    assert.ok(t1.json.rental.handover.ownerConfirmedAt);
    assert.equal((await sahip.post(`/api/rentals/${id}/handover`, {})).json.replay, true);
    assert.equal((await sahip.post(`/api/rentals/${id}/cancel`, { reason: "Vazgeçtim artık." })).status, 409, "teslim başladıktan sonra iptal yok");
    const t2 = await kerem.post(`/api/rentals/${id}/handover`, {});
    assert.equal(t2.json.rental.status, "in_progress");
    assert.ok(t2.json.rental.handover.actualAt);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rental_events WHERE rental_id = ? AND kind LIKE 'handover_%'").get(id).n, 2);

    // İade günü geçti (iş yarının ertesini simüle eder): gecikme bir kez işaretlenir
    const ileri = Date.parse(`${T(2)}T12:00:00+03:00`);
    assert.equal(zamanAsimlariniIsle(s.db, ileri).gecikme, 1);
    assert.equal(zamanAsimlariniIsle(s.db, ileri).gecikme, 0);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rental_events WHERE rental_id = ? AND kind = 'late'").get(id).n, 1);
    assert.equal((await ayrinti(kerem, id)).late, true);

    // İade: kiracı "iade ettim", sahip "iade aldım" (hasarsız)
    const i1 = await kerem.post(`/api/rentals/${id}/return`, {});
    assert.equal(i1.json.rental.status, "in_progress");
    const i2 = await sahip.post(`/api/rentals/${id}/return`, { condition: "ok" });
    assert.equal(i2.json.rental.status, "completed");
    assert.ok(i2.json.rental.return.actualAt);
    assert.equal((await ayrinti(kerem, id)).pickupAddress, null, "tamamlanınca adres paylaşımı biter");
    assert.equal((await kerem.post(`/api/rentals/${id}/return`, {})).json.replay, true);
    // Durum geçmişi korunur: pending → approved → confirmed → in_progress → completed
    const yol = s.db.prepare("SELECT to_status FROM rental_status_events WHERE rental_id = ? AND axis = 'rental' ORDER BY id").all(id).map((r) => r.to_status);
    assert.deepEqual(yol, ["pending", "approved", "confirmed", "in_progress", "completed"]);
  });

  it("iadede hasar: uyuşmazlık açılır, hak ediş beklemeye alınır, otomatik bedel yok; geri çekilince kapanır", async () => {
    const id = await kesinlestir(mert, T(0), T(1));
    await sahip.post(`/api/rentals/${id}/handover`, {});
    await mert.post(`/api/rentals/${id}/handover`, {});
    const kisa = await sahip.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "çizik" });
    assert.equal(kisa.status, 400);
    assert.equal((await mert.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "Kiracı hasar işaretleyemez burada." })).status, 400);
    const r = await sahip.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "Matkabın gövdesinde derin bir çatlak var." });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.rental.disputeStatus, "open");
    assert.equal(r.json.rental.damageReports.length, 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ?").get(id).n, 0, "otomatik iade/bedel yok");
    const kazanc = (await sahip.get("/api/owner/earnings")).json.groups;
    assert.ok(kazanc.disputed.count >= 1, "uyuşmazlık grubunda");
    // Açık uyuşmazlıkta hak ediş 'ödendi' olamaz (veri tabanı)
    const t = new Date().toISOString();
    assert.throws(
      () => s.db.prepare("UPDATE payouts SET status = 'released', released_at = ?, provider_approval_id = 'x' WHERE rental_id = ?").run(t, id),
      /uyusmazlik/,
    );
    // Kiracı iadeyi onaylar: tamamlanır ama uyuşmazlık açık kalır
    assert.equal((await mert.post(`/api/rentals/${id}/return`, {})).json.rental.status, "completed");
    const raporId = r.json.rental.damageReports[0].id;
    assert.equal((await mert.post(`/api/rentals/${id}/damage/${raporId}/withdraw`, {})).status, 404, "yalnız bildiren geri çeker");
    const g = await sahip.post(`/api/rentals/${id}/damage/${raporId}/withdraw`, {});
    assert.equal(g.json.rental.disputeStatus, "resolved");
  });

  it("fotoğraf kanıtı: yalnız taraflar ve doğru aşamada; dosya yalnız taraflara sunulur", async () => {
    const id = await kesinlestir(kerem, T(0), T(2));
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#7a6" } }).png().toBuffer();
    const yukle = async (a) => {
      const fd = new FormData();
      fd.append("dosya", new Blob([png], { type: "image/png" }), "kanit.png");
      const res = await fetch(`${s.base}/api/rentals/${id}/evidence`, {
        method: "POST",
        headers: { cookie: `bv_oturum=${a.cookie}`, "x-csrf-token": a.csrf },
        body: fd,
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    assert.equal((await yukle(yabanci)).status, 404);
    const r = await yukle(kerem);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    const k = r.json.rental.evidence[0];
    assert.equal(k.stage, "handover");
    assert.equal(k.by, "renter");
    const getir = (a, yol) => fetch(`${s.base}${yol}`, { headers: a ? { cookie: `bv_oturum=${a.cookie}` } : {} });
    assert.equal((await getir(kerem, k.src)).status, 200);
    assert.equal((await getir(sahip, k.thumb)).status, 200);
    assert.equal((await getir(yabanci, k.src)).status, 404);
    assert.equal((await getir(null, k.src)).status, 401);
    assert.equal((await getir(kerem, k.src.replace(`/rentals/${id}/`, `/rentals/${id - 1}/`))).status, 404);
    // Teslim günü öncesi kiralamada kanıt eklenemez
    const ileri = await kesinlestir(mert, T(130), T(131));
    const fd = new FormData();
    fd.append("dosya", new Blob([png], { type: "image/png" }), "kanit.png");
    const erken = await fetch(`${s.base}/api/rentals/${ileri}/evidence`, { method: "POST", headers: { cookie: `bv_oturum=${mert.cookie}`, "x-csrf-token": mert.csrf }, body: fd });
    assert.equal(erken.status, 409);
  });

  /* ---------------- Yetki ve idempotency ---------------- */
  it("yetkisiz geçişler: kiracı onaylayamaz, sahip ödeme atlayamaz, yabancı 404, girişsiz 401, CSRF zorunlu", async () => {
    const id = await talepEt(mert, T(140), T(141));
    assert.equal((await mert.post(`/api/rentals/${id}/approve`, ONAY)).json.error.code, "WRONG_PARTY");
    assert.equal((await mert.post(`/api/rentals/${id}/reject`, {})).status, 403);
    assert.equal((await yabanci.post(`/api/rentals/${id}/approve`, ONAY)).status, 404);
    assert.equal((await yabanci.get(`/api/rentals/${id}`)).status, 404);
    assert.equal((await s.agent().post(`/api/rentals/${id}/approve`, ONAY)).status, 401);
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, ONAY, { headers: { "x-csrf-token": "yanlis" } })).status, 403);
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "25:00", returnTime: "10:00" })).status, 400);
    assert.equal(durum(id).status, "pending", "hiçbir başarısız deneme durumu değiştirmedi");
    await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    assert.equal((await odemeBaslat(sahip, id)).yanit.json.error.code, "WRONG_PARTY");
    assert.equal((await yabanci.post(`/api/rentals/${id}/cancel`, {})).status, 404);
    assert.equal((await mert.post(`/api/rentals/${id}/handover`, {})).json.error.code, "INVALID_STATE");
    assert.equal((await sahip.post("/api/rentals", { listingId: ILAN.id, start: T(150), end: T(151), requestKey: anahtar(), expectedTotalKurus: 1 })).json.error.code, "OWN_LISTING");
  });

  it("çift onay ve tekrarlanan istekler aynı sonucu verir, tarihçeye ikinci kayıt yazmaz", async () => {
    const id = await talepEt(kerem, T(160), T(162));
    const [a, b] = await Promise.all([sahip.post(`/api/rentals/${id}/approve`, ONAY), sahip.post(`/api/rentals/${id}/approve`, ONAY)]);
    assert.deepEqual([a.status, b.status], [200, 200]);
    assert.equal([a, b].filter((r) => r.json.replay).length, 1);
    assert.equal(olaySay(id, "AND to_status = 'approved'"), 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${id}:approved`).n, 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.approved' AND target_id = ?").get(id).n, 1);
  });

  it("aynı durum 'Kiralamalarım' ve sahip panelinde aynı etiketle görünür", async () => {
    const id = await talepEt(mert, T(170), T(172));
    const esit = async (beklenen) => {
      const kiraci = (await mert.get("/api/me/rentals")).json.rentals.find((r) => r.id === id);
      const panel = (await sahip.get("/api/owner/requests")).json.requests.find((r) => r.id === id);
      const tek = await ayrinti(mert, id);
      assert.equal(kiraci.status, beklenen);
      assert.equal(panel.status, beklenen);
      assert.equal(kiraci.statusLabel, panel.statusLabel);
      assert.equal(tek.statusLabel, panel.statusLabel);
      assert.equal(kiraci.paymentLabel, panel.paymentLabel);
      return { kiraci, panel };
    };
    let g = await esit("pending");
    assert.deepEqual(g.kiraci.actions, ["withdraw"]);
    assert.deepEqual(g.panel.actions, ["approve", "reject"]);
    await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    g = await esit("approved");
    assert.equal(g.panel.statusLabel, "Onaylandı · ödeme bekleniyor");
    assert.ok(g.kiraci.actions.includes("pay"));
    await odemeYap(mert, id);
    g = await esit("confirmed");
    assert.equal(g.panel.paymentLabel, "Ödendi");
    // İade onayı alanları iki listede de aynı kaynaktan gelir (birincil düğme kararı bunlara bakar)
    assert.equal(g.kiraci.returnOwnerConfirmed, false);
    assert.equal(g.panel.return.ownerConfirmedAt, null);
    // Teslim listesinde görünür
    assert.ok((await sahip.get("/api/owner/handovers")).json.items.some((x) => x.rental.id === id && x.kind === "handover"));
  });
});

describe("ödeme sağlayıcısı kapalıyken", () => {
  let s;
  after(() => s?.close());
  it("ödeme başlatılamaz (503), demo atlama yok, kiralama hold'da kalır", async () => {
    s = await startTestServer({ env: { PAYMENT_PROVIDER: "none" } });
    const sahip = s.agent();
    await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    const mert = s.agent();
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const bas = gunEkle(bugunTR(), 20);
    const bit = gunEkle(bas, 1);
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const id = (await mert.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: q.totalKurus })).json.rental.id;
    await sahip.post(`/api/rentals/${id}/approve`, ONAY);
    const r = (await odemeBaslat(mert, id)).yanit;
    assert.equal(r.status, 503);
    assert.equal(r.json.error.code, "PAYMENTS_UNAVAILABLE");
    assert.equal((await mert.post(`/api/rentals/${id}/demo-confirm`, {})).status, 404);
    assert.equal((await mert.get("/api/sandbox/checkout/sim_tok_000000000000000000000000")).status, 404, "TEST sayfası uçları yok");
    const d = (await mert.get(`/api/rentals/${id}`)).json.rental;
    assert.equal(d.status, "approved");
    assert.ok(!d.actions.includes("pay"));
    assert.equal(d.payment.enabled, false);
    // Veri tabanı: ödeme alınmadan kesinleşemez, payment_waived artık yazılamaz
    assert.throws(() => s.db.prepare("UPDATE rentals SET status = 'confirmed', confirmed_at = approved_at WHERE id = ?").run(id), /odeme alinmadan/);
    assert.throws(() => s.db.prepare("UPDATE rentals SET payment_waived = 1 WHERE id = ?").run(id), /odeme atlama kapali/);
  });
});
