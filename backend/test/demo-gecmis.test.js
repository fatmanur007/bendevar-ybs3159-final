/* Örnek üyelerin kiralama geçmişi: yalnız örnek üyeler arasında, tarihleri tutarlı, ikinci kez eklenmez; profil, kart ve sadakat puanı aynı kayıtlardan dolar. */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { demoGecmisEkle } from "../../database/demo-gecmis.js";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { demoTarihleriYay } from "../../database/demo-tarih.js";
import { demoYorumlariYukle } from "../../database/demo-yorumlar.js";
import { demoZenginlestir } from "../../database/demo-zengin.js";
import { bugunTR } from "../lib/tarih.js";
import { startTestServer } from "./helpers.js";

describe("örnek üyelerin kiralama geçmişi", () => {
  let s, r, gercek, onceki;
  const tek = (sql, ...p) => s.db.prepare(sql).get(...p);
  const hepsi = (sql, ...p) => s.db.prepare(sql).all(...p);
  const YENI = "request_key LIKE 'demo-gecmis-%'";
  const eskiler = () => JSON.stringify([hepsi(`SELECT * FROM rentals WHERE request_key IS NULL OR NOT ${YENI} ORDER BY id`), hepsi("SELECT * FROM listings ORDER BY id"), hepsi("SELECT * FROM users ORDER BY id")]);
  before(async () => {
    s = await startTestServer();
    await kesfet36Ekle(s.db);
    demoZenginlestir(s.db);
    demoYorumlariYukle(s.db, { komisyonBp: 1000 });
    demoTarihleriYay(s.db);
    gercek = tek("SELECT l.owner_id AS id FROM listings l JOIN demo_catalog_items d ON d.listing_id = l.id ORDER BY l.id LIMIT 1").id; // gerçek üyeyi temsil eder
    s.db.prepare("UPDATE users SET is_demo = 0 WHERE id = ?").run(gercek);
    onceki = eskiler();
    r = demoGecmisEkle(s.db);
  });
  after(() => s.close());

  it("yalnız örnek üyelere yazar, eski kayıtlara dokunmaz, ikinci çalıştırma eklemez", () => {
    assert.ok(r.kiralama > 80 && r.degerlendirme > 120, JSON.stringify(r));
    assert.equal(eskiler(), onceki);
    assert.equal(tek(`SELECT count(*) AS n FROM rentals WHERE ${YENI} AND ? IN (owner_id, renter_id)`, gercek).n, 0);
    assert.equal(tek("SELECT count(*) AS n FROM reviews v JOIN users u ON u.id IN (v.author_id, v.subject_user_id) WHERE v.is_demo = 1 AND u.is_demo = 0").n, 0);
    assert.equal(tek(`SELECT count(*) AS n FROM reviews v JOIN rentals k ON k.id = v.rental_id WHERE ${YENI} AND v.is_demo = 0`).n, 0);
    assert.equal(tek(`SELECT count(*) AS n FROM rentals k JOIN user_roles o ON o.user_id IN (k.owner_id, k.renter_id) WHERE ${YENI}`).n, 0, "ekip hesapları karışmaz");
    assert.deepEqual(demoGecmisEkle(s.db), { kiralama: 0, degerlendirme: 0, mesaj: 0 });
  });

  it("tarihler tutarlı: üyelik ve yayından sonra, bugünden önce, aynı ilanda çakışma yok", () => {
    const k = `FROM rentals k JOIN listings l ON l.id = k.listing_id JOIN users a ON a.id = k.renter_id JOIN users b ON b.id = k.owner_id WHERE k.${YENI}`;
    assert.equal(tek(`SELECT count(*) AS n ${k} AND (k.created_at < l.published_at OR k.created_at < a.created_at OR k.created_at < b.created_at)`).n, 0);
    assert.equal(tek(`SELECT count(*) AS n ${k} AND k.end_date >= ?`, bugunTR()).n, 0);
    assert.equal(tek(`SELECT count(*) AS n FROM rentals k JOIN rentals d ON d.listing_id = k.listing_id AND d.id <> k.id AND d.start_date < k.end_date AND k.start_date < d.end_date WHERE k.${YENI}`).n, 0);
    assert.equal(tek("SELECT count(*) AS n FROM reviews v JOIN rentals k ON k.id = v.rental_id WHERE v.created_at < k.return_actual_at").n, 0);
    assert.equal(tek(`SELECT count(*) AS n FROM (SELECT v.subject_user_id, v.body FROM reviews v JOIN rentals k ON k.id = v.rental_id WHERE k.${YENI} GROUP BY 1, 2 HAVING count(*) > 1)`).n, 0, "aynı kişiye aynı cümle yazılmaz");
  });

  it("profil, ilan kartı ve sadakat puanı dolu; puan kayıt sayısından çıkar ve kişiden kişiye değişir", async () => {
    const puanlar = new Set();
    for (const l of hepsi("SELECT l.id, l.owner_id FROM listings l JOIN demo_catalog_items d ON d.listing_id = l.id JOIN users u ON u.id = l.owner_id WHERE u.is_demo = 1")) {
      const p = (await s.agent().get(`/api/listings/${l.id}/owner`)).json, i = (await s.agent().get(`/api/listings/${l.id}`)).json;
      assert.ok(p.owner.rating.count >= 2 && p.owner.rating.average >= 3, `ilan ${l.id}`);
      assert.ok(i.reviews.items.length >= 2, `ilan ${l.id}`);
      const n = tek(`SELECT (SELECT count(*) FROM rentals WHERE status = 'completed' AND ?1 IN (owner_id, renter_id)) * 10 + (SELECT count(*) FROM reviews WHERE author_id = ?1) * 5 AS p`, l.owner_id).p;
      assert.equal(p.owner.loyalty.points, n);
      puanlar.add(n);
    }
    assert.ok(puanlar.size >= 8, [...puanlar].join());
  });
});
