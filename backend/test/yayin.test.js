/* P13 · Yayın hazırlığı: 404/500, robots, sitemap, canonical, yedekleme/geri yükleme, SQL enjeksiyonu */

import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { yedekAl, yedektenYukle } from "../../database/yedek.js";
import { DEMO_PAROLA, startTestServer, tempDir } from "./helpers.js";

const HTML = { accept: "text/html,application/xhtml+xml" };

describe("hata sayfaları ve dizin kuralları (yerel)", () => {
  let s;
  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());
  const al = (yol, headers = {}) => fetch(s.base + yol, { headers });

  it("olmayan sayfa: gezinmede Türkçe 404 sayfası, kaynak isteğinde kısa metin, API'de JSON", async () => {
    for (const y of ["/yok.html", "/derin/yol/yok", "/.env", "/backend/app.js"]) {
      const r = await al(y, HTML);
      assert.ok([403, 404].includes(r.status), `${y}: ${r.status}`);
      assert.match(r.headers.get("content-type"), /text\/html/);
      assert.match(r.headers.get("x-robots-tag"), /noindex/);
      const t = await r.text();
      assert.match(t, /Bu kapıda kimse yok/);
      assert.doesNotMatch(t, /(?:href|src)="(?!\/|#)/, "derin adreste çalışması için bütün yollar kökten");
    }
    assert.match((await al("/css/yok.css")).headers.get("content-type"), /text\/plain/);
    assert.equal((await (await al("/api/yok", HTML)).json()).error.code, "NOT_FOUND");
  });

  it("beklenmeyen hata: gezinmede 500 sayfası, API'de genel ileti; ayrıntı sızmaz", async () => {
    const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" });
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    const app = await buildApp({ config, db });
    const patla = async () => {
      throw new Error("gizli-ayrinti SELECT * FROM users");
    };
    app.get("/patlat", patla);
    app.get("/api/patlat", patla);
    const h = await app.inject({ url: "/patlat", headers: HTML });
    assert.equal(h.statusCode, 500);
    assert.match(h.body, /Kapı şu an açılmıyor/);
    const a = await app.inject({ url: "/api/patlat" });
    assert.equal(a.statusCode, 500);
    assert.equal(a.json().error.code, "INTERNAL");
    for (const r of [h, a]) assert.doesNotMatch(r.body, /gizli-ayrinti|SELECT|at async/);
    await app.close();
    db.close();
  });

  it("varsayılan: bütün sayfalar noindex, sitemap yok, robots yalnız API'yi kapatır", async () => {
    for (const y of ["/", "/urunler.html", "/ilan.html?id=1", "/yonetim.html"]) {
      const r = await al(y, HTML);
      assert.equal(r.status, 200, y);
      assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", y);
      assert.equal(r.headers.get("link"), null);
    }
    assert.equal((await al("/sitemap.xml")).status, 404);
    assert.equal(await (await al("/robots.txt")).text(), "User-agent: *\nDisallow: /api/\n");
  });

  it("SQL enjeksiyonu: arama, kimlik ve giriş alanları veri olarak işlenir", async () => {
    const say = () => ({ ...s.db.prepare("SELECT (SELECT count(*) FROM users) u, (SELECT count(*) FROM listings) l, (SELECT count(*) FROM user_roles) r").get() });
    const once = say();
    const admin = s.agent();
    assert.equal((await admin.login("yonetici@demo.bendevar.test", DEMO_PAROLA)).status, 200);
    const toplam = (await (await al("/api/listings")).json()).total;
    assert.ok(toplam > 0, "arama toplamı okunmalı");
    const yukler = ["' OR '1'='1", "'; DROP TABLE users; --", "%' UNION SELECT email, password_hash FROM users --", '" OR 1=1 --', "1); DELETE FROM listings; --"];
    for (const y of yukler) {
      const e = encodeURIComponent(y);
      for (const yol of [`/api/listings?q=${e}`, `/api/listings?sort=${e}`, `/api/listings?area=${e}`, `/api/listings?ids=${e}`, `/api/listings/${e}`, `/api/listings/1/quote?start=${e}&end=${e}`]) {
        const r = await al(yol);
        assert.ok(r.status < 500, `${yol}: ${r.status}`);
        const t = await r.text();
        assert.doesNotMatch(t, /argon2|@demo\.bendevar|SQLITE|syntax error/i, yol);
        if (yol.includes("?q=") && r.status === 200) assert.ok(JSON.parse(t).total < toplam, "koşul her kaydı döndürmemeli");
      }
      const g = await s.agent().login(y, y);
      assert.ok([400, 401].includes(g.status), `giriş: ${g.status}`);
      assert.ok((await admin.get(`/api/admin/users?q=${e}`)).status < 500);
    }
    assert.deepEqual(say(), once, "hiçbir kayıt değişmedi");
  });
});

describe("üretimde dizine açılış (SITE_INDEXABLE)", () => {
  it("yalnız üretimde ve açıkça verilince; kişisel sayfalar ve demo ilanlar yine kapalı", async () => {
    assert.throws(() => loadConfig({ NODE_ENV: "development", SITE_INDEXABLE: "true" }), /yalnız üretimde/);
    assert.throws(() => loadConfig({ NODE_ENV: "test", SITE_INDEXABLE: "evet" }), /SITE_INDEXABLE/);
    const s = await startTestServer();
    const dizin = tempDir();
    const config = loadConfig({
      NODE_ENV: "production",
      DATABASE_PATH: path.join(dizin, "x.sqlite"),
      UPLOAD_DIR: path.join(dizin, "u"),
      APP_ORIGIN: "https://bendevar.example",
      SITE_INDEXABLE: "true",
      LOG_LEVEL: "silent",
    });
    s.db.prepare("UPDATE listings SET is_demo = 0 WHERE id = 2").run();
    const app = await buildApp({ config, db: s.db });
    try {
      const al = (url) => app.inject({ url, headers: HTML });
      assert.equal((await al("/")).headers.link, '<https://bendevar.example/>; rel="canonical"');
      assert.equal((await al("/urunler.html?q=matkap")).headers.link, '<https://bendevar.example/urunler.html>; rel="canonical"');
      assert.equal((await al("/ilan.html?id=2&x=1")).headers.link, '<https://bendevar.example/ilan.html?id=2>; rel="canonical"');
      for (const y of ["/ilan.html?id=1", "/ilan.html", "/hesap.html", "/odeme.html", "/yonetim.html", "/mesajlar.html", "/yok"]) {
        const r = await al(y);
        assert.equal(r.headers["x-robots-tag"], "noindex, nofollow", y);
        assert.equal(r.headers.link, undefined, y);
      }
      const harita = (await al("/sitemap.xml")).body;
      assert.match(harita, /ilan\.html\?id=2</);
      assert.doesNotMatch(harita, /id=1<|hesap|odeme|yonetim|panel/);
      assert.match((await al("/robots.txt")).body, /Sitemap: https:\/\/bendevar\.example\/sitemap\.xml/);
    } finally {
      await app.close();
      await s.close();
      rmSync(dizin, { recursive: true, force: true });
    }
  });
});

describe("yedekleme ve geri yükleme", () => {
  let s, dizin, yedek;
  before(async () => {
    s = await startTestServer();
    dizin = tempDir();
    mkdirSync(path.join(dizin, "foto"));
    writeFileSync(path.join(dizin, "foto", "a.webp"), "ornek-foto");
  });
  after(async () => {
    await s.close();
    rmSync(dizin, { recursive: true, force: true });
  });

  it("sunucu çalışırken tutarlı yedek alınır; geri yüklenen veri tabanıyla giriş yapılır", async () => {
    yedek = yedekAl(s.db, { uploadDir: path.join(dizin, "foto"), hedefKok: path.join(dizin, "yedekler"), ortam: "test" });
    // Yedekten sonraki değişiklik geri yüklenen kopyada olmamalı
    s.db.prepare("UPDATE listings SET title = 'Yedekten sonra' WHERE id = 1").run();
    const hedef = { databasePath: path.join(dizin, "yeni", "db.sqlite"), uploadDir: path.join(dizin, "yeni", "uploads"), ortam: "test" };
    const b = yedektenYukle(yedek.hedef, hedef);
    assert.equal(b.uploads, 1);
    const db = openDatabase(hedef.databasePath);
    assert.notEqual(db.prepare("SELECT title FROM listings WHERE id = 1").get().title, "Yedekten sonra");
    const app = await buildApp({
      config: loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent", DATABASE_PATH: hedef.databasePath, UPLOAD_DIR: hedef.uploadDir }),
      db,
    });
    const r = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "ayse@demo.bendevar.test", password: DEMO_PAROLA } });
    assert.equal(r.statusCode, 200, r.body);
    await app.close();
    db.close();
    assert.throws(() => yedektenYukle(yedek.hedef, hedef), /üstüne yazılmaz/);
  });

  it("başka ortamın ve bozulmuş yedek reddedilir; hedefte dosya oluşmaz", () => {
    const hedef = { databasePath: path.join(dizin, "u", "db.sqlite"), uploadDir: path.join(dizin, "u", "f") };
    assert.throws(() => yedektenYukle(yedek.hedef, { ...hedef, ortam: "production" }), /ortamına ait/);
    writeFileSync(path.join(yedek.hedef, "bendevar.sqlite"), "bozuk");
    assert.throws(() => yedektenYukle(yedek.hedef, { ...hedef, ortam: "test" }), /bozulmuş/);
    assert.equal(existsSync(hedef.databasePath), false);
  });
});
