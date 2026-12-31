/* CRM panosu: veri ucu (/api/crm/desk) ve ekibin ortak iş listesi (/api/crm/work). Geçici veri tabanı; dış servis yok. */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { demoYorumlariYukle } from "../../database/demo-yorumlar.js";
import { demoZenginlestir } from "../../database/demo-zengin.js";
import { DERS_NO } from "../lib/crm-veri.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

describe("CRM panosu", () => {
  let s, yonetici, operasyon, pazarlama, musteri;
  before(async () => {
    s = await startTestServer();
    sentetikYukle(s.db, s.config);
    [yonetici, operasyon, pazarlama, musteri] = [s.agent(), s.agent(), s.agent(), s.agent()];
    for (const [a, ad] of [[yonetici, "yonetici"], [operasyon, "operasyon"], [pazarlama, "pazarlama"], [musteri, "mert"]]) assert.equal((await a.login(`${ad}@demo.bendevar.test`, DEMO_PAROLA)).status, 200);
  });
  after(() => s.close());

  it("yetki sunucuda: girişsiz 401; müşteri ve pazarlama 403; pano verisi yalnız yönetici, iş listesi ekip", async () => {
    for (const yol of ["/api/crm/desk", "/api/crm/work"]) {
      assert.equal((await s.agent().get(yol)).status, 401);
      for (const a of [musteri, pazarlama]) assert.equal((await a.get(yol)).status, 403);
      assert.equal((await yonetici.get(yol)).status, 200);
      assert.equal((await operasyon.get(yol)).status, yol.endsWith("/desk") ? 403 : 200, "pano geliri gösterir: operasyona kapalı");
    }
    assert.equal((await pazarlama.post("/api/crm/work", { source: "web", title: "Yetkisiz iş" })).status, 403);
    assert.equal((await yonetici.post("/api/crm/work", { source: "web", title: "Belirteçsiz" }, { withCsrf: false })).status, 403);
  });

  it("kaynaklar karışmaz, sayılar ham tablolarla aynıdır, e-posta gönderilmez", async () => {
    const say = (q) => s.db.prepare(q).get().n;
    const syn = await yonetici.get("/api/crm/desk?source=synthetic");
    const web = await yonetici.get("/api/crm/desk?source=web");
    for (const y of [syn, web]) assert.doesNotMatch(y.text, /@|"(?:email|phone|address)":/);
    assert.equal(syn.json.rentals.length, say("SELECT count(*) AS n FROM crm_syn_rentals"));
    assert.equal(web.json.rentals.length, say("SELECT count(*) AS n FROM rentals"));
    assert.equal(syn.json.people.length, say("SELECT count(*) AS n FROM crm_customers WHERE source = 'synthetic'"));
    assert.equal(web.json.people.length, say("SELECT count(*) AS n FROM crm_customers WHERE source <> 'synthetic' AND (user_id IS NULL OR user_id NOT IN (SELECT user_id FROM user_roles WHERE role IN ('admin', 'ops', 'marketing')))"));
    assert.equal(syn.json.rentals.filter((r) => r.valid).reduce((t, r) => t + r.net, 0), s.db.prepare(`SELECT sum(n) AS n FROM (
      SELECT sum(i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) AS n FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id WHERE r.status = 'completed' GROUP BY r.id HAVING n > 0)`).get().n);
    assert.equal(syn.json.today, "2026-10-31");
    assert.deepEqual([syn.json.messages, web.json.campaigns], [[], []]);
  });

  it("birleşik görünüm: bütün kayıtlar bir kez, numaralar tekil, tutarlar iki kaynağın toplamı", async () => {
    const [web, syn, hepsi] = await Promise.all(["web", "synthetic", "all"].map(async (k) => (await yonetici.get("/api/crm/desk?source=" + k))));
    assert.doesNotMatch(hepsi.text, /@|"(?:email|phone|address)":|\(sentetik \d+\)/);
    for (const alan of ["people", "rentals", "tickets", "listings"]) {
      const l = hepsi.json[alan];
      assert.equal(l.length, web.json[alan].length + syn.json[alan].length, alan);
      assert.equal(new Set(l.map((x) => x.id)).size, l.length, `${alan}: numara tekil`);
    }
    for (const alan of ["net", "fee", "gross"]) {
      const topla = (y) => y.json.rentals.filter((r) => r.valid).reduce((t, r) => t + r[alan], 0);
      assert.equal(topla(hepsi), topla(web) + topla(syn), alan);
    }
    const kira = new Set(hepsi.json.rentals.map((r) => r.id));
    const ilan = new Set(hepsi.json.listings.map((l) => l.id));
    assert.ok(hepsi.json.tickets.every((t) => !t.rental || kira.has(t.rental)), "talep kendi kiralamasına bağlı");
    assert.ok(hepsi.json.rentals.every((r) => r.items.every(([id]) => ilan.has(id) || !(id > DERS_NO))), "örnek kiralama kendi ilanına bağlı");
    assert.equal(hepsi.json.campaigns.length, syn.json.campaigns.length);
    assert.equal(hepsi.json.scope.start, [web, syn].map((y) => y.json.scope.start).sort()[0]);
    assert.equal(hepsi.json.today, web.json.today);
  });

  it("ayrıntılı yönetim uçları da birleşir; örnek kaydın yazma ucu yoktur, sitedeki kayıt etkilenmez", async () => {
    const al = async (yol) => { const y = await yonetici.get("/api/crm" + yol); assert.equal(y.status, 200, yol + y.text); return y.json; };
    for (const yol of ["/rentals", "/listings", "/service/tickets"]) {
      const [w, d, h] = [await al(`${yol}?source=web`), await al(`${yol}?source=synthetic`), await al(`${yol}?source=all`)];
      assert.equal(h.total, w.total + d.total, yol);
    }
    const gun = "start=2026-01-01&end=2026-10-31";
    const [w, d, h] = [await al(`/finance?source=web`), await al(`/finance?source=synthetic&${gun}`), await al(`/finance?source=all&${gun}`)];
    assert.ok(h.metrics.netVolumeKurus.value >= d.metrics.netVolumeKurus.value);
    assert.deepEqual([h.deposits, h.payouts, h.reconciliation], [w.deposits, w.payouts, w.reconciliation], "ödeme kaydı yalnız site kiralamasında vardır");
    for (const yol of ["/dashboard", "/operations", "/service", "/service/analytics", "/analytics", "/rfm", "/cohorts", "/analytics/churn", "/analytics/growth", "/calendar?from=2026-10-01&to=2026-10-31"]) await al(yol + (yol.includes("?") ? "&" : "?") + "source=all");
    const r = (await al("/rentals?source=all&q=" + encodeURIComponent((await al("/rentals?source=synthetic")).rentals[0].reference))).rentals[0];
    assert.ok(r.id > DERS_NO);
    assert.equal((await al(`/rentals/synthetic/${r.id}`)).rental.reference, r.reference);
    const t = (await al("/service/tickets?source=all")).tickets.find((x) => x.id > DERS_NO);
    assert.equal((await al(`/service/tickets/${t.id}?source=all`)).readOnly, true);
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${t.id}/notes`, { body: "Yazılmamalı" })).status, 404);
    assert.equal((await yonetici.post(`/api/crm/rentals/${r.id}/cancel`, { reason: "Yazılmamalı bu işlem", expectedStatus: "pending" })).status, 404);
    const kitle = async (k) => (await yonetici.get(`/api/admin/campaigns/audience?segment=all&channel=email&audienceSource=${k}`)).json.audience;
    const [kw, kd, kh] = [await kitle("web"), await kitle("synthetic"), await kitle("all")];
    assert.deepEqual(kh, { segmentSize: kw.segmentSize + kd.segmentSize, reachable: kw.reachable + kd.reachable, suppressed: kw.suppressed + kd.suppressed });
  });

  it("web kapsamı, hesaplardan eski kiralamayı da içine alır", async () => {
    demoZenginlestir(s.db);
    demoYorumlariYukle(s.db, { komisyonBp: 1000 });
    const y = (await yonetici.get("/api/crm/desk?source=web")).json;
    const ilk = y.rentals.map((r) => r.created).sort()[0];
    assert.ok(ilk && y.scope.start <= ilk, `${y.scope.start} ≤ ${ilk}`);
    assert.equal(y.scope.end, y.today);
  });

  it("web talebindeki durum değişikliği panoda görünür", async () => {
    const t = await musteri.post("/api/support/tickets", { category: "account", subject: "Bildirim ayarı", body: "Bildirimleri nasıl kapatabilirim acaba?" });
    assert.equal(t.status, 201, t.text);
    const al = async () => (await yonetici.get("/api/crm/desk?source=web")).json.tickets.find((x) => x.id === t.json.ticket.id);
    assert.deepEqual([(await al()).status, (await al()).state], ["open", "within"]);
    assert.equal((await yonetici.patch(`/api/admin/support/tickets/${t.json.ticket.id}`, { status: "in_progress" })).status, 403, "yönetici yalnız görür");
    assert.equal((await operasyon.patch(`/api/admin/support/tickets/${t.json.ticket.id}`, { status: "in_progress" })).status, 200);
    const son = await al();
    assert.equal(son.status, "in_progress");
    assert.equal(son.history.at(-1)[1], "in_progress");
  });

  it("ortak iş: eklenir, atanır, tamamlanır, yeniden açılır; kaynaklar ayrı; aynı öneri ikinci kez açılmaz", async () => {
    const ekip = (await yonetici.get("/api/crm/service/staff")).json.staff;
    const kira = (await yonetici.get("/api/crm/desk?source=synthetic")).json.rentals[0].id;
    const g = { source: "synthetic", key: "ilan5-a-b", title: "Takvimi kontrol et", ids: [kira, kira], assigneeId: ekip[0].id, due: "2026-11-01", desc: "Not" };
    const y = await yonetici.post("/api/crm/work", g);
    assert.equal(y.status, 201, y.text);
    const [w] = y.json.items;
    assert.deepEqual([w.title, w.ids, w.who, w.due, w.done], ["Takvimi kontrol et", [kira], ekip[0].name, "2026-11-01", false]);
    assert.equal((await operasyon.post("/api/crm/work", g)).status, 409);
    assert.deepEqual((await operasyon.get("/api/crm/work?source=web")).json.items, [], "ders verisi işi web listesine girmez");
    const bitti = (await operasyon.patch(`/api/crm/work/${w.id}`, { done: true })).json.items[0];
    assert.deepEqual([bitti.done, bitti.title, bitti.who, bitti.ids], [true, w.title, w.who, w.ids], "öbür alanlar korunur");
    assert.equal((await yonetici.patch(`/api/crm/work/${w.id}`, { done: false })).json.items[0].done, false);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE action LIKE 'crm.work_%'").get().n, 3);
    // Birleşik liste: eski iş de görünür, kiralama numarası birleşik numaradır; aynı öneri yine ikinci kez açılmaz
    const hepsi = (await yonetici.get("/api/crm/work?source=all")).json.items;
    assert.deepEqual(hepsi.map((x) => x.ids), [[kira + DERS_NO]]);
    assert.equal((await yonetici.post("/api/crm/work", { ...g, source: "all", ids: [] })).status, 409);
    const webKira = (await yonetici.get("/api/crm/desk?source=web")).json.rentals[0].id;
    const ortak = await yonetici.post("/api/crm/work", { source: "all", title: "İki kayda bağlı iş", ids: [webKira, kira + DERS_NO] });
    assert.equal(ortak.status, 201, ortak.text);
    assert.deepEqual(ortak.json.items.map((x) => x.title), ["İki kayda bağlı iş", "Takvimi kontrol et"]);
    const eski = await yonetici.patch(`/api/crm/work/${w.id}?source=all`, { ids: [kira + DERS_NO], done: true });
    assert.deepEqual([eski.status, eski.json.items.length, eski.json.items.at(-1).ids], [200, 2, [kira + DERS_NO]]);
    s.db.prepare("DELETE FROM crm_work_items WHERE title = 'İki kayda bağlı iş'").run();
  });

  it("geçersiz iş kaydedilmez", async () => {
    const musteriId = s.db.prepare("SELECT id FROM users WHERE email = 'mert@demo.bendevar.test'").get().id;
    for (const g of [{ title: " " }, { title: "x" }, { title: "Tarih", due: "2026-02-31" }, { title: "Müşteriye", assigneeId: musteriId }, { title: "Kayıtsız", ids: [987654321] }]) {
      assert.equal((await yonetici.post("/api/crm/work", { source: "web", ...g })).status, 400, JSON.stringify(g));
    }
    assert.equal((await yonetici.patch("/api/crm/work/999999", { done: true })).status, 404);
    assert.deepEqual((await yonetici.get("/api/crm/work?source=web")).json.items, []);
  });
});
