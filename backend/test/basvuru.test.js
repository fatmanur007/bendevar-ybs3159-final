/* İletişim formu ve CRM mesaj kutusu (P14). E-posta bildirimi: eposta.test.js (P15) */

import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { GOC_DIZINI, listMigrations, migrateUp } from "../../database/migrate.js";
import { runRetention } from "../../database/retention.js";
import { seed } from "../../database/seed.js";
import { BELIRTEC_OMRU_MS, basvuruKodu, formBelirteci, sentetikMi } from "../lib/basvuru.js";
import { DEMO_PAROLA, createAgent, startTestServer, tempDir } from "./helpers.js";

const MESAJ = "Merhaba, matkap kiralamak istiyorum. Teslim saatini nasıl seçiyorum?";
const GUN = 86400000;

/** 3 saniye beklemeden geçerli form: Date.now yalnız belirteç üretilirken geri alınır (aynı süreç). */
async function formAl(base, { yasMs = 5000 } = {}) {
  const gercek = Date.now;
  Date.now = () => gercek() - yasMs;
  try {
    return await fetch(`${base}/api/contact/form`).then((r) => r.json());
  } finally {
    Date.now = gercek;
  }
}
async function govde(base, degisen = {}, secenek) {
  const f = await formAl(base, secenek);
  return { topic: "kiralama", name: "Deniz Test", email: "deniz@ornek.test", message: MESAJ, privacyNoticeRead: true, noticeVersion: f.noticeVersion, formToken: f.token, extra: "", ...degisen };
}
const sayim = (db) => db.prepare("SELECT count(*) AS n FROM contact_messages").get().n;

describe("iletişim formu yardımcıları", () => {
  it("belirteç: imza, en az süre, ömür", () => {
    const b = formBelirteci();
    const t = b.uret(1_800_000_000_000);
    assert.equal(b.denetle(t, 1_800_000_001_000), "erken");
    assert.equal(b.denetle(t, 1_800_000_004_000), "ok");
    assert.equal(b.denetle(t, 1_800_000_000_000 + BELIRTEC_OMRU_MS + 1), "suresi_doldu");
    assert.equal(b.denetle(t.replace(/^1800/, "1700"), 1_800_000_004_000), "gecersiz");
    assert.equal(formBelirteci().denetle(t, 1_800_000_004_000), "gecersiz", "başka anahtar");
    for (const k of ["", "a", "a.b.c", `${t}.x`, "1800000000000..x"]) assert.equal(b.denetle(k), "gecersiz", k);
  });

  it("sentetik yalnız ayrılmış alan adları", () => {
    for (const e of ["a@x.test", "a@example.com", "a@mail.example.org", "a@b.invalid"]) assert.equal(sentetikMi(e), true, e);
    for (const e of ["a@gmail.com", "test@site.com", "a@contest.com", "a@example.com.tr", "a@myexample.com"]) assert.equal(sentetikMi(e), false, e);
  });

  it("başvuru numarası biçimi", () => {
    const k = new Set(Array.from({ length: 500 }, basvuruKodu));
    assert.equal(k.size, 500);
    for (const x of k) assert.match(x, /^BV-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  });

  it("bağlanmamış e-posta sağlayıcısı ayarla açılamaz", () => {
    assert.throws(() => loadConfig({ NODE_ENV: "test", EMAIL_PROVIDER: "smtp" }), /EMAIL_PROVIDER/);
  });
});

describe("POST /api/contact", () => {
  let s;
  before(async () => { s = await startTestServer({ env: { RATE_LIMIT_CONTACT_MAX: "1000" } }); });
  after(() => s.close());

  it("geçerli form kaydedilir; e-posta gönderildi denmez", async () => {
    const a = s.agent();
    const g = await govde(s.base, { name: "  Deniz\n Test ", email: "Deniz@Ornek.TEST" });
    const y = await a.post("/api/contact", g);
    assert.equal(y.status, 201, y.text);
    assert.match(y.json.reference, /^BV-/);
    assert.equal(y.json.email, "not_sent");
    assert.equal(y.json.synthetic, true);
    const m = s.db.prepare("SELECT * FROM contact_messages WHERE reference_code = ?").get(y.json.reference);
    assert.deepEqual([m.name, m.email, m.body, m.topic, m.status, m.read_at, m.assigned_to], ["Deniz Test", "deniz@ornek.test", MESAJ, "kiralama", "new", null, null]);
    assert.equal(m.privacy_notice_version, g.noticeVersion);
    assert.deepEqual(s.db.prepare("SELECT kind, status FROM contact_email_jobs WHERE message_id = ?").all(m.id).map((r) => [r.kind, r.status]), [["support_notification", "pending"]]);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox WHERE to_email = 'deniz@ornek.test'").get().n, 0);
    const d = s.db.prepare("SELECT * FROM audit_events WHERE target_type = 'contact_message' AND target_id = ?").get(m.id);
    assert.ok(!/deniz|matkap/i.test(d.metadata_json), "denetim kaydında kişisel veri yok");
  });

  it("aynı form iki kez gelirse tek kayıt; içerik değiştiyse 409", async () => {
    const a = s.agent();
    const g = await govde(s.base);
    const [x, y] = await Promise.all([a.post("/api/contact", g), a.post("/api/contact", g)]);
    assert.deepEqual([x.status, y.status].sort(), [200, 201]);
    assert.equal(x.json.reference, y.json.reference);
    const n = sayim(s.db);
    const z = await a.post("/api/contact", { ...g, message: MESAJ + " Ek soru." });
    assert.equal(z.status, 409);
    assert.equal(z.json.error.code, "FORM_USED");
    assert.equal(sayim(s.db), n);
  });

  it("geçersiz alanlar reddedilir ve hiçbir şey yazılmaz", async () => {
    const a = s.agent();
    const n = sayim(s.db);
    const durumlar = [
      ["topic", "yok"], ["topic", "toString"], ["name", "A"], ["name", "   "], ["name", "x".repeat(81)],
      ["email", "deniz"], ["email", "a b@ornek.com"], ["email", "x".repeat(120) + "@ornek.com"],
      ["message", "kısa"], ["message", " ".repeat(50)], ["message", "x".repeat(1001)], ["message", "😀".repeat(12)],
      ["message", "Bak https://a.co https://b.co https://c.co https://d.co hemen"],
      ["privacyNoticeRead", false],
    ];
    for (const [alan, deger] of durumlar) {
      const y = await a.post("/api/contact", await govde(s.base, { [alan]: deger }));
      assert.equal(y.status, 400, `${alan}=${deger}`);
      assert.ok(y.json.error.fields[alan], `${alan} hatası alanıyla döner`);
    }
    for (const alan of ["topic", "name", "email", "message", "privacyNoticeRead", "formToken"]) {
      const g = await govde(s.base);
      delete g[alan];
      assert.equal((await a.post("/api/contact", g)).status, 400, `${alan} eksik`);
    }
    assert.equal((await a.post("/api/contact", await govde(s.base, { message: 12 }))).status, 400, "yanlış tür");
    assert.equal((await a.post("/api/contact", "{bozuk")).status, 400);
    assert.equal((await a.post("/api/contact", "topic=x", { headers: { "content-type": "application/x-www-form-urlencoded" } })).status, 415);
    assert.equal(sayim(s.db), n);
  });

  it("spam: tuzak alan, çok hızlı, süresi dolmuş, sahte belirteç, eski aydınlatma, başka köken", async () => {
    const a = s.agent();
    const n = sayim(s.db);
    const dene = async (degisen, kod, secenek) => {
      const y = await a.post("/api/contact", await govde(s.base, degisen, secenek));
      assert.equal(y.json.error.code, kod);
    };
    await dene({ extra: "http://spam" }, "SPAM_SUSPECTED");
    await dene({}, "TOO_FAST", { yasMs: 0 });
    await dene({}, "FORM_EXPIRED", { yasMs: BELIRTEC_OMRU_MS + 1000 });
    await dene({ formToken: "1800000000000.abc.def" }, "FORM_EXPIRED");
    await dene({ noticeVersion: "eski-surum" }, "NOTICE_CHANGED");
    const y = await a.post("/api/contact", await govde(s.base), { headers: { origin: "https://baska-site.example" } });
    assert.equal(y.status, 403);
    assert.equal(sayim(s.db), n);
  });

  it("istemci durum, sentetik ya da sorumlu alanını belirleyemez; HTML düz metin kalır", async () => {
    const y = await s.agent().post("/api/contact", await govde(s.base, {
      email: "gercek.gorunen@ornek.com", message: "<script>alert(1)</script> bu bir metin denemesidir", status: "resolved", is_synthetic: 1, synthetic: true, assignedTo: 3,
    }));
    assert.equal(y.status, 201);
    const m = s.db.prepare("SELECT * FROM contact_messages WHERE reference_code = ?").get(y.json.reference);
    assert.deepEqual([m.status, m.is_synthetic, m.assigned_to], ["new", 0, null]);
    assert.ok(m.body.startsWith("<script>"), "kaçış istemcide textContent ile");
  });

  it("IP sınırı aşılınca 429", async () => {
    const t = await startTestServer({ seed: false, env: { RATE_LIMIT_CONTACT_MAX: "2" } });
    try {
      const a = t.agent();
      assert.equal((await a.post("/api/contact", await govde(t.base))).status, 201);
      assert.equal((await a.post("/api/contact", await govde(t.base))).status, 201);
      const y = await a.post("/api/contact", await govde(t.base));
      assert.equal(y.status, 429);
      assert.equal(y.json.error.code, "RATE_LIMITED");
      assert.equal(sayim(t.db), 2);
    } finally { await t.close(); }
  });
});

describe("CRM mesaj kutusu", () => {
  let s, yonetici, operasyon, pazarlama, uye, id, kod;
  before(async () => {
    s = await startTestServer({ env: { RATE_LIMIT_CONTACT_MAX: "1000" } });
    const gir = async (e) => { const a = s.agent(); assert.equal((await a.login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return a; };
    [yonetici, operasyon, pazarlama, uye] = [await gir("yonetici"), await gir("operasyon"), await gir("pazarlama"), await gir("ayse")];
    kod = (await s.agent().post("/api/contact", await govde(s.base))).json.reference;
    await s.agent().post("/api/contact", await govde(s.base, { email: "kisi@ornek.com", name: "Can %100", topic: "odeme" }));
    id = s.db.prepare("SELECT id FROM contact_messages WHERE reference_code = ?").get(kod).id;
  });
  after(() => s.close());

  it("yalnız yönetici ve operasyon erişir", async () => {
    for (const [a, d] of [[s.agent(), 401], [uye, 403], [pazarlama, 403]]) {
      for (const y of [await a.get("/api/admin/contact"), await a.get(`/api/admin/contact/${id}`), await a.patch(`/api/admin/contact/${id}`, { read: true })]) {
        assert.equal(y.status, d);
        assert.ok(!y.text.includes("deniz@") && !y.text.includes(kod));
      }
    }
    for (const a of [yonetici, operasyon]) assert.equal((await a.get("/api/admin/contact")).status, 200);
    assert.equal((await operasyon.patch(`/api/admin/contact/${id}`, { read: true }, { withCsrf: false })).status, 403, "CSRF");
  });

  it("liste: süzgeçler; e-posta ve metin listede yok; özet sayısı", async () => {
    const l = async (q = "") => (await operasyon.get(`/api/admin/contact${q}`)).json;
    const hepsi = await l();
    assert.equal(hepsi.total, 2);
    assert.equal(hepsi.unread, 2);
    assert.ok(!JSON.stringify(hepsi).includes("@") && !JSON.stringify(hepsi).includes("matkap"));
    assert.deepEqual((await l("?kind=synthetic")).messages.map((m) => m.reference), [kod]);
    assert.equal((await l("?kind=real")).messages[0].synthetic, false);
    assert.equal((await l(`?q=${kod}`)).total, 1);
    assert.equal((await l("?q=kisi%40ornek")).total, 1);
    assert.equal((await l("?q=%25")).total, 1, "joker karakter kaçışlı: yalnız adında % olan");
    assert.equal((await l("?topic=odeme&read=unread&assigned=none&status=open")).total, 1);
    assert.equal((await l("?assigned=me")).total, 0);
    assert.equal((await operasyon.get("/api/admin/contact?status=silindi")).status, 400);
    assert.equal((await operasyon.get("/api/admin/summary")).json.queues.openContactMessages, 2);
  });

  it("ayrıntı okundu yapmaz; okundu, sorumlu ve durum kalıcıdır", async () => {
    let d = (await operasyon.get(`/api/admin/contact/${id}`)).json;
    assert.equal(d.message.email, "deniz@ornek.test");
    assert.equal(d.message.body, MESAJ);
    assert.equal(d.message.read, false);
    assert.equal(d.message.notification.providerConnected, false);
    assert.deepEqual(d.staff.map((p) => p.id), [4]);
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { read: true })).json;
    assert.deepEqual([d.message.read, d.message.readBy.id], [true, 4]);
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { assignedTo: 4, version: d.message.version })).json;
    assert.equal(d.message.assignedTo.id, 4);
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { status: "in_progress", version: d.message.version })).json;
    const kisa = await operasyon.patch(`/api/admin/contact/${id}`, { status: "resolved", resolutionNote: "ok", version: d.message.version });
    assert.equal(kisa.status, 400);
    assert.ok(kisa.json.error.fields.resolutionNote);
    assert.equal((await yonetici.patch(`/api/admin/contact/${id}`, { read: true })).status, 403, "yönetici yalnız görür");
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { status: "resolved", resolutionNote: "Teslim adımı anlatıldı.", version: d.message.version })).json;
    assert.deepEqual([d.message.status, d.message.resolvedBy.id, d.message.resolutionNote], ["resolved", 4, "Teslim adımı anlatıldı."]);
    assert.deepEqual(d.history.map((h) => h.action), ["contact.received", "contact.read", "contact.assigned", "contact.status_changed", "contact.status_changed"]);
    assert.equal((await operasyon.get("/api/admin/contact?status=resolved&assigned=me")).json.total, 1);
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { status: "in_progress", version: d.message.version })).json;
    assert.deepEqual([d.message.status, d.message.resolvedAt], ["in_progress", null]);
    d = (await operasyon.patch(`/api/admin/contact/${id}`, { read: false })).json;
    assert.equal(d.message.read, false);
  });

  it("eski sürüm, geçersiz sorumlu ve bilinmeyen mesaj reddedilir", async () => {
    const v = (await operasyon.get(`/api/admin/contact/${id}`)).json.message.version;
    for (const g of [{ status: "resolved", resolutionNote: "Eski ekran" }, { assignedTo: 4, version: v - 1 }]) {
      const y = await operasyon.patch(`/api/admin/contact/${id}`, g);
      assert.equal(y.status, 409);
      assert.equal(y.json.error.code, "STALE");
    }
    for (const k of [1, 3, 5, 9999]) assert.equal((await operasyon.patch(`/api/admin/contact/${id}`, { assignedTo: k, version: v })).status, 400, `#${k}`);
    assert.equal((await operasyon.patch(`/api/admin/contact/${id}`, { version: v })).status, 400);
    assert.equal((await operasyon.patch(`/api/admin/contact/${id}`, { status: "new", version: v })).status, 400);
    assert.equal((await operasyon.get("/api/admin/contact/9999")).status, 404);
    assert.equal((await operasyon.del(`/api/admin/contact/${id}`)).status, 404, "silme ucu yok");
  });

  it("veri tabanı kuralları: içerik değişmez, müşteri sorumlu olamaz, kanıtsız 'sent' yazılamaz", () => {
    assert.throws(() => s.db.prepare("UPDATE contact_messages SET body = ? WHERE id = ?").run("x".repeat(30), id), /degistirilemez/);
    assert.throws(() => s.db.prepare("UPDATE contact_messages SET is_synthetic = 0 WHERE id = ?").run(id), /degistirilemez/);
    assert.throws(() => s.db.prepare("UPDATE contact_messages SET assigned_to = 1 WHERE id = ?").run(id), /sorumlu yalniz/);
    assert.throws(() => s.db.prepare("UPDATE contact_messages SET status = 'new' WHERE id = ?").run(id), /gecersiz iletisim durumu/);
    assert.throws(() => s.db.prepare("UPDATE contact_email_jobs SET status = 'sent', sent_at = 'x' WHERE message_id = ?").run(id), /CHECK/);
  });
});

describe("kalıcılık, göç ve saklama", () => {
  it("sunucu yeniden başlayınca mesaj, sorumlu ve durum durur", async () => {
    const dizin = tempDir();
    const config = loadConfig({ NODE_ENV: "test", DATABASE_PATH: path.join(dizin, "t.sqlite"), LOG_LEVEL: "silent" });
    const ac = async () => {
      const db = openDatabase(config.databasePath);
      migrateUp(db, { environment: "test" });
      if (!db.prepare("SELECT count(*) AS n FROM users").get().n) await seed(db, config);
      const app = await buildApp({ config, db });
      await app.listen({ host: "127.0.0.1", port: 0 });
      const base = `http://127.0.0.1:${app.server.address().port}`;
      return { base, kapat: async () => { await app.close(); db.close(); } };
    };
    try {
      let s = await ac();
      const g = await govde(s.base);
      const kod = (await createAgent(s.base).post("/api/contact", g)).json.reference;
      let a = createAgent(s.base);
      await a.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
      await a.patch("/api/admin/contact/1", { read: true, assignedTo: 4, status: "in_progress", version: 1 });
      await s.kapat();
      s = await ac();
      a = createAgent(s.base);
      await a.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
      const m = (await a.get("/api/admin/contact/1")).json.message;
      assert.deepEqual([m.reference, m.body, m.read, m.assignedTo.id, m.status], [kod, MESAJ, true, 4, "in_progress"]);
      const tekrar = await createAgent(s.base).post("/api/contact", g);
      assert.deepEqual([tekrar.status, tekrar.json.reference], [200, kod], "yeniden başlatmadan sonra da çift kayıt yok");
      await s.kapat();
    } finally { rmSync(dizin, { recursive: true, force: true }); }
  });

  it("0011 dolu bir P13 veri tabanında hiçbir satırı değiştirmez", async () => {
    const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" });
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    await seed(db, config);
    const g = listMigrations(GOC_DIZINI).find((x) => x.version === "0011");
    db.exec(g.down); // P13 şeması + demo veri
    const dokum = () => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'contact_%' ORDER BY name").all()
      .map((t) => [t.name, JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all())]));
    const once = dokum();
    db.exec(g.up);
    assert.deepEqual(dokum(), once);
    db.close();
  });

  it("saklama: yalnız 180 günden önce çözülmüş mesaj silinir", async () => {
    const s = await startTestServer({ env: { RATE_LIMIT_CONTACT_MAX: "1000" } });
    try {
      for (let i = 0; i < 2; i++) await s.agent().post("/api/contact", await govde(s.base));
      s.db.prepare("UPDATE contact_messages SET status = 'resolved', resolution_note = 'Çözüldü', resolved_at = ? WHERE id = 1").run(new Date().toISOString());
      assert.equal(runRetention(s.db, Date.now() + 179 * GUN).contactMessages, 0);
      assert.equal(runRetention(s.db, Date.now() + 181 * GUN).contactMessages, 1);
      assert.equal(sayim(s.db), 1);
      assert.equal(s.db.prepare("SELECT count(*) AS n FROM contact_email_jobs").get().n, 1);
    } finally { await s.close(); }
  });
});
