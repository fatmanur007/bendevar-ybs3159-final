/* A02 · Ayarlar: oturumlar, veri kopyası, adres bütünlüğü, Google bağlantısı, iki adım. Geçici veri tabanı, sahte Google. */
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { buildApp } from "../app.js";
import { openDatabase } from "../../database/database.js";
import { migrateDown, migrateUp, schemaDump } from "../../database/migrate.js";
import { cihazOzeti } from "../lib/cihaz.js";
import { donusTemizle } from "../lib/google-giris.js";
import { base32, hotp, zamanDilimi } from "../lib/iki-adim.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, tempDir, yeniKullanici } from "./helpers.js";

const P = "Uzun-ve-guvenli-parola-1";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const ADRES = { label: "Ev", line1: "Deneme Sokak No 1", line2: null, neighborhood: "Paşabayır", district: "Bandırma", city: "Balıkesir", postalCode: null };
async function girisli(s, email, ua) {
  const a = s.agent();
  const r = await a.post("/api/auth/login", { email, password: P }, { headers: ua ? { "user-agent": ua } : {} });
  assert.equal(r.status, 200, r.text);
  return a;
}

/** Ayşe'nin elden teslimli ilanı Mert'e kiralanır: talep, onay, TEST ödemesi; iki taraf birer mesaj yazar. */
async function kiralamali() {
  const s = await startTestServer();
  const sahip = s.agent(), mert = s.agent();
  await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA);
  await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
  const ilan = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
  const start = gunEkle(bugunTR(), 3), end = gunEkle(bugunTR(), 4);
  const q = (await mert.get(`/api/listings/${ilan.id}/quote?start=${start}&end=${end}`)).json.quote;
  const id = (await mert.post("/api/rentals", { listingId: ilan.id, start, end, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus })).json.rental.id;
  assert.equal((await sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Girişte." })).status, 200);
  assert.equal((await odemeYap(mert, id)).dogrulama.json.rental.status, "confirmed");
  const kid = (await mert.post(`/api/rentals/${id}/conversation`, {})).json.conversation.id;
  for (const [a, body] of [[mert, "Mert'in yazdığı deneme mesajı"], [sahip, "Ayşe'nin yazdığı deneme mesajı"]]) {
    assert.equal((await a.post(`/api/conversations/${kid}/messages`, { body, clientKey: randomBytes(16).toString("base64url") })).status, 201);
  }
  return { s, sahip, mert, id, ilan };
}

const SONRAKI = readdirSync(new URL("../../database/migrations/", import.meta.url)).filter((f) => f.endsWith(".up.sql") && f > "0041").length;
describe("0040 göçü", () => {
  it("var olan şemayı ve verileri değiştirmez; geri alınca şema aynen eskisi olur", () => {
    const db = openDatabase(tempDir() + "/g.sqlite");
    migrateUp(db, { environment: "test" });
    migrateDown(db, { environment: "test", steps: SONRAKI }); // 0040'tan sonra eklenen göçler bu denemenin dışında
    db.prepare("INSERT INTO users (email, password_hash, created_at, updated_at) VALUES ('a@b.test', '$argon2id$x', '2026', '2026')").run();
    const yeni = schemaDump(db);
    assert.deepEqual(migrateDown(db, { environment: "test", steps: 1 }), ["0040"]);
    const eski = schemaDump(db);
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 1);
    assert.doesNotMatch(JSON.stringify(eski), /user_identities|user_totp|user_recovery/);
    assert.equal(migrateUp(db, { environment: "test" })[0], "0040");
    migrateDown(db, { environment: "test", steps: SONRAKI });
    assert.deepEqual(schemaDump(db), yeni);
    db.close();
  });
});

describe("Göç henüz uygulanmamışken", () => {
  it("giriş, oturumlar, veri kopyası çalışır; Google bağlama ve iki adım kapalı kalır", async () => {
    const env = { TWO_FACTOR_KEY: randomBytes(32).toString("base64"), GOOGLE_LINKING: "on", GOOGLE_CLIENT_ID: "a.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "deneme-gizli-anahtar-000" };
    const googleGetir = async () => { throw new Error("istek beklenmiyor"); };
    const s = await startTestServer({ env, googleGetir });
    migrateDown(s.db, { environment: "test", steps: SONRAKI + 1 });
    const app = await buildApp({ db: s.db, config: s.config, googleGetir });
    const h = { origin: s.config.appOrigin, host: new URL(s.config.appOrigin).host };
    const g = await app.inject({ method: "POST", url: "/api/auth/login", headers: h, payload: { email: "ayse@demo.bendevar.test", password: DEMO_PAROLA } });
    assert.equal(g.statusCode, 200, g.body);
    const k = { ...h, cookie: g.headers["set-cookie"].toString().split(";")[0], "x-csrf-token": g.json().csrfToken };
    const al = (url) => app.inject({ url: "/api/me" + url, headers: k });
    const yolla = (url) => app.inject({ method: "POST", url: "/api/me" + url, headers: k, payload: { password: DEMO_PAROLA } });
    for (const u of ["/sessions", "/settings", "/addresses", "/closure-check"]) assert.equal((await al(u)).statusCode, 200, u);
    const d = (await al("/security")).json();
    assert.deepEqual([d.google.available, d.twoFactor.available], [false, false]);
    assert.equal((await yolla("/export")).statusCode, 200);
    for (const u of ["/google/link", "/two-factor/setup"]) assert.equal((await yolla(u)).json().error.code, "NOT_AVAILABLE", u);
    await app.close().catch(() => {});
    await s.close().catch(() => {});
  });
});

describe("Cihaz özeti ve dönüş adresi", () => {
  it("yalnız bilinen tarayıcı ve sistem yazılır, bilinmeyen uydurulmaz", () => {
    assert.deepEqual(cihazOzeti(CHROME), { browser: "Chrome", system: "Windows", kind: "computer" });
    assert.deepEqual(cihazOzeti(CHROME + " Edg/148.0"), { browser: "Edge", system: "Windows", kind: "computer" });
    assert.deepEqual(cihazOzeti(IPHONE), { browser: "Safari", system: "iPhone", kind: "phone" });
    for (const u of [null, "", "curl/8", "<script>alert(1)</script>"]) assert.deepEqual(cihazOzeti(u), { browser: null, system: null, kind: null });
  });
  it("girişten sonra ayar kategorisine dönülebilir; site dışına çıkılamaz", () => {
    assert.equal(donusTemizle("hesap.html#ayarlar/guvenlik"), "/hesap.html#ayarlar/guvenlik");
    for (const k of ["//kotu.test/#a/b", "https://kotu.test/hesap.html", "hesap.html#a\\b", "hesap.html#<b>"]) assert.equal(donusTemizle(k), "/urunler.html", k);
  });
});

describe("Aktif oturumlar", () => {
  let s, a, b, c, diger;
  before(async () => {
    s = await startTestServer({ seed: false });
    a = await yeniKullanici(s, "oturum@ornek.test");
    diger = await yeniKullanici(s, "baskasi@ornek.test");
    b = await girisli(s, "oturum@ornek.test", CHROME);
    c = await girisli(s, "oturum@ornek.test", IPHONE);
  });
  after(() => s.close());

  it("girişsiz ve CSRF belirteçsiz istek reddedilir", async () => {
    const y = s.agent();
    for (const u of ["/sessions", "/security", "/closure-check"]) assert.equal((await y.get("/api/me" + u)).status, 401, u);
    for (const u of ["/sessions/close-others", "/export", "/google/link", "/google/unlink", "/two-factor/setup", "/two-factor/enable", "/two-factor/disable", "/two-factor/recovery-codes"]) {
      assert.equal((await y.post("/api/me" + u, { password: "x", code: "1" })).status, 401, u);
      assert.equal((await b.post("/api/me" + u, { password: "x", code: "1" }, { withCsrf: false })).status, 403, u);
      assert.equal((await b.post("/api/me" + u, { password: "x", code: "1" }, { headers: { origin: "https://kotu.test" } })).status, 403, u);
    }
    assert.equal((await b.del("/api/me/sessions/1", { withCsrf: false })).status, 403);
  });

  it("yalnız kendi oturumların gelir, bu oturum işaretlidir, gizli değer sızmaz", async () => {
    const r = await b.get("/api/me/sessions");
    assert.equal(r.json.sessions.length, 3);
    assert.deepEqual(r.json.sessions.map((x) => x.current), [true, false, false]);
    assert.deepEqual(r.json.sessions[0].device, { browser: "Chrome", system: "Windows", kind: "computer" });
    assert.deepEqual(Object.keys(r.json.sessions[0]).sort(), ["createdAt", "current", "device", "id", "lastSeenAt"]);
    for (const x of s.db.prepare("SELECT token_hash, csrf_token FROM sessions").all()) assert.ok(!r.text.includes(x.token_hash) && !r.text.includes(x.csrf_token));
    for (const x of [a, b, c]) assert.ok(!r.text.includes(x.cookie));
    assert.doesNotMatch(r.text, /Mozilla|127\.0\.0\.1/);
  });

  it("başkasının oturumu kapatılamaz ve var olduğu anlaşılmaz", async () => {
    const id = (await diger.get("/api/me/sessions")).json.sessions[0].id;
    const x = await b.del("/api/me/sessions/" + id), yok = await b.del("/api/me/sessions/999999");
    assert.deepEqual([x.status, x.text], [404, yok.text]);
    assert.equal((await diger.get("/api/me")).status, 200);
  });

  it("bu oturum listeden kapatılamaz; başka oturum kapanınca sunucuda gerçekten geçersizdir", async () => {
    const l = (await b.get("/api/me/sessions")).json.sessions;
    assert.equal((await b.del("/api/me/sessions/" + l[0].id)).status, 409);
    const tel = l.find((x) => x.device.system === "iPhone");
    assert.equal((await c.get("/api/me")).status, 200);
    assert.equal((await b.del("/api/me/sessions/" + tel.id)).status, 204);
    assert.equal((await c.get("/api/me")).status, 401);
    assert.equal((await b.del("/api/me/sessions/" + tel.id)).status, 404);
  });

  it("süresi dolmuş oturum listelenmez", async () => {
    const d = await girisli(s, "oturum@ornek.test");
    const id = (await d.get("/api/me/sessions")).json.sessions[0].id;
    s.db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(new Date(Date.now() - 25 * 3600e3).toISOString(), id);
    assert.ok(!(await b.get("/api/me/sessions")).json.sessions.some((x) => x.id === id));
  });

  it("diğerlerinden çıkış: bu oturum kalır, başkasınınki etkilenmez", async () => {
    const r = await b.post("/api/me/sessions/close-others");
    assert.deepEqual(r.json, { closed: 1 });
    assert.equal((await a.get("/api/me")).status, 401);
    assert.equal((await b.get("/api/me")).status, 200);
    assert.equal((await diger.get("/api/me")).status, 200);
    assert.deepEqual((await b.post("/api/me/sessions/close-others")).json, { closed: 0 });
  });
});

describe("Verilerimin kopyası", () => {
  let s, mert;
  before(async () => {
    ({ s, mert } = await kiralamali());
  });
  after(() => s.close());

  it("parola ister; yalnız kişinin kendi verisi çıkar, başkasının bilgisi ve gizli değer çıkmaz", async () => {
    const y = await mert.post("/api/me/export", { password: "yanlis" });
    assert.deepEqual([y.status, Object.keys(y.json.error.fields)], [400, ["password"]]);
    const r = await mert.post("/api/me/export", { password: DEMO_PAROLA });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition"), /^attachment; filename="bendevar-verilerim-\d{4}-\d\d-\d\d\.json"$/);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const ben = (await mert.get("/api/me")).json.user;
    assert.equal(r.json.hesap.eposta, ben.email);
    assert.equal(r.json.kiralamalar.length, s.db.prepare("SELECT count(*) AS n FROM rentals WHERE ? IN (renter_id, owner_id)").get(ben.id).n);
    assert.deepEqual(r.json.yazdiginMesajlar.map((x) => x.metin), ["Mert'in yazdığı deneme mesajı"]);
    assert.ok(!r.text.includes("Ayşe"), "karşı tarafın adı ve mesajı yok");
    assert.equal(r.json.adresler.length, 1);
    for (const x of s.db.prepare("SELECT email, password_hash FROM users").all()) {
      assert.ok(!r.text.includes(x.password_hash));
      if (x.email !== ben.email) assert.ok(!r.text.includes(x.email), "başkasının e-postası");
    }
    for (const x of s.db.prepare("SELECT line1 FROM private_addresses WHERE user_id <> ?").all(ben.id)) assert.ok(!r.text.includes(x.line1), "başkasının adresi");
    const kendi = new Set(s.db.prepare("SELECT body FROM messages WHERE sender_id = ?").all(ben.id).map((x) => x.body));
    for (const x of s.db.prepare("SELECT body FROM messages WHERE sender_id <> ? AND length(body) > 15").all(ben.id)) if (!kendi.has(x.body)) assert.ok(!r.text.includes(JSON.stringify(x.body)), "başkasının mesajı");
    assert.doesNotMatch(r.text, /argon2|token_hash|csrf|Mozilla/i);
  });

  it("saatte 5 istekle ve yanlış parolayla sınırlıdır", async () => {
    const kodlar = [];
    for (let i = 0; i < 4; i++) kodlar.push((await mert.post("/api/me/export", { password: "yanlis" })).status);
    assert.deepEqual(kodlar, [400, 400, 400, 429]);
  });

  it("kapatma denetimi sayıları kayıtlarla aynıdır ve hiçbir şeyi değiştirmez", async () => {
    const ben = (await mert.get("/api/me")).json.user.id;
    const once = s.db.prepare("SELECT status FROM users WHERE id = ?").get(ben).status;
    const r = (await mert.get("/api/me/closure-check")).json;
    assert.deepEqual(Object.keys(r).sort(), ["activeRentals", "openDamageReports", "openDisputes", "pendingRequests", "unsettledPayments"]);
    assert.equal(r.activeRentals, 1);
    assert.ok(r.unsettledPayments >= 1, "tutulan depozito ya da bekleyen kazanç");
    assert.equal(r.activeRentals, s.db.prepare("SELECT count(*) AS n FROM rentals WHERE ? IN (renter_id, owner_id) AND status IN ('approved','confirmed','in_progress')").get(ben).n);
    assert.equal(s.db.prepare("SELECT status FROM users WHERE id = ?").get(ben).status, once);
  });
});

describe("Adresler", () => {
  let s, a, mert, k;
  before(async () => {
    k = await kiralamali();
    ({ s, sahip: a, mert } = k);
  });
  after(() => s.close());

  it("ekleme, düzenleme, silme; başkasınınki 404", async () => {
    const y = (await a.post("/api/me/addresses", { ...ADRES, label: "İş" })).json.address;
    assert.equal((await a.patch("/api/me/addresses/" + y.id, { label: "Atölye", line1: "Yeni Sokak No 2" })).json.address.line1, "Yeni Sokak No 2");
    const b = await yeniKullanici(s, "adres@ornek.test");
    assert.equal((await b.patch("/api/me/addresses/" + y.id, { label: "X" })).status, 404);
    assert.equal((await b.del("/api/me/addresses/" + y.id)).status, 404);
    assert.equal((await a.del("/api/me/addresses/" + y.id)).status, 204);
  });

  it("süren kiralamanın teslim adresi silinemez ve yeri değişmez; adı değişir; kiralama bitince silinir", async () => {
    const no = s.db.prepare("SELECT pickup_address_id AS n FROM listings WHERE id = ?").get(k.ilan.id).n;
    const kullanan = async () => (await a.get("/api/me/addresses")).json.usedByListings.filter((l) => l.addressId === no);
    assert.ok((await kullanan()).some((l) => l.id === k.ilan.id));
    const gordugu = async () => JSON.stringify((await mert.get(`/api/rentals/${k.id}`)).json);
    const satir = s.db.prepare("SELECT line1 FROM private_addresses WHERE id = ?").get(no).line1;
    assert.ok((await gordugu()).includes(satir), "kiracı teslim adresini görüyor");
    const sil = await a.del("/api/me/addresses/" + no);
    assert.deepEqual([sil.status, sil.json.error.code], [409, "ADDRESS_IN_USE"]);
    assert.equal((await a.patch("/api/me/addresses/" + no, { line1: "Başka Sokak No 9" })).status, 409);
    assert.equal((await a.patch("/api/me/addresses/" + no, { label: "Evim", line1: satir })).json.address.label, "Evim");
    assert.ok((await gordugu()).includes(satir));
    assert.equal((await mert.post(`/api/rentals/${k.id}/cancel`, {})).status, 200);
    const yeni = (await a.post("/api/me/addresses", { ...ADRES, label: "Atölye" })).json.address.id; // A03: ilanlarda önce başka adres seçilir
    for (const l of await kullanan()) assert.equal((await a.patch("/api/owner/listings/" + l.id, { pickupAddressId: yeni })).status, 200);
    assert.equal((await a.del("/api/me/addresses/" + no)).status, 204);
    assert.deepEqual(await kullanan(), []);
  });
});

/* ---------- Google ve iki adım ---------- */
const KIMLIK = "deneme-1.apps.googleusercontent.com";
const jwt = (o) => `x.${Buffer.from(JSON.stringify(o)).toString("base64url")}.x`;
async function sunucu(ek = {}) {
  const dis = {};
  dis.s = await startTestServer({
    seed: false,
    env: { GOOGLE_LINKING: "on", GOOGLE_CLIENT_ID: KIMLIK, GOOGLE_CLIENT_SECRET: "deneme-gizli-anahtar-000", ...ek },
    googleGetir: async () => ({ ok: true, json: async () => ({ id_token: jwt(dis.kisi) }) }),
  });
  const cerez = (r, ad) => r.setCookies.find((c) => c.startsWith(ad + "="))?.split(";")[0] ?? "";
  dis.cerez = cerez;
  const oku = (adres, r) => { const u = new URL(adres); return { state: u.searchParams.get("state"), nonce: u.searchParams.get("nonce"), cerez: cerez(r, "bv_google") }; };
  const kimlik = (nonce, sub, email) => { dis.kisi = { iss: "https://accounts.google.com", aud: KIMLIK, exp: Date.now() / 1000 + 600, nonce, sub, email, email_verified: true, name: "Deneme" }; };
  dis.don = (b, oturum, state) => dis.s.agent().get(`/api/auth/google/callback?code=k&state=${state ?? b.state}`, { headers: { cookie: [b.cerez, oturum && `bv_oturum=${oturum}`].filter(Boolean).join("; ") } });
  dis.giris = async (sub, email) => {
    const r = await dis.s.agent().get("/api/auth/google?donus=hesap.html");
    const b = oku(r.headers.get("location"), r);
    kimlik(b.nonce, sub, email);
    return dis.don(b);
  };
  dis.bagBaslat = async (a, sub, email) => {
    const r = await a.post("/api/me/google/link", { password: P });
    assert.equal(r.status, 200, r.text);
    const b = oku(r.json.url, r);
    kimlik(b.nonce, sub, email);
    return b;
  };
  return dis;
}
const nereye = (r) => r.headers.get("location");

describe("Google hesabı bağlama (sahte sağlayıcı)", () => {
  let g, a, b;
  before(async () => {
    g = await sunucu();
    a = await yeniKullanici(g.s, "ayse@ornek.test");
    b = await yeniKullanici(g.s, "berk@gmail.com");
  });
  after(() => g.s.close());

  it("Google ayarı yoksa kapalıdır", async () => {
    const k = await startTestServer({ seed: false });
    const x = await yeniKullanici(k, "kapali@ornek.test");
    assert.equal((await x.get("/api/me/security")).json.google.available, false);
    assert.equal((await x.post("/api/me/google/link", { password: P })).json.error.code, "NOT_AVAILABLE");
    await k.close();
  });

  it("bağlama parola, aynı oturum ve aynı state ister", async () => {
    assert.equal((await a.post("/api/me/google/link", { password: "yanlis" })).status, 400);
    const x = await g.bagBaslat(a, "sub-ayse", "baska.adres@gmail.com");
    assert.equal(nereye(await g.don(x, a.cookie, "baska-state")), "/giris.html?google=sure");
    const y = await g.bagBaslat(a, "sub-ayse", "baska.adres@gmail.com");
    assert.equal(nereye(await g.don(y, null)), "/hesap.html?google=oturum#ayarlar/guvenlik");
    const z = await g.bagBaslat(a, "sub-ayse", "baska.adres@gmail.com");
    assert.equal(nereye(await g.don(z, b.cookie)), "/hesap.html?google=oturum#ayarlar/guvenlik");
    assert.equal(g.s.db.prepare("SELECT count(*) AS n FROM user_identities").get().n, 0);
  });

  it("bağlanınca Google kimliğiyle o hesaba girilir; adres saklanırken maskelenir", async () => {
    const r = await g.don(await g.bagBaslat(a, "sub-ayse", "baska.adres@gmail.com"), a.cookie);
    assert.equal(nereye(r), "/hesap.html?google=baglandi#ayarlar/guvenlik");
    assert.equal(g.cerez(r, "bv_oturum"), "", "bağlama yeni oturum açmaz");
    const d = await a.get("/api/me/security");
    assert.deepEqual([d.json.google.linked, d.json.google.emailHint], [true, "b•••@gmail.com"]);
    assert.doesNotMatch(d.text, /sub-ayse|baska\.adres/);
    const gir = await g.giris("sub-ayse", "adresi.degisti@gmail.com");
    assert.equal(nereye(gir), "/hesap.html");
    const o = g.s.agent(); o.cookie = g.cerez(gir, "bv_oturum").split("=")[1];
    assert.equal((await o.get("/api/me")).json.user.email, "ayse@ornek.test");
  });

  it("aynı Google hesabı ikinci hesaba, başkasının e-postası da bana bağlanamaz", async () => {
    assert.match(nereye(await g.don(await g.bagBaslat(b, "sub-ayse", "x@gmail.com"), b.cookie)), /google=kullanimda/);
    const c = await yeniKullanici(g.s, "can@ornek.test");
    assert.match(nereye(await g.don(await g.bagBaslat(c, "sub-berk", "berk@gmail.com"), c.cookie)), /google=kullanimda/);
  });

  it("bağlı olmayan hesapta bugünkü Gmail girişi sürer; kaldırılınca parolayla girilir, Google kapanır", async () => {
    assert.equal(nereye(await g.giris("sub-berk", "berk@gmail.com")), "/hesap.html");
    await g.don(await g.bagBaslat(b, "sub-berk", "berk@gmail.com"), b.cookie);
    assert.equal(nereye(await g.giris("sub-yabanci", "berk@gmail.com")), "/giris.html?google=baska");
    assert.equal((await b.post("/api/me/google/unlink", { password: "yanlis" })).status, 400);
    assert.deepEqual((await b.post("/api/me/google/unlink", { password: P })).json.google, { available: true, linked: false, disabled: true, emailHint: null, linkedAt: null });
    assert.equal(nereye(await g.giris("sub-berk", "berk@gmail.com")), "/giris.html?google=kaldirildi");
    assert.equal((await g.s.agent().login("berk@gmail.com", P)).status, 200);
    assert.match(nereye(await g.don(await g.bagBaslat(b, "sub-berk", "berk@gmail.com"), b.cookie)), /google=baglandi/);
  });
});

describe("İki adımlı doğrulama", () => {
  it("RFC 4226 / 6238 ve RFC 4648 deneme değerleri", () => {
    const k = Buffer.from("12345678901234567890");
    assert.deepEqual([0, 1, 2, 9].map((i) => hotp(k, i)), ["755224", "287082", "359152", "520489"]);
    for (const [sn, kod] of [[59, "94287082"], [1111111109, "07081804"], [1234567890, "89005924"], [20000000000, "65353130"]]) assert.equal(hotp(k, zamanDilimi(sn * 1000), 8), kod);
    assert.deepEqual(["f", "fo", "foo", "foobar"].map((x) => base32(Buffer.from(x))), ["MY", "MZXQ", "MZXW6", "MZXW6YTBOI"]);
  });

  it("anahtar yoksa kapalıdır, bozuk anahtarla sunucu açılmaz", async () => {
    const k = await startTestServer({ seed: false });
    const x = await yeniKullanici(k, "kapali@ornek.test");
    assert.deepEqual((await x.get("/api/me/security")).json.twoFactor, { available: false, enabled: false, recoveryCodesLeft: 0 });
    assert.equal((await x.post("/api/me/two-factor/setup", { password: P })).json.error.code, "NOT_AVAILABLE");
    await k.close();
    await assert.rejects(startTestServer({ env: { TWO_FACTOR_KEY: "kisa" } }), /32 baytlık/);
  });

  describe("açıkken", () => {
    let g, a, eski, gizli, kodlar;
    const coz = (t) => { let bit = 0, d = 0; const c = []; for (const h of t) { d = (d << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(h); bit += 5; if (bit >= 8) { c.push((d >>> (bit - 8)) & 255); bit -= 8; d &= (1 << bit) - 1; } } return Buffer.from(c); };
    const kod = (kayma = 0) => hotp(gizli, zamanDilimi() + kayma);
    const sifirla = () => g.s.db.prepare("UPDATE user_totp SET last_step = 0").run(); // testte 30 sn beklememek için
    before(async () => {
      g = await sunucu({ TWO_FACTOR_KEY: randomBytes(32).toString("base64") });
      a = await yeniKullanici(g.s, "iki@gmail.com");
      eski = await girisli(g.s, "iki@gmail.com");
    });
    after(() => g.s.close());
    const adim1 = async () => { const x = g.s.agent(); const r = await x.login("iki@gmail.com", P); return { x, r, c: g.cerez(r, "bv_iki") }; };
    const adim2 = (o, code) => o.x.post("/api/auth/login/two-factor", { code }, { headers: { cookie: o.c } });

    it("kurulum parola ister; ilk kod doğrulanmadan açılmaz; gizli anahtar şifreli saklanır", async () => {
      assert.equal((await a.post("/api/me/two-factor/setup", { password: "yanlis" })).status, 400);
      const k = await a.post("/api/me/two-factor/setup", { password: P });
      assert.match(k.json.uri, /^otpauth:\/\/totp\/BendeVar%3Aiki%40gmail\.com\?secret=[A-Z2-7]{32}&issuer=BendeVar/);
      gizli = coz(k.json.secret);
      const satir = g.s.db.prepare("SELECT secret_enc, enabled_at FROM user_totp").get();
      assert.ok(!satir.secret_enc.includes(k.json.secret) && !satir.secret_enc.includes(gizli.toString("base64url")) && satir.enabled_at === null);
      assert.equal((await girisli(g.s, "iki@gmail.com")).cookie.length > 20, true, "yarım kurulum girişi kilitlemez");
      assert.equal((await a.post("/api/me/two-factor/enable", { code: kod(5) })).status, 400);
      const r = await a.post("/api/me/two-factor/enable", { code: kod() });
      kodlar = r.json.recoveryCodes;
      assert.deepEqual([r.status, kodlar.length, new Set(kodlar).size], [200, 10, 10]);
      const dokum = JSON.stringify(g.s.db.prepare("SELECT * FROM user_recovery_codes").all()) + JSON.stringify(g.s.db.prepare("SELECT * FROM audit_events").all()) + JSON.stringify(g.s.db.prepare("SELECT * FROM dev_mail_outbox").all());
      for (const x of kodlar) assert.ok(!dokum.includes(x) && !dokum.includes(x.replaceAll("-", "")));
      assert.equal((await eski.get("/api/me")).status, 401, "ikinci adımdan geçmemiş eski oturum kapanır");
      assert.equal((await a.get("/api/me")).status, 200);
    });

    it("parola tek başına oturum açmaz; doğru kod açar; aynı kod ikinci kez geçmez", async () => {
      sifirla();
      const o = await adim1();
      assert.deepEqual([o.r.status, o.r.json], [200, { twoFactorRequired: true }]);
      assert.equal(g.cerez(o.r, "bv_oturum"), "");
      assert.match(o.r.setCookies.join(), /bv_iki=[^;]+;.*HttpOnly/i);
      assert.equal((await o.x.get("/api/me")).status, 401);
      const k = kod();
      assert.equal((await adim2(o, k)).status, 200);
      assert.equal((await o.x.get("/api/me")).json.user.email, "iki@gmail.com");
      assert.equal((await adim2(o, k)).status, 410, "bekleyen giriş tek kullanımlık");
      assert.equal((await adim2(await adim1(), k)).status, 400, "aynı kod yeniden kullanılamaz");
    });

    it("çerezsiz ya da uydurma çerezle ikinci adıma girilmez", async () => {
      for (const c of ["", "bv_iki=uydurma-anahtar-degeri"]) assert.equal((await adim2({ x: g.s.agent(), c }, kod())).status, 410);
    });

    it("Google girişi de ikinci adımı atlatmaz", async () => {
      sifirla();
      const r = await g.giris("sub-iki", "iki@gmail.com");
      assert.deepEqual([nereye(r), g.cerez(r, "bv_oturum")], ["/giris.html?adim=iki", ""]);
      const y = await adim2({ x: g.s.agent(), c: g.cerez(r, "bv_iki") }, kod());
      assert.deepEqual([y.status, y.json.returnTo], [200, "/hesap.html"]);
    });

    it("parola sıfırlama ikinci adımı kapatmaz", async () => {
      sifirla();
      const x = g.s.agent();
      await x.post("/api/auth/password-reset/request", { email: "iki@gmail.com" });
      const m = g.s.db.prepare("SELECT body FROM dev_mail_outbox WHERE to_email = 'iki@gmail.com' ORDER BY id DESC").all().map((y) => y.body.match(/\n\n(\d{6})\n\n/)?.[1]).find(Boolean);
      assert.equal((await x.post("/api/auth/password-reset/confirm", { email: "iki@gmail.com", code: m, password: P })).status, 200);
      const o = await adim1();
      assert.deepEqual(o.r.json, { twoFactorRequired: true });
      a = o.x;
      assert.equal((await adim2(o, kod())).status, 200);
    });

    it("kurtarma kodu bir kez geçer", async () => {
      assert.equal((await adim2(await adim1(), kodlar[0].toLowerCase())).status, 200);
      assert.equal((await adim2(await adim1(), kodlar[0])).status, 400);
      assert.equal((await a.get("/api/me/security")).json.twoFactor.recoveryCodesLeft, 9);
    });

    it("yanlış kod denemesi 5'te kilitlenir", async () => {
      const b = await yeniKullanici(g.s, "kilit@ornek.test");
      const k = await b.post("/api/me/two-factor/setup", { password: P });
      const onceki = gizli; gizli = coz(k.json.secret);
      await b.post("/api/me/two-factor/enable", { code: kod() });
      const x = g.s.agent(); const r = await x.login("kilit@ornek.test", P); const o = { x, c: g.cerez(r, "bv_iki") };
      const d = []; for (let i = 0; i < 5; i++) d.push((await adim2(o, "000000")).status);
      assert.deepEqual(d, [400, 400, 400, 400, 400]);
      assert.equal((await adim2(o, kod(1))).status, 410);
      const r2 = await x.login("kilit@ornek.test", P);
      assert.equal((await adim2({ x, c: g.cerez(r2, "bv_iki") }, kod(1))).status, 429, "yeni girişle de sıfırlanmaz");
      gizli = onceki;
    });

    it("kapatmak parola ve kod ister; kapanınca giriş tek adıma döner", async () => {
      sifirla();
      assert.equal((await a.post("/api/me/two-factor/disable", { password: P, code: "000000" })).status, 400);
      assert.equal((await a.post("/api/me/two-factor/disable", { password: "yanlis", code: kod() })).status, 400);
      const y = await a.post("/api/me/two-factor/recovery-codes", { password: P, code: kod() });
      assert.equal(y.json.recoveryCodes.length, 10);
      assert.equal((await a.post("/api/me/two-factor/disable", { password: P, code: y.json.recoveryCodes[3] })).json.twoFactor.enabled, false);
      assert.ok((await adim1()).r.json.csrfToken);
      assert.equal(g.s.db.prepare("SELECT (SELECT count(*) FROM user_totp t JOIN users u ON u.id = t.user_id WHERE u.email = 'iki@gmail.com') + (SELECT count(*) FROM user_recovery_codes c JOIN users u ON u.id = c.user_id WHERE u.email = 'iki@gmail.com') AS n").get().n, 0);
    });
  });
});
