/* CRM bildirim zili: olay doğru birime düşer, iş bitince kalkar, okundu bilgisi kişiye özeldir. Geçici veritabanı; dış servis yok. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);

describe("CRM bildirimleri", () => {
  let s, yonetici, ops, pazarlama, mert, id;
  const giris = async (ad) => { const a = s.agent(); assert.equal((await a.login(`${ad}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return a; };
  const al = async (a) => { const r = await a.get("/api/crm/notifications"); assert.equal(r.status, 200, r.text); return r.json; };
  const bul = async (a, kosul) => (await al(a)).items.find(kosul);
  const kimlik = (ad) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(`${ad}@demo.bendevar.test`).id;

  before(async () => {
    s = await startTestServer();
    [yonetici, ops, pazarlama, mert] = await Promise.all(["yonetici", "operasyon", "pazarlama", "mert"].map(giris));
    id = { yonetici: kimlik("yonetici"), ops: kimlik("operasyon"), pazarlama: kimlik("pazarlama") };
  });
  after(() => s.close());

  it("yalnız ekibe açıktır", async () => {
    assert.equal((await s.agent().get("/api/crm/notifications")).status, 401);
    assert.equal((await mert.get("/api/crm/notifications")).status, 403);
    assert.equal((await mert.post("/api/crm/notifications/read", { keys: ["uye:1"] })).status, 403);
    assert.equal((await ops.post("/api/crm/notifications/read", { keys: [] })).status, 400);
  });

  it("yeni üye üç birime de düşer; pazarlama adını görmez", async () => {
    const once = await al(ops);
    await yeniKullanici(s, "zil-uye@bendevar.test");
    const u = s.db.prepare("SELECT u.id, p.display_name AS ad FROM users u JOIN profiles p ON p.user_id = u.id ORDER BY u.id DESC LIMIT 1").get();
    const uye = (o) => o.key === "uye:" + u.id;
    for (const a of [yonetici, ops]) { const o = await bul(a, uye); assert.ok(o.detail.includes(u.ad)); assert.equal(o.target.kind, "customer"); assert.equal(o.read, false); }
    const p = await al(pazarlama);
    assert.ok(p.items.some(uye));
    assert.ok(!JSON.stringify(p).includes(u.ad), "pazarlamaya ad gitmez");
    assert.ok(p.items.every((o) => o.type === "member"), "pazarlamaya operasyon işi düşmez");
    assert.equal((await al(ops)).unread, once.unread + 1);
  });

  it("onay bekleyen ilan yalnız operasyona düşer, karar verilince kalkar", async () => {
    const l = s.db.prepare("SELECT id FROM listings WHERE status = 'published' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1").get().id;
    const ilan = (o) => o.type === "listing" && o.target.id === l;
    assert.equal(await bul(ops, ilan), undefined);
    s.db.prepare("UPDATE listings SET status = 'pending_review', submitted_at = ? WHERE id = ?").run(new Date().toISOString(), l);
    assert.equal((await bul(ops, ilan)).title, "İlan onay bekliyor");
    for (const a of [yonetici, pazarlama]) assert.equal(await bul(a, ilan), undefined);
    s.db.prepare("UPDATE listings SET status = 'published' WHERE id = ?").run(l);
    assert.equal(await bul(ops, ilan), undefined);
  });

  it("siteden gelen kiralama talebi düşer", async () => {
    const bas = gunEkle(bugunTR(), 20), bit = gunEkle(bas, 2);
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const k = await mert.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(k.status, 201, k.text);
    assert.ok(await bul(ops, (o) => o.key === "kira:" + k.json.rental.id));
    assert.equal(await bul(yonetici, (o) => o.key === "kira:" + k.json.rental.id), undefined);
  });

  it("görev yalnız atanan kişiye düşer; kendine atama ve biten iş haber vermez", async () => {
    const atama = (o) => o.type === "assigned";
    const r = await yonetici.post("/api/crm/work", { source: "web", title: "Raf ölçülerini denetle", assigneeId: id.ops });
    assert.equal(r.status, 201, r.text);
    const o = await bul(ops, (x) => atama(x) && x.detail.startsWith("Raf ölçülerini denetle"));
    assert.equal(o.target.kind, "work");
    assert.equal(await bul(yonetici, (x) => atama(x) && x.detail.startsWith("Raf")), undefined);
    assert.equal((await ops.patch("/api/crm/work/" + o.target.id, { done: true })).status, 200);
    assert.equal(await bul(ops, (x) => x.key === o.key), undefined);

    const f = await mert.post("/api/support/tickets", { contactName: "Mert Kaya", category: "other", subject: "Zil denemesi talebi", body: "Teslim saatini değiştirmek istiyorum, yardımcı olur musunuz?" });
    assert.equal(f.status, 201, f.text);
    const t = s.db.prepare("SELECT id, assigned_to FROM support_tickets ORDER BY id DESC LIMIT 1").get();
    assert.equal(t.assigned_to, id.ops, "talep açılınca sorumlusu atanır");
    assert.equal((await bul(ops, (x) => x.target.kind === "ticket" && x.target.id === t.id)).title, "Sana görev atandı");
    const ikinci = await yeniKullanici(s, "zil-operasyon@bendevar.test");
    s.db.prepare("INSERT INTO user_roles (user_id, role, granted_at) SELECT id, 'ops', '2026-12-25T00:00:00Z' FROM users WHERE email = 'zil-operasyon@bendevar.test'").run();
    const ata = (a, kisi) => a.post(`/api/crm/tasks/ticket/${t.id}/assign`, { assigneeId: kisi, expectedAssigneeId: s.db.prepare("SELECT assigned_to AS n FROM support_tickets WHERE id = ?").get(t.id).n });
    assert.equal((await ata(yonetici, null)).status, 403, "yönetici yalnız görür");
    assert.equal((await ata(ikinci, null)).status, 200);
    const talep = (x) => x.target.kind === "ticket" && x.target.id === t.id;
    assert.equal((await ata(ikinci, id.ops)).status, 200);
    const gelen = (await al(ops)).items.filter(talep);
    assert.deepEqual(gelen.map((x) => x.type), ["assigned"], "aynı talep iki satır olmaz");
    assert.equal((await ata(ikinci, null)).status, 200);
    assert.equal((await ata(ops, id.ops)).status, 200);
    assert.ok(!(await al(ops)).items.some((x) => talep(x) && atama(x)), "kendi kendine atama");
  });

  it("okundu bilgisi kalıcıdır ve kişiye özeldir", async () => {
    const [o, y] = [await al(ops), await al(yonetici)];
    assert.ok(o.unread > 1);
    const ilk = o.items[0].key;
    const r = await ops.post("/api/crm/notifications/read", { keys: [ilk, "uydurma:1"] });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.unread, o.unread - 1);
    assert.equal(r.json.items.find((x) => x.key === ilk).read, true);
    assert.equal((await al(yonetici)).unread, y.unread);
    assert.ok(!s.db.prepare("SELECT value FROM app_meta WHERE key = ?").get("crm_bildirim:" + id.ops).value.includes("uydurma"));
    assert.equal((await ops.post("/api/crm/notifications/read", { keys: o.items.map((x) => x.key) })).json.unread, 0);
  });

  it("panoda kaldırılan bölümler yok", async () => {
    const js = (await yonetici.get("/js/crm-pano.js")).text;
    for (const m of ["Bölge dağılımı", "Kiralama nereden geliyor"]) assert.ok(!js.includes(m), m);
  });
});
