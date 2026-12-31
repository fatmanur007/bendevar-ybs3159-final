/* P06 · İlan sayfası ve kiralama talebi: ayrıntı, durumlar, gizlilik, fiyat dökümü, talep kuralları, bildirim */

import { BOLGELER } from "../lib/bolgeler.js";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const AYSE = 1; // P04 tohumu: kullanıcı 1
const AYSENIN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published");
const BASKASININ = DEMO_ILANLAR.find((l) => l.sahip !== 1 && l.sahip !== 2 && l.durum === "published"); // ne Ayşe ne Mert
const DURAKLATILMIS = DEMO_ILANLAR.find((l) => l.durum === "paused");
const TASLAK = DEMO_ILANLAR.find((l) => l.durum === "draft");
const anahtar = () => randomBytes(16).toString("base64url");

describe("ilan sayfası ve kiralama talebi", () => {
  let s;
  let ayse;
  let mert;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);

  before(async () => {
    s = await startTestServer();
    ayse = s.agent();
    assert.equal((await ayse.login("ayse@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    mert = s.agent();
    assert.equal((await mert.login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200);
  });
  after(() => s.close());

  const talep = (a, govde) =>
    a.post("/api/rentals", { listingId: BASKASININ.id, requestKey: anahtar(), ...govde });
  const fiyat = async (id, bas, bit) => (await s.agent().get(`/api/listings/${id}/quote?start=${bas}&end=${bit}`)).json;

  /* ---------- Ayrıntı ---------- */

  it("yayındaki ilanın ayrıntısı: görseller, bölümler, sahip, takvim, benzerler", async () => {
    const r = await s.agent().get(`/api/listings/${BASKASININ.id}`);
    assert.equal(r.status, 200);
    const { listing, owner, reviews, calendar, similar, viewer } = r.json;
    assert.equal(listing.id, BASKASININ.id);
    assert.equal(listing.title, BASKASININ.baslik);
    assert.equal(listing.dailyPriceKurus, BASKASININ.gunlukKurus);
    assert.equal(listing.images.length, 2, "ürün görseli + kullanım fikri");
    assert.match(listing.images[1].alt, /konsept görsel \(ilandaki eşya değil\)/);
    assert.ok(listing.about.length >= 1);
    assert.ok(listing.contents.length >= 2);
    assert.ok(listing.safety.length > 10);
    assert.equal(listing.isDemo, true);
    assert.match(owner.displayName, /\(demo\)$/);
    assert.equal(owner.isDemo, true);
    assert.match(owner.memberSince, /^\d{4}-\d{2}$/);
    assert.deepEqual(reviews, { count: 0, average: null, items: [] }, "uydurma değerlendirme yok");
    assert.equal(calendar.from, bugun);
    assert.ok(Array.isArray(calendar.unavailable));
    assert.ok(similar.length >= 1 && similar.length <= 4);
    assert.ok(similar.every((x) => x.id !== BASKASININ.id));
    assert.equal(viewer, null, "girişsiz ziyaretçi");
  });

  it("yanıtta özel adres, sahip kimliği ya da e-postası, hassas koordinat yok", async () => {
    // Teslim adresi tanımlı ilan (Ayşe'nin) üzerinden de denenir
    for (const id of [BASKASININ.id, AYSENIN.id]) {
      const r = await s.agent().get(`/api/listings/${id}`);
      const metin = r.text;
      assert.equal(r.status, 200);
      assert.doesNotMatch(metin, /@demo\.bendevar\.test/);
      assert.doesNotMatch(metin, /sentetik adres|Demo Sokak|Örnek Cadde/);
      assert.doesNotMatch(metin, /"(owner_?[iI]d|ownerId|pickup_address_id|pickupAddressId|line1|email)"/);
      // 2026-12-22: haritadaki nokta mahalle merkezidir (kamusal yer bilgisi, sahibin adresinden türemez);
      // en çok 4 ondalık ve mahalle merkezine ~100 m'den yakın.
      const { lat, lng } = r.json.listing.approx;
      const ar = r.json.listing.area;
      const merkez = BOLGELER.find((b) => b.ilce === ar.district && b.mahalle === ar.neighborhood) ?? BOLGELER.find((b) => b.ilce === ar.district && !b.mahalle);
      assert.ok(Math.abs(lat - merkez.lat) < 0.001 && Math.abs(lng - merkez.lng) < 0.001, "nokta mahalle merkezinde");
      assert.doesNotMatch(metin, /"(lat|lng|latitude|longitude)":-?\d+\.\d{5,}/);
    }
  });

  it("duraklatılmış ilan 410, taslak ve olmayan ilan 404, geçersiz kimlik 400", async () => {
    const a = s.agent();
    const d = await a.get(`/api/listings/${DURAKLATILMIS.id}`);
    assert.equal(d.status, 410);
    assert.equal(d.json.error.code, "LISTING_UNAVAILABLE");
    assert.equal((await a.get(`/api/listings/${TASLAK.id}`)).status, 404);
    assert.equal((await a.get("/api/listings/99999")).status, 404);
    assert.equal((await a.get("/api/listings/abc")).status, 400);
    assert.equal((await a.get("/api/listings/0")).status, 400);
  });

  it("silinmiş ilan 404 olur", async () => {
    const yedek = DEMO_ILANLAR.find((l) => l.durum === "published" && l.sahip === 10);
    s.db.prepare("UPDATE listings SET deleted_at = ? WHERE id = ?").run(new Date().toISOString(), yedek.id);
    try {
      assert.equal((await s.agent().get(`/api/listings/${yedek.id}`)).status, 404);
      assert.equal((await s.agent().get(`/api/listings/${yedek.id}/quote?start=${T(5)}&end=${T(6)}`)).status, 404);
    } finally {
      s.db.prepare("UPDATE listings SET deleted_at = NULL WHERE id = ?").run(yedek.id);
    }
  });

  it("girişli ziyaretçi kendi ilanında isOwner görür", async () => {
    const r = await ayse.get(`/api/listings/${AYSENIN.id}`);
    assert.equal(r.json.viewer.isOwner, true);
    const r2 = await ayse.get(`/api/listings/${BASKASININ.id}`);
    assert.equal(r2.json.viewer.isOwner, false);
  });

  it("takvim yalnız kapalı aralıkları gösterir; neden ve kiracı bilgisi yok", async () => {
    const bas = T(20);
    s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, note, created_at) VALUES (?, ?, ?, 'maintenance', 'gizli not', ?)")
      .run(BASKASININ.id, bas, gunEkle(bas, 2), new Date().toISOString());
    const r = await s.agent().get(`/api/listings/${BASKASININ.id}`);
    assert.ok(r.json.calendar.unavailable.some((a) => a.start === bas && a.end === gunEkle(bas, 2)));
    assert.doesNotMatch(r.text, /gizli not|maintenance/);
  });

  /* ---------- Fiyat dökümü ---------- */

  it("fiyat dökümünü sunucu hesaplar; depozito toplama girmez", async () => {
    const r = await fiyat(BASKASININ.id, T(40), T(43));
    const q = r.quote;
    assert.equal(q.days, 3);
    assert.equal(q.subtotalKurus, BASKASININ.gunlukKurus * 3);
    assert.equal(q.discountKurus, 0);
    assert.equal(q.serviceFeeKurus, 0);
    assert.equal(q.totalKurus, BASKASININ.gunlukKurus * 3);
    assert.equal(q.depositKurus, BASKASININ.depozitoKurus);
    assert.ok(!Object.keys(q).some((k) => k.startsWith("_")), "komisyon ayrıntısı kiracıya gitmez");
  });

  it("geçersiz tarihler alan hatasıyla 400", async () => {
    const a = s.agent();
    const durum = async (sorgu) => (await a.get(`/api/listings/${BASKASININ.id}/quote?${sorgu}`)).json.error;
    assert.equal((await durum(`start=${T(-1)}&end=${T(2)}`)).fields.start, "Alış tarihi bugünden önce olamaz.");
    assert.ok((await durum(`start=${T(5)}&end=${T(5)}`)).fields.end);
    assert.ok((await durum(`start=${T(5)}&end=${T(3)}`)).fields.end);
    assert.ok((await durum("start=2026-02-30&end=2026-03-02")).fields.start);
    assert.ok((await durum(`start=${T(5)}`)).fields.end);
    assert.match((await durum(`start=${T(5)}&end=${T(5 + BASKASININ.maksGun + 1)}`)).fields.end, /en çok/);
    assert.ok((await durum(`start=${T(400)}&end=${T(401)}`)).fields.start);
  });

  it("en az gün kuralı uygulanır", async () => {
    const enAzIki = DEMO_ILANLAR.find((l) => l.durum === "published" && l.minGun === 2);
    const r = await s.agent().get(`/api/listings/${enAzIki.id}/quote?start=${T(50)}&end=${T(51)}`);
    assert.equal(r.status, 400);
    assert.match(r.json.error.fields.end, /en az 2 gün/);
    assert.equal((await s.agent().get(`/api/listings/${enAzIki.id}/quote?start=${T(50)}&end=${T(52)}`)).status, 200);
  });

  it("kapalı günle çakışan aralık 409; [başlangıç, bitiş) sınırları serbest", async () => {
    const bas = T(70);
    s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, created_at) VALUES (?, ?, ?, 'owner_block', ?)")
      .run(BASKASININ.id, bas, gunEkle(bas, 3), new Date().toISOString());
    const a = s.agent();
    const q = (b, e) => a.get(`/api/listings/${BASKASININ.id}/quote?start=${b}&end=${e}`);
    assert.equal((await q(gunEkle(bas, 1), gunEkle(bas, 2))).status, 409);
    assert.equal((await q(gunEkle(bas, -2), gunEkle(bas, 1))).json.error.code, "DATES_UNAVAILABLE");
    assert.equal((await q(gunEkle(bas, -2), bas)).status, 200, "iade günü kapalı aralığın ilk günü olabilir");
    assert.equal((await q(gunEkle(bas, 3), gunEkle(bas, 5))).status, 200, "kapalı aralık bitince alınabilir");
  });

  /* ---------- Kiralama talebi ---------- */

  it("girişsiz talep 401, CSRF belirteçsiz talep 403", async () => {
    const q = (await fiyat(BASKASININ.id, T(80), T(82))).quote;
    const govde = { start: T(80), end: T(82), expectedTotalKurus: q.totalKurus };
    assert.equal((await talep(s.agent(), govde)).status, 401);
    const r = await ayse.post("/api/rentals", { listingId: BASKASININ.id, requestKey: anahtar(), ...govde }, { withCsrf: false });
    assert.equal(r.status, 403);
  });

  it("geçerli talep 201: bekliyor, ödenmedi, fiyat sunucudan; tarihçe, bildirim ve denetim kaydı yazılır", async () => {
    const q = (await fiyat(BASKASININ.id, T(90), T(93))).quote;
    const r = await talep(ayse, { start: T(90), end: T(93), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    const k = r.json.rental;
    assert.equal(k.status, "pending");
    assert.equal(k.paymentStatus, "unpaid");
    assert.equal(k.totalKurus, q.totalKurus);
    assert.equal(k.depositKurus, BASKASININ.depozitoKurus);
    const satir = s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(k.id);
    assert.equal(satir.renter_id, AYSE);
    assert.equal(satir.commission_rate_bp, 1000);
    assert.equal(satir.commission_kurus + satir.owner_earning_kurus, satir.subtotal_kurus);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rental_status_events WHERE rental_id = ? AND to_status = 'pending'").get(k.id).n, 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE dedupe_key = ?").get(`rental:${k.id}:requested`).n, 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.requested' AND target_id = ?").get(k.id).n, 1);

    // Ziyaretçi ilan sayfasında kendi bekleyen talebini görür; başkası görmez
    const v = await ayse.get(`/api/listings/${BASKASININ.id}`);
    assert.ok(v.json.viewer.requests.some((x) => x.id === k.id && x.status === "pending"));
    const m = await mert.get(`/api/listings/${BASKASININ.id}`);
    assert.ok(!m.json.viewer.requests.some((x) => x.id === k.id));
  });

  it("bekleyen talep takvimi kapatmaz: başka kullanıcı aynı günlere talep gönderebilir", async () => {
    const q = (await fiyat(BASKASININ.id, T(100), T(102))).quote;
    const a = await talep(ayse, { start: T(100), end: T(102), expectedTotalKurus: q.totalKurus });
    const b = await talep(mert, { start: T(100), end: T(102), expectedTotalKurus: q.totalKurus });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
  });

  it("aynı kişinin kesişen ikinci talebi 409 DUPLICATE_REQUEST", async () => {
    const q = (await fiyat(BASKASININ.id, T(110), T(112))).quote;
    assert.equal((await talep(ayse, { start: T(110), end: T(112), expectedTotalKurus: q.totalKurus })).status, 201);
    const q2 = (await fiyat(BASKASININ.id, T(111), T(113))).quote;
    const r = await talep(ayse, { start: T(111), end: T(113), expectedTotalKurus: q2.totalKurus });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, "DUPLICATE_REQUEST");
  });

  it("aynı istek anahtarı aynı talebi döner (çift tıklama); farklı içerikle 409", async () => {
    const q = (await fiyat(BASKASININ.id, T(120), T(121))).quote;
    const govde = { listingId: BASKASININ.id, start: T(120), end: T(121), expectedTotalKurus: q.totalKurus, requestKey: anahtar() };
    const [r1, r2] = await Promise.all([ayse.post("/api/rentals", govde), ayse.post("/api/rentals", govde)]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 201]);
    assert.equal(r1.json.rental.id, r2.json.rental.id);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rentals WHERE request_key = ?").get(govde.requestKey).n, 1);
    const farkli = await ayse.post("/api/rentals", { ...govde, end: T(122) });
    assert.equal(farkli.status, 409);
    assert.equal(farkli.json.error.code, "IDEMPOTENCY_CONFLICT");
    const baskasi = await mert.post("/api/rentals", govde);
    assert.equal(baskasi.status, 409, "başkasının anahtarı kullanılamaz");
  });

  it("kendi ilanını kiralayamaz (403 OWN_LISTING)", async () => {
    const q = (await fiyat(AYSENIN.id, T(30), T(31))).quote;
    const r = await ayse.post("/api/rentals", { listingId: AYSENIN.id, start: T(30), end: T(31), expectedTotalKurus: q.totalKurus, requestKey: anahtar() });
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, "OWN_LISTING");
  });

  it("duraklatılmış ilana talep 410, taslağa 404", async () => {
    const r = await talep(ayse, { listingId: DURAKLATILMIS.id, start: T(30), end: T(31), expectedTotalKurus: 1 });
    assert.equal(r.status, 410);
    assert.equal((await talep(ayse, { listingId: TASLAK.id, start: T(30), end: T(31), expectedTotalKurus: 1 })).status, 404);
    assert.equal((await talep(ayse, { listingId: 99999, start: T(30), end: T(31), expectedTotalKurus: 1 })).status, 404);
  });

  it("fiyat değişince 409 PRICE_CHANGED ve güncel döküm; kayıt yapılmaz", async () => {
    const ilan = DEMO_ILANLAR.find((l) => l.durum === "published" && l.sahip === 9);
    const eski = (await fiyat(ilan.id, T(130), T(132))).quote;
    s.db.prepare("UPDATE listings SET daily_price_kurus = daily_price_kurus + 1000 WHERE id = ?").run(ilan.id);
    try {
      const once = s.db.prepare("SELECT count(*) AS n FROM rentals").get().n;
      const r = await talep(ayse, { listingId: ilan.id, start: T(130), end: T(132), expectedTotalKurus: eski.totalKurus });
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, "PRICE_CHANGED");
      assert.equal(r.json.quote.totalKurus, eski.totalKurus + 2000);
      assert.equal(s.db.prepare("SELECT count(*) AS n FROM rentals").get().n, once);
      const yeni = await talep(ayse, { listingId: ilan.id, start: T(130), end: T(132), expectedTotalKurus: r.json.quote.totalKurus });
      assert.equal(yeni.status, 201);
    } finally {
      s.db.prepare("UPDATE listings SET daily_price_kurus = daily_price_kurus - 1000 WHERE id = ?").run(ilan.id);
    }
  });

  it("araya onaylı kiralama girerse talep 409 DATES_UNAVAILABLE (eşzamanlı rezervasyon)", async () => {
    const ilan = DEMO_ILANLAR.find((l) => l.durum === "published" && l.sahip === 8);
    const q = (await fiyat(ilan.id, T(140), T(142))).quote;
    // Başka kullanıcı (Mert) aynı günler için onaylanmış bir kiralama aldı
    const g = ilan.gunlukKurus * 2;
    const k = Math.floor((g * 1200 + 5000) / 10000);
    const sahip = s.db.prepare("SELECT owner_id FROM listings WHERE id = ?").get(ilan.id).owner_id;
    s.db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, daily_price_kurus, subtotal_kurus,
                  commission_rate_bp, commission_kurus, owner_earning_kurus, total_kurus, approved_at, confirmed_at, created_at, updated_at)
                  VALUES (?, 2, ?, ?, ?, 2, 'confirmed', ?, ?, 1200, ?, ?, ?, ?, ?, ?, ?)`)
      .run(ilan.id, sahip, T(141), T(143), ilan.gunlukKurus, g, k, g - k, g, ...Array(4).fill(new Date().toISOString()));
    const r = await talep(ayse, { listingId: ilan.id, start: T(140), end: T(142), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, "DATES_UNAVAILABLE");
    const takvim = (await s.agent().get(`/api/listings/${ilan.id}`)).json.calendar.unavailable;
    assert.ok(takvim.some((a) => a.start === T(141) && a.end === T(143)), "onaylı kiralama takvimde kapalı");
  });

  it("geçersiz gövde 400 (eksik alan, kısa anahtar, fazladan alanlar atılır)", async () => {
    assert.equal((await ayse.post("/api/rentals", { listingId: BASKASININ.id })).status, 400);
    const r = await ayse.post("/api/rentals", { listingId: BASKASININ.id, start: T(5), end: T(6), expectedTotalKurus: 1, requestKey: "kisa" });
    assert.equal(r.status, 400);
    // İstemcinin gönderdiği fiyat alanları yok sayılır (removeAdditional): toplam yine sunucudan
    const q = (await fiyat(BASKASININ.id, T(150), T(151))).quote;
    const x = await ayse.post("/api/rentals", {
      listingId: BASKASININ.id, start: T(150), end: T(151), expectedTotalKurus: q.totalKurus, requestKey: anahtar(), totalKurus: 1, dailyPriceKurus: 1,
    });
    assert.equal(x.status, 201);
    assert.equal(x.json.rental.totalKurus, q.totalKurus);
  });

  it("bekleyen talep yalnız sahibi (kiracı) tarafından geri çekilebilir; ikinci kez 409", async () => {
    const q = (await fiyat(BASKASININ.id, T(160), T(161))).quote;
    const id = (await talep(ayse, { start: T(160), end: T(161), expectedTotalKurus: q.totalKurus })).json.rental.id;
    assert.equal((await mert.post(`/api/rentals/${id}/withdraw`, {})).status, 404, "başkasının talebi yokmuş gibi");
    assert.equal((await s.agent().post(`/api/rentals/${id}/withdraw`, {})).status, 401);
    const r = await ayse.post(`/api/rentals/${id}/withdraw`, {});
    assert.equal(r.status, 200);
    assert.equal(r.json.rental.status, "cancelled");
    assert.equal((await ayse.post(`/api/rentals/${id}/withdraw`, {})).json.error.code, "NOT_WITHDRAWABLE");
    // Geri çekilen talep yeniden talep göndermeyi engellemez
    assert.equal((await talep(ayse, { start: T(160), end: T(161), expectedTotalKurus: q.totalKurus })).status, 201);
  });

  /* ---------- İlan bildir ---------- */

  it("bildirim: giriş ister, neden doğrulanır, kendi ilanı ve ikinci bildirim reddedilir", async () => {
    const yol = `/api/listings/${BASKASININ.id}/reports`;
    assert.equal((await s.agent().post(yol, { reason: "misleading" })).status, 401);
    assert.equal((await ayse.post(yol, { reason: "hepsi" })).status, 400);
    assert.equal((await ayse.post(yol, { reason: "other" })).json.error.fields.details.length > 0, true);
    const r = await ayse.post(yol, { reason: "misleading", details: "Fotoğraf başka bir ürüne ait gibi." });
    assert.equal(r.status, 201);
    assert.equal((await ayse.post(yol, { reason: "unsafe" })).json.error.code, "ALREADY_REPORTED");
    assert.equal((await ayse.get(`/api/listings/${BASKASININ.id}`)).json.viewer.reported, true);
    assert.equal((await ayse.post(`/api/listings/${AYSENIN.id}/reports`, { reason: "misleading" })).json.error.code, "OWN_LISTING");
    assert.equal((await ayse.post(`/api/listings/${TASLAK.id}/reports`, { reason: "misleading" })).status, 404);
    const denetim = s.db.prepare("SELECT metadata_json FROM audit_events WHERE action = 'listing.reported'").get();
    assert.doesNotMatch(denetim.metadata_json, /Fotoğraf/, "açıklama denetim kaydına yazılmaz");
  });
});
