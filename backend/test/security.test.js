/* CSRF, köken denetimi, içerik türü, oturum süreleri, önbellek ve hata gövdeleri */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { sha256Hex } from "../lib/util.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

let s;
before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s.close();
});

const ADRES = { label: "İş", line1: "Deneme Sokak 3", neighborhood: "Moda", district: "Kadıköy", city: "İstanbul" };

async function ayse() {
  const a = s.agent();
  await a.login("ayse@demo.bendevar.test", DEMO_PAROLA);
  return a;
}

describe("CSRF", () => {
  it("oturumlu durum değiştiren istek X-CSRF-Token olmadan ya da yanlışıyla 403 alır", async () => {
    const a = await ayse();
    const yok = await a.post("/api/me/addresses", ADRES, { withCsrf: false });
    assert.equal(yok.status, 403);
    assert.equal(yok.json.error.code, "CSRF");
    const yanlis = await a.post("/api/me/addresses", ADRES, { headers: { "x-csrf-token": "x".repeat(43) } });
    assert.equal(yanlis.status, 403);
    const baskaOturum = await (async () => {
      const m = s.agent();
      await m.login("mert@demo.bendevar.test", DEMO_PAROLA);
      return m.csrf;
    })();
    assert.equal((await a.post("/api/me/addresses", ADRES, { headers: { "x-csrf-token": baskaOturum } })).status, 403, "başka oturumun belirteci geçmez");
    assert.equal((await a.post("/api/me/addresses", ADRES)).status, 201);
  });

  it("yabancı Origin ve çapraz site Sec-Fetch-Site reddedilir (giriş dahil)", async () => {
    const a = s.agent();
    const r1 = await a.post("/api/auth/login", { email: "ayse@demo.bendevar.test", password: DEMO_PAROLA }, { headers: { origin: "https://kotu.example" } });
    assert.equal(r1.status, 403);
    assert.equal(r1.json.error.code, "CSRF");
    const r2 = await a.post("/api/auth/login", { email: "ayse@demo.bendevar.test", password: DEMO_PAROLA }, { headers: { "sec-fetch-site": "cross-site" } });
    assert.equal(r2.status, 403);
    const r3 = await a.post("/api/auth/login", { email: "ayse@demo.bendevar.test", password: DEMO_PAROLA }, { headers: { origin: s.base, "sec-fetch-site": "same-origin" } });
    assert.equal(r3.status, 200, "aynı köken kabul edilir");
  });

  it("JSON olmayan gövde (çapraz site formlarının gönderebildiği türler) 415 alır", async () => {
    for (const tur of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"]) {
      const r = await s.agent().post("/api/auth/login", "email=a&password=b", { headers: { "content-type": tur } });
      assert.equal(r.status, 415, tur);
      assert.equal(r.json.error.code, "UNSUPPORTED_MEDIA_TYPE");
    }
  });

  it("çok büyük gövde 413 alır", async () => {
    const r = await s.agent().post("/api/auth/login", { email: "a@b.test", password: "x".repeat(20000) });
    assert.equal(r.status, 413);
  });
});

describe("oturum süreleri ve bütünlüğü", () => {
  it("24 saat hareketsiz oturum düşer", async () => {
    const a = await ayse();
    s.db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(new Date(Date.now() - 25 * 3600e3).toISOString(), sha256Hex(a.cookie));
    assert.equal((await a.get("/api/me")).status, 401);
    assert.ok(s.db.prepare("SELECT revoked_at FROM sessions WHERE token_hash = ?").get(sha256Hex(a.cookie)).revoked_at);
  });

  it("mutlak ömrü dolan oturum düşer", async () => {
    const a = await ayse();
    s.db.prepare("UPDATE sessions SET created_at = '2000-01-01T00:00:00.000Z', expires_at = '2000-01-08T00:00:00.000Z' WHERE token_hash = ?").run(sha256Hex(a.cookie));
    assert.equal((await a.get("/api/me")).status, 401);
  });

  it("uydurma ya da değiştirilmiş çerez oturum açmaz", async () => {
    const a = await ayse();
    const b = s.agent();
    b.cookie = a.cookie.slice(0, -1) + (a.cookie.endsWith("A") ? "B" : "A");
    assert.equal((await b.get("/api/me")).status, 401);
    b.cookie = "x".repeat(43);
    assert.equal((await b.get("/api/me")).status, 401);
  });
});

describe("yanıt başlıkları ve hata gövdeleri", () => {
  it("API yanıtları önbelleğe alınmaz ve güvenlik başlıkları taşır", async () => {
    const r = await s.agent().get("/api/health");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { status: "ok" });
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
    assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(r.headers.get("strict-transport-security"), null, "HSTS yalnız üretimde");
    assert.equal(r.headers.get("x-powered-by"), null);
  });

  it("bilinmeyen uç ve geçersiz kimlik numarası yığın izi sızdırmaz", async () => {
    const a = await ayse();
    for (const yol of ["/api/yok", "/api/me/addresses/abc", "/api/me/addresses/1'%20OR%201=1"]) {
      const r = await a.get(yol);
      assert.ok([400, 404].includes(r.status), `${yol}: ${r.status}`);
      assert.ok(r.json?.error?.code, yol);
      assert.doesNotMatch(r.text, /at .*\.js|node_modules|SQLITE/i);
    }
  });

  it("kategoriler herkese açık", async () => {
    const r = await s.agent().get("/api/categories");
    const ust = r.json.categories.filter((k) => k.parentId === null);
    assert.deepEqual(ust.map((k) => k.slug), ["ev-tamirat", "kamp-outdoor", "teknoloji"]);
    // P07: alt kategoriler üst kategorisinin hemen ardından gelir
    assert.equal(r.json.categories.length, 15);
    assert.equal(r.json.categories[1].parentId, ust[0].id);
  });

  it("oturumsuz hesap ucu 401 alır", async () => {
    const r = await s.agent().get("/api/me");
    assert.equal(r.status, 401);
    assert.equal(r.json.error.code, "AUTH_REQUIRED");
  });

  it("denetim kaydına parola, belirteç ya da e-posta yazılmaz", async () => {
    const satirlar = s.db.prepare("SELECT action, metadata_json FROM audit_events").all();
    assert.ok(satirlar.length > 0);
    const hepsi = JSON.stringify(satirlar);
    assert.doesNotMatch(hepsi, /@|BendeVar-demo|argon2|token/i);
  });
});
