/* P18-D · Teslim ve iade takvimi, teslim/iade türü, destek talebi yönetimi, hizmet hedefleri ve destek analitiği.
   Testler geçici bir veri tabanında çalışır; gerçek e-posta, SMS ya da ödeme başlatılmaz. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { COZUM_HEDEF_SAAT, slaOzeti, uyumOrani } from "../lib/crm-sla.js";
import { cakismalar, takvimOlaylari } from "../lib/crm-takvim.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const S = (iso, saat) => new Date(Date.parse(iso) + saat * 3600000).toISOString();
const T0 = "2026-12-01T09:00:00.000Z";
const talep = (o) => ({ createdAt: T0, priority: "normal", status: "open", firstResponseAt: null, firstResponseDueAt: S(T0, 48), resolvedAt: null, ...o });

describe("Hizmet hedefleri (saf hesap)", () => {
  it("ilk yanıt ve çözüm ayrı ölçülür; sınırda hedefte sayılır", () => {
    const x = slaOzeti(talep({ firstResponseAt: S(T0, 48), status: "resolved", resolvedAt: S(T0, 72) }), S(T0, 100));
    assert.deepEqual([x.firstResponse.state, x.firstResponse.met, x.firstResponse.hours], ["completed", true, 48]);
    assert.deepEqual([x.resolution.state, x.resolution.met, x.resolution.targetHours], ["completed", true, 72]);
    const y = slaOzeti(talep({ firstResponseAt: S(T0, 48.01), status: "closed", resolvedAt: S(T0, 72.5) }), S(T0, 100));
    assert.deepEqual([y.firstResponse.met, y.resolution.met], [false, false]);
  });

  it("süren talep: hedef içinde, yaklaşıyor (kalan < %25), aşıldı", () => {
    assert.equal(slaOzeti(talep({}), S(T0, 10)).firstResponse.state, "within");
    assert.equal(slaOzeti(talep({}), S(T0, 37)).firstResponse.state, "approaching", "kalan 11 saat, hedefin dörtte biri 12 saat");
  });

  it("yaklaşıyor ve aşıldı sınırları; kalan süre negatif olur", () => {
    assert.equal(slaOzeti(talep({}), S(T0, 36)).firstResponse.state, "within", "tam %25'te henüz yaklaşmıyor");
    assert.equal(slaOzeti(talep({}), S(T0, 36.5)).firstResponse.state, "approaching");
    const z = slaOzeti(talep({}), S(T0, 50));
    assert.deepEqual([z.firstResponse.state, z.firstResponse.remainingHours], ["breached", -2]);
    assert.equal(z.resolution.state, "within", "çözüm hedefi 72 saat, ayrı işler");
    assert.equal(slaOzeti(talep({ priority: "urgent", firstResponseDueAt: S(T0, 4) }), S(T0, 25)).resolution.state, "breached");
  });

  it("eksik ya da tutarsız zaman: Hesaplanamıyor; süre uydurulmaz", () => {
    assert.equal(slaOzeti(talep({ createdAt: null }), S(T0, 1)).firstResponse.state, "unmeasured");
    assert.equal(slaOzeti(talep({ firstResponseDueAt: null }), S(T0, 1)).firstResponse.state, "unmeasured");
    assert.equal(slaOzeti(talep({ firstResponseAt: S(T0, -1) }), S(T0, 1)).firstResponse.state, "unmeasured", "yanıt açılıştan önce olamaz");
    const k = slaOzeti(talep({ status: "closed", resolvedAt: S(T0, 5) }), S(T0, 10));
    assert.deepEqual([k.firstResponse.state, k.firstResponse.hours], ["unmeasured", null], "yanıtsız kapanan talepte ilk yanıt süresi yok");
    assert.equal(slaOzeti(talep({ priority: "bilinmiyor" }), S(T0, 1)).resolution.state, "unmeasured");
  });

  it("yeniden açılan talep: çözüm süresi işlemeye devam eder; son çözümle tamamlanır", () => {
    assert.equal(slaOzeti(talep({ status: "in_progress", resolvedAt: null, firstResponseAt: S(T0, 1) }), S(T0, 80)).resolution.state, "breached");
    const t = slaOzeti(talep({ status: "resolved", resolvedAt: S(T0, 90), firstResponseAt: S(T0, 1) }), S(T0, 95));
    assert.deepEqual([t.resolution.state, t.resolution.hours, t.resolution.met], ["completed", 90, false]);
  });

  it("uyum oranı: süren ve ölçülemeyen talep paydaya girmez", () => {
    const u = uyumOrani([{ state: "completed", met: true }, { state: "completed", met: false }, { state: "breached" }, { state: "within" }, { state: "unmeasured" }, { state: "approaching" }]);
    assert.deepEqual([u.completedMet, u.completedMissed, u.breached, u.measured, u.rate], [1, 1, 1, 3, 33.3]);
    assert.equal(uyumOrani([{ state: "within" }]).rate, null);
    assert.deepEqual(COZUM_HEDEF_SAAT, { urgent: 24, high: 48, normal: 72, low: 120 });
  });
});

describe("Takvim olayları (saf hesap)", () => {
  const ad = new Map([[1, { id: 1, name: "Ayşe Demo", code: "BV-M00001" }], [2, { id: 2, name: "Mert Demo", code: "BV-M00002" }]]);
  const k = (o) => ({ id: 1, reference: "#1", title: "Matkap", renterId: 2, ownerId: 1, status: "confirmed", start: "2026-12-10", end: "2026-12-12", items: [{ listingId: 7, category: "Alet" }], ...o });
  const R = [
    k({ id: 1 }), k({ id: 2, status: "cancelled" }), k({ id: 3, status: "rejected" }), k({ id: 4, status: "expired" }),
    k({ id: 5, status: "in_progress", start: "2026-12-01", end: "2026-12-05" }), k({ id: 6, status: "pending", start: "2026-12-11", end: "2026-12-11", items: [{ listingId: 8, category: "Kamp" }] }),
  ];
  const o = (ek = {}) => takvimOlaylari(R, { bas: "2026-12-01", bit: "2026-12-31", bugun: "2026-12-08", ad, ...ek });

  it("iptal, ret ve süresi dolan varsayılan görünümde yok; seçilince aktif değil işaretli", () => {
    const v = o();
    assert.deepEqual([...new Set(v.events.map((e) => e.rentalId))].sort(), [1, 5, 6]);
    const iptal = o({ suzgec: { status: "cancelled" } });
    assert.deepEqual([...new Set(iptal.events.map((e) => [e.rentalId, e.active].join()))], ["2,false"]);
    assert.deepEqual(o({ suzgec: { status: "expired" } }).events.map((e) => e.rentalId), [4, 4], "süresi dolan ayrı seçilir");
  });

  it("teslim ve iade olayları; geciken iade, yaklaşan teslim; saat yoksa gün boyu", () => {
    const v = o({ plan: new Map([[1, { pickup_planned_at: "2026-12-10T07:00:00.000Z", return_planned_at: null }]]) });
    const t1 = v.events.find((e) => e.rentalId === 1 && e.kind === "pickup");
    assert.deepEqual([t1.day, t1.at, t1.upcoming], ["2026-12-10", "2026-12-10T07:00:00.000Z", true]);
    assert.equal(v.events.find((e) => e.rentalId === 1 && e.kind === "return").at, null, "gün boyu");
    assert.equal(v.events.find((e) => e.rentalId === 5 && e.kind === "return").overdue, true);
    assert.deepEqual([v.summary.overdueReturns, v.summary.pending, v.summary.confirmed, v.overdue[0].daysLate], [1, 1, 1, 3]);
  });

  it("süzgeçler: kategori, sahip/kiracı adı ya da kodu, teslim ve iade türü (kayıt yoksa Belirtilmemiş)", () => {
    assert.deepEqual([...new Set(o({ suzgec: { category: "Kamp" } }).events.map((e) => e.rentalId))], [6]);
    assert.equal(o({ suzgec: { renter: "mert" } }).events.length, o().events.length);
    assert.equal(o({ suzgec: { owner: "BV-M00002" } }).events.length, 0);
    const teslim = new Map([[1, { delivery: "owner_delivery" }]]);
    assert.deepEqual([...new Set(o({ teslim, suzgec: { delivery: "owner_delivery" } }).events.map((e) => e.rentalId))], [1]);
    assert.deepEqual([...new Set(o({ teslim, suzgec: { delivery: "unspecified" } }).events.map((e) => e.rentalId))].sort(), [5, 6]);
    assert.equal(o({ teslim, suzgec: { return: "unspecified" } }).events.length, o().events.length, "iade türü bağımsızdır");
  });

  it("çakışma: yalnız kesinleşmiş kiralamalarda, iade günü yeni teslim olabilir", () => {
    assert.deepEqual(cakismalar([k({ id: 1 }), k({ id: 2, start: "2026-12-12", end: "2026-12-14" })]), []);
    assert.deepEqual(cakismalar([k({ id: 1 }), k({ id: 2, start: "2026-12-11", end: "2026-12-14" })]), [{ listingId: 7, rentals: [1, 2] }]);
    assert.deepEqual(cakismalar([k({ id: 1 }), k({ id: 2, status: "pending", start: "2026-12-11" })]), []);
  });
});

describe("CRM operasyon uçları (P18-D)", () => {
  let s, yonetici, operasyon, pazarlama;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);
  const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0);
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
  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  const musteriNo = (email) => s.db.prepare("SELECT k.id FROM crm_customers k JOIN users u ON u.id = k.user_id WHERE u.email = ?").get(email).id;
  const kullaniciNo = (email) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;

  before(async () => {
    s = await startTestServer();
    assert.equal(sentetikYukle(s.db, s.config).loaded, true);
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
  });
  after(() => s.close());

  it("yetki sunucuda: girişsiz 401, müşteri ve pazarlama 403, yönetici ve operasyon 200", async () => {
    const yollar = [`/crm/calendar?from=${T(0)}&to=${T(6)}`, "/crm/service/staff", "/crm/service/analytics", "/crm/service/tickets/1?source=synthetic"];
    const musteri = await giris("mert@demo.bendevar.test");
    for (const y of yollar) {
      assert.equal((await s.agent().get("/api" + y)).status, 401, y);
      assert.equal((await musteri.get("/api" + y)).status, 403, y);
      assert.equal((await pazarlama.get("/api" + y)).status, 403, y);
      for (const a of [yonetici, operasyon]) assert.equal((await a.get("/api" + y)).status, 200, y);
    }
    assert.equal((await pazarlama.post("/api/crm/service/tickets/1/notes", { body: "deneme notu" })).status, 403);
    assert.equal((await pazarlama.post("/api/crm/rentals/1/handover", { kind: "delivery", method: "renter_pickup" })).status, 403);
    const oturum = await al(operasyon, "/crm/session");
    assert.ok(oturum.modules.includes("takvim"));
    assert.ok(!(await al(pazarlama, "/crm/session")).modules.includes("takvim"), "pazarlama takvimi görmez");
  });

  it("takvim: tarih aralığı denetlenir; sentetik veri saat ve teslim türü uydurmaz", async () => {
    assert.equal((await operasyon.get(`/api/crm/calendar?from=${T(5)}&to=${T(0)}`)).json.error.fields.to, "Bitiş başlangıçtan önce olamaz.");
    assert.equal((await operasyon.get(`/api/crm/calendar?from=${T(0)}&to=${T(94)}`)).status, 400);
    assert.equal((await operasyon.get(`/api/crm/calendar?from=2026-02-30&to=2026-03-02`)).status, 400);
    assert.equal((await operasyon.get(`/api/crm/calendar?from=${T(0)}`)).status, 400);
    const kapsam = (await al(operasyon, "/crm/session")).sources.synthetic.scope;
    const v = await al(operasyon, `/crm/calendar?source=synthetic&from=${gunEkle(kapsam.end, -60)}&to=${kapsam.end}`);
    assert.equal(v.source, "synthetic");
    assert.ok(v.events.length > 0);
    assert.ok(v.events.every((e) => e.at === null && e.deliveryMethod === "unspecified" && e.returnMethod === "unspecified"));
    assert.ok(v.events.every((e) => !["cancelled", "rejected", "expired"].includes(e.status)), "pasif kayıt varsayılan görünümde yok");
    assert.equal(v.hasTimes, false);
    assert.equal(v.conflicts.count, 0, "sentetik veride kesinleşmiş çakışma yok");
    const iptal = await al(operasyon, `/crm/calendar?source=synthetic&from=${gunEkle(kapsam.end, -90)}&to=${kapsam.end}&status=cancelled`);
    assert.ok(iptal.events.length > 0 && iptal.events.every((e) => e.status === "cancelled" && e.active === false) && iptal.inactiveShown);
    // Bugünün işleriyle aynı geciken iade kuralı
    const o = await al(operasyon, "/crm/operations?source=synthetic");
    assert.equal(v.summary.overdueReturns, o.overdue.total);
    assert.deepEqual([v.summary.upcomingPickups, v.summary.upcomingReturns], [o.pickups.total, o.returns.total], "yaklaşan sayılar aralıktan bağımsız ve aynı kural");
    const gecmisHafta = await al(operasyon, `/crm/calendar?source=synthetic&from=${gunEkle(kapsam.end, -200)}&to=${gunEkle(kapsam.end, -194)}`);
    assert.equal(gecmisHafta.summary.upcomingPickups, o.pickups.total);
  });

  it("teslim ve iade türü: varsayılan Belirtilmemiş; ekip ayrı ayrı kaydeder; kural dışı değer reddedilir; geçmiş değişmez", async () => {
    const k = await yeniKullanici(s, "takvim.kiraci@ornek.test", undefined, "Takvim Kiracı");
    const kid = await talepEt(k, T(10), T(12));
    const once = s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(kid);
    let h = await al(operasyon, `/crm/rentals/${kid}/handover`);
    assert.deepEqual([h.delivery.method, h.delivery.label, h.return.label, h.editable], ["unspecified", "Belirtilmemiş", "Belirtilmemiş", true]);
    const yaz = (a, b) => a.post(`/api/crm/rentals/${kid}/handover`, b);
    assert.equal((await yaz(operasyon, { kind: "delivery", method: "owner_collect" })).status, 400, "iade türü teslimde kullanılamaz");
    assert.equal((await yaz(operasyon, { kind: "delivery", method: "renter_pickup", note: "ab" })).status, 400);
    const r1 = await yaz(operasyon, { kind: "delivery", method: "renter_pickup", note: "Kapıda buluşulacak." });
    assert.equal(r1.status, 200, r1.text);
    assert.deepEqual([r1.json.delivery.method, r1.json.return.method], ["renter_pickup", "unspecified"], "iade bağımsız kalır");
    assert.equal((await yaz(operasyon, { kind: "delivery", method: "renter_pickup", note: "Kapıda buluşulacak." })).json.error.code, "NO_CHANGE");
    const sahipGetirir = await yaz(yonetici, { kind: "delivery", method: "owner_delivery" });
    assert.equal(sahipGetirir.status, ILAN.getirir ? 200 : 409, sahipGetirir.text);
    assert.equal((await yaz(yonetici, { kind: "return", method: "owner_collect" })).status, 200);
    h = await al(operasyon, `/crm/rentals/${kid}/handover`);
    assert.equal(h.return.method, "owner_collect");
    assert.ok(h.history.length >= 2);
    // Kiralama satırı değişmez: web sitesinin kiralama akışına dokunulmaz
    assert.deepEqual(s.db.prepare("SELECT * FROM rentals WHERE id = ?").get(kid), once);
    // Geçmiş değiştirilemez ve silinemez
    assert.throws(() => s.db.prepare("UPDATE crm_rental_handover_events SET method = 'undecided' WHERE rental_id = ?").run(kid), /değiştirilemez|degistirilemez|immutable|kayit/i);
    assert.throws(() => s.db.prepare("DELETE FROM crm_rental_handover_events WHERE rental_id = ?").run(kid));
    assert.throws(() => s.db.prepare("INSERT INTO crm_rental_handover_events (rental_id, kind, method, actor_user_id, created_at) VALUES (?, 'delivery', 'undecided', ?, ?)").run(kid, kullaniciNo("takvim.kiraci@ornek.test"), new Date().toISOString()), "yalnız ekip yazar");
    assert.ok(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'rental.handover_planned' AND target_id = ?").get(kid).n >= 2);
    // Takvim süzgeci ve olay alanları
    const v = await al(operasyon, `/crm/calendar?from=${T(0)}&to=${T(30)}&return=owner_collect`);
    assert.ok(v.events.length && v.events.every((e) => e.returnMethod === "owner_collect"));
    // Kapanan kiralamada değişiklik yok
    assert.equal((await k.post(`/api/rentals/${kid}/withdraw`)).status, 200);
    assert.equal((await yaz(operasyon, { kind: "delivery", method: "undecided" })).json.error.code, "RENTAL_CLOSED");
    assert.equal((await al(operasyon, `/crm/rentals/${kid}/handover`)).editable, false);
    assert.equal((await operasyon.get("/api/crm/rentals/999999/handover")).status, 404);
  });

  it("onaylı web kiralaması: planlanan saat takvimde; yaklaşan teslim ve Bugünün işleri", async () => {
    const k = await yeniKullanici(s, "takvim.odeyen@ornek.test", undefined, "Takvim Ödeyen");
    const sahip = await giris("ayse@demo.bendevar.test");
    const kid = await talepEt(k, T(2), T(3));
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." })).status, 200);
    assert.equal((await odemeYap(k, kid)).dogrulama.json.rental.status, "confirmed");
    const v = await al(operasyon, `/crm/calendar?from=${T(0)}&to=${T(6)}`);
    const e = v.events.find((x) => x.rentalId === kid && x.kind === "pickup");
    assert.ok(e.at, "web kiralamasının planlanan saati gelir");
    assert.equal(new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(new Date(e.at)), "10:00", "Türkiye saati");
    assert.equal(e.upcoming, true);
    const o = await al(operasyon, "/crm/operations?source=web");
    assert.ok(o.pickups.rows.some((r) => r.id === kid), "mevcut alan aynen");
    assert.ok(Array.isArray(o.todayPickups.rows) && Array.isArray(o.todayReturns.rows) && o.disputes && typeof o.disputes.total === "number");
    assert.equal((await al(operasyon, "/crm/operations?source=synthetic")).disputes, null, "sentetikte uyuşmazlık uydurulmaz");
  });

  it("destek: ekip müşteri adına talep açar, yetkili çalışana atar, not ekler; notlar değiştirilemez", async () => {
    const k = await yeniKullanici(s, "destek.musteri@ornek.test", undefined, "Destek Müşteri");
    const mid = musteriNo("destek.musteri@ornek.test");
    const once = s.db.prepare("SELECT count(*) AS n FROM support_email_jobs").get().n;
    const ac = (b) => operasyon.post("/api/crm/service/tickets", { customerId: mid, category: "rental", priority: "high", subject: "Telefonla gelen soru", body: "Müşteri teslim saatini sordu.", ...b });
    assert.equal((await ac({ subject: "kısa" })).status, 400);
    assert.equal((await ac({ rentalId: 1 })).status, 400, "müşterinin taraf olmadığı kiralama");
    const yeni = await ac({});
    assert.equal(yeni.status, 201, yeni.text);
    const tid = yeni.json.ticket.id;
    const t = s.db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(tid);
    assert.deepEqual([t.user_id, t.priority, t.status, t.first_response_at], [kullaniciNo("destek.musteri@ornek.test"), "high", "open", null], "açılış iletisi ilk yanıt sayılmaz");
    assert.equal(Date.parse(t.first_response_due_at) - Date.parse(t.created_at), 24 * 3600000);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM support_email_jobs").get().n, once, "e-posta kuyruğa girmez");
    assert.equal(s.db.prepare("SELECT email_state FROM notifications WHERE dedupe_key = ?").get(`support:${tid}:opened_by_staff`).email_state, "skipped");
    assert.ok((await k.get("/api/support/tickets")).json.tickets.some((x) => x.id === tid), "müşteri sitede görür");
    // Atama: yalnız etkin yönetici ya da operasyon
    const ekip = (await al(operasyon, "/crm/service/staff")).staff;
    const ops = ekip.find((x) => x.roles.includes("ops"));
    assert.ok(ekip.every((x) => x.roles.length) && !ekip.some((x) => x.roles.includes("marketing")));
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${tid}/assign`, { assigneeId: kullaniciNo("destek.musteri@ornek.test") })).status, 400);
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${tid}/assign`, { assigneeId: kullaniciNo("pazarlama@demo.bendevar.test") })).status, 400);
    assert.equal((await yonetici.post(`/api/crm/service/tickets/${tid}/assign`, { assigneeId: ops.id })).status, 403, "yönetici yalnız görür");
    const at = await operasyon.post(`/api/crm/service/tickets/${tid}/assign`, { assigneeId: ops.id });
    assert.equal(at.status, 200, at.text);
    assert.equal(at.json.ticket.assignee.id, ops.id);
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${tid}/assign`, { assigneeId: ops.id })).json.error.code, "NO_CHANGE");
    // Not
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${tid}/notes`, { body: "ab" })).status, 400);
    const n = await operasyon.post(`/api/crm/service/tickets/${tid}/notes`, { body: "Müşteri akşam aranacak." });
    assert.equal(n.status, 201, n.text);
    assert.equal(n.json.notes[0].body, "Müşteri akşam aranacak.");
    assert.ok(!(await k.get(`/api/support/tickets/${tid}`)).text.includes("akşam aranacak"), "not müşteriye görünmez");
    assert.throws(() => s.db.prepare("UPDATE crm_ticket_notes SET body = 'değişti' WHERE ticket_id = ?").run(tid));
    assert.throws(() => s.db.prepare("DELETE FROM crm_ticket_notes WHERE ticket_id = ?").run(tid));
    // Ayrıntı: iki hedef ve işlem geçmişi
    const d = await al(operasyon, `/crm/service/tickets/${tid}?source=web`);
    assert.deepEqual([d.sla.firstResponse.state, d.sla.resolution.state, d.sla.resolution.targetHours, d.readOnly], ["within", "within", 48, false]);
    assert.ok(d.history.some((x) => x.kind === "assign") && d.history.some((x) => x.text === "Ekip, müşteri adına talebi açtı"));
    // Ekip yanıtlayınca ilk yanıt tamamlanır; çözülüp yeniden açılınca geçmişte kalır
    assert.equal((await operasyon.post(`/api/admin/support/tickets/${tid}/messages`, { body: "Teslim saati 10:00.", status: "resolved" })).status, 201);
    assert.equal((await al(operasyon, `/crm/service/tickets/${tid}?source=web`)).sla.firstResponse.state, "completed");
    assert.equal((await k.post(`/api/support/tickets/${tid}/reopen`)).status, 200);
    const y = await al(operasyon, `/crm/service/tickets/${tid}?source=web`);
    assert.equal(y.sla.resolution.state, "within", "yeniden açılınca çözüm süresi yeniden işler");
    assert.ok(y.history.some((x) => x.text.startsWith("Yeniden açıldı")));
    assert.ok(y.ticket.firstResolvedAt, "ilk çözüm anı saklanır");
  });

  it("hesapsız müşteriye ve sentetik müşteriye talep açılamaz; sentetik talep salt okunur", async () => {
    const c = await operasyon.post("/api/crm/customers", { displayName: "Telefon Müşterisi" });
    assert.equal(c.status, 201, c.text);
    const r = await operasyon.post("/api/crm/service/tickets", { customerId: c.json.customer.id, category: "other", priority: "normal", subject: "Hesapsız talep", body: "Bu talep açılmamalı." });
    assert.equal(r.json.error.code, "NO_ACCOUNT");
    const syn = s.db.prepare("SELECT id FROM crm_customers WHERE source = 'synthetic' LIMIT 1").get().id;
    assert.equal((await operasyon.post("/api/crm/service/tickets", { customerId: syn, category: "other", priority: "normal", subject: "Sentetik talep", body: "Bu talep açılmamalı." })).status, 400);
    const st = (await al(operasyon, "/crm/service/tickets?source=synthetic")).tickets[0];
    const d = await al(operasyon, `/crm/service/tickets/${st.id}?source=synthetic`);
    assert.deepEqual([d.readOnly, d.notes.length, d.staff.length], [true, 0, 0]);
    assert.ok(d.history.length >= 1 && d.history.length <= 3, "yalnız bilinen anlar");
    const once = s.db.prepare("SELECT count(*) AS n FROM crm_syn_tickets").get().n;
    assert.equal((await operasyon.post(`/api/crm/service/tickets/${st.id}/notes`, { body: "Sentetik nota izin yok" })).status, 404, "sentetik talep web tablosunda yok");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM crm_syn_tickets").get().n, once);
  });

  it("destek analitiği B panelindeki tanımlarla aynı; memnuniyet ölçüsü üretilmez", async () => {
    for (const q of ["source=synthetic&start=2026-02-01&end=2026-02-28", "source=synthetic", "source=web"]) {
      const a = await al(operasyon, "/crm/service/analytics?" + q);
      const b = await al(operasyon, `/crm/service?source=${a.source}&start=${a.period.start}&end=${a.period.end}`);
      assert.equal(a.openTickets, b.metrics.openTickets.value, q);
      assert.equal(a.avgFirstResponseHours, b.metrics.avgFirstResponseHours.value, q);
      assert.equal(a.avgResolutionHours, b.metrics.avgResolutionHours.value, q);
      assert.equal(a.created, b.created, q);
      assert.equal(a.byPriority.reduce((t, x) => t + x.tickets, 0), a.created);
      assert.equal(a.byStatus.reduce((t, x) => t + x.tickets, 0), a.created);
      assert.equal(a.satisfaction, null);
      for (const c of [a.compliance.firstResponse, a.compliance.resolution]) assert.ok(c.rate === null || (c.rate >= 0 && c.rate <= 100));
    }
    const liste = await al(operasyon, "/crm/service/tickets?source=synthetic&resolution=completed");
    assert.ok(liste.tickets.every((t) => t.slaTargets.resolution.state === "completed"));
  });
});
