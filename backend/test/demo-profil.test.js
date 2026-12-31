/* Örnek üyelerin profil fotoğrafı: sabit eşleşme, kategori kuralı, her ekranda aynı dosya, CRM yetkisi, gerçek üyeye dokunmama.
   Geçici veri tabanı ve geçici yükleme klasörü kullanılır. */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { DEMO_PROFIL, demoAvatarlariEkle, demoFotografi } from "../../database/demo-avatar.js";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { demoYorumlariYukle } from "../../database/demo-yorumlar.js";
import { demoZenginlestir } from "../../database/demo-zengin.js";
import { DEMO_PAROLA, startTestServer, yeniKullanici } from "./helpers.js";

const kisiler = Object.entries(DEMO_PROFIL);
const ozet = (b) => createHash("sha256").update(b).digest("hex");

describe("örnek üyelerin profil fotoğrafı", () => {
  let s, ops, yonetici, pazarlama, mert, yeni;
  const tek = (sql, ...p) => s.db.prepare(sql).get(...p);
  const al = async (a, yol) => {
    const r = await fetch(s.base + yol, { headers: a ? { cookie: `bv_oturum=${a.cookie}` } : {} });
    return { status: r.status, tur: r.headers.get("content-type"), ozet: ozet(Buffer.from(await r.arrayBuffer())) };
  };
  const yukle = async (a, renk) => {
    const fd = new FormData();
    fd.append("dosya", new Blob([await sharp({ create: { width: 500, height: 500, channels: 3, background: renk } }).png().toBuffer()], { type: "image/png" }), "ben.png");
    const r = await fetch(`${s.base}/api/me/avatar`, { method: "POST", headers: { cookie: `bv_oturum=${a.cookie}`, "x-csrf-token": a.csrf }, body: fd });
    assert.equal(r.status, 200);
    return (await r.json()).profile.avatar;
  };
  const crmKisi = (id) => tek("SELECT id FROM crm_customers WHERE user_id = ?", id).id;

  before(async () => {
    s = await startTestServer();
    await kesfet36Ekle(s.db);
    demoZenginlestir(s.db);
    demoYorumlariYukle(s.db, { komisyonBp: 1000 });
    yeni = await yeniKullanici(s, "yeni.uye@ornek.test", undefined, "Zeynep Yeni"); // adı kadın adı olsa da fotoğraf almaz
    await demoAvatarlariEkle(s.db, s.config.uploadDir);
    [ops, pazarlama, mert, yonetici] = [s.agent(), s.agent(), s.agent(), s.agent()];
    await yonetici.login("yonetici@demo.bendevar.test", DEMO_PAROLA);
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    await pazarlama.login("pazarlama@demo.bendevar.test", DEMO_PAROLA);
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
  });
  after(() => s.close());

  it("eşleşme: fotoğraf kişinin kategorisinden, her fotoğraf tek kişide, belirsiz kişide yok; dosyalar WebP", async () => {
    const dizin = path.join(import.meta.dirname, "..", "..", "database", "demo-profil");
    const dosyalar = ["kadin", "erkek"].flatMap((k) => readdirSync(path.join(dizin, k)).map((d) => `${k}/${d}`)).sort();
    assert.equal(dosyalar.length, 25);
    assert.deepEqual(kisiler.map(([, k]) => k.foto).filter(Boolean).sort(), dosyalar);
    for (const [e, k] of kisiler) {
      assert.ok(["kadin", "erkek", "belirsiz"].includes(k.kategori), e);
      if (k.foto) assert.equal(k.foto.split("/")[0], k.kategori, e);
      assert.equal(tek("SELECT p.display_name AS ad FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.email = ? AND u.is_demo = 1", e).ad.split(" ")[0], k.ad, e);
    }
    for (const d of dosyalar) {
      const m = await sharp(demoFotografi(d)).metadata();
      assert.deepEqual([m.format, m.width, m.height, m.exif], ["webp", 480, 480, undefined]);
    }
  });

  it("veri tabanına yazılır: yalnız eşleşen 25 örnek üye; ekip, belirsiz ve yeni üye fotoğrafsız; ikinci çalıştırma değiştirmez", async () => {
    const oku = () => s.db.prepare("SELECT u.email, p.avatar_path AS yol FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.avatar_path IS NOT NULL ORDER BY u.email").all();
    const once = oku();
    assert.deepEqual(once.map((x) => x.email), kisiler.filter(([, k]) => k.foto).map(([e]) => e).sort());
    assert.equal(new Set(once.map((x) => x.yol)).size, 25);
    assert.deepEqual(await demoAvatarlariEkle(s.db, s.config.uploadDir), []);
    assert.deepEqual(oku(), once);
    assert.equal((await yeni.get("/api/me")).json.profile.avatar, null);
  });

  it("aynı kişi hesapta, ilanda, profilde, yorumda, mesajda ve CRM'de aynı fotoğrafla görünür", async () => {
    const id = tek("SELECT id FROM users WHERE email = 'mert@demo.bendevar.test'").id;
    const kucuk = await al(mert, "/api/me/avatar?boyut=kucuk");
    assert.deepEqual([kucuk.status, kucuk.tur], [200, "image/webp"]);
    const boylar = async (a) => [(await al(a, "/api/me/avatar")).ozet, (await al(a, "/api/me/avatar?boyut=kucuk")).ozet]; // profil sayfası aynı fotoğrafın büyük boyunu verir

    const ilan = tek("SELECT id FROM listings WHERE owner_id = ? AND status = 'published' LIMIT 1", id).id;
    assert.equal((await al(null, (await s.agent().get(`/api/listings/${ilan}`)).json.owner.avatar)).ozet, kucuk.ozet, "ilan");
    assert.ok((await boylar(mert)).includes((await al(null, (await s.agent().get(`/api/listings/${ilan}/owner`)).json.owner.avatar)).ozet), "profil");

    const m = crmKisi(id);
    const kart = (await ops.get(`/api/crm/customers/${m}`)).json.customer.avatar;
    const liste = (await ops.get("/api/crm/customers?q=mert%40demo")).json.customers.find((x) => x.id === m).avatar;
    const pano = (await yonetici.get("/api/crm/desk?source=all")).json.people.find((x) => x.id === m).avatar;
    assert.deepEqual([liste, pano], [kart, kart]);
    assert.equal((await al(ops, kart)).ozet, kucuk.ozet, "CRM");

    const y = tek(`SELECT r.id, r.author_id AS yazan, k.listing_id AS ilan FROM reviews r JOIN rentals k ON k.id = r.rental_id JOIN listings l ON l.id = k.listing_id
      JOIN profiles p ON p.user_id = r.author_id WHERE l.status = 'published' AND r.direction = 'renter_to_owner' AND r.hidden_at IS NULL AND p.avatar_path IS NOT NULL ORDER BY r.id LIMIT 1`);
    const yazar = s.agent();
    await yazar.login(tek("SELECT email FROM users WHERE id = ?", y.yazan).email, DEMO_PAROLA);
    const beklenen = await boylar(yazar);
    assert.ok(beklenen.includes((await al(null, (await s.agent().get(`/api/reviews/${y.id}/author`)).json.owner.avatar)).ozet), "yorumcu profili");
    assert.ok(beklenen.includes((await al(null, (await s.agent().get(`/api/listings/${y.ilan}`)).json.reviews.items.find((x) => x.profile?.url === `profil.html?yorum=${y.id}`).profile.avatar)).ozet), "yorum satırı");
    assert.ok(beklenen.includes((await al(ops, (await ops.get(`/api/crm/customers/u${y.yazan}`)).json.customer.avatar)).ozet), "yorumcu CRM");

    const kira = s.db.prepare("SELECT r.id, r.renter_id, u.email FROM rentals r JOIN users u ON u.id = r.renter_id WHERE r.owner_id = ? AND u.is_demo = 1").all(id)[0];
    const kiraci = s.agent();
    await kiraci.login(kira.email, DEMO_PAROLA);
    const k = (await kiraci.post(`/api/rentals/${kira.id}/conversation`, {})).json.conversation;
    assert.equal((await al(kiraci, k.other.avatar)).ozet, kucuk.ozet, "mesaj");
  });

  it("CRM fotoğraf ucu yalnız yönetici ve operasyona açık; fotoğrafsız kişide 404", async () => {
    const m = crmKisi(tek("SELECT id FROM users WHERE email = 'mert@demo.bendevar.test'").id);
    const yol = `/api/crm/customers/${m}/avatar`;
    assert.deepEqual([(await al(null, yol)).status, (await al(mert, yol)).status, (await al(pazarlama, yol)).status, (await al(ops, yol)).status], [401, 403, 403, 200]);
    const d = crmKisi(tek("SELECT id FROM users WHERE email = 'deniz@demo.bendevar.test'").id);
    assert.equal((await ops.get(`/api/crm/customers/${d}`)).json.customer.avatar, null);
    assert.equal((await al(ops, `/api/crm/customers/${d}/avatar`)).status, 404);
  });

  it("kişi kendi fotoğrafını yükler, değiştirir, siler; CRM aynı anda izler ve betik yüklenen fotoğrafı ezmez", async () => {
    const id = tek("SELECT id FROM users WHERE email = 'yeni.uye@ornek.test'").id;
    const crm = async () => (await ops.get(`/api/crm/customers/u${id}`)).json.customer.avatar;
    assert.equal(await crm(), null);
    await yukle(yeni, "#aa3322");
    const ilk = await crm();
    assert.equal((await al(ops, ilk)).ozet, (await al(yeni, "/api/me/avatar?boyut=kucuk")).ozet);
    await yukle(yeni, "#2233aa");
    assert.notEqual(await crm(), ilk);
    assert.equal((await yeni.del("/api/me/avatar")).status, 204);
    assert.equal(await crm(), null);

    await yukle(mert, "#22aa33");
    const yol = tek("SELECT p.avatar_path AS y FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.email = 'mert@demo.bendevar.test'").y;
    await demoAvatarlariEkle(s.db, s.config.uploadDir);
    assert.equal(tek("SELECT p.avatar_path AS y FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.email = 'mert@demo.bendevar.test'").y, yol);
  });

  it("adı değişen ya da örnek olmayan hesaba fotoğraf atanmaz", async () => {
    s.db.prepare("UPDATE profiles SET avatar_path = NULL WHERE user_id IN (SELECT id FROM users WHERE email IN ('ayse@demo.bendevar.test', 'kaan@demo.bendevar.test'))").run();
    s.db.prepare("UPDATE profiles SET display_name = 'Deniz A' WHERE user_id = (SELECT id FROM users WHERE email = 'ayse@demo.bendevar.test')").run();
    s.db.prepare("UPDATE users SET is_demo = 0 WHERE email = 'kaan@demo.bendevar.test'").run();
    assert.deepEqual(await demoAvatarlariEkle(s.db, s.config.uploadDir), []);
  });
});
