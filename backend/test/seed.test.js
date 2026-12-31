/* Tohum: deterministik, üretimde çalışmaz, ikinci kez yüklenmez; saklama temizliği */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { runRetention } from "../../database/retention.js";
import { seed } from "../../database/seed.js";

const testConfig = loadConfig({ NODE_ENV: "test", DATABASE_PATH: ":memory:" });

async function tohumluDb() {
  const db = openDatabase(":memory:");
  migrateUp(db, { environment: "test" });
  await seed(db, testConfig);
  return db;
}

const TABLOLAR = ["users", "profiles", "user_roles", "categories", "private_addresses", "consents", "listings", "listing_images", "availability_blocks"];
function doku(db) {
  return Object.fromEntries(
    TABLOLAR.map((t) => [
      t,
      db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(({ password_hash, ...r }) => ({ ...r })),
    ]),
  );
}

describe("tohum verisi", () => {
  it("iki ayrı veri tabanında aynı kayıtları üretir (parola özetleri hariç)", async () => {
    const a = await tohumluDb();
    const b = await tohumluDb();
    assert.deepEqual(doku(a), doku(b));
    const ozetler = [a, b].map((db) => db.prepare("SELECT password_hash FROM users WHERE id = 1").get().password_hash);
    assert.notEqual(ozetler[0], ozetler[1], "her çalıştırmada farklı tuz");
    assert.match(ozetler[0], /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    a.close();
    b.close();
  });

  it("bütün demo hesapları sentetik ve işaretli", async () => {
    const db = await tohumluDb();
    const kullanicilar = db.prepare("SELECT email, is_demo FROM users").all();
    assert.equal(kullanicilar.length, 10);
    for (const k of kullanicilar) {
      assert.match(k.email, /@demo\.bendevar\.test$/);
      assert.equal(k.is_demo, 1);
    }
    const adresler = db.prepare("SELECT line1, latitude, is_demo FROM private_addresses").all();
    for (const a of adresler) {
      assert.match(a.line1, /sentetik/);
      assert.equal(a.latitude, null, "demo adreste koordinat yok");
      assert.equal(a.is_demo, 1);
    }
    db.close();
  });

  it("demo ilanlar işaretli, görselleri var ve konumları kamusal (2 ondalık)", async () => {
    const db = await tohumluDb();
    const ilanlar = db.prepare("SELECT * FROM listings").all();
    assert.equal(ilanlar.length, 27);
    for (const l of ilanlar) {
      assert.equal(l.is_demo, 1);
      assert.equal(Math.round(l.approx_lat * 100) / 100, l.approx_lat);
      assert.equal(Math.round(l.approx_lng * 100) / 100, l.approx_lng);
    }
    const gorselsiz = db.prepare("SELECT count(*) AS n FROM listings l WHERE NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.listing_id = l.id)").get().n;
    assert.equal(gorselsiz, 0);
    // Aynı eşya tipi en az iki farklı sahipte
    const tipBasinaSahip = db.prepare("SELECT i.path, count(DISTINCT l.owner_id) AS n FROM listings l JOIN listing_images i ON i.listing_id = l.id AND i.sort_order = 0 GROUP BY i.path").all();
    assert.equal(tipBasinaSahip.length, 9);
    for (const t of tipBasinaSahip) assert.ok(t.n >= 2, t.path);
    // P06: her ilanın ikinci görseli bir kullanım fikri; alt metni konsept olduğunu ve ilandaki eşya olmadığını söyler
    const ikinciler = db.prepare("SELECT listing_id, path, alt_text FROM listing_images WHERE sort_order = 1").all();
    assert.equal(ikinciler.length, 27);
    for (const g of ikinciler) {
      assert.match(g.path, /^assets\/images\/galeri\/gal0[2-5]-/);
      assert.match(g.alt_text, /^Kullanım fikri, konsept görsel \(ilandaki eşya değil\): /);
    }
    db.close();
  });

  it("temeli yüklü (P04) veri tabanına yalnız katalog eklenir", async () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    db.prepare("INSERT INTO app_meta (key, value) VALUES ('seeded_catalog_at', 'gecici')").run();
    const ilk = await seed(db, testConfig);
    assert.deepEqual(ilk.parts, ["temel", "alt-kategori"]);
    db.prepare("DELETE FROM app_meta WHERE key = 'seeded_catalog_at'").run();
    const ikinci = await seed(db, testConfig);
    assert.deepEqual(ikinci.parts, ["katalog"]);
    assert.equal(ikinci.listings, 27);
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 10);
    db.close();
  });

  it("ikinci kez yüklenmez", async () => {
    const db = await tohumluDb();
    await assert.rejects(seed(db, testConfig), /zaten yüklü/);
    db.close();
  });

  it("üretim ayarıyla çalışmaz", async () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    const uretim = loadConfig({ NODE_ENV: "production", DATABASE_PATH: ":memory:", UPLOAD_DIR: "database/data/test-yukleme", APP_ORIGIN: "https://ornek.test" });
    await assert.rejects(seed(db, uretim), /üretimde/);
    assert.equal(uretim.payments.provider, "none", "üretimde ödeme varsayılan olarak kapalı (P09)");
    const uretimOrtami = { NODE_ENV: "production", DATABASE_PATH: ":memory:", UPLOAD_DIR: "database/data/test-yukleme", APP_ORIGIN: "https://ornek.test" };
    assert.throws(() => loadConfig({ ...uretimOrtami, PAYMENT_PROVIDER: "simulation" }), /simülasyon/, "üretimde TEST ödeme sayfası açılamaz");
    assert.throws(() => loadConfig({ ...uretimOrtami, PAYMENT_PROVIDER: "iyzico" }), /PAYMENT_PROVIDER/, "onaysız gerçek sağlayıcı yok");
    assert.throws(() => loadConfig({ NODE_ENV: "test", PAYMENT_WEBHOOK_SECRET: "kisa" }), /32 karakter/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 0);
    db.close();
  });

  it("üretime ait veri tabanına yüklenmez", async () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "production" });
    await assert.rejects(seed(db, testConfig), /"production" ortamına ait/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 0);
    db.close();
  });

  it("göç uygulanmamış veri tabanına yüklenmez", async () => {
    const db = openDatabase(":memory:");
    await assert.rejects(seed(db, testConfig), /db:migrate/);
    db.close();
  });
});

describe("saklama temizliği", () => {
  it("süresi dolan oturum, belirteç, posta ve silinmiş adresi temizler; güncel kayda dokunmaz", async () => {
    const db = await tohumluDb();
    const simdi = Date.parse("2027-06-01T00:00:00.000Z");
    const eski = "2027-01-01T00:00:00.000Z"; // 151 gün önce
    const yeni = "2027-05-31T00:00:00.000Z";
    const o = db.prepare(`INSERT INTO sessions (user_id, token_hash, csrf_token, created_at, last_seen_at, expires_at)
                          VALUES (1, ?, ?, ?, ?, ?)`);
    o.run("a".repeat(64), "c".repeat(43), eski, eski, "2027-01-08T00:00:00.000Z");
    o.run("b".repeat(64), "c".repeat(43), yeni, yeni, "2027-06-07T00:00:00.000Z");
    const t = db.prepare(`INSERT INTO auth_tokens (user_id, purpose, token_hash, created_at, expires_at) VALUES (1, 'password_reset', ?, ?, ?)`);
    t.run("d".repeat(64), eski, "2027-01-01T00:30:00.000Z");
    t.run("e".repeat(64), "2027-05-31T23:50:00.000Z", "2027-06-01T00:20:00.000Z");
    db.prepare("INSERT INTO dev_mail_outbox (to_email, subject, body, created_at) VALUES ('x@ornek.test', 'k', 'g', ?)").run(eski);
    db.prepare("UPDATE private_addresses SET deleted_at = ? WHERE id = 1").run(eski);
    db.prepare("UPDATE private_addresses SET deleted_at = ? WHERE id = 2").run(yeni);

    const sonuc = runRetention(db, simdi);
    // Adres 1 demo ilanlarda teslim adresi: ilan bağlıyken silinmez
    assert.deepEqual(sonuc, { sessions: 1, authTokens: 1, devMail: 1, privateAddresses: 0, contactMessages: 0, auditEvents: 0 });
    db.prepare("UPDATE listings SET pickup_address_id = NULL WHERE pickup_address_id = 1").run();
    assert.equal(runRetention(db, simdi).privateAddresses, 1, "bağı kalkınca 30 günü dolan silinir");
    assert.equal(db.prepare("SELECT count(*) AS n FROM private_addresses").get().n, 1, "30 günü dolmayan silinmiş adres kalır");
    db.close();
  });
});
