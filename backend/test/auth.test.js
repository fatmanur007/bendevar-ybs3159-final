/* Kayıt, doğrulama, giriş, çıkış, parola sıfırlama ve parola değiştirme: gerçek HTTP üzerinden */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEMO_PAROLA, sonKod, startTestServer, yeniKullanici, KVKK } from "./helpers.js";

let s;
before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s.close();
});

const kutu = async (email) =>
  (await fetch(`${s.base}/api/dev/mailbox?to=${encodeURIComponent(email)}`).then((r) => r.json())).messages;

describe("kayıt ve e-posta doğrulama", () => {
  it("kayıt 202 döner, parola argon2id ile saklanır, doğrulama kodu posta kutusuna düşer", async () => {
    const a = s.agent();
    const r = await a.post("/api/auth/register", { email: "  Yeni@Ornek.test ", password: "Uzun-ve-guvenli-parola-1", displayName: "Yeni Kişi", ...KVKK });
    assert.equal(r.status, 202);
    assert.match(r.json.message, /gerçek e-posta gönderimi kapalı/);
    const u = s.db.prepare("SELECT email, password_hash, email_verified_at FROM users WHERE email = 'yeni@ornek.test'").get();
    assert.ok(u, "e-posta küçük harfe ve kırpılmış biçime çevrilmeli");
    assert.match(u.password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    assert.ok(!u.password_hash.includes("Uzun-ve-guvenli-parola-1"));
    assert.equal(u.email_verified_at, null);
    const kod = await sonKod(s.base, "yeni@ornek.test", "doğrula");
    assert.match(kod, /^\d{6}$/);
    const t = s.db.prepare("SELECT c.* FROM email_verification_codes c JOIN users u ON u.id = c.user_id WHERE u.email = 'yeni@ornek.test'").get();
    assert.match(t.code_hash, /^\$argon2id\$/, "kod veri tabanında ham hâliyle durmaz");
    assert.equal(Date.parse(t.expires_at) - Date.parse(t.created_at), 5 * 60 * 1000, "5 dakika geçerli");
  });

  it("doğrulanmamış hesap giriş yapamaz (parola doğruysa 403)", async () => {
    const r = await s.agent().login("yeni@ornek.test", "Uzun-ve-guvenli-parola-1");
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, "EMAIL_NOT_VERIFIED");
    assert.equal(r.setCookies.length, 0);
  });

  it("kod tek kullanımlıktır", async () => {
    const kod = await sonKod(s.base, "yeni@ornek.test", "doğrula");
    const a = s.agent();
    assert.equal((await a.post("/api/auth/verify-email", { email: "yeni@ornek.test", code: kod })).status, 200);
    const tekrar = await a.post("/api/auth/verify-email", { email: "yeni@ornek.test", code: kod });
    assert.equal(tekrar.status, 400);
    assert.equal(tekrar.json.error.code, "TOKEN_INVALID");
    assert.equal((await a.login("yeni@ornek.test", "Uzun-ve-guvenli-parola-1")).status, 200);
  });

  it("süresi dolmuş doğrulama kodu reddedilir; yeni kod eskisini geçersiz kılar", async () => {
    const a = s.agent();
    await a.post("/api/auth/register", { email: "sure@ornek.test", password: "Uzun-ve-guvenli-parola-1", displayName: "Süre", ...KVKK });
    const ilk = await sonKod(s.base, "sure@ornek.test", "doğrula");
    s.db.prepare("UPDATE email_verification_codes SET created_at = '1999-12-31T00:00:00.000Z', expires_at = '2000-01-01T00:00:00.000Z'").run();
    assert.equal((await a.post("/api/auth/verify-email", { email: "sure@ornek.test", code: ilk })).status, 400);

    assert.equal((await a.post("/api/auth/resend-verification", { email: "sure@ornek.test" })).status, 202);
    const ikinci = await sonKod(s.base, "sure@ornek.test", "doğrula");
    assert.notEqual(ikinci, ilk);
    assert.equal((await a.post("/api/auth/verify-email", { email: "sure@ornek.test", code: ikinci })).status, 200);
  });

  it("var olan e-postayla kayıt aynı yanıtı verir, yeni hesap açmaz, sahibine bilgi gider", async () => {
    const once = s.db.prepare("SELECT count(*) AS n FROM users").get().n;
    const r = await s.agent().post("/api/auth/register", { email: "ayse@demo.bendevar.test", password: "Baska-bir-uzun-parola-1", displayName: "Taklit", ...KVKK });
    assert.equal(r.status, 202);
    assert.match(r.json.message, /gerçek e-posta gönderimi kapalı/);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM users").get().n, once);
    assert.match((await kutu("ayse@demo.bendevar.test"))[0].subject, /zaten hesabın var/);
    assert.equal((await s.agent().login("ayse@demo.bendevar.test", "Baska-bir-uzun-parola-1")).status, 401, "parola değişmedi");
  });

  it("alan hataları Türkçe ve alan adına göre döner", async () => {
    const r = await s.agent().post("/api/auth/register", { email: "gecersiz", password: "kisa", displayName: "A", ...KVKK });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "VALIDATION");
    assert.deepEqual(Object.keys(r.json.error.fields).sort(), ["displayName", "email", "password"]);
    assert.match(r.json.error.fields.password, /en az 12 karakter/);
  });

  it("parola e-posta adresiyle aynı olamaz; eksik alan 400", async () => {
    const r = await s.agent().post("/api/auth/register", { email: "ayni1@ornek.test", password: "Ayni1@ornek.test", displayName: "Aynı", ...KVKK });
    assert.equal(r.status, 400);
    assert.match(r.json.error.fields.password, /aynı olamaz/);
    assert.equal((await s.agent().post("/api/auth/register", { email: "eksik@ornek.test" })).status, 400);
  });
});

describe("giriş, oturum ve çıkış", () => {
  it("yanlış parola ve olmayan hesap aynı genel mesajı verir", async () => {
    const yanlis = await s.agent().login("ayse@demo.bendevar.test", "Yanlis-parola-12345");
    const yok = await s.agent().login("kimse@ornek.test", "Yanlis-parola-12345");
    for (const r of [yanlis, yok]) {
      assert.equal(r.status, 401);
      assert.deepEqual(r.json, { error: { code: "INVALID_CREDENTIALS", message: "E-posta veya parola hatalı." } });
    }
  });

  it("giriş güvenli oturum çerezi yazar; belirteç veri tabanında yalnız özetiyle durur", async () => {
    const a = s.agent();
    const r = await a.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    assert.equal(r.status, 200);
    assert.equal(r.json.user.email, "ayse@demo.bendevar.test");
    assert.deepEqual(r.json.user.roles, []);
    assert.equal(r.json.csrfToken.length, 43);
    const cerez = r.setCookies.find((c) => c.startsWith("bv_oturum="));
    assert.match(cerez, /; HttpOnly/i);
    assert.match(cerez, /; SameSite=Lax/i);
    assert.match(cerez, /; Path=\//i);
    assert.match(cerez, /; Max-Age=604800/i);
    assert.doesNotMatch(cerez, /; Secure/i, "yerel test http üzerinde çalışır; üretimde Secure (static.test.js)");
    const satir = s.db.prepare("SELECT token_hash FROM sessions WHERE token_hash = ?").get(a.cookie);
    assert.equal(satir, undefined, "ham belirteç veri tabanında yok");
    assert.equal((await a.get("/api/me")).status, 200);
  });

  it("oturum bilgisi ve CSRF belirteci", async () => {
    const anonim = await s.agent().get("/api/auth/session");
    assert.deepEqual(anonim.json, { authenticated: false });
    const a = s.agent();
    const g = await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const o = await a.get("/api/auth/session");
    assert.equal(o.json.authenticated, true);
    assert.equal(o.json.csrfToken, g.json.csrfToken);
    assert.equal(o.json.user.displayName, "Mert (demo)");
  });

  it("çıkış CSRF belirteci ister, oturumu sunucuda kapatır ve çerezi siler", async () => {
    const a = s.agent();
    await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const eskiCerez = a.cookie;
    const csrfsiz = await a.post("/api/auth/logout", undefined, { withCsrf: false });
    assert.equal(csrfsiz.status, 403);
    assert.equal(csrfsiz.json.error.code, "CSRF");
    const r = await a.post("/api/auth/logout");
    assert.equal(r.status, 204);
    assert.ok(r.setCookies.some((c) => /^bv_oturum=;/.test(c) && /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c)));
    assert.equal((await a.get("/api/me")).status, 401);
    a.cookie = eskiCerez; // çalınmış eski çerez de artık işe yaramaz
    assert.equal((await a.get("/api/me")).status, 401);
  });

  it("yeniden girişte eski oturum kapanır", async () => {
    const a = s.agent();
    await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const eski = a.cookie;
    await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    assert.notEqual(a.cookie, eski);
    const b = s.agent();
    b.cookie = eski;
    assert.equal((await b.get("/api/me")).status, 401);
  });

  it("aynı e-postayla 5 hatalı denemeden sonra doğru parola da 429 alır", async () => {
    await yeniKullanici(s, "kilit@ornek.test");
    for (let i = 0; i < 5; i++) assert.equal((await s.agent().login("kilit@ornek.test", "Yanlis-parola-12345")).status, 401);
    const r = await s.agent().login("kilit@ornek.test", "Uzun-ve-guvenli-parola-1");
    assert.equal(r.status, 429);
    assert.equal(r.json.error.code, "RATE_LIMITED");
    assert.equal((await s.agent().login("ayse@demo.bendevar.test", DEMO_PAROLA)).status, 200, "başka hesap etkilenmez");
  });

  it("askıya alınmış hesap giriş yapamaz, açık oturumu düşer", async () => {
    const a = await yeniKullanici(s, "aski@ornek.test");
    s.db.prepare("UPDATE users SET status = 'suspended' WHERE email = 'aski@ornek.test'").run();
    assert.equal((await a.get("/api/me")).status, 401);
    assert.equal((await s.agent().login("aski@ornek.test", "Uzun-ve-guvenli-parola-1")).status, 401);
  });
});

describe("parola sıfırlama ve değiştirme", () => {
  it("olmayan hesap için de 202 döner ve e-posta gönderilmez", async () => {
    const r = await s.agent().post("/api/auth/password-reset/request", { email: "olmayan@ornek.test" });
    assert.equal(r.status, 202);
    assert.equal((await kutu("olmayan@ornek.test")).length, 0);
  });

  it("sıfırlama: zayıf parola reddedilir, başarılı sıfırlama bütün oturumları kapatır, kod tek kullanımlıktır", async () => {
    const acik = await yeniKullanici(s, "sifirla@ornek.test", "Eski-uzun-parola-1");
    assert.equal((await acik.get("/api/me")).status, 200);

    const a = s.agent();
    assert.equal((await a.post("/api/auth/password-reset/request", { email: "sifirla@ornek.test" })).status, 202);
    const kod = await sonKod(s.base, "sifirla@ornek.test", "sıfırlama");
    assert.ok(kod);

    const zayif = await a.post("/api/auth/password-reset/confirm", { email: "sifirla@ornek.test", code: kod, password: "kisa" });
    assert.equal(zayif.status, 400);
    assert.ok(zayif.json.error.fields.password);

    const r = await a.post("/api/auth/password-reset/confirm", { email: "sifirla@ornek.test", code: kod, password: "Yeni-uzun-parola-2" });
    assert.equal(r.status, 200);
    assert.equal((await acik.get("/api/me")).status, 401, "eski oturum kapandı");
    assert.equal((await s.agent().login("sifirla@ornek.test", "Eski-uzun-parola-1")).status, 401);
    assert.equal((await s.agent().login("sifirla@ornek.test", "Yeni-uzun-parola-2")).status, 200);
    assert.equal((await a.post("/api/auth/password-reset/confirm", { email: "sifirla@ornek.test", code: kod, password: "Ucuncu-uzun-parola-1" })).status, 400);
    assert.match((await kutu("sifirla@ornek.test"))[0].subject, /parolan değiştirildi/);
  });

  it("süresi dolmuş sıfırlama kodu ve yeni kodla geçersizleşen eski kod reddedilir", async () => {
    await yeniKullanici(s, "sifirla2@ornek.test");
    const a = s.agent();
    await a.post("/api/auth/password-reset/request", { email: "sifirla2@ornek.test" });
    const ilk = await sonKod(s.base, "sifirla2@ornek.test", "sıfırlama");
    await a.post("/api/auth/password-reset/request", { email: "sifirla2@ornek.test" });
    const ikinci = await sonKod(s.base, "sifirla2@ornek.test", "sıfırlama");
    assert.equal((await a.post("/api/auth/password-reset/confirm", { email: "sifirla2@ornek.test", code: ilk, password: "Yeni-uzun-parola-3" })).status, 400);
    s.db.prepare("UPDATE password_reset_codes SET created_at = '1999-01-01T00:00:00.000Z', expires_at = '1999-01-01T00:05:00.000Z'").run();
    assert.equal((await a.post("/api/auth/password-reset/confirm", { email: "sifirla2@ornek.test", code: ikinci, password: "Yeni-uzun-parola-3" })).status, 400);
  });

  it("parola değiştirme mevcut parolayı ister ve diğer oturumları kapatır", async () => {
    const a = await yeniKullanici(s, "degistir@ornek.test", "Ilk-uzun-parola-1");
    const b = s.agent();
    await b.login("degistir@ornek.test", "Ilk-uzun-parola-1");

    const yanlis = await a.post("/api/me/password", { currentPassword: "Yanlis-parola-xx-1", newPassword: "Ikinci-uzun-parola-1" });
    assert.equal(yanlis.status, 400);
    assert.ok(yanlis.json.error.fields.currentPassword);

    const r = await a.post("/api/me/password", { currentPassword: "Ilk-uzun-parola-1", newPassword: "Ikinci-uzun-parola-1" });
    assert.equal(r.status, 200);
    assert.equal((await a.get("/api/me")).status, 200, "bu oturum kalır");
    assert.equal((await b.get("/api/me")).status, 401, "diğer oturum kapanır");
  });
});

describe("hız sınırı (IP başına)", () => {
  it("sınır aşılınca 429 ve Retry-After döner", async () => {
    const k = await startTestServer({ seed: false, env: { RATE_LIMIT_AUTH_MAX: "3" } });
    try {
      const a = k.agent();
      for (let i = 0; i < 3; i++) assert.equal((await a.post("/api/auth/password-reset/request", { email: "x@ornek.test" })).status, 202);
      const r = await a.post("/api/auth/password-reset/request", { email: "x@ornek.test" });
      assert.equal(r.status, 429);
      assert.equal(r.json.error.code, "RATE_LIMITED");
      assert.ok(Number(r.headers.get("retry-after")) > 0);
    } finally {
      await k.close();
    }
  });
});
