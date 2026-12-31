/* Keşfet demo kataloğu: 36 ilan, 9 kategori, tekrar güvenli aktarım */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { KESFET36, kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { demoYorumlariYukle } from "../../database/demo-yorumlar.js";
import { BOLGELER } from "../lib/bolgeler.js";
import { KESFET_KATEGORILERI } from "../lib/kesfet-kategori.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const T = "2026-12-20T09:00:00.000Z";

describe("Keşfet demo kataloğu (36 ilan)", () => {
  let s, a, ilk, once, gercek, taklit;
  const TABLOLAR = ["users", "profiles", "categories", "listings", "listing_images", "rentals", "reviews", "crm_customers", "demo_catalog_items", "listing_explore_hidden"];
  const sayilar = () => Object.fromEntries(TABLOLAR.map((t) => [t, s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n]));
  // Var olan satırların tamamı: aktarım bunların hiçbirini değiştirmemeli
  const eskiler = (n) => JSON.stringify(["users", "profiles", "listings", "listing_images", "rentals"].map((t) =>
    s.db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().slice(0, n[t])));
  const hepsi = async (sorgu = "") => {
    const r = [];
    for (let p = 1, son = 1; p <= son; p++) {
      const y = (await a.get(`/api/listings?${sorgu}&page=${p}`)).json;
      son = y.pageCount;
      r.push(...y.items);
    }
    return r;
  };
  const demoId = () => new Map(s.db.prepare("SELECT listing_id, demo_id FROM demo_catalog_items").all().map((x) => [x.listing_id, x.demo_id]));

  before(async () => {
    s = await startTestServer();
    a = s.agent();
    const ekle = s.db.prepare(`INSERT INTO listings (owner_id, category_id, title, description, condition, daily_price_kurus, public_city, public_district,
      status, is_demo, published_at, created_at, updated_at) VALUES (2, 303, ?, 'Deneme', 'good', 9900, 'Balıkesir', 'Bandırma', 'published', ?, ?, ?, ?)`);
    gercek = Number(ekle.run("Gerçek üyenin projeksiyonu", 0, T, T, T).lastInsertRowid);
    taklit = Number(ekle.run("Katalogda olmayan demo ilan", 1, T, T, T).lastInsertRowid);
    demoYorumlariYukle(s.db);
    once = { n: sayilar() };
    once.satir = eskiler(once.n);
    ilk = await kesfet36Ekle(s.db);
  });
  after(() => s.close());

  it("36 ilan, 9 kategori ve 36 ayrı demo hesap ekler; var olan hiçbir satır değişmez", () => {
    assert.deepEqual(ilk, { kategori: 9, ilan: 36, hesap: 36, gizlenen: DEMO_ILANLAR.length });
    assert.equal(eskiler(once.n), once.satir);
    const n = sayilar();
    assert.deepEqual([n.rentals, n.reviews], [once.n.rentals, once.n.reviews], "kiralama ve yorum eklenmez");
    const kisi = s.db.prepare(`SELECT count(DISTINCT u.id) AS n, min(u.is_demo) AS demo, min(l.is_demo) AS ilanDemo, max(p.avatar_path IS NOT NULL) AS foto
      FROM demo_catalog_items d JOIN listings l ON l.id = d.listing_id JOIN users u ON u.id = l.owner_id JOIN profiles p ON p.user_id = u.id
      WHERE u.email LIKE 'kesfet36-%@demo.bendevar.test'`).get();
    assert.deepEqual({ ...kisi }, { n: 36, demo: 1, ilanDemo: 1, foto: 0 });
  });

  it("ikinci çalıştırma hiçbir şey eklemez", async () => {
    const n = sayilar();
    assert.deepEqual(await kesfet36Ekle(s.db), { kategori: 0, ilan: 0, hesap: 0, gizlenen: 0 });
    assert.deepEqual(sayilar(), n);
  });

  it("Keşfet: eski demo katalog yok, gerçek ilan ve eşleşmeyen demo ilan duruyor; konumsuz sıra favori sayısı, sonra yeni ilan", async () => {
    const x = await hepsi();
    const kimlik = demoId();
    assert.equal(x.length, 38);
    assert.ok(x.some((i) => i.id === gercek) && x.some((i) => i.id === taklit));
    assert.ok(!x.some((i) => DEMO_ILANLAR.some((e) => e.id === i.id)));
    assert.equal(x.filter((i) => kimlik.has(i.id)).length, KESFET36.length);
    const yayin = new Map(s.db.prepare("SELECT id, published_at FROM listings").all().map((l) => [l.id, l.published_at]));
    const beklenen = [...x].sort((p, q) => q.favoriteCount - p.favoriteCount || yayin.get(q.id).localeCompare(yayin.get(p.id)) || q.id - p.id);
    assert.deepEqual(x.map((i) => i.id), beklenen.map((i) => i.id));
  });

  it("her kartın görseli, fiyatı, sahibi ve mahallesi kaynaktakiyle aynı; 36 ayrı WebP yüklenir", async () => {
    const kimlik = demoId();
    const kaynak = new Map(KESFET36.map((o) => [o.demoId, o]));
    const gorseller = new Set();
    for (const i of (await hepsi()).filter((x) => kimlik.has(x.id))) {
      const o = kaynak.get(kimlik.get(i.id));
      assert.equal(i.image.src, `assets/images/kesfet/${o.image.slice("ilanlar/".length)}`);
      assert.deepEqual([i.title, i.dailyPriceKurus, i.ownerFirstName, i.isDemo, i.category.name, i.image.width, i.image.height],
        [o.title, o.dailyPriceTRY * 100, o.ownerName, true, o.category, o.width, o.height]);
      assert.deepEqual(i.rating, { count: 0, average: null });
      const b = BOLGELER.find((x) => x.mahalle === i.area.neighborhood);
      assert.equal(b.mahalle.replace(/ /g, "").toLocaleLowerCase("tr"), o.neighborhood.replace(/ /g, "").toLocaleLowerCase("tr"));
      assert.ok(Math.abs(i.approx.lat - b.lat) < 0.001 && Math.abs(i.approx.lng - b.lng) < 0.001, "işaret mahalle merkezinin çevresinde");
      const d = (await a.get(`/api/listings/${i.id}`)).json;
      assert.deepEqual(d.listing.images.map((g) => g.src), [i.image.src], "ayrıntıda yalnız kendi görseli");
      assert.equal(d.listing.category.slug, i.category.slug);
      const g = await fetch(`${s.base}/${i.image.src}`);
      const bayt = Buffer.from(await g.arrayBuffer());
      assert.equal(g.status, 200);
      assert.equal(bayt.toString("latin1", 8, 12), "WEBP");
      gorseller.add(bayt.toString("base64"));
    }
    assert.equal(gorseller.size, 36);
  });

  it("süzgeçler: her kategoride dört demo ilan; arama kelimeleri, fiyat, tarih ve eski kategori karşılığı", async () => {
    const kimlik = demoId();
    for (const k of KESFET_KATEGORILERI) {
      const x = await hepsi(`category=${k.slug}`);
      assert.equal(x.filter((i) => kimlik.has(i.id)).length, 4, k.slug);
      assert.ok(x.every((i) => i.category.slug === k.slug), k.slug);
    }
    const sinema = await hepsi("category=oyun-sinema");
    assert.ok(sinema.some((i) => i.id === gercek), "eski kategorideki gerçek ilan yeni süzgeçte bulunur");
    const idler = async (q) => (await hepsi(q)).map((i) => kimlik.get(i.id));
    assert.deepEqual(await idler("q=sticker"), ["bv36-kesim-makinesi"]);
    assert.deepEqual(await idler("q=bavul"), ["bv36-buyuk-valiz"]);
    assert.deepEqual((await idler("maxPrice=95")).sort(), ["bv36-buyuk-valiz", "bv36-seyahat-cantasi"]);
    const i = [...kimlik].find(([, d]) => d === "bv36-sup")[0];
    s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, created_at) VALUES (?, '2027-03-01', '2027-03-05', 'owner_block', ?)").run(i, T);
    assert.ok(!(await idler("category=spor-deniz&start=2027-03-02&end=2027-03-04")).includes("bv36-sup"));
    assert.ok((await idler("category=spor-deniz&start=2027-03-05&end=2027-03-07")).includes("bv36-sup"));
  });

  it("gizlenen eski ilan: sayfası ve favorideki yeri sürer, benzerlerde çıkmaz", async () => {
    const eski = DEMO_ILANLAR.find((l) => l.durum === "published").id;
    assert.equal((await a.get(`/api/listings/${eski}`)).status, 200);
    assert.deepEqual((await hepsi(`ids=${eski}`)).map((i) => i.id), [eski]);
    assert.ok(!(await a.get(`/api/listings/${eski}`)).json.similar.some((b) => DEMO_ILANLAR.some((e) => e.id === b.id)));
  });

  it("demo sahipte doğrulama iddiası yok; yeni ilan favoriye eklenir", async () => {
    const [id] = demoId().keys();
    const o = (await a.get(`/api/listings/${id}/owner`)).json.owner;
    assert.deepEqual([o.emailVerified, o.isDemo, o.rating.count], [null, true, 0]);
    await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    assert.ok((await a.put(`/api/me/favorites/${id}`)).status < 300);
    assert.ok((await a.get("/api/me/favorites")).json.listingIds.includes(id));
  });

  it("ilan verme: önceki kategoriler işaretlenir, dokuz yeni kategori işaretsiz", async () => {
    const k = (await a.get("/api/categories")).json.categories.filter((x) => !x.parentId);
    assert.deepEqual(k.filter((x) => !x.previous).map((x) => x.slug), KESFET_KATEGORILERI.map((x) => x.slug));
    assert.equal(k.filter((x) => x.previous).length, 3);
  });
});
