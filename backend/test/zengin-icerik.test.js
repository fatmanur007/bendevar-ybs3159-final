/* Site yenilemesi (2026-12-23): parola kuralı, favori sayısı, demo zenginleştirme, neler dâhil, yorum analizi, çerez sayfası */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it, test } from "node:test";
import { demoZenginlestir, doluAraliklar } from "../../database/demo-zengin.js";
import { ESKI_ZENGIN, KESFET_ZENGIN } from "../../database/demo-zengin-veri.js";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { ALT_KATEGORILER } from "../lib/kesfet-kategori.js";
import { passwordProblem } from "../lib/password.js";
import { yorumKonulari } from "../lib/yorum-analiz.js";
import { aciklamaBolumleri } from "../routes/ilan.js";
import { WEB_KOKU } from "../config.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const oku = (f) => readFileSync(path.join(WEB_KOKU, f), "utf8");

test("parola: en az 12 karakter, 1 rakam, 1 büyük harf", () => {
  assert.match(passwordProblem("Kisa1"), /12 karakter/);
  assert.match(passwordProblem("Uzunuzunuzun"), /1 rakam/);
  assert.match(passwordProblem("uzunuzunuzun1"), /1 büyük harf/);
  assert.equal(passwordProblem("Uzunuzunuzun1"), "");
  assert.equal(passwordProblem("çok-uzun-Ğizli-7"), "", "Türkçe büyük harf sayılır");
});

test("yorum analizi: yalnız yorumda geçen konu, en az iki yorumla puanlanır", () => {
  assert.deepEqual(yorumKonulari([], "renter_to_owner"), []);
  assert.deepEqual(yorumKonulari([{ rating: 5, body: "Mesajlarıma hemen cevap verdi." }], "renter_to_owner"), [], "tek yorum yetmez");
  const k = yorumKonulari([
    { rating: 5, body: "Mesajlarıma hemen cevap verdi. Teslim saatinde oradaydı." },
    { rating: 3, body: "Cevap vermedi, çok bekletti." },
  ], "renter_to_owner");
  assert.deepEqual(k.map((x) => [x.key, x.mentions]), [["communication", 2], ["on_time", 2]]);
  assert.ok(k.every((x) => x.score > 2 && x.score < 5));
});

test("açıklama bölümlere ayrılır: hakkında, neler dâhil, güvenli kullanım", () => {
  assert.deepEqual(aciklamaBolumleri("Bir.\n\nİçinde neler var: Çadır; Kazık (8 adet).\n\nGüvenli kullanım: Ateşten uzak tut."),
    { about: ["Bir."], contents: ["Çadır", "Kazık (8 adet)"], safety: "Ateşten uzak tut." });
  assert.deepEqual(aciklamaBolumleri("Düz metin.").contents, []);
});

test("sihirbaz: her üst kategorinin alt kategorileri dolu ve tekil", () => {
  const hepsi = Object.values(ALT_KATEGORILER);
  assert.equal(hepsi.length, 9);
  for (const a of hepsi) assert.ok(a.length >= 5);
  const slug = hepsi.flat().map(([x]) => x);
  assert.equal(new Set(slug).size, slug.length);
});

test("çerez metni ve bildirimi: sayfa var, her sitede sayfası bildirimi yükler, izleme çerezi yok", () => {
  assert.match(oku("cerezler.html"), /<h1/);
  assert.match(oku("index.html"), /src="js\/cerez\.js"/);
  assert.doesNotMatch(oku("js/cerez.js"), /googletagmanager|google-analytics|facebook/i);
});

test("sayfalarda demo bilgilendirme yazısı kalmadı", () => {
  for (const f of ["index.html", "urunler.html", "ilan.html", "profil.html", "galeri.html", "hakkimizda.html", "guven.html", "hesap.html", "panel.html", "kirala.html", "iletisim.html"]) {
    assert.doesNotMatch(oku(f).replace(/<!--[\s\S]*?-->/g, ""), /demo ilan|demo bilgi|demo eşya|Temsilî görsel|konsept/i, f);
  }
});

describe("demo zenginleştirme ve sayaçlar", () => {
  let s, ilk, gercek, gercekOnce;
  before(async () => {
    s = await startTestServer();
    await kesfet36Ekle(s.db);
    gercek = Number(s.db.prepare(`INSERT INTO listings (owner_id, category_id, title, description, condition, daily_price_kurus, public_city, public_district, status, is_demo, published_at, created_at, updated_at)
      SELECT owner_id, category_id, 'Gerçek ilan', 'Kendi metnim', 'good', 9900, 'İstanbul', 'Kadıköy', 'published', 0, created_at, created_at, created_at FROM listings LIMIT 1`).run().lastInsertRowid);
    gercekOnce = JSON.stringify(s.db.prepare("SELECT * FROM listings WHERE id = ?").get(gercek));
    // Bandırma'ya geçmeden önce kurulmuş bir veri tabanını taklit eder
    s.db.prepare("UPDATE listings SET public_city = 'İstanbul', public_district = 'Kadıköy', public_neighborhood = 'Caferağa' WHERE id = 1").run();
    s.db.prepare("UPDATE profiles SET city = 'İstanbul', district = 'Kadıköy', neighborhood = 'Caferağa' WHERE user_id = 6").run();
    ilk = demoZenginlestir(s.db);
  });
  after(() => s.close());

  it("marka, uzun açıklama, ek fotoğraf ve dolu gün ekler; gerçek ilana ve kiralamalara dokunmaz", () => {
    for (const k of ["altKategori", "marka", "aciklama", "gorsel", "dolu", "favori", "semt", "profil"]) assert.ok(ilk[k] > 0, k);
    assert.equal(JSON.stringify(s.db.prepare("SELECT * FROM listings WHERE id = ?").get(gercek)), gercekOnce);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM availability_blocks WHERE listing_id = ?").get(gercek).n, 0);
    const eksik = s.db.prepare("SELECT l.id FROM demo_catalog_items d JOIN listings l ON l.id = d.listing_id WHERE l.brand IS NULL OR (SELECT count(*) FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL) < 3").all();
    assert.deepEqual(eksik, [], "her ilanda marka ve en az 3 fotoğraf");
    for (const { path: p } of s.db.prepare("SELECT DISTINCT path FROM listing_images WHERE path LIKE 'assets/%' AND deleted_at IS NULL").all()) assert.ok(existsSync(path.join(WEB_KOKU, p)), p);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.is_demo = 1 AND p.city = 'İstanbul'").get().n, 0);
  });

  it("dolu günler çakışmaz ve kiralamanın üstüne gelmez", () => {
    assert.equal(s.db.prepare(`SELECT count(*) AS n FROM availability_blocks a JOIN availability_blocks b ON a.listing_id = b.listing_id AND a.id < b.id AND a.start_date < b.end_date AND b.start_date < a.end_date`).get().n, 0);
    assert.equal(s.db.prepare(`SELECT count(*) AS n FROM availability_blocks a JOIN rentals r ON r.listing_id = a.listing_id AND r.status IN ('approved','confirmed','in_progress') AND a.start_date < r.end_date AND r.start_date < a.end_date`).get().n, 0);
    for (let i = 0; i < 6; i++) for (const [a, b] of doluAraliklar(i, "2026-12-23")) assert.ok(a < b && a >= "2026-12-23");
  });

  it("ikinci çalıştırma hiçbir şey değiştirmez", () => {
    assert.ok(Object.values(demoZenginlestir(s.db)).every((n) => n === 0));
  });

  it("her zengin verinin parçaları ve güvenli kullanım notu var", () => {
    assert.equal(Object.keys(KESFET_ZENGIN).length, 36);
    for (const z of Object.values(KESFET_ZENGIN)) assert.ok(z.icinde.length >= 2 && z.guvenli && z.marka && z.hakkinda.length >= 2);
    assert.ok(Object.keys(ESKI_ZENGIN).length >= 9);
  });

  it("favori sayısı kartta, ilan sayfasında ve anlık uçta aynıdır; eklenince artar, çıkarınca düşer", async () => {
    const mert = s.agent();
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const id = s.db.prepare("SELECT l.id FROM listings l WHERE l.status = 'published' AND l.owner_id <> (SELECT id FROM users WHERE email = 'mert@demo.bendevar.test') AND NOT EXISTS (SELECT 1 FROM favorites f JOIN users u ON u.id = f.user_id WHERE f.listing_id = l.id AND u.email = 'mert@demo.bendevar.test') ORDER BY l.id DESC LIMIT 1").get().id;
    const say = async () => {
      const a = s.agent();
      const anlik = (await a.get(`/api/favorites/counts?ids=${id}`)).json.counts[id];
      assert.equal((await a.get(`/api/listings?ids=${id}`)).json.items[0].favoriteCount, anlik);
      assert.equal((await a.get(`/api/listings/${id}`)).json.listing.favoriteCount, anlik);
      return anlik;
    };
    const n = await say();
    assert.ok([200, 201, 204].includes((await mert.put(`/api/me/favorites/${id}`)).status));
    await mert.put(`/api/me/favorites/${id}`);
    assert.equal(await say(), n + 1, "aynı kişi bir kez sayılır");
    await mert.del(`/api/me/favorites/${id}`);
    assert.equal(await say(), n);
    assert.equal((await s.agent().get("/api/favorites/counts?ids=abc")).status, 400);
  });

  it("kategori çubuğu verisi: kök kategoriler ve ilan ayrıntısında marka, neler dâhil", async () => {
    const id = s.db.prepare("SELECT listing_id AS id FROM demo_catalog_items ORDER BY display_order LIMIT 1").get().id;
    const l = (await s.agent().get(`/api/listings/${id}`)).json.listing;
    assert.ok(l.brand && l.contents.length >= 3 && l.about.length >= 2 && l.safety);
  });
});
