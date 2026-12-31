/* P18-F · Görev listesi ve rol/erişim matrisi.
   Testler geçici bir veri tabanında çalışır; gerçek e-posta, SMS ya da ödeme başlatılmaz. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { MODUL_ROLLERI, YETENEK_ROLLERI, moduller, ucBolumu, yetenekler } from "../lib/crm-yetki.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
const ONAY = { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." };

describe("F2 · Rol kuralları (saf)", () => {
  it("modül ve işlem kuralları: finans yalnız yöneticide; denetim, parça ve segment modülleri rolüne göre", () => {
    assert.deepEqual(moduller(["admin"]), ["genel", "denetim", "gorevler", "takvim", "musteriler", "kiralamalar", "ilanlar", "parcalar", "iadeler", "talep", "finans", "hizmet", "segmentler", "pazarlama", "analitik", "sistem", "asistan"]);
    assert.deepEqual(moduller(["ops"]), ["genel", "gorevler", "takvim", "musteriler", "kiralamalar", "ilanlar", "parcalar", "iadeler", "talep", "hizmet", "asistan"]);
    assert.deepEqual(moduller(["marketing"]), ["genel", "kiralamalar", "ilanlar", "segmentler", "pazarlama", "analitik", "asistan"]);
    const yalniz = (o) => Object.fromEntries(["personel", "analytics", "editCampaigns", "cancelPaid", "decideDisputes"].map((k) => [k, o[k]]));
    assert.deepEqual(yalniz(yetenekler(["admin"])), { personel: true, analytics: true, editCampaigns: false, cancelPaid: true, decideDisputes: true });
    assert.deepEqual(yalniz(yetenekler(["ops"])), { personel: true, analytics: false, editCampaigns: false, cancelPaid: false, decideDisputes: false });
    assert.deepEqual(yalniz(yetenekler(["marketing"])), { personel: false, analytics: true, editCampaigns: true, cancelPaid: false, decideDisputes: false });
    assert.deepEqual([yetenekler(["admin"]).exportEmails, yetenekler(["ops"]).exportEmails, yetenekler(["admin"]).churnPersons, yetenekler(["marketing"]).churnPersons], [true, false, true, false]);
    assert.deepEqual(yetenekler(["ops", "marketing"]).analytics, true, "birden çok rol birleşir");
  });
  it("uç adresi bölüme düşer; bilinmeyen adres yönetim paneline", () => {
    assert.equal(ucBolumu("/api/crm/tasks/:type/:id/assign"), "gorevler");
    assert.equal(ucBolumu("/api/admin/campaigns/:id"), "pazarlama");
    assert.equal(ucBolumu("/api/crm/rfm"), "analitik");
    assert.equal(ucBolumu("/api/admin/disputes/:id/decision"), "hizmet");
    assert.equal(ucBolumu("/api/admin/users/:id"), "yonetim");
  });
});

describe("P18-F uçları", () => {
  let s, yonetici, operasyon, pazarlama, musteri, ids;
  const giris = async (e) => {
    const a = s.agent();
    assert.equal((await a.login(e, DEMO_PAROLA)).status, 200);
    return a;
  };
  const al = async (a, yol, durum = 200) => {
    const r = await a.get("/api" + yol);
    assert.equal(r.status, durum, `${yol}: ${r.text.slice(0, 300)}`);
    return r.json;
  };
  const ata = (a, tur, id, assigneeId, expectedAssigneeId) => a.post(`/api/crm/tasks/${tur}/${id}/assign`, { assigneeId, expectedAssigneeId });
  const kullanici = (email) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;
  const denetim = (eylem, hedef) => s.db.prepare("SELECT * FROM audit_events WHERE action = ? AND target_id = ? ORDER BY id DESC").get(eylem, hedef);

  before(async () => {
    s = await startTestServer();
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
    musteri = await giris("mert@demo.bendevar.test");
    ids = { admin: kullanici("yonetici@demo.bendevar.test"), ops: kullanici("operasyon@demo.bendevar.test"), marketing: kullanici("pazarlama@demo.bendevar.test") };
    // Geciken iade: sitenin akışıyla kirada bir kiralama kurulur (talep → onay → ödeme → teslim),
    // sonra YALNIZ bu geçici veri tabanında günleri geçmişe alınır.
    const sahip = await giris("ayse@demo.bendevar.test");
    const bas = bugunTR(); // teslim yalnız alış günü yapılabilir
    const bit = gunEkle(bas, 3);
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const k = await musteri.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(k.status, 201, k.text);
    const kid = k.json.rental.id;
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, ONAY)).status, 200);
    assert.equal((await odemeYap(musteri, kid)).dogrulama.json.rental.status, "confirmed");
    assert.equal((await sahip.post(`/api/rentals/${kid}/handover`, {})).status, 200);
    assert.equal((await musteri.post(`/api/rentals/${kid}/handover`, {})).json.rental.status, "in_progress");
    s.db.prepare("UPDATE rentals SET start_date = '2020-01-01', end_date = '2020-01-04' WHERE id = ?").run(kid);
    ids.kira = kid;
    // İncelenecek ilan: müşteri başkasının yayındaki ilanını bildirir
    const ilan = s.db.prepare("SELECT id FROM listings WHERE status = 'published' AND deleted_at IS NULL AND owner_id <> (SELECT id FROM users WHERE email = 'mert@demo.bendevar.test') ORDER BY id LIMIT 1").get();
    const b = await musteri.post(`/api/listings/${ilan.id}/reports`, { reason: "misleading", details: "Fotoğraf eşyayla uyuşmuyor." });
    assert.ok([201, 409].includes(b.status), b.text);
    ids.ilan = ilan.id;
    // Açık destek talebi: ekip, müşteri adına açar
    const m = s.db.prepare("SELECT k.id FROM crm_customers k JOIN users u ON u.id = k.user_id WHERE u.email = 'mert@demo.bendevar.test'").get();
    const t = await operasyon.post("/api/crm/service/tickets", { customerId: m.id, category: "rental", priority: "high", subject: "Teslim günü değişikliği", body: "Müşteri teslim gününü bir gün ertelemek istiyor." });
    assert.equal(t.status, 201, t.text);
    ids.talep = t.json.ticket?.id ?? t.json.id;
  });
  after(() => s.close());

  it("yetki: görevler yalnız yönetici ve operasyona; matris yalnız yöneticiye", async () => {
    for (const y of ["/crm/tasks", "/crm/access"]) assert.equal((await s.agent().get("/api" + y)).status, 401, y);
    await al(musteri, "/crm/tasks", 403);
    await al(pazarlama, "/crm/tasks", 403);
    await al(yonetici, "/crm/tasks");
    await al(operasyon, "/crm/tasks");
    await al(operasyon, "/crm/access", 403);
    await al(pazarlama, "/crm/access", 403);
    await al(yonetici, "/crm/access");
    assert.equal((await ata(pazarlama, "overdue_return", ids.kira, ids.marketing, null)).status, 403);
    const o = await al(operasyon, "/crm/session");
    assert.ok(o.modules.includes("gorevler"));
    assert.ok(!(await al(pazarlama, "/crm/session")).modules.includes("gorevler"));
  });

  it("görev listesi: türler kayıttan türetilir", async () => {
    const v = await al(operasyon, "/crm/tasks?assignee=all");
    const bul = (tur, id) => v.tasks.find((g) => g.type === tur && g.id === id);
    const gec = bul("overdue_return", ids.kira);
    assert.ok(gec, "geciken iade görev olur");
    assert.ok(gec.detail.daysLate > 0);
    const il = bul("listing_review", ids.ilan);
    assert.ok(il && il.detail.openReports >= 1, "açık bildirimi olan ilan görev olur");
    assert.ok(bul("ticket", ids.talep), "açık talep görev olur");
    assert.equal(v.counts.all, v.tasks.length);
    assert.deepEqual(Object.keys(v.counts.byType), ["ticket", "overdue_return", "listing_review", "dispute_review", "parts_check"]);
    assert.ok(v.tasks.every((g) => g.assignable === ["ticket", "overdue_return", "listing_review"].includes(g.type)));
    assert.ok(v.staff.every((u) => u.roles.every((r) => ["admin", "ops"].includes(r))), "atanabilir kişiler yalnız yönetici ve operasyon");
    assert.equal((await al(operasyon, "/crm/tasks?type=listing_review&assignee=all")).tasks.every((g) => g.type === "listing_review"), true);
    await al(operasyon, "/crm/tasks?assignee=herkes", 400);
  });

  it("bana ata: görev sahibine görünür, denetim kaydına yazılır", async () => {
    const r = await ata(operasyon, "overdue_return", ids.kira, ids.ops, null);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.task.assignee.id, ids.ops);
    assert.ok((await al(operasyon, "/crm/tasks")).tasks.some((g) => g.type === "overdue_return" && g.id === ids.kira), "operasyonun 'bana atanan' listesinde");
    assert.ok(!(await al(yonetici, "/crm/tasks")).tasks.some((g) => g.type === "overdue_return" && g.id === ids.kira), "yöneticinin listesinde değil");
    assert.ok((await al(yonetici, "/crm/tasks?assignee=others")).tasks.some((g) => g.id === ids.kira && g.type === "overdue_return"), "yönetici 'başkasında' görür");
    assert.ok(!(await al(yonetici, "/crm/tasks?assignee=unassigned")).tasks.some((g) => g.id === ids.kira && g.type === "overdue_return"));
    const a = denetim("task.assigned", ids.kira);
    assert.equal(a.actor_user_id, ids.ops);
    assert.equal(a.target_type, "rental");
    assert.deepEqual(JSON.parse(a.metadata_json), { task: "overdue_return", from: null, to: ids.ops, toName: JSON.parse(a.metadata_json).toName, self: true });
  });

  it("atananı değiştir: beklenen sorumlu tutmazsa 409, yetkisiz kişiye 400, değişiklik yoksa 409", async () => {
    assert.equal((await ata(yonetici, "overdue_return", ids.kira, ids.ops, ids.ops)).status, 403, "yönetici yalnız görür");
    const ikinci = await yeniKullanici(s, "ikinci-operasyon@example.test"), no = kullanici("ikinci-operasyon@example.test");
    s.db.prepare("INSERT INTO user_roles (user_id, role, granted_at) VALUES (?, 'ops', '2026-12-25T00:00:00Z')").run(no);
    assert.equal((await ata(ikinci, "overdue_return", ids.kira, no, null)).json.error.code, "STALE", "bayat görünümle üzerine yazılmaz");
    for (const x of [ids.marketing, ids.admin]) assert.equal((await ata(operasyon, "overdue_return", ids.kira, x, ids.ops)).status, 400, "yalnız operasyona atanır");
    assert.equal((await ata(operasyon, "overdue_return", ids.kira, ids.ops, ids.ops)).json.error.code, "NO_CHANGE");
    const r = await ata(ikinci, "overdue_return", ids.kira, no, ids.ops);
    assert.equal(r.status, 200, r.text);
    const m = JSON.parse(denetim("task.assigned", ids.kira).metadata_json);
    assert.deepEqual([m.from, m.to, m.self], [ids.ops, no, true]);
    assert.ok((await al(ikinci, "/crm/tasks")).tasks.some((g) => g.type === "overdue_return" && g.id === ids.kira), "artık ikinci kişide");
    assert.equal((await ata(operasyon, "overdue_return", ids.kira, null, no)).status, 200, "atama kaldırılabilir");
    assert.equal(JSON.parse(denetim("task.assigned", ids.kira).metadata_json).to, null);
    assert.equal(s.db.prepare("SELECT count(*) n FROM audit_events WHERE action = 'task.assigned' AND target_id = ?").get(ids.kira).n, 3, "her değişiklik ayrı kayıt");
  });

  it("ilan incelemesi ve destek talebi atanır; talep D'deki alana ve geçmişine yazılır", async () => {
    assert.equal((await ata(operasyon, "listing_review", ids.ilan, ids.ops, null)).status, 200);
    assert.equal(denetim("task.assigned", ids.ilan).target_type, "listing");
    const once = s.db.prepare("SELECT assigned_to FROM support_tickets WHERE id = ?").get(ids.talep).assigned_to ?? null;
    const r = await ata(operasyon, "ticket", ids.talep, ids.ops, once);
    assert.equal(r.status, 200, r.text);
    assert.equal(s.db.prepare("SELECT assigned_to FROM support_tickets WHERE id = ?").get(ids.talep).assigned_to, ids.ops);
    assert.equal(JSON.parse(denetim("support.assigned", ids.talep).metadata_json).via, "tasks");
    const t = await al(operasyon, `/crm/service/tickets/${ids.talep}?source=web`);
    assert.equal(t.ticket?.assignee?.id ?? t.assignee?.id, ids.ops, "talep ekranı aynı sorumluyu gösterir");
  });

  it("kapanan görev atanamaz; veri tabanı kuralı da yetkisiz sorumluyu reddeder", async () => {
    assert.equal((await ata(operasyon, "overdue_return", 999999, ids.ops, null)).status, 404);
    s.db.prepare("UPDATE support_tickets SET status = 'resolved', resolved_at = ? WHERE id = ?").run(new Date().toISOString(), ids.talep);
    assert.equal((await ata(operasyon, "ticket", ids.talep, null, ids.ops)).json.error.code, "TASK_CLOSED");
    assert.ok(!(await al(operasyon, "/crm/tasks?assignee=all")).tasks.some((g) => g.type === "ticket" && g.id === ids.talep), "çözülen talep listeden düşer");
    assert.throws(() => s.db.prepare("INSERT INTO crm_task_assignments (task_type, target_id, assignee_user_id, updated_at) VALUES ('listing_review', 424242, ?, 'x')").run(ids.marketing), /yonetici ya da operasyon/);
    assert.throws(() => s.db.prepare("UPDATE crm_task_assignments SET assignee_user_id = ? WHERE task_type = 'listing_review' AND target_id = ?").run(ids.marketing, ids.ilan), /yonetici ya da operasyon/);
  });

  it("yalnız yönetici: CSV'de e-posta ve pasifleşme kişi listesi; matris aynı kuralı gösterir", async () => {
    const csv = async (a) => { const r = await a.get("/api/crm/customers/export.csv"); assert.equal(r.status, 200, r.text.slice(0, 200)); return r.text.replace(/^\uFEFF/, "").split(/\r?\n/)[0]; };
    assert.match(await csv(yonetici), /E-posta/);
    assert.doesNotMatch(await csv(operasyon), /E-posta/, "operasyon CSV alır ama e-posta sütunu olmadan");
    assert.equal((await pazarlama.get("/api/crm/customers/export.csv")).status, 403);
    const ch = async (a) => al(a, "/crm/analytics/churn?source=web");
    const y = await ch(yonetici);
    const p = await ch(pazarlama);
    assert.ok(Array.isArray(y.customers) && y.customersHidden === false);
    assert.deepEqual([p.customers, p.customersHidden], [null, true], "pazarlama sayıları görür, kişileri görmez");
    assert.deepEqual(p.summary, y.summary, "sayılar iki rolde aynı");
    await al(operasyon, "/crm/analytics/churn?source=web", 403);
    const m = await al(yonetici, "/crm/access");
    for (const k of ["exportEmails", "churnPersons"]) assert.deepEqual(m.capabilities.find((c) => c.code === k).roles, ["admin"], k);
  });

  it("erişim matrisi sunucunun gerçek kuralından üretilir: her GET ucu her rolle denenir", async () => {
    const m = await al(yonetici, "/crm/access");
    assert.deepEqual(m.roles.map((r) => r.code), ["admin", "ops", "marketing"]);
    assert.deepEqual(m.modules.map((x) => x.code), MODUL_ROLLERI.map((x) => x.code));
    assert.deepEqual(m.capabilities.map((c) => c.code), Object.keys(YETENEK_ROLLERI));
    const uc = (y, yol) => m.endpoints.find((e) => e.method === y && e.path === yol);
    assert.deepEqual(uc("POST", "/api/crm/tasks/:type/:id/assign").roles, ["ops"]);
    assert.deepEqual(uc("PUT", "/api/admin/users/:id/roles/:role").roles, ["admin"]);
    assert.deepEqual(uc("POST", "/api/admin/disputes/:id/decision").roles, YETENEK_ROLLERI.decideDisputes.roles, "işlem kuralı uç kuralıyla tutarlı");
    assert.ok(m.endpoints.length > 60);
    assert.ok(!m.endpoints.some((e) => e.method === "HEAD"));
    const ajan = { admin: yonetici, ops: operasyon, marketing: pazarlama };
    const gets = m.endpoints.filter((e) => e.method === "GET");
    // Fastify sorgu biçimini rol denetiminden önce doğrular; zorunlu sorgusu olan uçlara geçerli bir sorgu verilir,
    // böylece her denemede sunucunun gerçek yetki kararı (403 ya da değil) ölçülür.
    const T = bugunTR();
    const SORGU = { "/api/crm/campaigns/offers/audience": "?rfmSegment=champions", "/api/crm/coupons": "?q=mert", "/api/admin/campaigns/audience": "?segment=all&channel=email&audienceSource=web", "/api/crm/calendar": `?from=${T}&to=${gunEkle(T, 6)}` };
    let denenen = 0;
    const sorun = [];
    for (const e of gets) {
      const yol = e.path.replace(/:role\b/, "ops").replace(/:type\b/, "ticket").replace(/:[a-zA-Z]+/g, "1") + (SORGU[e.path] ?? "");
      for (const rol of ["admin", "ops", "marketing"]) {
        const d = (await ajan[rol].get(yol)).status;
        if (e.roles.includes(rol) ? d === 403 || d === 400 : d !== 403) sorun.push(`${rol} ${yol}: matris ${e.roles.includes(rol) ? "izin veriyor" : "izin vermiyor"}, sunucu ${d}`);
        denenen += 1;
      }
    }
    assert.deepEqual(sorun, []);
    assert.equal(denenen, gets.length * 3);
    // Modül kuralı uçlarla tutarlı: modülü görmeyen rol o bölümün hiçbir ucuna giremez
    for (const mod of m.modules.filter((x) => !["genel", "asistan"].includes(x.code))) {
      const bolum = m.endpoints.filter((e) => e.module === mod.code);
      for (const rol of ["admin", "ops", "marketing"].filter((r) => !mod.roles.includes(r))) {
        assert.ok(bolum.every((e) => !e.roles.includes(rol)), `${mod.code}: ${rol} modülü görmüyor ama bir uca izni var`);
      }
    }
  });
});
