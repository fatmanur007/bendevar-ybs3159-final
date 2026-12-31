/* G01 + G03 + G04 (2026-12-27): konum önceliği, favori sırası, yazım farkı, galeri eşleşmesi. */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { bolgeEslestir } from "../lib/bolgeler.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

describe("Keşfet sırası ve galeri", () => {
  let s, a, uyeler;
  const ara = async (sorgu) => {
    const ilk = (await a.get(`/api/listings?${sorgu}`)).json, hepsi = [...ilk.items];
    for (let p = 2; p <= ilk.pageCount; p++) hepsi.push(...(await a.get(`/api/listings?${sorgu}&page=${p}`)).json.items);
    return { ...ilk, items: hepsi };
  };
  before(async () => {
    s = await startTestServer();
    a = s.agent();
    uyeler = await Promise.all(["ayse", "mert"].map(async (e) => { const x = s.agent(); assert.equal((await x.login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return x; }));
  });
  after(() => s.close());

  it("mahalle adı yazım farkına takılmaz; belirsiz ya da başka yer eşleşmez", () => {
    for (const m of ["Haydar Çavuş", "haydar cavus", "HAYDAR ÇAVUŞ", "Haydarçavuş", "Haydar Çavuş Mah.", "haydar çavuş mahallesi, Bandırma", "Haydar Cavuş", "haydar cavs", "Hayder Çavuş"]) assert.equal(bolgeEslestir(m)?.mahalle, "Haydar Çavuş", m);
    assert.equal(bolgeEslestir("paşabayir")?.mahalle, "Paşabayır");
    assert.equal(bolgeEslestir("Bandırma")?.slug, "bandirma");
    const adres = { "Levent Mah. Atatürk Cad. No: 5": "Levent", "Bandırma Paşabayır Mahallesi 1024. Sokak No 3 Daire 2": "Paşabayır", "Atatürk Caddesi, 17 Eylül Mah., Bandırma / Balıkesir": "17 Eylül",
      "100. Yıl Mah. Dere Sokak No:4": "100. Yıl", "Dere Mahallesi Levent Sokak 7": "Dere", "haydarcavus mh inönü cd 12": "Haydar Çavuş", "İhsaniye mahallesi okul yanı": "İhsaniye", "Pasabayr Mah. 12. Sok": "Paşabayır" };
    for (const [m, ad] of Object.entries(adres)) assert.equal(bolgeEslestir(m)?.mahalle, ad, m);
    assert.equal(bolgeEslestir("Atatürk Cad. No 5 Bandırma")?.slug, "bandirma");
    for (const m of ["Levent, Beşiktaş, İstanbul", "Levent Sokak No 5", "Dere Mah. Erdek", "Atatürk Cad. No 5"]) assert.equal(bolgeEslestir(m), null, m);
    for (const m of ["İzmir", "Kadıköy", "Çanakkale", "x", ""]) assert.equal(bolgeEslestir(m), null, m);
  });

  it("konum yokken favori sayısı; aynı kişi bir kez sayılır, çıkarınca geri düşer, eşitlikte yeni ilan önce", async () => {
    s.db.prepare("DELETE FROM favorites").run();
    const ilk = await ara("");
    const yayin = new Map(s.db.prepare("SELECT id, published_at FROM listings").all().map((l) => [l.id, l.published_at]));
    for (let i = 1; i < ilk.items.length; i++) assert.ok(yayin.get(ilk.items[i - 1].id) >= yayin.get(ilk.items[i].id), "favori eşitken yeni önce");
    const son = ilk.items.at(-1).id, sondan = ilk.items.at(-2).id;
    for (const u of uyeler) assert.ok((await u.put(`/api/me/favorites/${son}`)).status < 300);
    await uyeler[0].put(`/api/me/favorites/${son}`);
    await uyeler[1].put(`/api/me/favorites/${sondan}`);
    const v = await ara("");
    assert.deepEqual(v.items.slice(0, 2).map((x) => [x.id, x.favoriteCount]), [[son, 2], [sondan, 1]]);
    for (const u of uyeler) await u.del(`/api/me/favorites/${son}`);
    assert.equal((await ara("")).items[0].id, sondan);
    const fiyat = (await ara("sort=price_asc")).items.map((x) => x.dailyPriceKurus);
    assert.deepEqual(fiyat, [...fiyat].sort((x, y) => x - y), "elle seçilen sıra korunur");
  });

  it("seçilen mahalle önce, sonra uzaklık; süzgeç ve elle sırayla birlikte çalışır", async () => {
    const tum = (await ara("")).items, m = tum.at(-1).area.neighborhood;
    const slug = bolgeEslestir(m).slug;
    const v = await ara("area=" + slug);
    const n = tum.filter((x) => x.area.neighborhood === m).length;
    assert.deepEqual(v.neighborhood, { name: m, count: n });
    assert.ok(v.items.slice(0, n).every((x) => x.area.neighborhood === m) && v.items.slice(n).every((x) => x.area.neighborhood !== m));
    assert.equal(v.total, tum.length, "uzaktaki ilanlar da listede kalır");
    const km = v.items.slice(n).map((x) => x.distanceKm ?? Infinity);
    assert.deepEqual(km, [...km].sort((x, y) => x - y));
    const f = (await ara(`area=${slug}&sort=price_desc`)).items.map((x) => x.dailyPriceKurus);
    assert.deepEqual(f, [...f].sort((x, y) => y - x));
    const enCok = Math.max(...tum.map((x) => x.dailyPriceKurus)) / 200 | 0;
    const dar = await ara(`area=${slug}&maxPrice=${enCok}`);
    assert.ok(dar.items.length && dar.items.length < tum.length && dar.items.every((x) => x.dailyPriceKurus <= enCok * 100));
  });

  it("mahallede ilan yoksa yakındakiler gelir ve yanıt bunu söyler", async () => {
    const tum = (await ara("")).items, dolu = new Set(tum.map((x) => x.area.neighborhood));
    const { areas } = (await a.get("/api/areas")).json;
    let bos = areas.find((x) => x.neighborhood && !dolu.has(x.neighborhood));
    if (!bos) { bos = areas.find((x) => x.neighborhood); s.db.prepare("UPDATE listings SET status = 'paused' WHERE public_neighborhood = ?").run(bos.neighborhood); }
    const v = await ara("area=" + bos.slug);
    assert.deepEqual([v.neighborhood, v.total > 0], [{ name: bos.neighborhood, count: 0 }, true]);
    assert.ok(v.items[0].distanceKm <= v.items.at(-1).distanceKm);
    s.db.prepare("UPDATE listings SET status = 'published' WHERE public_neighborhood = ? AND status = 'paused'").run(bos.neighborhood);
  });

  it("galeri: Keşfet'te gizlenen alet çantası ve merdiven yayındaki ilanına bağlanır", async () => {
    const gizle = s.db.prepare("INSERT OR IGNORE INTO listing_explore_hidden (listing_id, reason, created_at) SELECT id, 'deneme', '2026-12-27T00:00:00.000Z' FROM listings WHERE title LIKE '%alet çanta%' OR title LIKE '%merdiven%'");
    assert.ok(gizle.run().changes > 1);
    assert.ok(!(await ara("")).items.some((x) => /merdiven/i.test(x.title)));
    const { items } = (await a.get("/api/galeri/esyalar")).json;
    for (const [ad, desen] of [["alet-cantasi", /alet çanta/i], ["merdiven", /merdiven/i]]) {
      assert.match(items[ad].title, desen);
      const d = await a.get(`/api/listings/${items[ad].id}`);
      assert.deepEqual([d.status, d.json.listing.title], [200, items[ad].title]);
      const g = await fetch(`${s.base}/${items[ad].image.src}`); await g.arrayBuffer();
      assert.equal(g.status, 200);
    }
    assert.ok(!(await a.get("/api/konseptler")).text.includes("merdiven"), "öteki bölümler gizli ilanı kullanmaz");
  });
});
