// Kiralama sınırları (2026-12-24): eşikler, eşya değeri, kimlik, toplam, inceleme, paralellik, tekrar.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { odemeYap, startTestServer, yeniKullanici } from "./helpers.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { basamak, degerlendir, kiralamaSiniri } from "../lib/kiralama-siniri.js";

const TL = (n) => Math.round(n * 100);
const T = (n) => gunEkle(bugunTR(), n);
const P = { tiers: [{ points: 0, returns: 0, limitKurus: TL(15000) }, { name: "Güvenilir komşu", points: 50, returns: 3, limitKurus: TL(35000) }, { points: 150, returns: 8, limitKurus: TL(60000) }] };
const kisi = (points, returns, ek = {}) => ({ points, returns, activeCount: 0, activeTotalKurus: 0, activeUnknown: 0, ...ek });

describe("Sınır hesabı", () => {
  const sonuc = (p, i, tl, ek) => degerlendir(kisi(p, i, ek), tl === null ? null : TL(tl), P);
  it("eşiklerin iki yanı", () => {
    for (const [p, i, tl, beklenen] of [
      [0, 0, 10350, "open"], [0, 0, 15000, "open"], [0, 0, 15000.01, "level"],
      [50, 3, 35000, "open"], [50, 3, 35000.01, "level"], [150, 8, 60000, "open"], [150, 8, 60000.01, "review"], [150, 8, 87000, "review"],
      [49, 3, 15000.01, "level"], [50, 2, 15000.01, "level"], [149, 8, 35000, "open"], [149, 8, 35000.01, "level"], [150, 7, 35000.01, "level"],
      [149, 8, 87000, "level"], [150, 7, 87000, "level"], [900, 0, 15000.01, "level"], [0, 90, 15000.01, "level"],
    ]) assert.equal(sonuc(p, i, tl).state, beklenen, `${p} puan, ${i} iade, ${tl} TL`);
    assert.deepEqual(sonuc(50, 1, 22500).missing, { points: 0, returns: 2 });
    assert.deepEqual([basamak(kisi(150, 7), P), basamak(kisi(149, 8), P), basamak(kisi(150, 2), P)], [1, 1, 0]);
  });
  it("süren kiralamalar toplama girer; ilk iadeye kadar tek eşya; bilinmeyen değer kapalıdır", () => {
    const a = (tl) => ({ activeCount: 1, activeTotalKurus: TL(tl) });
    assert.equal(sonuc(50, 3, 15000, a(20000)).state, "open");
    assert.equal(sonuc(50, 3, 15000.01, a(20000)).state, "total");
    assert.equal(sonuc(0, 0, 100, a(100)).state, "one_item");
    assert.equal(sonuc(10, 1, 100, a(100)).state, "open");
    assert.equal(sonuc(50, 3, 100, { activeCount: 1, activeUnknown: 1 }).state, "unknown_active");
    assert.equal(sonuc(150, 8, null).state, "value");
    assert.equal(sonuc(150, 8, 0).state, "value");
  });
});

describe("Kiralama sınırı uçları", () => {
  let s, sahip, sahipId, yonetici, yoneticiId, ops, ilanSablon, sayac = 0;
  const uyeId = (e) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(e).id;
  const uye = async (ad) => { const e = `${ad}-${++sayac}@ornek.test`; const a = await yeniKullanici(s, e); return { a, id: uyeId(e) }; };
  const kimlik = (id) => s.db.prepare("INSERT INTO user_identity_checks (user_id, status, decided_at, updated_at) VALUES (?, 'verified', 'x', 'x')").run(id);
  const politika = (enabled, ek = {}) => {
    const v = s.db.prepare("SELECT max(version) AS v FROM rental_limit_policies").get().v;
    const o = { l1: TL(15000), p2: 50, r2: 3, l2: TL(35000), p3: 150, r3: 8, l3: TL(60000), ...ek };
    s.db.prepare("INSERT INTO rental_limit_policies VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'test', NULL, 'x')").run(v + 1, enabled ? 1 : 0, o.l1, o.p2, o.r2, o.l2, o.p3, o.r3, o.l3);
  };
  const ilan = (tl, { durum = "approved", owner = sahipId } = {}) => {
    const kolonlar = Object.keys(ilanSablon).filter((k) => k !== "id");
    const satir = { ...ilanSablon, owner_id: owner, title: `Sınır ilanı ${++sayac}`, pickup_address_id: null, delivery_pickup: 0, delivery_by_owner: 1, delivery_radius_km: 5, min_days: 1, max_days: 30 };
    const id = Number(s.db.prepare(`INSERT INTO listings (${kolonlar.join(",")}) VALUES (${kolonlar.map(() => "?").join(",")})`).run(...kolonlar.map((k) => satir[k])).lastInsertRowid);
    const g = s.db.prepare("SELECT * FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL LIMIT 1").get(ilanSablon.id);
    const gk = Object.keys(g).filter((k) => k !== "id");
    s.db.prepare(`INSERT INTO listing_images (${gk.join(",")}) VALUES (${gk.map(() => "?").join(",")})`).run(...gk.map((k) => (k === "listing_id" ? id : g[k])));
    if (tl !== null) s.db.prepare("INSERT INTO listing_values (listing_id, value_kurus, status, reviewed_at, updated_at) VALUES (?, ?, ?, 'x', 'x')").run(id, TL(tl), durum);
    return id;
  };
  let gecmisIlan;
  const gecmis = (kiraci, n, owner = sahipId, l = gecmisIlan) => {
    for (let i = 0; i < n; i++) {
      s.db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, daily_price_kurus, subtotal_kurus,
          commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus, approved_at, confirmed_at, pickup_actual_at, handover_owner_at, handover_renter_at, return_owner_at, return_renter_at, return_actual_at, created_at, updated_at)
        VALUES (?, ?, ?, '2026-01-01', '2026-01-02', 1, 'completed', 'paid', 1000, 1000, 1000, 100, 900, 0, 1000, ?1, ?1, ?1, ?1, ?1, ?1, ?1, ?1, ?1, ?1)`.replaceAll("?1", "'2026-01-02T10:00:00.000Z'"))
        .run(l, kiraci, owner);
    }
  };
  /** n iade ve ek olarak (eşya sahibi rolünden) puan: puan = 10 × (iade + verilen) */
  const kurulu = async (iade, verilen = 0) => {
    const u = await uye("kiraci");
    kimlik(u.id);
    gecmis(u.id, iade);
    if (verilen) gecmis(sahipId, verilen, u.id, ilan(null, { owner: u.id }));
    return u;
  };
  const talep = async (a, id, bas = 5, ek = {}) => {
    const l = (await a.get(`/api/listings/${id}`)).json.listing;
    return a.post("/api/rentals", { listingId: id, start: T(bas), end: T(bas + 2), requestKey: randomBytes(16).toString("hex"), expectedTotalKurus: l.dailyPriceKurus * 2, ...ek });
  };
  const onay = (id) => sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:00" });
  const kod = (r) => [r.status, r.json?.error?.code];

  before(async () => {
    s = await startTestServer();
    const sb = await yeniKullanici(s, "sinir-sahip@ornek.test"); sahip = sb; sahipId = uyeId("sinir-sahip@ornek.test");
    yonetici = await yeniKullanici(s, "sinir-admin@ornek.test"); yoneticiId = uyeId("sinir-admin@ornek.test");
    ops = await yeniKullanici(s, "sinir-ops@ornek.test");
    const kol = s.db.prepare("PRAGMA table_info(user_roles)").all().map((c) => c.name);
    for (const [id, rol] of [[yoneticiId, "admin"], [uyeId("sinir-ops@ornek.test"), "ops"]]) {
      const v = { user_id: id, role: rol, granted_at: "x", created_at: "x" };
      const k = kol.filter((c) => c in v);
      s.db.prepare(`INSERT INTO user_roles (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`).run(...k.map((c) => v[c]));
    }
    ilanSablon = s.db.prepare("SELECT * FROM listings WHERE status = 'published' AND deleted_at IS NULL AND daily_price_kurus IS NOT NULL ORDER BY id LIMIT 1").get();
    gecmisIlan = ilan(1000);
  });
  after(() => s.close());
  beforeEach(() => politika(true));

  it("kapalıyken hiçbir şey değişmez: değersiz ilan ve kimliksiz üye talep açar", async () => {
    politika(false);
    const u = await uye("kapali");
    assert.equal((await talep(u.a, ilan(null))).status, 201);
    assert.equal((await u.a.get("/api/me/summary")).json.limits, null);
    assert.equal((await u.a.get("/api/listings")).json.limits, null);
  });

  it("kimlik: başvuru, yetkili sonucu, sonra 10.350 TL yeni üyeye açık; ücret ve komisyon aynı", async () => {
    const u = await uye("yeni");
    const l = ilan(10350);
    assert.deepEqual(kod(await talep(u.a, l)), [403, "LIMIT_IDENTITY"]);
    assert.equal((await u.a.post("/api/me/identity-request", {})).json.identity, "requested");
    assert.equal((await u.a.post("/api/me/identity-request", {})).json.identity, "requested");
    assert.equal((await u.a.post(`/api/admin/limits/identities/${u.id}`, { action: "verify" })).status, 403);
    assert.equal((await ops.post(`/api/admin/limits/identities/${u.id}`, { action: "verify" })).json.replay, false);
    assert.equal((await ops.post(`/api/admin/limits/identities/${u.id}`, { action: "verify" })).json.replay, true);
    const r = await talep(u.a, l);
    assert.equal(r.status, 201, r.text);
    const k = s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(r.json.rental.id);
    assert.equal(k.total_kurus, ilanSablon.daily_price_kurus * 2);
    assert.equal(k.commission_kurus, Math.floor((k.total_kurus * 1000 + 5000) / 10000));
  });

  it("22.500 TL: 50 puan ve 1 iadeyle kapalı; eksik, etiket, süzgeç ve alternatif aynı sonucu verir", async () => {
    const u = await kurulu(1, 4);
    const kamera = ilan(22500), ucuz = ilan(12000);
    const o = (await u.a.get("/api/me/summary")).json;
    assert.deepEqual([o.loyalty.points, o.loyalty.level, o.limits.returns, o.limits.limitKurus], [50, "Güvenilir komşu", 1, TL(15000)]);
    const r = await talep(u.a, kamera);
    assert.deepEqual(kod(r), [403, "LIMIT_LEVEL"]);
    assert.match(r.json.error.message, /2 iade kaldı/);
    const d = (await u.a.get(`/api/listings/${kamera}`)).json.limit;
    assert.deepEqual([d.state, d.label, d.missing], ["level", "2 iade kaldı", { points: 0, returns: 2 }]);
    assert.ok(d.alternatives.length > 0 && d.alternatives.every((x) => x.id !== kamera));
    const hepsi = (await u.a.get(`/api/listings?ids=${kamera},${ucuz}`)).json;
    assert.equal(hepsi.items.find((x) => x.id === kamera).lock, "2 iade kaldı");
    assert.equal(hepsi.items.find((x) => x.id === ucuz).lock, null);
    assert.deepEqual((await u.a.get(`/api/listings?ids=${kamera},${ucuz}&rentable=1`)).json.items.map((x) => x.id), [ucuz]);
    assert.equal((await s.agent().get("/api/listings?rentable=1")).status, 401);
    const misafir = (await s.agent().get(`/api/listings/${kamera}`)).json.limit;
    assert.deepEqual([misafir.state, misafir.required.points, misafir.required.returns, misafir.valueKurus], ["guest", 50, 3, undefined]);
  });

  it("eksik, kontrol bekleyen ya da geri gönderilen değer kapalıdır", async () => {
    const u = await kurulu(8, 7);
    assert.deepEqual(kod(await talep(u.a, ilan(null))), [409, "LIMIT_VALUE"]);
    assert.deepEqual(kod(await talep(u.a, ilan(100, { durum: "pending" }))), [409, "LIMIT_VALUE"]);
    assert.deepEqual(kod(await talep(u.a, ilan(100, { durum: "returned" }))), [409, "LIMIT_VALUE"]);
  });

  it("paralel talep ve onay: ikincisi sınırı aşamaz; ilk iadeye kadar tek eşya", async () => {
    const yeni = await kurulu(0);
    const [a, b] = await Promise.all([talep(yeni.a, ilan(9000)), talep(yeni.a, ilan(5000))]);
    assert.deepEqual([a.status, b.status], [201, 201]); // bekleyen talep yer tutmaz
    const iki = await Promise.all([onay(a.json.rental.id), onay(b.json.rental.id)]);
    assert.deepEqual(iki.map((r) => r.status).sort(), [200, 409]);
    assert.equal(iki.find((r) => r.status === 409).json.error.code, "LIMIT_RENTER");
    assert.doesNotMatch(iki.find((r) => r.status === 409).json.error.message, /\d/); // sahibe kiracının sayıları söylenmez
    assert.deepEqual(kod(await talep(yeni.a, ilan(100))), [409, "LIMIT_ONE_ITEM"]);

    const u = await kurulu(3, 2);
    const t = await Promise.all([20000, 15000, 15000.01].map((tl) => talep(u.a, ilan(tl))));
    assert.ok(t.every((r) => r.status === 201));
    assert.equal((await onay(t[0].json.rental.id)).status, 200);
    assert.deepEqual(kod(await onay(t[2].json.rental.id)), [409, "LIMIT_RENTER"]);
    assert.equal((await onay(t[1].json.rental.id)).status, 200);
    assert.deepEqual(kod(await talep(u.a, ilan(1))), [409, "LIMIT_ACTIVE"]);
  });

  it("aynı isteğin eşzamanlı tekrarı tek talep açar", async () => {
    const u = await kurulu(3, 2);
    const l = ilan(1000), ek = { requestKey: randomBytes(16).toString("hex") };
    const r = await Promise.all([talep(u.a, l, 5, ek), talep(u.a, l, 5, ek), talep(u.a, l, 5, ek)]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 200, 201]);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rental_limits WHERE rental_id = ?").get(r[0].json.rental.id).n, 1);
  });

  it("87.000 TL: en üst seviyede bile inceleme; onay tek talebe özel, tekrarı tek karar", async () => {
    const u = await kurulu(8, 7);
    const l = ilan(87000);
    const t = (await talep(u.a, l)).json.rental;
    assert.equal(t.status, "pending");
    const sahipGorur = (await sahip.get(`/api/rentals/${t.id}`)).json.rental;
    assert.equal(sahipGorur.limitReview.status, "pending");
    assert.ok(!sahipGorur.actions.includes("approve") && sahipGorur.actions.includes("reject"));
    assert.deepEqual(kod(await onay(t.id)), [409, "LIMIT_REVIEW"]);
    const yol = `/api/admin/limits/reviews/${t.id}`, karar = { action: "approve", note: "Kayıtlar incelendi, uygun." };
    assert.equal((await ops.post(yol, karar)).status, 403);
    assert.equal((await yonetici.post(yol, { action: "approve" })).status, 400);
    const iki = await Promise.all([yonetici.post(yol, karar), yonetici.post(yol, karar)]);
    assert.deepEqual(iki.map((r) => r.json.replay).sort(), [false, true]);
    assert.deepEqual(kod(await yonetici.post(yol, { action: "reject", note: "Sonradan vazgeçildi." })), [409, "ALREADY_DECIDED"]);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.limit_review_approved' AND target_id = ?").get(String(t.id)).n, 1);
    const ikinci = (await talep(u.a, ilan(70000))).json.rental;
    assert.equal((await u.a.get(`/api/rentals/${ikinci.id}`)).json.rental.limitReview.status, "pending"); // istisna başka talebe geçmez
    assert.equal((await onay(t.id)).status, 200);
    assert.equal((await onay(t.id)).json.replay, true);
    assert.deepEqual(kod(await talep(u.a, ilan(100))), [409, "LIMIT_ACTIVE"]);
    assert.equal((await odemeYap(u.a, t.id)).dogrulama.status, 200);
    assert.equal((await u.a.get(`/api/rentals/${t.id}`)).json.rental.status, "confirmed");
  });

  it("istisna: sonradan başka kiralama başlarsa ya da değer değişirse geçerliliğini yitirir", async () => {
    const u = await kurulu(8, 7);
    const l = ilan(87000);
    const pahali = (await talep(u.a, l)).json.rental, ucuz = (await talep(u.a, ilan(5000))).json.rental;
    const onayla = () => yonetici.post(`/api/admin/limits/reviews/${pahali.id}`, { action: "approve", note: "Kayıtlar incelendi, uygun." });
    assert.equal((await onayla()).status, 200);
    assert.equal((await onay(ucuz.id)).status, 200);
    assert.deepEqual(kod(await onay(pahali.id)), [409, "LIMIT_RENTER"]);
    s.db.prepare("UPDATE listing_values SET value_kurus = ? WHERE listing_id = ?").run(TL(90000), l);
    assert.equal(kiralamaSiniri(s.db).kayit(pahali.id).review_status, "pending");
    const ret = await yonetici.post(`/api/admin/limits/reviews/${pahali.id}`, { action: "reject", note: "Değer yeniden incelenecek." });
    assert.equal(ret.status, 200, ret.text);
    assert.equal((await u.a.get(`/api/rentals/${pahali.id}`)).json.rental.status, "rejected");
  });

  it("yetkili kendi kaydına karar veremez", async () => {
    kimlik(yoneticiId); gecmis(yoneticiId, 15);
    const t = (await talep(yonetici, ilan(87000))).json.rental;
    assert.deepEqual(kod(await yonetici.post(`/api/admin/limits/reviews/${t.id}`, { action: "approve", note: "Kendi talebim için." })), [403, "OWN_RECORD"]);
    const l = ilan(500, { owner: yoneticiId, durum: "pending" });
    assert.deepEqual(kod(await yonetici.post(`/api/admin/limits/values/${l}`, { action: "approve", expectedValueKurus: TL(500) })), [403, "OWN_RECORD"]);
  });

  it("sahip değeri ayrı yazar; marka, durum ya da değer değişince yeniden kontrol; süren kiralamanın değeri sabit", async () => {
    const l = ilan(null);
    const y = (b) => sahip.patch(`/api/owner/listings/${l}`, b);
    assert.equal((await y({ itemValueKurus: 5 })).status, 400);
    const ilk = (await y({ itemValueKurus: TL(12000) })).json.listing;
    assert.deepEqual([ilk.itemValueKurus, ilk.itemValueStatus, ilk.dailyPriceKurus], [TL(12000), "pending", ilanSablon.daily_price_kurus]);
    assert.equal((await y({ itemValueKurus: null })).status, 400);
    const karar = (g) => ops.post(`/api/admin/limits/values/${l}`, g);
    assert.deepEqual(kod(await karar({ action: "approve", expectedValueKurus: TL(11000) })), [409, "VALUE_CHANGED"]);
    assert.equal((await karar({ action: "return", expectedValueKurus: TL(12000) })).status, 400);
    assert.equal((await karar({ action: "approve", expectedValueKurus: TL(12000) })).json.replay, false);
    assert.equal((await karar({ action: "approve", expectedValueKurus: TL(12000) })).json.replay, true);
    assert.equal((await y({ itemValueKurus: TL(12000) })).json.listing.itemValueStatus, "approved");
    const u = await kurulu(3, 2);
    const t = (await talep(u.a, l)).json.rental;
    assert.equal((await onay(t.id)).status, 200);
    assert.equal((await y({ brand: "Başka marka" })).json.listing.itemValueStatus, "pending");
    assert.equal((await y({ itemValueKurus: TL(34000) })).json.listing.itemValueStatus, "pending");
    assert.equal(kiralamaSiniri(s.db).kayit(t.id).value_kurus, TL(12000));
    assert.equal(kiralamaSiniri(s.db).kisiDurumu(u.id).activeTotalKurus, TL(12000));
  });

  it("iade ve değerlendirme: iki tarafa +10, tekrar puan vermez, iptal vermez; açılan ilanlar gösterilir", async () => {
    const u = await kurulu(2, 3);
    const l = ilan(5000), acilacak = ilan(20000);
    const once = kiralamaSiniri(s.db).kisiDurumu(u.id), sahipOnce = kiralamaSiniri(s.db).kisiDurumu(sahipId);
    const t = (await talep(u.a, l, 1)).json.rental;
    await onay(t.id);
    await odemeYap(u.a, t.id);
    s.db.prepare("UPDATE rentals SET status = 'in_progress', pickup_actual_at = 'x', handover_owner_at = 'x', handover_renter_at = 'x' WHERE id = ?").run(t.id);
    assert.equal((await sahip.post(`/api/rentals/${t.id}/return`, {})).status, 200);
    const iki = await Promise.all([1, 2, 3].map(() => u.a.post(`/api/rentals/${t.id}/return`, {})));
    assert.equal(iki.filter((r) => r.json.replay === false).length, 1);
    const sonra = kiralamaSiniri(s.db).kisiDurumu(u.id), sahipSonra = kiralamaSiniri(s.db).kisiDurumu(sahipId);
    assert.deepEqual([sonra.points - once.points, sonra.returns - once.returns], [10, 1]);
    assert.deepEqual([sahipSonra.points - sahipOnce.points, sahipSonra.returns - sahipOnce.returns], [10, 0]);
    const g = (await u.a.get(`/api/rentals/${t.id}`)).json.rental.gain;
    assert.deepEqual([g.points, g.pointsAfter, g.returnsAfter, g.limitBeforeKurus, g.limitAfterKurus], [10, 60, 3, TL(15000), TL(35000)]);
    assert.ok(g.opened.some((x) => x.id === acilacak) && !g.opened.some((x) => x.id === l));

    const yorum = { rating: 5, body: "Eşya temizdi, teslim kolaydı." };
    const y = await Promise.all([1, 2].map(() => u.a.post(`/api/rentals/${t.id}/review`, yorum)));
    assert.ok(y.some((r) => r.status < 300), y.map((r) => r.status + r.text).join("\n"));
    assert.equal(kiralamaSiniri(s.db).kisiDurumu(u.id).points, sonra.points + 5);

    const iptal = (await talep(u.a, ilan(100))).json.rental;
    await onay(iptal.id);
    assert.equal((await u.a.post(`/api/rentals/${iptal.id}/cancel`, { reason: "Planım değişti." })).status, 200);
    assert.equal(kiralamaSiniri(s.db).kisiDurumu(u.id).points, sonra.points + 5);
    // Açık hasar bildirimi iade sayısına girmez; puan iade onayında verilmiştir
    s.db.prepare("UPDATE rentals SET dispute_status = 'open' WHERE id = ?").run(t.id);
    assert.deepEqual([kiralamaSiniri(s.db).kisiDurumu(u.id).returns, kiralamaSiniri(s.db).kisiDurumu(u.id).points], [2, sonra.points + 5]);
  });

  it("mesajdaki teklif aynı kurallardan geçer", async () => {
    const u = await kurulu(3, 2);
    const l = ilan(20000);
    const t = (await talep(u.a, l, 10)).json.rental;
    const k = (await u.a.post(`/api/rentals/${t.id}/conversation`, {})).json?.conversation?.id
      ?? s.db.prepare("SELECT id FROM conversations WHERE rental_id = ?").get(t.id)?.id;
    assert.ok(k, "konuşma açılmalı");
    const teklif = async (a) => {
      const r = await a.post(`/api/conversations/${k}/offers`, { clientKey: randomBytes(16).toString("hex"), start: T(14), end: T(16) });
      assert.equal(r.status, 201, r.text);
      return r.json.message.offer.id;
    };
    const o = await teklif(sahip);
    s.db.prepare("UPDATE listing_values SET value_kurus = ? WHERE listing_id = ?").run(TL(35000.01), l);
    assert.deepEqual(kod(await u.a.post(`/api/conversations/${k}/offers/${o}/accept`, {})), [403, "LIMIT_LEVEL"]);
    s.db.prepare("UPDATE listing_values SET value_kurus = ? WHERE listing_id = ?").run(TL(35000), l);
    assert.equal((await u.a.post(`/api/conversations/${k}/offers/${o}/accept`, {})).status, 200);
  });

  it("kurallar merkezden sürümle değişir; açık talep kendi sürümünde kalır, yalnız yönetici değiştirir", async () => {
    const u = await kurulu(3, 2);
    const eski = (await talep(u.a, ilan(30000))).json.rental;
    const v = (await yonetici.get("/api/admin/limits")).json.policy.version;
    const g = { baseVersion: v, enabled: true, note: "Sınırlar düşürüldü, deneme.", limit1Kurus: TL(10000), points2: 60, returns2: 3, limit2Kurus: TL(25000), points3: 150, returns3: 8, limit3Kurus: TL(60000) };
    assert.equal((await ops.post("/api/admin/limits/policy", g)).status, 403);
    assert.equal((await yonetici.post("/api/admin/limits/policy", { ...g, limit2Kurus: TL(9000) })).status, 400);
    const iki = await Promise.all([yonetici.post("/api/admin/limits/policy", g), yonetici.post("/api/admin/limits/policy", g)]);
    assert.deepEqual(iki.map((r) => r.status).sort(), [200, 409]);
    const o = (await u.a.get("/api/me/summary")).json;
    assert.deepEqual([o.loyalty.points, o.loyalty.level, o.limits.limitKurus], [50, "Yeni komşu", TL(10000)]);
    assert.deepEqual(kod(await talep(u.a, ilan(30000))), [403, "LIMIT_LEVEL"]);
    assert.equal((await onay(eski.id)).status, 200);
  });

  it("özellik açılınca bekleyen pahalı talep incelemeye düşer; kural kapansa da bekleyen inceleme atlanmaz", async () => {
    politika(false);
    const u = await kurulu(8, 7);
    const l = ilan(87000);
    const t = (await talep(u.a, l)).json.rental;
    assert.equal(kiralamaSiniri(s.db).kayit(t.id), null);
    const p = (await yonetici.get("/api/admin/limits")).json.policy;
    const g = { baseVersion: p.version, note: "Özellik değişikliği denemesi.", limit1Kurus: TL(15000), points2: 50, returns2: 3, limit2Kurus: TL(35000), points3: 150, returns3: 8, limit3Kurus: TL(60000) };
    assert.equal((await yonetici.post("/api/admin/limits/policy", { ...g, enabled: true })).status, 200);
    assert.equal(kiralamaSiniri(s.db).kayit(t.id).review_status, "pending");
    assert.equal((await yonetici.post("/api/admin/limits/policy", { ...g, baseVersion: p.version + 1, enabled: false })).status, 200);
    assert.deepEqual(kod(await onay(t.id)), [409, "LIMIT_REVIEW"]);
  });
});
