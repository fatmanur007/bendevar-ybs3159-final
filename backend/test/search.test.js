/* P05 · İlan araması: süzgeçler, yakınlık, müsaitlik, sıralama, sayfalama, gizlilik */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { BOLGELER, bolgeBul, kusUcusuKm } from "../lib/bolgeler.js";
import { bugunTR } from "../routes/listings.js";
import { startTestServer } from "./helpers.js";

const YAYINDA = DEMO_ILANLAR.filter((l) => l.durum === "published");
const KATEGORI = { 1: "ev-tamirat", 2: "kamp-outdoor", 3: "teknoloji" };

function gunEkle(gun, n) {
  const d = new Date(`${gun}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

describe("ilan araması", () => {
  let s;
  const ara = async (sorgu = "") => {
    const r = await fetch(`${s.base}/api/listings${sorgu ? "?" + sorgu : ""}`);
    return { status: r.status, json: await r.json(), text: "" };
  };
  /** Bütün sayfaları gezip kimlikleri toplar. */
  const hepsi = async (sorgu = "") => {
    const ilk = await ara(sorgu);
    assert.equal(ilk.status, 200, JSON.stringify(ilk.json));
    const ids = ilk.json.items.map((i) => i.id);
    for (let p = 2; p <= ilk.json.pageCount; p++) {
      const r = await ara(`${sorgu}${sorgu ? "&" : ""}page=${p}`);
      ids.push(...r.json.items.map((i) => i.id));
    }
    return { ids, ilk: ilk.json };
  };
  const kume = (dizi) => [...dizi].sort((a, b) => a - b);

  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());

  it("yalnız yayındaki ilanları 12'şerli sayfalarla döner (duraklatılmış ve taslak yok)", async () => {
    const { ids, ilk } = await hepsi();
    assert.equal(ilk.total, 25);
    assert.equal(ilk.pageSize, 12);
    assert.equal(ilk.pageCount, 3);
    assert.equal(ilk.items.length, 12);
    assert.deepEqual(kume(ids), kume(YAYINDA.map((l) => l.id)));
    assert.ok(!ids.includes(24), "duraklatılmış ilan görünmemeli");
    assert.ok(!ids.includes(25), "taslak ilan görünmemeli");
    const son = await ara("page=3");
    assert.equal(son.json.items.length, 1);
    const bos = await ara("page=4");
    assert.equal(bos.status, 200);
    assert.equal(bos.json.items.length, 0);
  });

  it("kategori, fiyat aralığı (uçlar dahil), kondisyon ve teslim süzgeçleri doğru", async () => {
    const vakalar = [
      ["category=teknoloji", (l) => KATEGORI[l.kategori] === "teknoloji"],
      ["category=ev-tamirat,kamp-outdoor", (l) => KATEGORI[l.kategori] !== "teknoloji"],
      ["minPrice=90&maxPrice=120", (l) => l.gunlukKurus >= 9000 && l.gunlukKurus <= 12000],
      ["maxPrice=50", (l) => l.gunlukKurus <= 5000],
      ["condition=like_new,new", (l) => ["like_new", "new"].includes(l.kondisyon)],
      ["delivery=owner", (l) => l.getirir === 1],
      ["category=kamp-outdoor&maxPrice=100&condition=good", (l) => l.kategori === 2 && l.gunlukKurus <= 10000 && l.kondisyon === "good"],
    ];
    for (const [sorgu, beklenen] of vakalar) {
      const { ids } = await hepsi(sorgu);
      assert.deepEqual(kume(ids), kume(YAYINDA.filter(beklenen).map((l) => l.id)), sorgu);
    }
  });

  it("semt + yarıçap: kuş uçuşu uzaklığa göre doğru ilanlar, doğru km", async () => {
    for (const slug of ["kadikoy-caferaga", "besiktas-levent", "bakirkoy"]) {
      const b = bolgeBul(slug);
      for (const km of [1, 5, 10, 25]) {
        const { ids, ilk } = await hepsi(`area=${slug}&radiusKm=${km}`);
        const beklenen = YAYINDA.filter((l) => kusUcusuKm(b.lat, b.lng, l.lat, l.lng) <= km).map((l) => l.id);
        assert.deepEqual(kume(ids), kume(beklenen), `${slug} ${km} km`);
        assert.equal(ilk.origin.type, "area");
        assert.match(ilk.distanceNote, /kuş uçuşu/);
        for (const i of ilk.items) {
          const l = DEMO_ILANLAR.find((x) => x.id === i.id);
          assert.equal(i.distanceKm, Math.round(kusUcusuKm(b.lat, b.lng, l.lat, l.lng) * 10) / 10);
        }
      }
    }
  });

  it("cihaz konumu 2 ondalığa yuvarlanır; konumsuz aramada uzaklık yok", async () => {
    const r = await ara("lat=40.987654&lng=29.031234&radiusKm=5&sort=distance");
    assert.equal(r.status, 200);
    assert.deepEqual({ type: r.json.origin.type, lat: r.json.origin.lat, lng: r.json.origin.lng }, { type: "device", lat: 40.99, lng: 29.03 });
    const uzakliklar = r.json.items.map((i) => i.distanceKm);
    assert.deepEqual(uzakliklar, [...uzakliklar].sort((a, b) => a - b), "mesafeye göre artan");
    const konumsuz = await ara();
    assert.equal(konumsuz.json.origin, null);
    assert.ok(konumsuz.json.items.every((i) => i.distanceKm === null));
  });

  it("tarih yoksa müsaitlik iddia edilmez; tarih varsa [başlangıç, bitiş) kapalı günlerle çakışan elenir", async () => {
    const yok = await ara();
    assert.ok(yok.json.items.every((i) => i.availability === "unknown"));

    const g0 = gunEkle(bugunTR(), 30);
    // İlan 2'yi [g0, g0+3) kapat
    s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, created_at) VALUES (2, ?, ?, 'owner_block', ?)")
      .run(g0, gunEkle(g0, 3), new Date().toISOString());
    const icinde = async (bas, bit) => (await hepsi(`start=${bas}&end=${bit}`)).ids.includes(2);

    assert.equal(await icinde(gunEkle(g0, -1), g0), true, "bitiş günü kapalı aralığın başına değebilir");
    assert.equal(await icinde(gunEkle(g0, 3), gunEkle(g0, 4)), true, "kapalı aralığın bitişinde başlayabilir");
    assert.equal(await icinde(gunEkle(g0, 2), gunEkle(g0, 3)), false, "son kapalı gün");
    assert.equal(await icinde(gunEkle(g0, -2), gunEkle(g0, 5)), false, "aralığı kapsayan");

    const r = await ara(`start=${gunEkle(g0, 10)}&end=${gunEkle(g0, 12)}`);
    assert.ok(r.json.items.every((i) => i.availability === "available"));
    assert.equal(r.json.dates.days, 2);
  });

  it("yalnız onaylı ya da süren kiralama müsaitliği kapatır; bekleyen talep kapatmaz", async () => {
    const g0 = gunEkle(bugunTR(), 60);
    const g2 = gunEkle(g0, 2);
    const ekle = s.db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status,
        daily_price_kurus, subtotal_kurus, commission_rate_bp, commission_kurus, owner_earning_kurus, total_kurus,
        response_due_at, approved_at, confirmed_at, created_at, updated_at)
      VALUES (?, 3, ?, ?, ?, 2, ?, 9000, 18000, 1200, 2160, 15840, 18000, ?, ?, ?, ?, ?)`);
    const t = new Date().toISOString();
    ekle.run(1, 6, g0, g2, "pending", "2999-01-01T00:00:00.000Z", null, null, t, t);
    assert.ok((await hepsi(`start=${g0}&end=${g2}`)).ids.includes(1), "bekleyen talep müsaitliği kapatmaz");
    ekle.run(1, 6, g0, g2, "confirmed", null, t, t, t, t);
    assert.ok(!(await hepsi(`start=${g0}&end=${g2}`)).ids.includes(1), "onaylı kiralama kapatır");
    assert.ok((await hepsi(`start=${g2}&end=${gunEkle(g2, 1)}`)).ids.includes(1), "kiralama bitince yeniden müsait");
  });

  it("kiralama süresi ilanın en az / en çok gün kuralına uymalı", async () => {
    const g0 = gunEkle(bugunTR(), 90);
    const birGun = (await hepsi(`start=${g0}&end=${gunEkle(g0, 1)}`)).ids;
    const ikiGun = (await hepsi(`start=${g0}&end=${gunEkle(g0, 2)}`)).ids;
    assert.ok(!birGun.includes(20) && ikiGun.includes(20), "ilan 20 en az 2 gün");
    const altiGun = (await hepsi(`start=${g0}&end=${gunEkle(g0, 6)}`)).ids;
    assert.ok(!altiGun.includes(19), "ilan 19 en çok 5 gün");
  });

  it("Türkçe karakterden bağımsız ve kök duyarlı metin araması", async () => {
    const cadirlar = YAYINDA.filter((l) => l.tip === "g04").map((l) => l.id);
    for (const q of ["çadırı", "CADIR", "kamp çadır"]) {
      const { ids } = await hepsi(`q=${encodeURIComponent(q)}`);
      assert.deepEqual(kume(ids), kume(cadirlar), q);
    }
    assert.equal((await ara("q=uzayaraci")).json.total, 0);
    assert.ok((await hepsi("q=bandirma")).ids.length > 0, "semt adıyla da bulunur");
  });

  it("sıralama: fiyat artan/azalan ve uygunlukta başlık eşleşmesi önce", async () => {
    const artan = (await hepsi("sort=price_asc")).ilk.items.map((i) => i.dailyPriceKurus);
    assert.deepEqual(artan, [...artan].sort((a, b) => a - b));
    const azalan = (await hepsi("sort=price_desc")).ilk.items.map((i) => i.dailyPriceKurus);
    assert.deepEqual(azalan, [...azalan].sort((a, b) => b - a));
    const uygun = await ara("q=kamp");
    assert.match(uygun.json.items[0].title, /kamp/i);
  });

  it("ids ile belirli ilanlar (favoriler görünümü); yayında olmayan dönmez", async () => {
    const { ids } = await hepsi("ids=3,24,25,5");
    assert.deepEqual(kume(ids), [3, 5]);
  });

  it("hatalı ölçütler alan alan 400 döner", async () => {
    const vakalar = [
      ["area=yok-boyle-semt", "area"],
      ["radiusKm=5", "radiusKm"],
      ["area=maltepe&radiusKm=3", "radiusKm"],
      ["sort=distance", "sort"],
      ["sort=rastgele", "sort"],
      ["start=2020-01-01&end=2020-01-02", "start"],
      [`start=${gunEkle(bugunTR(), 3)}&end=${gunEkle(bugunTR(), 3)}`, "end"],
      [`start=${gunEkle(bugunTR(), 3)}`, "end"],
      ["start=2027-02-30&end=2027-03-02", "start"],
      ["minPrice=200&maxPrice=100", "maxPrice"],
      ["minPrice=-5", "minPrice"],
      ["lat=95&lng=29", "lat"],
      ["category=silah", "category"],
      ["page=0", "page"],
      ["ids=1,abc", "ids"],
    ];
    for (const [sorgu, alan] of vakalar) {
      const r = await ara(sorgu);
      assert.equal(r.status, 400, sorgu);
      assert.equal(r.json.error.code, "VALIDATION", sorgu);
      assert.ok(r.json.error.fields[alan], `${sorgu} → ${JSON.stringify(r.json.error.fields)}`);
    }
  });

  it("gizlilik: yanıtta özel adres, sahip kimliği ya da hassas koordinat yok", async () => {
    const adresler = s.db.prepare("SELECT line1, neighborhood FROM private_addresses").all();
    assert.ok(adresler.length >= 2);
    const sorgular = ["", "area=kadikoy-caferaga&radiusKm=25&sort=distance", "page=2", "page=3", "ids=4,7,11,14,20,23,27"];
    for (const q of sorgular) {
      const r = await fetch(`${s.base}/api/listings${q ? "?" + q : ""}`);
      const metin = await r.text();
      for (const a of adresler) assert.ok(!metin.includes(a.line1), `özel adres sızdı: ${q}`);
      for (const yasak of ["pickup_address", "owner_id", "ownerId", "email", "@demo.bendevar.test", "line1"]) {
        assert.ok(!metin.includes(yasak), `${yasak} yanıtta: ${q}`);
      }
      for (const i of JSON.parse(metin).items) {
        for (const x of [i.approx.lat, i.approx.lng]) assert.equal(Math.round(x * 1e4) / 1e4, x, "en çok 4 ondalık (mahalle merkezi)");
        assert.equal(i.isDemo, true);
      }
    }
  });

  it("yazım hatası düzeltilir ve söylenir; doğru yazımda düzeltme yoktur; anlamsız sorgu boş döner", async () => {
    const al = async (q) => (await fetch(`${s.base}/api/listings?q=${encodeURIComponent(q)}`)).json();
    const dogru = await al("matkap");
    assert.ok(dogru.total > 0);
    assert.ok(!dogru.correction);
    const yanlis = await al("matkpa");
    assert.equal(yanlis.total, dogru.total);
    assert.match(yanlis.correction, /matkap/i);
    assert.equal((await al("zzqqxxyy")).total, 0);
  });

  it("öneri ucu: yalnız yayındaki ilanlar, sınırlı sayıda; kısa ve tuhaf girdi hata vermez, özel veri yok", async () => {
    const al = async (q) => { const r = await fetch(`${s.base}/api/search/suggest?q=${encodeURIComponent(q)}`); return { durum: r.status, metin: await r.text() }; };
    const r = await al("mat");
    assert.equal(r.durum, 200);
    const v = JSON.parse(r.metin);
    assert.ok(v.items.length > 0 && v.items.length <= 10);
    for (const i of v.items) assert.equal(s.db.prepare("SELECT status FROM listings WHERE id = ?").get(i.id).status, "published");
    for (const yasak of ["owner_id", "line1", "@demo.bendevar.test"]) assert.ok(!r.metin.includes(yasak));
    for (const q of ["", "a", "%_'\"", "<script>"]) assert.ok((await al(q)).durum < 500);
  });

  it("semt listesi: benzersiz kimlikler, 4 ondalık mahalle merkezi, yaklaşıklık notu", async () => {
    const r = await fetch(`${s.base}/api/areas`).then((x) => x.json());
    assert.equal(r.areas.length, BOLGELER.length);
    assert.equal(new Set(r.areas.map((a) => a.slug)).size, r.areas.length);
    for (const a of r.areas) assert.equal(Math.round(a.lat * 1e4) / 1e4, a.lat);
    assert.match(r.note, /yaklaşık/);
    for (const l of DEMO_ILANLAR) assert.ok(r.areas.some((a) => a.district === l.ilce), `${l.id} bölgesi listede`);
  });

  it("harita: Leaflet yalnız izinli dosyalarla sunulur, CSP yalnız OSM karo sunucusuna izin verir", async () => {
    for (const [yol, durum] of [
      ["/vendor/leaflet/leaflet.js", 200],
      ["/vendor/leaflet/leaflet.css", 200],
      ["/vendor/leaflet/images/marker-icon.png", 200],
      ["/vendor/leaflet/leaflet-src.js", 404],
      ["/vendor/leaflet/leaflet.js.map", 404],
      ["/vendor/leaflet/../package.json", 404],
      ["/node_modules/leaflet/package.json", 404],
    ]) {
      assert.equal((await fetch(s.base + yol)).status, durum, yol);
    }
    const csp = (await fetch(`${s.base}/urunler.html`)).headers.get("content-security-policy");
    assert.match(csp, /img-src 'self' data: https:\/\/tile\.openstreetmap\.org;/);
    assert.match(csp, /connect-src 'self';/, "harita dışında bir yere veri gönderilmez");
  });
});
