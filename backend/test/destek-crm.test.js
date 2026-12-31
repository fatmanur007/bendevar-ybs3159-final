/* Site destek formu ↔ CRM Destek bölümü: aynı kayıt, altı durum, yanıt, e-posta bildirimi ve erişim sınırı.
   Geçici veri tabanı ve sahte posta sağlayıcısı kullanılır; gerçek e-posta gönderilmez. */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { AYDINLATMA_SURUMU } from "../lib/basvuru.js";
import { asamaGecisleri, mesajAsamasi, talepAsamasi } from "../lib/destek-durum.js";
import { yanitPostasi } from "../lib/yanit-postasi.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const FORM = { contactName: "Mert Yılmaz Kaya", category: "rental", subject: "Teslim saati değişebilir mi?", body: "Teslimi bir saat geç yapabilir miyiz, işten çıkışım gecikiyor." };
const KUTU = "/api/crm/support/inbox";

describe("destek durumu (saf)", () => {
  it("altı durum veritabanı alanlarından hesaplanır; kapatılan kayıt açılmaz", () => {
    const a = (status, ek = {}) => talepAsamasi({ status, ...ek });
    assert.deepEqual([a("open"), a("open", { awaiting_reply_at: "x" }), a("open", { first_response_at: "x" }), a("in_progress"), a("waiting_user"), a("resolved"), a("closed")],
      ["new", "awaiting_reply", "awaiting_reply", "reviewing", "waiting_user", "resolved", "closed"]);
    assert.deepEqual(["new", "in_progress", "resolved"].map((status) => mesajAsamasi({ status, stage_mark: null })), ["new", "reviewing", "resolved"]);
    assert.equal(mesajAsamasi({ status: "resolved", stage_mark: "closed" }), "closed");
    assert.deepEqual(asamaGecisleri("closed", { yanitlandi: true }), []);
    assert.ok(!asamaGecisleri("reviewing", { yanitlandi: true }).some((g) => g.to === "new"));
  });
});

describe("site ↔ CRM destek", () => {
  let s, mert, ayse, ops, pazarlama, konuk;
  const gidenler = [];
  let ariza = null;
  before(async () => {
    s = await startTestServer({ kimlikPostasi: { async gonder(i) { if (ariza) throw ariza; gidenler.push(i); } } });
    [mert, ayse, ops, pazarlama, konuk] = Array.from({ length: 5 }, () => s.agent());
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    await ayse.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    await pazarlama.login("pazarlama@demo.bendevar.test", DEMO_PAROLA);
  });
  after(() => s.close());
  const ac = async (ek = {}, kim = mert) => { // site kuralı: kullanıcı başına saatte en çok 5 talep
    const y = await kim.post("/api/support/tickets", { ...FORM, ...ek });
    assert.equal(y.status, 201, y.text);
    return y.json.ticket.id;
  };
  const crm = async (id, tur = "talep") => (await ops.get(`${KUTU}/${tur}/${id}`)).json;
  const kapat = (id) => ops.patch(`${KUTU}/talep/${id}`, { stage: "closed" });

  it("form bütün alanlarıyla kaydedilir, CRM listesinde ve ayrıntıda görünür", async () => {
    const id = await ac();
    const l = (await ops.get(`${KUTU}?q=${encodeURIComponent("teslim saati")}`)).json;
    assert.equal(l.total, 1);
    const [x] = l.items;
    assert.deepEqual([x.number, x.name, x.email, x.category, x.subject, x.description, x.priority, x.stageLabel], [`#${id}`, FORM.contactName, "mert@demo.bendevar.test", "Kiralama", FORM.subject, FORM.body, "normal", "Yeni"]);
    assert.ok(x.createdAt);
    assert.equal((await crm(id)).messages[0].body, FORM.body);
    for (const q of ["stage=new", "stage=open", "kind=talep", "priority=normal"]) assert.ok((await ops.get(`${KUTU}?${q}`)).json.items.some((t) => t.id === id), q);
    assert.ok(!(await ops.get(`${KUTU}?stage=closed`)).json.items.some((t) => t.id === id));
    assert.ok(!("contactName" in (await mert.get(`/api/support/tickets/${id}`)).json.ticket));
    await kapat(id);
  });

  it("eksik ad ve başkasının kiralaması kabul edilmez; aynı form iki kez gelirse tek talep olur", async () => {
    const e = await mert.post("/api/support/tickets", { ...FORM, contactName: "Mert" });
    assert.equal(e.status, 400);
    assert.ok(e.json.error.fields.contactName);
    const requestKey = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    const [a, b] = await Promise.all([mert.post("/api/support/tickets", { ...FORM, requestKey }), mert.post("/api/support/tickets", { ...FORM, requestKey })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.json.ticket.id, b.json.ticket.id);
    const baskasi = await ayse.post("/api/support/tickets", { ...FORM, contactName: "Ayşe Demir Er", requestKey });
    assert.equal(baskasi.status, 201);
    assert.notEqual(baskasi.json.ticket.id, a.json.ticket.id, "anahtar yalnız kendi hesabında geçerlidir");
    await kapat(a.json.ticket.id);
    await kapat(baskasi.json.ticket.id);
  });

  it("CRM yanıtı kullanıcıya ulaşır; konuşma, durum ve öncelik kalıcıdır", async () => {
    const id = await ac();
    const y = await ops.post(`${KUTU}/talep/${id}/replies`, { body: "Evet, saat 19.00 uygun mu?" });
    assert.equal(y.status, 201, y.text);
    assert.equal(y.json.item.stageLabel, "Kullanıcıdan Bilgi Bekleniyor");
    let u = (await mert.get(`/api/support/tickets/${id}`)).json;
    assert.deepEqual(u.messages.map((m) => [m.author, m.body]), [["Sen", FORM.body], ["BendeVar destek", "Evet, saat 19.00 uygun mu?"]]);
    assert.ok(u.messages.every((m) => !Number.isNaN(Date.parse(m.createdAt))));
    assert.ok(u.messages.every((m) => !("email" in m)), "e-posta durumu kullanıcıya dönmez");
    assert.equal(u.ticket.statusLabel, "Kullanıcıdan Bilgi Bekleniyor");
    assert.ok((await mert.get("/api/me/notifications")).text.includes("support.replied"));

    await mert.post(`/api/support/tickets/${id}/messages`, { body: "Uygun, teşekkürler." });
    assert.equal((await crm(id)).item.stageLabel, "Yanıt Bekliyor");
    const p = await ops.patch(`${KUTU}/talep/${id}`, { stage: "reviewing", priority: "urgent" });
    assert.deepEqual([p.json.item.stageLabel, p.json.item.priority], ["İnceleniyor", "urgent"]);
    for (const [stage, ad] of [["awaiting_reply", "Yanıt Bekliyor"], ["waiting_user", "Kullanıcıdan Bilgi Bekleniyor"], ["resolved", "Çözüldü"], ["reviewing", "İnceleniyor"], ["closed", "Kapatıldı"]]) {
      const d = await ops.patch(`${KUTU}/talep/${id}`, { stage });
      assert.equal(d.status, 200, d.text);
      assert.equal(d.json.item.stageLabel, ad);
      assert.equal((await mert.get("/api/support/tickets")).json.tickets.find((t) => t.id === id).statusLabel, ad, "site aynı durumu gösterir");
    }
    assert.equal((await ops.patch(`${KUTU}/talep/${id}`, { stage: "reviewing" })).status, 409);
    assert.equal((await ops.post(`${KUTU}/talep/${id}/replies`, { body: "x" })).status, 409);
    u = (await mert.get(`/api/support/tickets/${id}`)).json;
    assert.equal(u.messages.length, 3, "kapanınca konuşma silinmez");
    assert.throws(() => s.db.prepare("UPDATE support_ticket_messages SET body = 'x' WHERE ticket_id = ?").run(id));
  });

  it("yalnız sahibi ve yetkili ekip görür", async () => {
    const id = await ac({}, ayse);
    assert.equal((await mert.get(`/api/support/tickets/${id}`)).status, 404);
    assert.equal((await mert.post(`/api/support/tickets/${id}/messages`, { body: "merhaba" })).status, 404);
    assert.ok(!(await mert.get("/api/support/tickets")).json.tickets.some((t) => t.id === id));
    assert.equal((await konuk.get(`/api/support/tickets/${id}`)).status, 401);
    for (const [a, kod] of [[konuk, 401], [ayse, 403], [pazarlama, 403]]) {
      assert.equal((await a.get(KUTU)).status, kod);
      assert.equal((await a.get(`${KUTU}/talep/${id}`)).status, kod);
      assert.equal((await a.post(`${KUTU}/talep/${id}/replies`, { body: "yanıt" })).status, kod);
      assert.notEqual((await a.patch(`${KUTU}/talep/${id}`, { priority: "low" })).status, 200);
    }
    assert.equal((await crm(id)).messages.length, 1);
    await kapat(id);
  });

  it("yanıt e-postası: bir kez, metinsiz gider; ayar kapalıysa ve deneme adresinde gitmez; hata yanıtı bozmaz", async () => {
    await s.app.yanitPostasi.calistir();
    gidenler.length = 0;
    const id = await ac({}, ayse);
    const yanitla = () => ops.post(`${KUTU}/talep/${id}/replies`, { body: "Gizli yanıt metni" });
    const son = async () => (await crm(id)).messages.at(-1).email;
    // Demo adresi ayrılmış alan adındadır
    await yanitla();
    await s.app.yanitPostasi.calistir();
    assert.deepEqual([gidenler.length, await son()], [0, { status: "skipped", reason: "RESERVED" }]);

    const eposta = s.db.prepare("SELECT email FROM users WHERE id = 1").get().email;
    s.db.prepare("UPDATE users SET email = 'ayse@bendevar-deneme.com' WHERE id = 1").run(); // sahte sağlayıcı; hiçbir yere gitmez
    try {
      await yanitla();
      assert.equal((await son()).status, "pending");
      await s.app.yanitPostasi.calistir();
      await s.app.yanitPostasi.calistir();
      assert.equal(gidenler.length, 1);
      assert.equal(gidenler[0].to, "ayse@bendevar-deneme.com");
      assert.ok(gidenler[0].text.includes(`destek.html?talep=${id}`) && !gidenler[0].text.includes("Gizli yanıt"));
      assert.equal((await son()).status, "sent");

      await ayse.patch("/api/me/settings", { notifyMessageEmail: false });
      await yanitla();
      await s.app.yanitPostasi.calistir();
      assert.deepEqual([gidenler.length, await son()], [1, { status: "skipped", reason: "OPTED_OUT" }]);
      await ayse.patch("/api/me/settings", { notifyMessageEmail: true });

      ariza = Object.assign(new Error("yok"), { code: "ECONNECTION", kalici: false, belirsiz: false });
      await yanitla();
      await s.app.yanitPostasi.calistir();
      assert.deepEqual(await son(), { status: "pending", reason: "ECONNECTION" });
      ariza = null;
      await s.app.yanitPostasi.calistir(Date.now() + 6 * 60000);
      assert.equal((await son()).status, "sent");
      assert.equal((await ayse.get(`/api/support/tickets/${id}`)).json.messages.filter((m) => m.staff).length, 4);
    } finally {
      ariza = null;
      s.db.prepare("UPDATE users SET email = ? WHERE id = 1").run(eposta);
    }
    await kapat(id);
  });

  it("sağlayıcı yokken yerel kutuya yazılır ve öyle işaretlenir", async () => {
    const id = await ac({}, ayse);
    await ops.post(`${KUTU}/talep/${id}/replies`, { body: "Merhaba" });
    const yazilan = [];
    await yanitPostasi(s.db, { mailer: { send: (x) => yazilan.push(x) }, config: { devMailbox: true }, site: "http://x" }).calistir();
    assert.equal(yazilan.length, 1);
    assert.equal((await crm(id)).messages.at(-1).email.status, "dev_outbox");
    await kapat(id);
  });

  it("iletişim formu da aynı listede; yanıt gönderenin adresine gider", async () => {
    const f = { topic: "odeme", name: "Deniz Konuk Er", email: "deniz@bendevar-deneme.com", subject: "İade ne zaman gelir?", rentalNumber: 24, message: "Depozito iadem hâlâ hesabıma geçmedi, bakar mısınız?", privacyNoticeRead: true, noticeVersion: AYDINLATMA_SURUMU };
    const { token } = (await konuk.get("/api/contact/form")).json;
    await new Promise((r) => setTimeout(r, 3100)); // form 3 saniyeden hızlı gönderilemez
    const y = await konuk.post("/api/contact", { ...f, formToken: token });
    assert.equal(y.status, 201, y.text);
    const x = (await ops.get(`${KUTU}?kind=mesaj&q=${y.json.reference}`)).json.items[0];
    assert.deepEqual([x.name, x.email, x.category, x.subject, x.description, x.rentalId, x.priority, x.stageLabel], [f.name, f.email, "Ödeme", f.subject, f.message, 24, "high", "Yeni"]);
    gidenler.length = 0;
    const r = await ops.post(`${KUTU}/mesaj/${x.id}/replies`, { body: "İaden yarın hesabında olur." });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.item.stageLabel, "Kullanıcıdan Bilgi Bekleniyor");
    await s.app.yanitPostasi.calistir();
    assert.deepEqual([gidenler.length, gidenler[0]?.to, gidenler[0]?.text.includes("İaden yarın")], [1, f.email, true]);
    for (const stage of ["awaiting_reply", "resolved", "reviewing", "closed"]) assert.equal((await ops.patch(`${KUTU}/mesaj/${x.id}`, { stage })).json.item.stage, stage);
    assert.equal((await ops.post(`${KUTU}/mesaj/${x.id}/replies`, { body: "x" })).status, 409);
    assert.equal((await crm(x.id, "mesaj")).messages.length, 2);
    assert.equal((await ops.get(`${KUTU}/baska/1`)).status, 404);
  });
});
