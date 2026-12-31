/* Kayıtta KVKK Aydınlatma Metni onayı (2026-12-23): sunucu zorunluluğu, onay kaydı ve metin sürümünün aynılığı. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { WEB_KOKU } from "../config.js";
import { AYDINLATMA_SURUMU } from "../lib/basvuru.js";
import { KVKK, sonKod, startTestServer } from "./helpers.js";

const UYARI = "Devam edebilmek için lütfen KVKK Aydınlatma Metni'ni okuyup onaylayın.";
const kisi = (email, ek) => ({ email, password: "Uzun-ve-guvenli-parola-1", displayName: "Deneme Kişi", ...ek });
const oku = (dosya) => readFileSync(path.join(WEB_KOKU, dosya), "utf8");

describe("kayıtta KVKK onayı", () => {
  let s;
  before(async () => { s = await startTestServer(); });
  after(() => s.close());
  const kayit = (g) => s.agent().post("/api/auth/register", g);
  const kullanici = (e) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(e);
  const onaylar = (id) => s.db.prepare("SELECT granted, document_version, source, created_at FROM consents WHERE user_id = ? AND purpose = 'privacy_notice' ORDER BY id").all(id);

  it("onay yoksa ya da false ise hesap açılmaz, kod gitmez, uyarı alan hatası olarak döner", async () => {
    for (const ek of [{}, { privacyNoticeRead: false, noticeVersion: AYDINLATMA_SURUMU }, { noticeVersion: AYDINLATMA_SURUMU }]) {
      const r = await kayit(kisi("onaysiz@ornek.test", ek));
      assert.equal(r.status, 400);
      assert.deepEqual(r.json.error.fields, { privacyNoticeRead: UYARI });
    }
    assert.equal(kullanici("onaysiz@ornek.test"), undefined);
    assert.equal(await sonKod(s.base, "onaysiz@ornek.test"), null);
  });

  it("onay true dışında bir değerle atlatılamaz", async () => {
    for (const v of ["evet", 2, null]) {
      const r = await kayit(kisi("hile@ornek.test", { ...KVKK, privacyNoticeRead: v }));
      assert.equal(r.status, 400, String(v));
    }
    assert.equal(kullanici("hile@ornek.test"), undefined);
  });

  it("eski ya da eksik metin sürümüyle hesap açılmaz (409)", async () => {
    for (const noticeVersion of ["eski-surum", undefined]) {
      const r = await kayit(kisi("eski@ornek.test", { privacyNoticeRead: true, noticeVersion }));
      assert.equal(r.status, 409);
      assert.equal(r.json.error.code, "NOTICE_CHANGED");
    }
    assert.equal(kullanici("eski@ornek.test"), undefined);
  });

  it("onaylı kayıtta onay, metin sürümü ve zamanı saklanır; doğrulama ve giriş çalışır", async () => {
    const once = Date.now();
    assert.equal((await kayit(kisi("onayli@ornek.test", KVKK))).status, 202);
    const [o, ...fazla] = onaylar(kullanici("onayli@ornek.test").id);
    assert.equal(fazla.length, 0);
    assert.equal(o.granted, 1);
    assert.equal(o.document_version, AYDINLATMA_SURUMU);
    assert.equal(o.source, "register");
    assert.ok(Date.parse(o.created_at) >= once - 1000 && Date.parse(o.created_at) <= Date.now());
    const a = s.agent();
    const code = await sonKod(s.base, "onayli@ornek.test", "doğrula");
    assert.equal((await a.post("/api/auth/verify-email", { email: "onayli@ornek.test", code })).status, 200);
    assert.equal((await a.login("onayli@ornek.test", "Uzun-ve-guvenli-parola-1")).status, 200);
  });

  it("var olan hesaba, başkasının kayıt denemesiyle onay yazılmaz", async () => {
    const { id } = kullanici("ayse@demo.bendevar.test");
    const once = onaylar(id).length;
    assert.equal((await kayit(kisi("ayse@demo.bendevar.test", KVKK))).status, 202);
    assert.equal(onaylar(id).length, once);
  });
});

describe("KVKK metni ve okuma kutusu (kayıt ve iletişim ortak)", () => {
  it("kvkk.html ile sunucudaki metin sürümü aynı", () => {
    assert.ok(oku("kvkk.html").includes(`data-yasal-metin data-surum="${AYDINLATMA_SURUMU}"`));
  });
  it("iki form aynı bileşeni kullanır; kutu ve “Okudum, Devam Et” kapalı başlar", () => {
    for (const [sayfa, kutu, betik] of [["kayit.html", "kyt-kvkk", "js/kayit.js"], ["iletisim.html", "ilt-aydinlatma", "js/v2-iletisim.js"]]) {
      assert.match(oku(sayfa), new RegExp(`<input id="${kutu}"[^>]* disabled`), sayfa);
      assert.match(oku(sayfa), /href="kvkk\.html"[^>]* data-yasal-oku/, sayfa);
      assert.match(oku(betik), /window\.BVKvkkOnay\(/, betik);
      assert.match(oku(betik), /noticeVersion: kvkk\.surum\(\)/, betik); // okunan metnin sürümü gider
    }
    assert.match(oku("js/yasal.js"), /data-yasal-okudum disabled>Okudum, Devam Et</);
    assert.ok(oku("js/yasal.js").includes(UYARI));
  });
});
