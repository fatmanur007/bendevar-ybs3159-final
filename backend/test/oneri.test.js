/* Ücret ve depozito önerisi (backend/lib/oneri.js) */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { guvenDuzeyi, oneriServisi, yuzdelik } from "../lib/oneri.js";
import { startTestServer, yeniKullanici } from "./helpers.js";

let s, a, id, kat, baskasi;
const T = "2026-12-25T00:00:00Z";
const iste = async (g = {}) => (await a.post(`/api/owner/listings/${id}/suggestions`, g)).json;
const ekle = (ad, kurus, ek = {}) => Number(s.db.prepare(`INSERT INTO listings (owner_id, category_id, title, description, condition, daily_price_kurus, deposit_kurus, min_days, max_days, delivery_pickup, delivery_by_owner, delivery_radius_km,
    public_city, public_district, approx_lat, approx_lng, status, published_at, created_at, updated_at) VALUES (?, ?, ?, 'Yeterince uzun bir açıklama metni burada duruyor.', ?, ?, ?, 1, 30, 0, 1, 5, 'Balıkesir', 'Bandırma', 40.35, 27.97, 'published', ?, ?, ?)`)
  .run(baskasi, ek.kat ?? kat, ad, ek.durum ?? "good", kurus, ek.depozito ?? 0, T, T, T).lastInsertRowid);

before(async () => {
  s = await startTestServer();
  a = await yeniKullanici(s, "oneri-sahip@example.test");
  await yeniKullanici(s, "oneri-baska@example.test");
  baskasi = s.db.prepare("SELECT id FROM users WHERE email = 'oneri-baska@example.test'").get().id;
  const k = (slug) => Number(s.db.prepare("INSERT INTO categories (slug, name, parent_id, sort_order, is_active, created_at) VALUES (?, ?, NULL, 90, 1, ?)").run(slug, slug, T).lastInsertRowid);
  kat = k("spor-deniz");
  k("foto-video");
  id = (await a.post("/api/owner/listings", { categoryId: kat, title: "Şişme kayak botu", description: "Yeterince uzun bir açıklama metni burada.", condition: "good", ageBand: "1-3" })).json.listing.id;
});
after(() => s.close());

test("yüzdelik ve güven düzeyi", () => {
  assert.equal(yuzdelik([400, 100, 200, 300], 0.5), 250);
  assert.equal(yuzdelik([100], 0.25), 100);
  assert.deepEqual([3, 6, 15].map((n) => guvenDuzeyi(n, 2).label), ["Sınırlı", "Orta", "Yüksek"]);
  assert.equal(guvenDuzeyi(15, 9).label, "Orta"); // dağınık veri güveni düşürür
});

test("veri yoksa öneri, aralık ya da istatistik uydurulmaz", async () => {
  const { price, deposit } = await iste();
  assert.deepEqual([price.method, price.options, price.range, price.categoryRange, price.confidence, price.realised, price.demand], ["none", [], null, null, null, null, null]);
  assert.match(price.sufficiency, /^Yetersiz: 0 benzer ilan/);
  assert.deepEqual([deposit.options, deposit.needsValue, deposit.damage], [[], true, null]);
});

test("üç seçenek benzer ilanların çeyreklerinden gelir; ilgisiz ve kendi ilanı sayılmaz", async () => {
  ekle("Kayak botu iki kişilik", 20000);
  ekle("Şişme kayak botu, kürekli", 30000);
  assert.equal((await iste()).price.options.length, 0); // iki ilan yetmez
  ekle("Kayak seti", 40000);
  ekle("Tenis raketi", 1000);
  const { price } = await iste();
  assert.equal(price.similarCount, 3);
  assert.deepEqual(price.options.map((o) => [o.label, o.dailyPriceKurus]), [["Hızlı Kiralama", 25000], ["Dengeli Fiyat", 30000], ["Premium Fiyat", 35000]]);
  assert.deepEqual(price.range, { minKurus: 20000, maxKurus: 40000 });
  assert.equal(price.confidence.label, "Sınırlı");
  assert.ok(!JSON.stringify(price.options).match(/garanti|kesin/i));
});

test("durum yalnız yeterli ilan kalırsa daraltır", async () => {
  ekle("Kayak botu yeni", 90000, { durum: "new" });
  assert.equal((await iste()).price.similarCount, 3); // "good" olan üçü
  await a.patch(`/api/owner/listings/${id}`, { condition: "fair" });
  assert.equal((await iste()).price.similarCount, 4); // "fair" yok: daraltılmaz
  await a.patch(`/api/owner/listings/${id}`, { condition: "good" });
});

test("gerçekleşmiş kiralama ilan ücretine karışmaz; beşten azsa gösterilmez", async () => {
  const ilan = s.db.prepare("SELECT id FROM listings WHERE title = 'Kayak seti'").get().id;
  const kiraci = s.db.prepare("SELECT id FROM users WHERE email LIKE 'mert@%'").get().id;
  const kolon = ["approved_at", "confirmed_at", "handover_owner_at", "handover_renter_at", "pickup_actual_at", "return_owner_at", "return_renter_at", "return_actual_at", "created_at", "updated_at"];
  const kira = (i) => s.db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, daily_price_kurus, subtotal_kurus, commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus, ${kolon.join(", ")})
    VALUES (?, ?, ?, ?, ?, 1, 'completed', 'paid', 10000, 10000, 1000, 1000, 9000, 0, 10000, ${kolon.map(() => "?").join(", ")})`).run(ilan, kiraci, baskasi, `2026-11-0${i}`, `2026-11-0${i + 1}`, ...kolon.map(() => T));
  const once = (await iste()).price;
  for (let i = 1; i <= 4; i++) kira(i);
  assert.equal((await iste()).price.realised, null);
  kira(5);
  const p = (await iste()).price;
  assert.deepEqual(p.realised, { count: 5, medianKurus: 10000 });
  assert.deepEqual(p.options, once.options);
});

test("depozito değere bağlıdır, tavanı aşmaz, hassas kategori kuralı yazılıdır", async () => {
  await a.patch(`/api/owner/listings/${id}`, { maxDays: 10 });
  const d = (await iste({ itemValueKurus: 1_000_000 })).deposit;
  assert.deepEqual(d.options.map((o) => [o.label, o.depositKurus]), [["Düşük Depozito", 100000], ["Dengeli Depozito", 200000], ["Yüksek Güvence", 350000]]);
  assert.match(d.reasons.join(" "), /hasar istatistiği değildir/);
  await a.patch(`/api/owner/listings/${id}`, { maxDays: 60 });
  assert.deepEqual((await iste({ itemValueKurus: 1_000_000 })).deposit.options.map((o) => o.depositKurus), [150000, 250000, 400000]);
  for (const v of [100, 5000, 1_000_000, 1_000_000_000]) for (const o of (await iste({ itemValueKurus: v })).deposit.options) assert.ok(o.depositKurus <= Math.min(v / 2, 100_000_000) && o.depositKurus > 0, `${v}: ${o.depositKurus}`);
  // Öneri istemek hiçbir şeyi kaydetmez
  const l = (await a.get(`/api/owner/listings/${id}`)).json.listing;
  assert.deepEqual([l.itemValueKurus, l.depositKurus, l.dailyPriceKurus, l.ageBand], [null, 0, null, "1-3"]);
});

test("başkasının ilanı için öneri istenemez, bozuk değer reddedilir", async () => {
  const x = s.db.prepare("SELECT id FROM listings WHERE owner_id = ? LIMIT 1").get(baskasi).id;
  assert.equal((await a.post(`/api/owner/listings/${x}/suggestions`, {})).status, 404);
  assert.equal((await a.post(`/api/owner/listings/${id}/suggestions`, { itemValueKurus: -5 })).status, 400);
  assert.equal((await a.patch(`/api/owner/listings/${id}`, { ageBand: "9-9" })).status, 400);
  assert.ok(oneriServisi(s.db));
});
