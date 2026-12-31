/* Operasyon ekranları (routes/crm-kontrol.js) ve talebin kuralla dağıtılması (lib/destek-yonlendir.js) */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { siniflandir, sorumluSec } from "../lib/destek-yonlendir.js";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer } from "./helpers.js";

describe("destek sınıflandırma kuralı", () => {
  it("müşterinin seçtiği konu korunur; 'Diğer' metinden bulunur; güvenlik acildir", () => {
    const s = (category, subject, body = "", hasRental = false) => { const r = siniflandir({ category, subject, body, hasRental }); return [r.category, r.priority]; };
    assert.deepEqual(s("account", "Ödeme sorunu"), ["account", "normal"]);
    assert.deepEqual(s("other", "Kuponum çalışmıyor", "Hata veriyor", true), ["payment", "high"]);
    assert.deepEqual(s("other", "Matkap çalışmıyor", "Gövdesi çizik", true), ["damage", "high"]);
    assert.deepEqual(s("other", "Şifremi unuttum"), ["account", "normal"]);
    assert.deepEqual(s("rental", "Teslimde tehdit edildim"), ["rental", "urgent"]);
    assert.deepEqual(s("other", "Merhaba"), ["other", "normal"]);
  });
});

describe("operasyon ekranları", () => {
  let s, admin, ops, paz, mert, kid;
  const db = () => s.db;
  const al = async (a, yol) => { const r = await a.get("/api/crm" + yol); assert.equal(r.status, 200, r.text); return r.json; };
  before(async () => {
    s = await startTestServer();
    sentetikYukle(s.db, s.config);
    [admin, ops, paz, mert] = await Promise.all(["yonetici", "operasyon", "pazarlama", "mert"].map(async (ad) => { const a = s.agent(); assert.equal((await a.login(`${ad}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return a; }));
    const i = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
    const ayse = s.agent(), start = gunEkle(bugunTR(), 10), end = gunEkle(start, 2);
    await ayse.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    const q = (await s.agent().get(`/api/listings/${i.id}/quote?start=${start}&end=${end}`)).json.quote;
    const k = await mert.post("/api/rentals", { listingId: i.id, start, end, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(k.status, 201, k.text);
    kid = k.json.rental.id;
    const o = await ayse.post(`/api/rentals/${kid}/approve`, { pickupTime: "11:00", returnTime: "17:00" });
    assert.equal(o.status, 200, o.text);
    await odemeYap(mert, kid);
  });
  after(() => s.close());

  it("kontrol: yalnız operasyon yazar; eksik satır, sorunlu onay ve gerekçesiz ret geçmez; geçmiş değişmez", async () => {
    const once = db().prepare("SELECT * FROM rentals WHERE id = ?").get(kid);
    const v = await al(ops, "/inspections/" + kid);
    assert.equal(v.can.inspect, true, v.blocked);
    const items = v.checklist.map((x) => ({ key: x.key, result: "ok" }));
    const yaz = (a, g) => a.post("/api/crm/inspections/" + kid, { stage: v.stage, decision: "approved", items, ...g });
    for (const a of [admin, paz, mert]) assert.equal((await yaz(a)).status, 403);
    assert.equal((await al(admin, "/inspections/" + kid)).can.inspect, false);
    assert.equal((await yaz(ops, { items: items.slice(1) })).status, 400, "eksik satır");
    const bozuk = items.map((x, i) => (i ? x : { ...x, result: "missing" }));
    assert.equal((await yaz(ops, { items: bozuk })).status, 400, "sorunlu satırla onay olmaz");
    assert.equal((await yaz(ops, { items: bozuk, decision: "rejected", note: "kısa" })).status, 400);
    assert.equal((await yaz(ops, { stage: v.stage === "pre" ? "post" : "pre" })).json.error.code, "STALE");
    assert.equal((await yaz(ops, { items: bozuk, decision: "rejected", note: "Bir parça kutudan çıkmadı." })).status, 201);
    assert.equal((await al(ops, "/inspections")).rentals.find((x) => x.id === kid).state, "rejected");
    const son = await yaz(ops);
    assert.equal(son.status, 201, son.text);
    assert.deepEqual(son.json.history.map((h) => h.decision), ["approved", "rejected"]);
    assert.deepEqual(db().prepare("SELECT * FROM rentals WHERE id = ?").get(kid), once, "kiralama ve ödeme değişmez");
    assert.throws(() => db().prepare("UPDATE audit_events SET metadata_json = '{}' WHERE action = 'rental.inspected'").run());
  });

  it("talep dağıtımı: sahipsiz açık talep operasyona atanır, müşteriye 'diğer' konusu düzeltilmiş görünür", async () => {
    const t = await mert.post("/api/support/tickets", { category: "other", subject: "Şifremi unuttum", body: "Hesabıma giriş yapamıyorum, yardımcı olur musunuz?" });
    assert.equal(t.status, 201, t.text);
    const satir = () => db().prepare("SELECT category, priority, assigned_to FROM support_tickets WHERE id = ?").get(t.json.ticket.id);
    const no = db().prepare("SELECT id FROM users WHERE email = 'operasyon@demo.bendevar.test'").get().id;
    assert.deepEqual({ ...satir() }, { category: "account", priority: "normal", assigned_to: no });
    db().prepare("UPDATE support_tickets SET assigned_to = NULL WHERE id = ?").run(t.json.ticket.id);
    for (const a of [admin, paz]) assert.equal((await a.post("/api/crm/service/auto-assign", {})).status, 403);
    assert.ok((await ops.post("/api/crm/service/auto-assign", {})).json.assigned >= 1);
    assert.equal(satir().assigned_to, no);
    assert.equal((await ops.post("/api/crm/service/auto-assign", {})).json.assigned, 0, "ikinci kez iş yok");
    assert.equal(sorumluSec(db(), no), null, "kişi kendi talebine atanmaz");
  });

  it("destek: aynı süzgeç liste, gösterge ve analizde aynı sayıyı verir", async () => {
    for (const q of ["priority=high", "category=Hasar", "status=resolved", "priority=high&category=Hasar"]) {
      const l = await al(ops, "/service/tickets?source=all&" + q);
      const g = (await al(ops, "/indicators?module=support&source=all&" + q)).data;
      assert.equal(g.total, l.total, q);
    }
  });

  it("müşteri grupları ve iadeler: sayılar ham kayıtlarla aynı; tutar sızmaz", async () => {
    const m = await al(ops, "/customers/operations");
    for (const g of ["active", "tickets", "disputes", "recurring"]) assert.equal((await al(ops, "/customers/operations?group=" + g)).total, m.counts[g], g);
    assert.doesNotMatch(JSON.stringify(m), /commission|netVolume/i);
    assert.equal((await al(ops, "/refunds")).total, db().prepare("SELECT count(*) AS n FROM refunds").get().n);
    assert.doesNotMatch(JSON.stringify(await al(ops, "/demand?source=all")), /commission|Kurus/i);
  });
});
