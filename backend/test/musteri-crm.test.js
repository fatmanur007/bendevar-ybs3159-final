/* Site üyeliği ↔ CRM Müşteriler: kayıt olan herkes tek müşteri kaydıdır (e-posta ve Google), işlemleri aynı müşteri numarasına bağlanır.
   Geçici veri tabanı ve sahte Google kullanılır; dışarıya istek gitmez. */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { openDatabase } from "../../database/database.js";
import { migrateDown, migrateUp } from "../../database/migrate.js";
import { hesapDurumu } from "../lib/crm-veri.js";
import { DEMO_PAROLA, KVKK, sonKod, startTestServer, yeniKullanici } from "./helpers.js";

const PAROLA = "Uzun-ve-guvenli-parola-1";
const GKIMLIK = "deneme-1.apps.googleusercontent.com";

describe("kayıt yöntemi göçü (0046)", () => {
  it("eski hesaplar korunur; Google ile açılanlar denetim kaydından tanınır, geri alınınca hesap silinmez", () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    migrateDown(db, { environment: "test", steps: 2 });
    const T = "2026-12-20T10:00:00.000Z";
    for (const id of [1, 2]) db.prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, '$argon2id$v=19$m=19456,t=2,p=1$AAAA$AAAA', ?, ?)").run(id, `k${id}@ornek.test`, T, T);
    db.prepare("INSERT INTO audit_events (actor_user_id, action, target_type, target_id, created_at) VALUES (2, 'auth.register_google', 'user', 2, ?)").run(T);
    const once = JSON.stringify(db.prepare("SELECT * FROM crm_customers ORDER BY id").all());
    assert.deepEqual(migrateUp(db, { environment: "test" }), ["0046", "0047"]);
    assert.deepEqual(db.prepare("SELECT signup_method AS y FROM users ORDER BY id").all().map((r) => r.y), ["email", "google"]);
    assert.equal(JSON.stringify(db.prepare("SELECT * FROM crm_customers ORDER BY id").all()), once, "müşteri kayıtları değişmez");
    migrateDown(db, { environment: "test", steps: 2 });
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 2);
    db.close();
  });

  it("hesap durumu: giriş yapabilen Aktif, diğerleri nedeniyle Pasif", () => {
    const d = (status, emailVerified, userId = 5) => { const x = hesapDurumu({ status, emailVerified, userId }); return [x.accountLabel, x.accountNote]; };
    assert.deepEqual([d("active", true), d("active", false), d("suspended", true), d("inactive", false, null), d("active", false, null)],
      [["Aktif", null], ["Pasif", "E-posta doğrulanmadı"], ["Pasif", "Askıya alındı"], ["Pasif", "Kayıt kapalı"], ["Aktif", null]]);
  });
});

describe("site üyeliği ↔ CRM müşterileri", () => {
  let s, ops, pazarlama, mert, kisi;
  before(async () => {
    s = await startTestServer({
      env: { GOOGLE_CLIENT_ID: GKIMLIK, GOOGLE_CLIENT_SECRET: "deneme-gizli-anahtar-000" },
      googleGetir: async () => ({ ok: true, json: async () => ({ id_token: `x.${Buffer.from(JSON.stringify(kisi)).toString("base64url")}.x` }) }),
    });
    [ops, pazarlama, mert] = [s.agent(), s.agent(), s.agent()];
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    await pazarlama.login("pazarlama@demo.bendevar.test", DEMO_PAROLA);
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
  });
  after(() => s.close());

  const bul = async (q, ek = "") => (await ops.get(`/api/crm/customers?archived=all${ek}&q=${encodeURIComponent(q)}`)).json;
  const kayit = (email, ad) => s.agent().post("/api/auth/register", { email, password: PAROLA, displayName: ad, ...KVKK });
  async function google(email, name, sub) {
    const cerez = (r, ad) => r.setCookies.find((c) => c.startsWith(ad + "="))?.split(";")[0] ?? "";
    const b = await s.agent().get("/api/auth/google?donus=hesap.html");
    const u = new URL(b.headers.get("location")).searchParams;
    kisi = { iss: "https://accounts.google.com", aud: GKIMLIK, exp: Date.now() / 1000 + 600, nonce: u.get("nonce"), email, email_verified: true, name, sub };
    const r = await s.agent().get(`/api/auth/google/callback?code=kod&state=${u.get("state")}`, { headers: { cookie: cerez(b, "bv_google") } });
    if (!/kayit\.html/.test(r.headers.get("location"))) return { giris: r.headers.get("location") };
    const a = s.agent();
    const t = await a.post("/api/auth/google/complete", { displayName: name, ...KVKK }, { headers: { cookie: cerez(r, "bv_google_kayit") } });
    assert.equal(t.status, 201, t.text);
    return { a };
  }

  it("e-postayla kayıt CRM'e düşer; doğrulanınca Aktif olur, tekrar kayıt ikinci müşteri açmaz", async () => {
    assert.equal((await kayit("elif.yeni@ornek.test", "Elif Yeni")).status, 202);
    let l = await bul("elif.yeni@ornek.test");
    assert.equal(l.total, 1);
    const [m] = l.customers;
    assert.match(m.code, /^BV-M\d{5}$/);
    assert.deepEqual([m.name, m.email, m.phone, m.signupLabel, m.accountLabel, m.accountNote, m.rentalTotal, "netSpendKurus" in m, m.lastActivityAt, m.kind],
      ["Elif Yeni", "elif.yeni@ornek.test", null, "E-posta", "Pasif", "E-posta doğrulanmadı", 0, false, null, "unknown"]);
    assert.ok(m.createdAt);
    assert.equal((await kayit("  Elif.Yeni@ORNEK.test ", "Elif Yeni Er")).status, 202); // doğrulanmadan yeniden
    const kod = await sonKod(s.base, "elif.yeni@ornek.test", "doğrula");
    assert.equal((await s.agent().post("/api/auth/verify-email", { email: "elif.yeni@ornek.test", code: kod })).status, 200);
    assert.equal((await kayit("elif.yeni@ornek.test", "Başka Ad")).status, 202); // doğrulandıktan sonra yeniden
    l = await bul("elif.yeni@ornek.test");
    assert.deepEqual([l.total, l.customers[0].id, l.customers[0].name, l.customers[0].accountLabel], [1, m.id, "Elif Yeni Er", "Aktif"]);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM users WHERE email = 'elif.yeni@ornek.test'").get().n, 1);
    assert.throws(() => s.db.prepare("INSERT INTO crm_customers (source, user_id, created_at, updated_at) VALUES ('web', ?, 'x', 'x')").run(m.userId), /UNIQUE/, "bir hesabın tek müşteri kaydı olur");
  });

  it("Google ile kayıt aynı listeye düşer; tekrar giriş ve e-postayla kayıt denemesi yeni müşteri açmaz", async () => {
    assert.ok((await google("can.google@gmail.com", "Can Google", "g-1")).a);
    const once = await bul("can.google@gmail.com");
    assert.deepEqual([once.total, once.customers[0].signupLabel, once.customers[0].accountLabel], [1, "Google", "Aktif"]);
    assert.ok((await google("can.google@gmail.com", "Can Google", "g-1")).giris, "ikinci kez Google: giriş");
    await kayit("can.google@gmail.com", "Can İkinci");
    const son = await bul("can.google@gmail.com");
    assert.deepEqual([son.total, son.customers[0].id, son.customers[0].name, son.customers[0].signupMethod], [1, once.customers[0].id, "Can Google", "google"]);
    assert.ok((await ops.get("/api/crm/customers?signup=google")).json.customers.every((x) => x.signupMethod === "google"));
    // e-postayla açılmış hesaba Google ile girmek kayıt yöntemini değiştirmez
    await yeniKullanici(s, "deniz.eposta@gmail.com", PAROLA, "Deniz Eposta");
    assert.ok((await google("deniz.eposta@gmail.com", "Deniz Eposta", "g-2")).giris);
    assert.equal((await bul("deniz.eposta@gmail.com")).customers[0].signupLabel, "E-posta");
  });

  it("ekibin önceden eklediği müşteri siteye kaydolunca aynı numarada kalır", async () => {
    const c = await ops.post("/api/crm/customers", { displayName: "Selin Önceden", email: "selin@ornek.test" });
    assert.equal(c.status, 201);
    await yeniKullanici(s, "selin@ornek.test", PAROLA, "Selin Üye");
    const l = await bul("selin@ornek.test", "&hasAccount=yes");
    assert.deepEqual([l.total, l.customers[0].id, l.customers[0].name, l.customers[0].signupLabel], [1, c.json.customer.id, "Selin Üye", "E-posta"]);
    const g = (await ops.get(`/api/crm/customers/${c.json.customer.id}`)).json.registration.map((x) => x.text);
    assert.ok(g.includes("CRM'e eklendi") && g.some((x) => x.startsWith("Site hesabı açıldı ve bu kayda bağlandı")));
    assert.equal((await ops.post("/api/crm/customers", { displayName: "Aynı Kişi", email: "selin@ornek.test" })).json.error.code, "CUSTOMER_EXISTS");
  });

  it("kiralama, ilan ve destek aynı müşteri numarasına bağlanır; kart toplamları kayıtlarla aynıdır", async () => {
    const m = (await bul("mert@demo.bendevar.test")).customers[0];
    const t = await mert.post("/api/support/tickets", { contactName: "Mert Deneme", category: "account", subject: "Müşteri kartı denemesi", body: "Bu talep müşteri kartında görünmeli, aynı numarada." });
    assert.equal(t.status, 201, t.text);
    const v = (await ops.get(`/api/crm/customers/${m.id}`)).json;
    const c = v.customer;
    const say = (sql) => s.db.prepare(sql).get(m.userId).n;
    assert.deepEqual([c.activity.rented, c.activity.rentedOut, c.activity.listings, c.activity.tickets], [say("SELECT count(*) AS n FROM rentals WHERE renter_id = ?"), say("SELECT count(*) AS n FROM rentals WHERE owner_id = ?"),
      say("SELECT count(*) AS n FROM listings WHERE owner_id = ? AND deleted_at IS NULL"), say("SELECT count(*) AS n FROM support_tickets WHERE user_id = ?")]);
    assert.equal(c.activity.total, c.activity.rented + c.activity.rentedOut + c.activity.listings + c.activity.tickets);
    assert.equal(c.rentalTotal, say("SELECT count(*) AS n FROM rentals WHERE renter_id = ? AND status IN ('approved', 'confirmed', 'in_progress', 'completed')"));
    assert.equal(c.lastActivityAt, t.json.ticket.createdAt);
    const k = (await ops.get(`/api/crm/customers/${m.id}/rentals`)).json;
    assert.equal(k.total, c.activity.rented + c.activity.rentedOut);
    assert.ok((await ops.get(`/api/crm/customers/${m.id}/support`)).json.records.some((x) => x.id === t.json.ticket.id));
    const z = (await ops.get(`/api/crm/customers/${m.id}/timeline`)).json;
    assert.ok(z.events.some((x) => x.text === "Destek talebi açtı: Müşteri kartı denemesi"));
    assert.ok(v.registration[0].text.startsWith("Hesap açıldı"));
    assert.equal((await ops.get(`/api/crm/customers/u${m.userId}`)).json.customer.id, m.id);
  });

  it("parola özeti ve oturum bilgisi hiçbir müşteri yanıtında yoktur; yalnız yetkili ekip okur", async () => {
    const id = (await bul("mert@demo.bendevar.test")).customers[0].id;
    for (const y of ["/api/crm/customers", `/api/crm/customers/${id}`, `/api/crm/customers/${id}/timeline`, "/api/crm/customers/export.csv"]) {
      const r = await ops.get(y);
      assert.equal(r.status, 200, y);
      assert.doesNotMatch(r.text, /argon2|password|parola|token_hash/i, y);
      assert.equal((await s.agent().get(y)).status, 401, y);
      for (const a of [mert, pazarlama]) assert.equal((await a.get(y)).status, 403, y);
    }
  });

  it("silinmeyen hesapların hepsi listededir ve kimse iki kez görünmez", async () => {
    const uye = s.db.prepare("SELECT count(*) AS n FROM users u WHERE u.status <> 'deleted' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)").get().n;
    const l = [];
    for (let p = 1, n = 1; p <= n; p++) { const y = (await ops.get(`/api/crm/customers?hasAccount=yes&archived=all&page=${p}`)).json; n = y.pageCount; l.push(...y.customers); }
    assert.deepEqual([l.length, new Set(l.map((x) => x.userId)).size, new Set(l.map((x) => x.email)).size], [uye, uye, uye]);
  });
});
