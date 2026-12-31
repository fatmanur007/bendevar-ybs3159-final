/* Site içi bildirimlerin ve hesap haberlerinin gerçek e-posta kopyası. Dış ağa çıkılmaz: sağlayıcı sahtedir. */

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const ADRES = "ayse@posta-ornek.com";

describe("bildirim e-postaları gerçek gönderim açıkken", () => {
  const gidenler = [];
  let ariza = null, sira = 0, s;
  const bildirim = (tip, veri = { rentalId: 7 }, kullanici = 1, zaman = new Date().toISOString()) =>
    Number(s.db.prepare("INSERT INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(kullanici, tip, JSON.stringify(veri), `deneme:${++sira}`, zaman).lastInsertRowid);
  const calis = async () => { s.app.iletisimIsleri(); await s.app.bildirimPostasi.bitir(); };
  const kutu = () => s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox").get().n;

  before(async () => {
    s = await startTestServer({ env: { EMAIL_DAILY_MAX: "20" }, kimlikPostasi: { async gonder(i) { if (ariza) throw ariza; gidenler.push(i); } } });
    s.db.prepare("UPDATE users SET email = ? WHERE id = 1").run(ADRES);
    s.app.iletisimIsleri(Date.now() + 3600000); // tohum bildirimleri kapanır
    await s.app.bildirimPostasi.bitir();
    gidenler.length = 0;
  });
  after(() => s.close());
  beforeEach(() => { ariza = null; gidenler.length = 0; });

  it("kişinin adresine bir kez gider, bağlantı taşır, yerel kutuya yazılmaz", async () => {
    const once = kutu();
    bildirim("rental.requested");
    bildirim("message.new", { conversationId: 3, rentalId: 7 });
    await calis();
    await calis();
    assert.equal(gidenler.length, 2);
    assert.deepEqual(gidenler.map((g) => g.to), [ADRES, ADRES]);
    assert.equal(gidenler[0].subject, "BendeVar: Yeni kiralama talebi");
    for (const alan of ["text", "html"]) {
      assert.match(gidenler[0][alan], /\/kiralama\.html\?id=7/);
      assert.match(gidenler[1][alan], /\/mesajlar\.html\?konusma=3/);
    }
    assert.equal(kutu(), once);
  });

  it("kapalı ayara, demo adresine, listede olmayan türe ve eski bildirime gitmez", async () => {
    const a = s.agent();
    assert.equal((await a.login(ADRES, DEMO_PAROLA)).status, 200);
    assert.equal((await a.patch("/api/me/settings", { notifyMessageEmail: false })).status, 200);
    bildirim("message.new", { conversationId: 3 });
    bildirim("rental.requested", { rentalId: 7 }, 2);
    bildirim("rental.started");
    bildirim("rental.approved", { rentalId: 7 }, 1, new Date(Date.now() - 31 * 60000).toISOString());
    await calis();
    assert.equal(gidenler.length, 0);
    assert.equal((await a.get("/api/me/settings")).json.settings.emailDelivery, "email");
  });

  it("geçici hatada yeniden denenir; gitmiş olabilecek ya da reddedilen ileti yinelenmez", async () => {
    ariza = Object.assign(new Error("x"), { code: "EDNS", kalici: false, belirsiz: false });
    bildirim("rental.approved");
    await calis();
    ariza = null;
    await calis();
    assert.equal(gidenler.length, 1);
    for (const h of [{ code: "ESOCKET", kalici: false, belirsiz: true }, { code: "EENVELOPE", kalici: true, belirsiz: false }, { code: "EAUTH", kalici: false, belirsiz: false }]) {
      ariza = Object.assign(new Error("x"), h);
      bildirim("rental.rejected");
      await calis();
      ariza = null;
      await calis();
    }
    assert.equal(gidenler.length, 1);
  });

  it("parola değişince haber gerçek adrese gider", async () => {
    const a = s.agent();
    assert.equal((await a.login(ADRES, DEMO_PAROLA)).status, 200);
    assert.equal((await a.post("/api/me/password", { currentPassword: DEMO_PAROLA, newPassword: "Yepyeni-uzun-parola-9" })).status, 200);
    assert.equal(gidenler.length, 1);
    assert.equal(gidenler[0].to, ADRES);
    assert.match(gidenler[0].subject, /parolan değiştirildi/);
    assert.ok(!gidenler[0].text.includes("Yepyeni"));
  });

  it("bildirimler günlük hakkın yarısını aşmaz: kodlara yer kalır", async () => {
    for (let i = 0; i < 15; i++) bildirim("rental.confirmed");
    await calis();
    assert.ok(gidenler.length > 0 && gidenler.length <= 10, String(gidenler.length));
    const n = gidenler.length;
    await calis();
    assert.equal(gidenler.length, n);
  });
});
