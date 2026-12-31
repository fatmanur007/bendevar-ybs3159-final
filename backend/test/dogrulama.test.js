/* 6 haneli e-posta kodları: hesap doğrulama ve parola sıfırlama (2026-12-23). Dış ağa çıkılmaz: sahte sağlayıcı ya da 127.0.0.1'deki sahte SMTP. */

import assert from "node:assert/strict";
import net from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";
import { loadConfig } from "../config.js";
import { gmailKimlikPostasi, gonderilebilirAdres } from "../lib/eposta-gmail.js";
import { KVKK, startTestServer } from "./helpers.js";

const PAROLA = "Uzun-ve-guvenli-parola-1";
const kisi = (email, ek = {}) => ({ email, password: PAROLA, displayName: "Deneme Kişi", ...KVKK, ...ek });
const koduAl = (ileti) => ileti.text.match(/\n\n(\d{6})\n\n/)?.[1] ?? null;
const baskaKod = (kod) => String((Number(kod) + 1) % 1_000_000).padStart(6, "0");

describe("gerçek gönderim açıkken kayıt", () => {
  const gidenler = [];
  let ariza = null;
  let s;
  before(async () => {
    s = await startTestServer({
      kimlikPostasi: { async gonder(ileti) { if (ariza) throw ariza; gidenler.push(ileti); } },
    });
  });
  after(() => s.close());
  beforeEach(() => { ariza = null; gidenler.length = 0; });
  const kayitSayisi = (email) => s.db.prepare("SELECT count(*) AS n FROM users WHERE email = ?").get(email).n;

  it("kod kişinin kendi adresine gider; yerel kutuya ve yanıta yazılmaz; doğrulayınca giriş açılır", async () => {
    const a = s.agent();
    const r = await a.post("/api/auth/register", kisi("a@posta-ornek.com"));
    assert.equal(r.status, 202, r.text);
    assert.equal(r.json.delivery, "email");
    assert.equal(gidenler.length, 1);
    assert.equal(gidenler[0].to, "a@posta-ornek.com");
    const kod = koduAl(gidenler[0]);
    assert.match(kod, /^\d{6}$/);
    assert.ok(gidenler[0].html.includes(kod));
    assert.ok(!r.text.includes(kod));
    assert.ok(!gidenler[0].text.includes("Deneme Kişi"), "forma yazılan ad iletiye konmaz");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox WHERE to_email = 'a@posta-ornek.com'").get().n, 0);
    assert.equal((await a.login("a@posta-ornek.com", PAROLA)).status, 403);
    assert.equal((await a.post("/api/auth/verify-email", { email: " A@posta-ornek.com ", code: `${kod.slice(0, 3)} ${kod.slice(3)}` })).status, 200);
    assert.equal((await a.login("a@posta-ornek.com", PAROLA)).status, 200);
    assert.equal((await a.post("/api/auth/verify-email", { email: "a@posta-ornek.com", code: kod })).status, 400, "ikinci kullanım yok");
  });

  it("gönderim başarısızsa başarı dönmez; hizmet düzelince hemen yeniden kayıt olunur", async () => {
    ariza = Object.assign(new Error("x"), { code: "ESOCKET", kalici: false, belirsiz: true });
    const r = await s.agent().post("/api/auth/register", kisi("b@posta-ornek.com"));
    assert.equal(r.status, 502);
    assert.equal(r.json.error.code, "EMAIL_SEND_FAILED");
    assert.match(r.json.error.message, /gönderemedik/);
    const y = await s.agent().post("/api/auth/resend-verification", { email: "b@posta-ornek.com" });
    assert.equal(y.status, 502);
    ariza = null;
    assert.equal((await s.agent().post("/api/auth/register", kisi("b@posta-ornek.com", { password: "Ikinci-uzun-parola-1" }))).status, 202);
    assert.equal(kayitSayisi("b@posta-ornek.com"), 1);
    const a = s.agent();
    assert.equal((await a.post("/api/auth/verify-email", { email: "b@posta-ornek.com", code: koduAl(gidenler[0]) })).status, 200);
    assert.equal((await a.login("b@posta-ornek.com", "Ikinci-uzun-parola-1")).status, 200, "son yazılan parola geçerli");
  });

  it("sunucu adresi kalıcı reddederse e-posta alanında hata; ayrılmış alan adına gönderilmez", async () => {
    ariza = Object.assign(new Error("x"), { code: "EENVELOPE", kalici: true, belirsiz: false });
    const r = await s.agent().post("/api/auth/register", kisi("c@posta-ornek.com"));
    assert.equal(r.status, 400);
    assert.match(r.json.error.fields.email, /kabul etmedi/);
    ariza = null;
    const t = await s.agent().post("/api/auth/register", kisi("c@demo.bendevar.test"));
    assert.equal(t.status, 400);
    assert.match(t.json.error.fields.email, /gönderilemiyor/);
    assert.equal(gidenler.length, 0);
    assert.equal(kayitSayisi("c@demo.bendevar.test"), 0);
  });

  it("beş yanlış denemeden sonra doğru kod da geçmez; aynı anda gelen denemeler sınırı aşamaz; yeni kod çalışır", async () => {
    const e = "d@posta-ornek.com";
    await s.agent().post("/api/auth/register", kisi(e));
    const kod = koduAl(gidenler[0]);
    const dene = (code) => s.agent().post("/api/auth/verify-email", { email: e, code });
    const y = await Promise.all(Array.from({ length: 8 }, () => dene(baskaKod(kod))));
    assert.ok(y.every((r) => r.status === 400));
    assert.equal(s.db.prepare("SELECT attempts FROM email_verification_codes c JOIN users u ON u.id = c.user_id WHERE u.email = ?").get(e).attempts, 5);
    assert.equal((await dene(kod)).status, 400);
    assert.equal((await s.agent().post("/api/auth/resend-verification", { email: e })).status, 202);
    assert.equal((await dene(koduAl(gidenler[1]))).status, 200);
  });

  it("süresi dolan kod reddedilir; başkasının kodu ve kayıtsız adres aynı hatayı alır", async () => {
    const e = "e@posta-ornek.com";
    await s.agent().post("/api/auth/register", kisi(e));
    const kod = koduAl(gidenler[0]);
    const dene = (email) => s.agent().post("/api/auth/verify-email", { email, code: kod });
    const yok = await dene("yok@posta-ornek.com");
    s.db.prepare("UPDATE email_verification_codes SET created_at = '1999-01-01T00:00:00.000Z', expires_at = '1999-01-01T00:05:00.000Z'").run();
    const eski = await dene(e);
    assert.equal(eski.status, 400);
    assert.deepEqual(eski.json, yok.json);
  });

  it("doğrulanmış adresle kayıtta kod değil bilgi gider, yanıt aynıdır, parola değişmez", async () => {
    const r = await s.agent().post("/api/auth/register", kisi("a@posta-ornek.com", { password: "Saldirgan-parolasi-1" }));
    assert.equal(r.status, 202);
    assert.match(gidenler[0].subject, /zaten hesabın var/);
    assert.equal(koduAl(gidenler[0]), null);
    const yeni = await s.agent().post("/api/auth/register", kisi("f@posta-ornek.com"));
    assert.deepEqual(r.json, yeni.json);
    assert.equal((await s.agent().login("a@posta-ornek.com", "Saldirgan-parolasi-1")).status, 401);
  });

  it("parola sıfırlama: kod kişinin adresine gider, parola değişir, oturumlar kapanır, bilgi iletisi gönderilir", async () => {
    const e = "a@posta-ornek.com";
    const acik = s.agent();
    assert.equal((await acik.login(e, PAROLA)).status, 200);
    const a = s.agent();
    const r = await a.post("/api/auth/password-reset/request", { email: e });
    assert.equal(r.status, 202, r.text);
    assert.equal(r.json.delivery, "email");
    const kod = koduAl(gidenler[0]);
    assert.equal(gidenler[0].to, e);
    assert.match(gidenler[0].subject, /sıfırlama/);
    assert.ok(!r.text.includes(kod));
    const onayla = (code, password = "Sifirlanmis-uzun-parola-1", email = e) => a.post("/api/auth/password-reset/confirm", { email, code, password });
    for (let i = 0; i < 6; i++) assert.equal((await onayla(kod, "kisa")).json.error.code, "VALIDATION"); // hak harcamaz
    assert.equal((await onayla(baskaKod(kod))).status, 400);
    assert.equal((await onayla(kod, undefined, "b@posta-ornek.com")).status, 400, "kod başka hesapta geçmez");
    assert.equal((await acik.get("/api/me")).status, 200, "yanlış denemeler oturumu etkilemez");
    assert.equal((await onayla(kod)).status, 200);
    assert.equal((await acik.get("/api/me")).status, 401);
    assert.equal((await a.login(e, PAROLA)).status, 401);
    assert.equal((await a.login(e, "Sifirlanmis-uzun-parola-1")).status, 200);
    assert.equal((await onayla(kod)).status, 400, "ikinci kullanım yok");
    assert.match(gidenler.at(-1).subject, /parolan değiştirildi/);
  });

  it("parola sıfırlama: beş yanlış denemede kod kapanır; doğrulama kodu parola değiştiremez", async () => {
    const e = "n@posta-ornek.com";
    await s.agent().post("/api/auth/register", kisi(e));
    const dogrulamaKodu = koduAl(gidenler[0]);
    const onayla = (code) => s.agent().post("/api/auth/password-reset/confirm", { email: e, code, password: "Sifirlanmis-uzun-parola-1" });
    assert.equal((await onayla(dogrulamaKodu)).status, 400);
    await s.agent().post("/api/auth/password-reset/request", { email: e });
    const kod = koduAl(gidenler[1]);
    await Promise.all(Array.from({ length: 7 }, () => onayla(baskaKod(kod))));
    assert.equal((await onayla(kod)).status, 400);
    assert.equal((await s.agent().login(e, PAROLA)).status, 403, "eski parola geçerli");
  });

  it("parola sıfırlama: gönderim hatası gizlenmez; kayıtsız adrese ileti gitmez, yanıt aynıdır", async () => {
    ariza = Object.assign(new Error("x"), { code: "ESOCKET", kalici: false, belirsiz: true });
    const h = await s.agent().post("/api/auth/password-reset/request", { email: "f@posta-ornek.com" });
    assert.equal(h.status, 502);
    ariza = null;
    const var1 = await s.agent().post("/api/auth/password-reset/request", { email: "f@posta-ornek.com" });
    const yok = await s.agent().post("/api/auth/password-reset/request", { email: "hicyok@posta-ornek.com" });
    assert.equal(yok.status, 202);
    assert.deepEqual(yok.json, var1.json);
    assert.deepEqual(gidenler.map((i) => i.to), ["f@posta-ornek.com"]);
  });

  it("saatte aynı adrese en çok beş kod; kayıtsız adreste de aynı", async () => {
    for (const e of ["g@posta-ornek.com", "kayitsiz@posta-ornek.com"]) {
      if (e[0] === "g") await s.agent().post("/api/auth/register", kisi(e));
      const n = e[0] === "g" ? 4 : 5;
      for (let i = 0; i < n; i++) assert.equal((await s.agent().post("/api/auth/resend-verification", { email: e })).status, 202);
      const r = await s.agent().post("/api/auth/resend-verification", { email: e });
      assert.equal(r.status, 429);
      assert.equal(r.json.error.code, "RESEND_LIMIT");
    }
    assert.ok(gidenler.every((i) => i.to !== "kayitsiz@posta-ornek.com"));
  });
});

it("yeniden göndermeden önce bekleme süresi ve günlük toplam sınır", async () => {
  const gidenler = [];
  const s = await startTestServer({ seed: false, env: { EMAIL_RESEND_SECONDS: "", EMAIL_DAILY_MAX: "2" }, kimlikPostasi: { async gonder(i) { gidenler.push(i); } } });
  try {
    const r = await s.agent().post("/api/auth/register", kisi("h@posta-ornek.com"));
    assert.equal(r.json.resendAfterSeconds, 60);
    const b = await s.agent().post("/api/auth/resend-verification", { email: "h@posta-ornek.com" });
    assert.equal(b.status, 429);
    assert.match(b.json.error.message, /\d+ saniye bekle/);
    assert.equal((await s.agent().post("/api/auth/register", kisi("i@posta-ornek.com"))).status, 202);
    assert.equal((await s.agent().post("/api/auth/register", kisi("j@posta-ornek.com"))).status, 503);
    assert.equal(gidenler.length, 2);
  } finally {
    await s.close();
  }
});

it("gerçek gönderim kapalıysa yanıt bunu açıkça söyler", async () => {
  const s = await startTestServer({ seed: false });
  try {
    const r = await s.agent().post("/api/auth/register", kisi("k@ornek.test"));
    assert.equal(r.json.delivery, "dev");
    assert.match(r.json.message, /gerçek e-posta gönderimi kapalı/);
  } finally {
    await s.close();
  }
});

it("kimlik postası SMTP'de alıcıya gider; ret ve kopma hata olur; ayrılmış adresler elenir", async () => {
  const komutlar = [];
  let rcpt = "250 OK";
  const sunucu = net.createServer((c) => {
    let veri = false;
    let t = "";
    c.on("error", () => {});
    c.write("220 sahte\r\n");
    c.on("data", (d) => {
      t += d;
      for (let n; (n = t.indexOf("\r\n")) >= 0; ) {
        const satir = t.slice(0, n);
        t = t.slice(n + 2);
        if (veri) { if (satir === ".") { veri = false; c.write("250 kabul\r\n"); } continue; }
        komutlar.push(satir);
        const k = satir.split(" ")[0];
        if (k === "EHLO") c.write("250-sahte\r\n250 AUTH PLAIN\r\n");
        else if (k === "AUTH") c.write("235 ok\r\n");
        else if (k === "RCPT") c.write(rcpt + "\r\n");
        else if (k === "DATA") { veri = true; c.write("354 go\r\n"); }
        else c.write("250 OK\r\n");
      }
    });
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  const p = gmailKimlikPostasi({ kullanici: "gonderen@posta-ornek.com", parola: "abcdefghijklmnop", baglanti: { host: "127.0.0.1", port: sunucu.address().port, secure: false } });
  const ileti = { to: "alici@posta-ornek.com", subject: "s", text: "t", html: "<p>t</p>" };
  try {
    await p.gonder(ileti);
    assert.ok(komutlar.includes("RCPT TO:<alici@posta-ornek.com>"));
    rcpt = "550 yok";
    await assert.rejects(p.gonder(ileti), (h) => h.kalici === true && !h.message.includes("alici"));
    await assert.rejects(p.gonder({ ...ileti, to: "x@demo.bendevar.test" }), { code: "EENVELOPE" });
  } finally {
    sunucu.close();
  }
  await assert.rejects(p.gonder(ileti), (h) => h.kalici === false);
  assert.equal(gonderilebilirAdres("ad@gmail.com"), true);
  for (const e of ["a@example.com", "a@x.invalid", "a@localhost", "a b@gmail.com", "a@gmail.com>\r\nBcc: x@y.com"]) assert.equal(gonderilebilirAdres(e), false, e);
});

it("üretimde e-posta kapalıysa kayıt 503 döner, hesap açılmaz", async () => {
  const { buildApp } = await import("../app.js");
  const { openDatabase } = await import("../../database/database.js");
  const { migrateUp } = await import("../../database/migrate.js");
  const config = loadConfig({ NODE_ENV: "production", APP_ORIGIN: "https://ornek.com", DATABASE_PATH: ":memory:", UPLOAD_DIR: "database/data/uploads", LOG_LEVEL: "silent" });
  const db = openDatabase(":memory:");
  migrateUp(db, { environment: "production" });
  const app = await buildApp({ config, db });
  try {
    const r = await app.inject({ method: "POST", url: "/api/auth/register", headers: { origin: "https://ornek.com" }, payload: kisi("l@posta-ornek.com") });
    assert.equal(r.statusCode, 503, r.body);
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n, 0);
  } finally {
    await app.close();
    db.close();
  }
});
