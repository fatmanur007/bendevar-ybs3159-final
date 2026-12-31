/* Statik sayfalar: izinli yollar, kırık bağlantı yok, CSP sayfaları bozmuyor; üretim ayarları */

import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buildApp } from "../app.js";
import { CRM_KOKU, loadConfig, WEB_KOKU } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { hashPassword } from "../lib/password.js";
import { SATIR_ICI_BETIK_OZETLERI } from "../security.js";
import { KVKK, startTestServer, tempDir } from "./helpers.js";

const SAYFALAR = readdirSync(WEB_KOKU).filter((f) => f.endsWith(".html"));

let s;
before(async () => {
  s = await startTestServer({ seed: false });
});
after(async () => {
  await s.close();
});

describe("statik sayfalar", () => {
  it("on beş sayfa (P05: giris, P06: ilan, P07: kayit, sifre, hesap, panel, P08: kiralama, P09: odeme, odeme-test) ve kök adres sunulur", async () => {
    assert.deepEqual(SAYFALAR.sort(), ["404.html", "500.html", "asistan.html", "cerezler.html", "destek.html", "galeri.html", "giris.html", "gizlilik.html", "guven.html", "hakkimizda.html", "hesap.html", "ilan.html", "iletisim.html", "index.html", "kampanyalar.html", "kayit.html", "kirala.html", "kiralama.html", "kosullar.html", "kvkk.html", "mesajlar.html", "nasil-calisir.html", "odeme-test.html", "odeme.html", "panel.html", "profil.html", "sifre.html", "urunler.html", "yonetim.html"]);
    for (const yol of ["/", ...SAYFALAR.map((f) => "/" + f)]) {
      const r = await fetch(s.base + yol);
      assert.equal(r.status, 200, yol);
      assert.match(r.headers.get("content-type"), /text\/html/);
      assert.match(r.headers.get("content-security-policy"), /script-src 'self' 'sha256-/);
      await r.arrayBuffer();
    }
  });

  it("sayfaların bütün yerel bağlantıları ve kaynakları 200 döner", async () => {
    const yollar = new Set();
    for (const f of SAYFALAR) {
      const html = readFileSync(path.join(WEB_KOKU, f), "utf8");
      for (const m of html.matchAll(/\s(?:src|href|poster|srcset|data-src)="([^"]+)"/g)) {
        for (const parca of m[1].split(",")) {
          const u = parca.trim().split(/\s+/)[0];
          if (!u || /^(?:[a-z]+:|#|\/\/)/i.test(u)) continue;
          yollar.add("/" + u.split("#")[0].split("?")[0].replace(/^\.?\//, ""));
        }
      }
    }
    for (const [kok, f] of [WEB_KOKU, CRM_KOKU].flatMap((k) => readdirSync(path.join(k, "css")).map((f) => [k, f]))) {
      const css = readFileSync(path.join(kok, "css", f), "utf8");
      for (const m of css.matchAll(/url\("?(?!data:)([^")]+)"?\)/g)) yollar.add(path.posix.normalize("/css/" + m[1]));
    }
    assert.ok(yollar.size > 30, `beklenenden az kaynak: ${yollar.size}`);
    const kirik = [];
    for (const y of yollar) {
      const r = await fetch(s.base + encodeURI(y), { method: "HEAD" });
      if (r.status !== 200) kirik.push(`${y} → ${r.status}`);
    }
    assert.deepEqual(kirik, []);
  });

  it("satır içi her betik CSP özet listesinde (CSP sayfayı bozmaz)", () => {
    for (const f of SAYFALAR) {
      const html = readFileSync(path.join(WEB_KOKU, f), "utf8");
      for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
        const ozet = "sha256-" + createHash("sha256").update(m[1]).digest("base64");
        assert.ok(SATIR_ICI_BETIK_OZETLERI.includes(ozet), `${f}: izinsiz satır içi betik`);
      }
      assert.doesNotMatch(html, /\son[a-z]+="/i, `${f}: satır içi olay işleyicisi CSP ile çalışmaz`);
    }
  });

  it("sunucu kodu, veri tabanı, ayarlar ve belgeler dışarı açılmaz", async () => {
    const yasak = [
      "/package.json", "/package-lock.json", "/.npmrc", "/.env", "/.env.example", "/.gitignore", "/.git/config",
      "/backend/app.js", "/database/data/test.sqlite", "/node_modules/fastify/package.json",
      "/server/app.js", "/backend/config.js", "/database/seed.js", "/database/migrations/0001_kimlik.up.sql", "/website/index.html", "/website/js/v2.js", "/pano.html", "/alan.html", "/ai-app/src/asistan.js", "/screenshots/README.md",
      "/docs/v2/progress.md", "/BendeVar_2.0_Claude_Prompt_Paketi.md", "/README.md", "/prototypes/p01/a2/index.html",
      "/css/../package.json", "/assets/../backend/app.js", "/%2e%2e/package.json", "/css/%2e%2e/package.json", "/css//v2.css",
    ];
    for (const y of yasak) {
      const r = await fetch(s.base + y);
      assert.ok([403, 404].includes(r.status), `${y}: ${r.status}`);
      assert.doesNotMatch(await r.text(), /"name"|import |CREATE TABLE/, y);
    }
  });
});

describe("üretim ayarları", () => {
  let app, db, dizin;
  before(async () => {
    dizin = tempDir();
    const config = loadConfig({
      NODE_ENV: "production",
      DATABASE_PATH: path.join(dizin, "prod.sqlite"),
      UPLOAD_DIR: path.join(dizin, "uploads"),
      APP_ORIGIN: "https://bendevar.example",
      LOG_LEVEL: "silent",
    });
    db = openDatabase(config.databasePath);
    migrateUp(db, { environment: "production" });
    const T = new Date().toISOString();
    db.prepare(`INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES (1, 'u@ornek.test', ?, ?, ?, ?)`)
      .run(await hashPassword("Uretim-test-parolasi-1"), T, T, T);
    db.prepare("INSERT INTO profiles (user_id, display_name, created_at, updated_at) VALUES (1, 'Üretim', ?, ?)").run(T, T);
    app = await buildApp({ config, db });
  });
  after(async () => {
    await app.close();
    db.close();
    rmSync(dizin, { recursive: true, force: true });
  });

  const giris = (origin) =>
    app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json", origin },
      payload: { email: "u@ornek.test", password: "Uretim-test-parolasi-1" },
    });

  it("geliştirme posta kutusu üretimde yoktur", async () => {
    const r = await app.inject({ method: "GET", url: "/api/dev/mailbox?to=u@ornek.test", remoteAddress: "127.0.0.1" });
    assert.equal(r.statusCode, 404);
  });

  it("çerez __Host- önekli ve Secure; HSTS ve upgrade-insecure-requests açık", async () => {
    const r = await giris("https://bendevar.example");
    assert.equal(r.statusCode, 200);
    const cerez = r.headers["set-cookie"];
    assert.match(String(cerez), /^__Host-bv_oturum=[^;]+;.*Secure/i);
    assert.match(r.headers["strict-transport-security"], /max-age=31536000/);
    assert.match(r.headers["content-security-policy"], /upgrade-insecure-requests/);
  });

  it("yerel kökenler üretimde izinli değil", async () => {
    assert.equal((await giris("http://127.0.0.1:8765")).statusCode, 403);
  });

  it("üretimde e-posta kapalıysa kayıt başarılı görünmez; yerel kutuya da yazılmaz", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/json" },
      payload: { email: "yeni@ornek.test", password: "Uzun-ve-guvenli-parola-1", displayName: "Yeni", ...KVKK },
    });
    assert.equal(r.statusCode, 503);
    assert.equal(db.prepare("SELECT count(*) AS n FROM dev_mail_outbox").get().n, 0);
  });

  it("üretimde DATABASE_PATH ve https APP_ORIGIN zorunlu", () => {
    assert.throws(() => loadConfig({ NODE_ENV: "production", APP_ORIGIN: "https://x.example" }), /DATABASE_PATH/);
    assert.throws(() => loadConfig({ NODE_ENV: "production", DATABASE_PATH: "x.sqlite", APP_ORIGIN: "https://x.example" }), /UPLOAD_DIR/);
    for (const d of ["assets", "website/assets", "crm"]) assert.throws(() => loadConfig({ NODE_ENV: "test", UPLOAD_DIR: d + "/yukleme" }), /UPLOAD_DIR/, d);
    assert.throws(() => loadConfig({ NODE_ENV: "production", DATABASE_PATH: "x.sqlite", UPLOAD_DIR: "database/data/u", APP_ORIGIN: "http://x.example" }), /https/);
    assert.throws(() => loadConfig({ NODE_ENV: "staging" }), /NODE_ENV/);
  });
});
