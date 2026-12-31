/* 2026-12-26 · İlanlardaki sahip ve yorumcu bilgisi: sadakat puanı tek kaynaktan, yorumcu profili, demo tarihleri */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { demoAvatarlariEkle } from "../../database/demo-avatar.js";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { demoTarihleriYay, TOHUM_ANI } from "../../database/demo-tarih.js";
import { demoYorumlariYukle } from "../../database/demo-yorumlar.js";
import { demoZenginlestir } from "../../database/demo-zengin.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

describe("sahip ve yorumcu bilgisi", () => {
  let s, gercek;
  const tek = (sql, ...p) => s.db.prepare(sql).get(...p);
  before(async () => {
    s = await startTestServer();
    await kesfet36Ekle(s.db);
    demoZenginlestir(s.db);
    demoYorumlariYukle(s.db, { komisyonBp: 1000 });
    // Gerçek üye ve ilanı temsil eder: tarihi tohum anıyla aynı olsa bile değişmemeli
    gercek = tek("SELECT owner_id AS uye, id AS ilan FROM listings WHERE status = 'published' ORDER BY id LIMIT 1");
    s.db.prepare("UPDATE users SET is_demo = 0 WHERE id = ?").run(gercek.uye);
    s.db.prepare("UPDATE listings SET is_demo = 0 WHERE owner_id = ?").run(gercek.uye);
  });
  after(() => s.close());

  it("demo tarihleri aylara yayılır, sıra bozulmaz, gerçek kayda dokunulmaz, ikinci çalıştırma değiştirmez", () => {
    const kira = s.db.prepare("SELECT id, created_at FROM rentals ORDER BY id").all(), yorum = s.db.prepare("SELECT id, body, rating, created_at FROM reviews ORDER BY id").all();
    const r = demoTarihleriYay(s.db);
    assert.ok(r.uye > 5 && r.ilan > 20);
    assert.deepEqual(demoTarihleriYay(s.db), { uye: 0, ilan: 0 });
    assert.equal(tek("SELECT created_at AS t FROM users WHERE id = ?", gercek.uye).t, TOHUM_ANI);
    assert.equal(tek("SELECT count(*) AS n FROM listings WHERE owner_id = ? AND created_at <> ?", gercek.uye, TOHUM_ANI).n, 0);
    assert.ok(tek("SELECT count(DISTINCT substr(created_at, 1, 7)) AS n FROM users WHERE is_demo = 1").n >= 4);
    assert.ok(tek("SELECT count(DISTINCT substr(created_at, 1, 7)) AS n FROM listings WHERE is_demo = 1").n >= 6);
    assert.equal(tek("SELECT count(*) AS n FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.is_demo = 1 AND l.created_at < u.created_at").n, 0);
    assert.equal(tek("SELECT count(*) AS n FROM rentals r JOIN listings l ON l.id = r.listing_id WHERE l.is_demo = 1 AND r.created_at < l.created_at").n, 0);
    assert.equal(tek("SELECT count(*) AS n FROM listings WHERE is_demo = 1 AND created_at > ?", TOHUM_ANI).n, 0);
    assert.deepEqual(s.db.prepare("SELECT id, created_at FROM rentals ORDER BY id").all(), kira);
    assert.deepEqual(s.db.prepare("SELECT id, body, rating, created_at FROM reviews ORDER BY id").all(), yorum);
  });

  it("sadakat puanı kartta, ilan sayfasında, profilde ve hesapta aynıdır; puan değişince hepsi değişir", async () => {
    const mert = tek("SELECT id FROM users WHERE email = 'mert@demo.bendevar.test'").id;
    const a = s.agent();
    assert.equal((await a.login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    const bak = async () => {
      const kartlar = (await s.agent().get("/api/listings?pageSize=50")).json.items;
      const idler = s.db.prepare("SELECT id FROM listings WHERE owner_id = ? AND status = 'published'").all(mert).map((x) => x.id);
      const kart = kartlar.filter((k) => idler.includes(k.id));
      const puanlar = new Set(kart.map((k) => k.ownerLoyalty.points));
      for (const id of idler) {
        puanlar.add((await s.agent().get(`/api/listings/${id}`)).json.owner.loyalty.points);
        puanlar.add((await s.agent().get(`/api/listings/${id}/owner`)).json.owner.loyalty.points);
      }
      const ozet = (await a.get("/api/me/summary")).json;
      puanlar.add(ozet.loyalty.points);
      assert.equal(puanlar.size, 1, [...puanlar].join(", "));
      return [...puanlar][0];
    };
    const once = await bak();
    const k = tek("SELECT id FROM rentals WHERE owner_id = ? AND status = 'closed' LIMIT 1", mert);
    if (k) {
      s.db.prepare("DELETE FROM reviews WHERE rental_id = ?").run(k.id);
      assert.notEqual(await bak(), once);
    }
  });

  it("yorumcu profili doğru hesaba gider; kimlik, e-posta ve telefon çıkmaz", async () => {
    await demoAvatarlariEkle(s.db, s.config.uploadDir);
    const y = tek(`SELECT r.id, r.author_id, l.id AS ilan, p.display_name AS ad FROM reviews r JOIN rentals k ON k.id = r.rental_id JOIN listings l ON l.id = k.listing_id
      JOIN profiles p ON p.user_id = r.author_id JOIN users u ON u.id = r.author_id
      WHERE l.status = 'published' AND r.direction = 'renter_to_owner' AND r.hidden_at IS NULL AND u.is_demo = 1 AND p.avatar_path IS NOT NULL ORDER BY r.id LIMIT 1`);
    const ilan = (await s.agent().get(`/api/listings/${y.ilan}`)).json;
    const satir = ilan.reviews.items.find((x) => x.profile?.url === `profil.html?yorum=${y.id}`);
    assert.ok(satir, "yorumda profil bağlantısı var");
    assert.ok(satir.profile.avatar);
    const r = await s.agent().get(`/api/reviews/${y.id}/author`);
    assert.equal(r.status, 200);
    assert.equal(r.json.owner.firstName, y.ad.split(" ")[0]);
    const eposta = tek("SELECT email FROM users WHERE id = ?", y.author_id).email;
    assert.ok(!r.text.includes(eposta) && !/"(email|phone|userId|user_id)"/.test(r.text));

    s.db.prepare("UPDATE reviews SET hidden_at = ?, hidden_reason = 'deneme' WHERE id = ?").run(new Date().toISOString(), y.id);
    assert.equal((await s.agent().get(`/api/reviews/${y.id}/author`)).status, 404, "gizlenen yorum");
    s.db.prepare("UPDATE reviews SET hidden_at = NULL, hidden_reason = NULL WHERE id = ?").run(y.id);
    s.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(y.author_id);
    assert.equal((await s.agent().get(`/api/reviews/${y.id}/author`)).status, 404, "kapalı hesap");
    s.db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(y.author_id);
    assert.equal((await s.agent().get("/api/reviews/999999/author")).status, 404);
  });

  it("bir ilanın fotoğrafı panelde, Keşfet'te, ilan sayfasında, galeride ve bugün müsait listesinde aynıdır; kapak değişince hepsi değişir", async () => {
    const id = s.db.prepare("SELECT l.id FROM listings l JOIN demo_catalog_items d ON d.listing_id = l.id WHERE l.status = 'published' ORDER BY d.display_order, l.id").get().id;
    const sahip = tek("SELECT owner_id AS id FROM listings WHERE id = ?", id).id;
    const mert = tek("SELECT id FROM users WHERE email = 'mert@demo.bendevar.test'").id;
    s.db.prepare("UPDATE listings SET owner_id = ? WHERE id = ?").run(mert, id);
    const a = s.agent();
    assert.equal((await a.login("mert@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    const oku = async (yol, k = s.agent()) => (await k.get(yol)).json;
    const bak = async () => {
      const yollar = s.db.prepare("SELECT path FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id").all(id).map((x) => x.path);
      const panel = (await oku("/api/owner/listings", a)).listings.find((x) => x.id === id);
      assert.equal(panel.cover.src, yollar[0]);
      assert.equal(panel.inExplore, true);
      assert.deepEqual((await oku(`/api/owner/listings/${id}`, a)).listing.images.map((g) => g.src), yollar);
      const baslik = tek("SELECT title FROM listings WHERE id = ?", id).title;
      const kart = (await oku("/api/listings?q=" + encodeURIComponent(baslik))).items.find((x) => x.id === id);
      assert.equal(kart.image.src, yollar[0]);
      assert.deepEqual(kart.images, yollar.slice(0, 4));
      assert.deepEqual((await oku(`/api/listings/${id}`)).listing.images.map((g) => g.src), yollar);
      const galeri = [];
      for (const k of (await oku("/api/konseptler")).concepts) galeri.push(...(await oku("/api/konseptler/" + k.slug)).needs.flatMap((n) => n.items));
      const hepsi = [...galeri, ...(await oku("/api/vitrin/bugun")).items].filter((x) => x.id === id);
      for (const x of hepsi) assert.equal(x.image.src, yollar[0]);
      return yollar;
    };
    const once = await bak();
    s.db.prepare("UPDATE listing_images SET sort_order = sort_order + 1 WHERE listing_id = ? AND path <> ?").run(id, once[1]);
    s.db.prepare("UPDATE listing_images SET sort_order = 0 WHERE listing_id = ? AND path = ?").run(id, once[1]);
    assert.equal((await bak())[0], once[1]);
    s.db.prepare("UPDATE listings SET owner_id = ? WHERE id = ?").run(sahip, id);
  });

  it("sayfalar kapalı günü ve ek fotoğrafı kararlaştırılan sözlerle anlatır", () => {
    const oku = (y) => readFileSync(new URL("../../website/" + y, import.meta.url), "utf8");
    for (const y of ["js/panel.js", "kirala.html"]) {
      assert.ok(oku(y).includes("Bu tarihler arasında kiralamaya müsait değil.") && oku(y).includes("Belirlediğiniz tarih aralığında ürününüz kiralama taleplerine kapalı olacaktır."), y);
    }
    assert.ok(oku("js/bv-api.js").includes('owner_block: "Bu tarihler arasında kiralamaya müsait değil."'));
    assert.ok(!/Ben kullanacağım/.test(oku("js/panel.js") + oku("js/bv-api.js") + oku("kirala.html")));
    assert.ok(oku("kirala.html").includes("Ek Fotoğraflar (İsteğe Bağlı)"));
  });
});
