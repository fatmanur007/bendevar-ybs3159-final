/* Kalıcılık: gerçek sunucu süreci kapatılıp yeniden açılınca hesap ve oturum yerinde */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { PROJE_KOKU } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { KVKK, createAgent, sonKod, tempDir } from "./helpers.js";

const dizin = tempDir();
const dbYolu = path.join(dizin, "kalici.sqlite");
after(() => rmSync(dizin, { recursive: true, force: true }));

function sunucuBaslat(ekEnv = {}) {
  return new Promise((coz, reddet) => {
    const cocuk = spawn(process.execPath, ["backend/index.js"], {
      cwd: PROJE_KOKU,
      env: { ...process.env, NODE_ENV: "test", DATABASE_PATH: dbYolu, PORT: "0", LOG_LEVEL: "silent", ...ekEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let cikti = "";
    const zaman = setTimeout(() => reddet(new Error("sunucu başlamadı: " + cikti)), 15000);
    const oku = (parca) => {
      cikti += parca;
      const m = cikti.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) {
        clearTimeout(zaman);
        coz({ base: `http://127.0.0.1:${m[1]}`, kapat: () => new Promise((k) => { cocuk.once("exit", k); cocuk.kill(); }) });
      }
    };
    cocuk.stdout.on("data", oku);
    cocuk.stderr.on("data", oku);
    cocuk.once("exit", (kod) => {
      clearTimeout(zaman);
      reddet(Object.assign(new Error(`sunucu çıktı (${kod}): ${cikti}`), { kod, cikti }));
    });
  });
}

describe("yeniden başlatma", () => {
  it("göç uygulanmamış veri tabanıyla sunucu açılmaz", async () => {
    await assert.rejects(sunucuBaslat(), (h) => /bekleyen göç/.test(h.cikti));
  });

  it("kayıt, oturum ve adres sunucu yeniden başlayınca kalır", async () => {
    const db = openDatabase(dbYolu);
    migrateUp(db, { environment: "test" });
    db.close();

    let sunucu = await sunucuBaslat();
    const a = createAgent(sunucu.base);
    assert.equal((await a.post("/api/auth/register", { email: "kalici@ornek.test", password: "Kalici-uzun-parola-1", displayName: "Kalıcı", ...KVKK })).status, 202);
    const kod = await sonKod(sunucu.base, "kalici@ornek.test", "doğrula");
    assert.equal((await a.post("/api/auth/verify-email", { email: "kalici@ornek.test", code: kod })).status, 200);
    assert.equal((await a.login("kalici@ornek.test", "Kalici-uzun-parola-1")).status, 200);
    const adres = (await a.post("/api/me/addresses", { label: "Ev", line1: "Kalıcı Sokak 1", neighborhood: "Moda", district: "Kadıköy", city: "İstanbul" })).json.address;
    const cerez = a.cookie;
    await sunucu.kapat();

    sunucu = await sunucuBaslat();
    try {
      const b = createAgent(sunucu.base);
      b.cookie = cerez;
      const me = await b.get("/api/me");
      assert.equal(me.status, 200, "oturum yeniden başlatmadan sonra geçerli");
      assert.equal(me.json.user.email, "kalici@ornek.test");
      assert.equal((await b.get(`/api/me/addresses/${adres.id}`)).json.address.line1, "Kalıcı Sokak 1");
      assert.equal((await createAgent(sunucu.base).login("kalici@ornek.test", "Kalici-uzun-parola-1")).status, 200);
    } finally {
      await sunucu.kapat();
    }
  });

  it("başka ortamın veri tabanıyla sunucu açılmaz", async () => {
    await assert.rejects(sunucuBaslat({ NODE_ENV: "development" }), (h) => /"test" ortamına ait/.test(h.cikti));
  });
});
