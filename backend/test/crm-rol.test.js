/* Role göre üç çalışma alanı: giriş ve yönlendirme, menü, adresle ve API ile yetkisiz erişim, hassas alan sızıntısı,
   hasar → operasyon önerisi → yönetici kararı → pazarlama temas engeli, özet sayılarının gerçek kayıtlarla uyumu. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { simulasyonSaglayici } from "../../ai-app/src/simulasyon.js";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { CALISMA_ALANLARI, alanSuz, gizliAlanlar } from "../lib/crm-yetki.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1 && l.depozitoKurus > 0);
const T = (n) => gunEkle(bugunTR(), n);

/** Yanıtın her derinliğindeki alan adları. */
const alanlar = (v, s = new Set()) => { if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (!Array.isArray(v)) s.add(k); alanlar(x, s); } return s; };

describe("role göre çalışma alanları", () => {
  let s, admin, ops, paz, mert, ayse, kid;
  const db = () => s.db;
  const sayfa = (yol, a) => fetch(s.base + yol, { redirect: "manual", headers: a ? { cookie: `${s.config.cookie.name}=${a.cookie}` } : {} });
  const al = async (a, yol, kod = 200) => { const r = await a.get(yol); assert.equal(r.status, kod, `${yol}: ${r.text.slice(0, 200)}`); return r.json; };
  const kisiNo = (e) => db().prepare("SELECT id FROM users WHERE email = ?").get(e).id;

  before(async () => {
    s = await startTestServer({ asistanSaglayici: simulasyonSaglayici() });
    sentetikYukle(s.db, s.config);
    [admin, ops, paz, mert, ayse] = Array.from({ length: 5 }, () => s.agent());
    for (const [a, e] of [[admin, "yonetici"], [ops, "operasyon"], [paz, "pazarlama"], [mert, "mert"], [ayse, "ayse"]]) assert.equal((await a.login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).status, 200);
    // Hasarlı dönen kiralama: talep → onay → TEST ödemesi → teslim → hasarlı iade
    db().prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(15)}&end=${T(16)}`)).json.quote;
    kid = (await mert.post("/api/rentals", { listingId: ILAN.id, start: T(15), end: T(16), requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus })).json.rental.id;
    assert.equal((await ayse.post(`/api/rentals/${kid}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." })).status, 200);
    await odemeYap(mert, kid);
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(1), kid);
    await ayse.post(`/api/rentals/${kid}/handover`, {});
    await mert.post(`/api/rentals/${kid}/handover`, {});
    await ayse.post(`/api/rentals/${kid}/return`, { condition: "damaged", note: "Gövdede belirgin bir çatlak oluşmuş." });
    assert.equal((await mert.post(`/api/rentals/${kid}/return`, {})).json.rental.status, "completed");
  });
  after(() => s.close());

  it("giriş: her rol kendi alanına gider; başka rolün alanı ve pano adresle açılmaz", async () => {
    const YOL = { admin: "/crm/yonetici", ops: "/crm/operasyon", marketing: "/crm/pazarlama" };
    const kisiler = [["yonetici", admin, "admin"], ["operasyon", ops, "ops"], ["pazarlama", paz, "marketing"]];
    for (const [e, a, rol] of kisiler) {
      assert.equal((await s.agent().login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).json.home, YOL[rol]);
      for (const [r, yol] of Object.entries(YOL)) {
        const y = await sayfa(yol, a);
        const acik = r === rol || rol === "admin"; // yönetici denetim için üç paneli de açar
        assert.equal(y.status, acik ? 200 : 403, `${rol} ${yol}`);
        assert.match(await y.text(), acik ? /data-menu/ : /rolüne açık değil/);
      }
      assert.equal((await sayfa("/crm/yonetim", a)).headers.get("location"), YOL[rol]);
      const pano = await sayfa("/crm/", a);
      assert.deepEqual([pano.status, pano.headers.get("location")], rol === "admin" ? [200, null] : [302, YOL[rol]]);
      for (const yol of ["/crm/pano.html", "/CRM/pano.html", "/crm/%70ano.html", "/crm/index.html"]) assert.equal((await sayfa(yol, a)).status, 302, yol);
      if (rol !== "admin") assert.equal((await sayfa("/yonetim.html", a)).headers.get("location"), YOL[rol]);
    }
    for (const yol of Object.values(YOL)) {
      const y = await sayfa(yol);
      assert.equal(y.headers.get("location"), "/giris.html?donus=" + encodeURIComponent(yol));
      assert.equal((await sayfa(yol, mert)).status, 403);
    }
    assert.equal((await mert.login("mert@demo.bendevar.test", DEMO_PAROLA)).json.home, null, "müşteri CRM'ye gitmez");
  });

  it("menü: istenen başlıklar, her bağlantı rolün açık modülüne gider; modül kapalıysa menüde de yoktur", async () => {
    const BEKLENEN = {
      admin: ["Finans", "Analitik", "Müşteriler", "CRM panosu", "Operasyon denetimi", "Pazarlama denetimi", "Ekip ve yetkilendirme"],
      marketing: ["Pazarlama özeti", "Müşteri segmentasyonu", "Performans analizi", "Kohort analizi", "Kampanya yönetimi", "Kampanya onayları", "Kampanya analizi", "Kiralamalar", "Eşya ve ilanlar", "Pazarlama asistanı"],
      ops: ["Operasyon özeti", "Görevler", "Günlük işler", "Takvim", "Kiralama yönetimi", "İlan onayı ve eşyalar", "Parça kontrolü", "İade işlemleri", "Talep analizi", "Müşteriler", "Destek talepleri", "Destek analizi", "Şikâyetler", "Uyuşmazlıklar", "Operasyon asistanı"],
    };
    for (const [rol, a] of [["admin", admin], ["ops", ops], ["marketing", paz]]) {
      const o = await al(a, "/api/crm/session");
      assert.deepEqual(o.workspaces.map((w) => w.role), rol === "admin" ? ["admin", "ops", "marketing"] : [rol]);
      assert.deepEqual(o.panels.map((p) => [p.role, p.open]), ["admin", "ops", "marketing"].map((r) => [r, r === rol || rol === "admin"]), "panel seçici");
      const menu = o.workspaces[0].menu.flatMap((g) => g.items);
      for (const ad of BEKLENEN[rol]) assert.ok(menu.some((m) => m.label === ad), `${rol}: ${ad}`);
      assert.equal(menu.length, BEKLENEN[rol].length, "fazladan menü yok");
      for (const m of menu) if (m.href.startsWith("#/")) assert.ok(o.modules.includes(m.href.slice(2).split("/")[0]), `${rol} ${m.href}`);
      if (rol !== "admin") assert.ok(menu.every((m) => m.href.startsWith("#/")), "panoya bağlantı yalnız yöneticide");
    }
    assert.equal(new Set(Object.values(CALISMA_ALANLARI).map((w) => w.path)).size, 3);
  });

  it("API: yetkisiz uçlar 403, girişsiz 401", async () => {
    const E = [200, 200, 403], A = [200, 403, 200], Y = [200, 403, 403];
    for (const [yol, b] of [
      ["/api/crm/workspace/executive", Y], ["/api/crm/workspace/operations", E], ["/api/crm/workspace/marketing", A], ["/api/crm/disputes", E], [`/api/crm/disputes/${kid}/review`, E],
      ["/api/crm/finance", Y], ["/api/admin/finance", Y], ["/api/admin/payments/reconciliation", Y], ["/api/crm/desk", Y], ["/api/crm/system", Y], ["/api/crm/access", Y], ["/api/admin/audit-events", Y],
      ["/api/crm/customers", E], ["/api/crm/service/tickets", E], ["/api/admin/disputes", E], [`/api/admin/rentals/${kid}`, E], ["/api/crm/rfm", A], ["/api/admin/seasons", A],
    ]) {
      assert.equal((await s.agent().get(yol)).status, 401, yol);
      assert.equal((await mert.get(yol)).status, 403, yol);
      for (const [i, a] of [admin, ops, paz].entries()) assert.equal((await a.get(yol)).status, b[i], `${["admin", "ops", "marketing"][i]} ${yol}`);
    }
    const mid = kisiNo("mert@demo.bendevar.test");
    for (const a of [ops, paz]) {
      assert.equal((await a.put(`/api/admin/users/${mid}/roles/ops`)).status, 403, "yetki yalnız yöneticide");
      assert.equal((await a.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 0, note: "Bu bir yetki denemesidir, karar değil." })).status, 403);
      assert.equal((await a.post(`/api/crm/disputes/${kid}/return`, { reason: "Bu bir yetki denemesidir, işlem değil." })).status, 403);
    }
    assert.equal((await paz.post(`/api/crm/disputes/${kid}/proposal`, { recommendedKurus: 0, reason: "Bu bir yetki denemesidir, öneri değil." })).status, 403);
    assert.equal((await ops.post(`/api/crm/disputes/${kid}/proposal`, { recommendedKurus: 0, reason: "Belirteçsiz öneri gönderme denemesi." }, { withCsrf: false })).status, 403);
  });

  it("hassas alan süzgeci: rolün açabildiği bütün GET uçlarında gizli alan adı hiç geçmez", async () => {
    const ids = { "/api/crm/customers/:id": 1 };
    const yollar = ["/api/crm/session", "/api/crm/dashboard?source=all", "/api/crm/operations?source=all", "/api/crm/workspace/operations", "/api/crm/workspace/marketing", "/api/crm/customers?source=synthetic", `/api/crm/customers/u${kisiNo("ayse@demo.bendevar.test")}`,
      `/api/crm/customers/${ids["/api/crm/customers/:id"]}/rentals`, "/api/crm/rentals?source=all", "/api/crm/rentals/synthetic/1", `/api/crm/rentals/${kid}`, `/api/admin/rentals/${kid}`, "/api/admin/rentals", "/api/admin/disputes", `/api/crm/disputes/${kid}/review`,
      "/api/crm/listings?source=all", `/api/crm/calendar?from=${T(-10)}&to=${T(10)}`, "/api/crm/tasks?assignee=all", "/api/crm/service?source=all", "/api/crm/analytics?source=all", "/api/crm/rfm?source=all", "/api/crm/cohorts?source=all", "/api/crm/analytics/growth?source=all", "/api/crm/analytics/churn?source=all", "/api/crm/campaigns/performance", "/api/admin/campaigns", "/api/admin/analytics", "/api/admin/analytics/rentals"];
    let bakilan = 0;
    for (const [rol, a] of [["ops", ops], ["marketing", paz]]) {
      const gizli = gizliAlanlar([rol]);
      for (const yol of yollar) {
        const r = await a.get(yol);
        assert.ok([200, 403, 404].includes(r.status), yol);
        if (r.status !== 200) continue;
        bakilan += 1;
        assert.deepEqual([...alanlar(r.json)].filter((k) => gizli.has(k)), [], `${rol} ${yol}`);
      }
    }
    assert.ok(bakilan > 25);
    // Pazarlama kişi, yazışma ve kanıt görmez
    for (const yol of ["/api/crm/workspace/marketing", "/api/crm/dashboard?source=all", "/api/crm/analytics/churn?source=all"]) assert.doesNotMatch((await paz.get(yol)).text, /@demo|"email":|"renter":|"reason":"Gövdede/, yol);
    assert.equal((await al(paz, "/api/crm/analytics/churn?source=all")).customers, null);
    // CSV de aynı kurala uyar
    const bas = (t) => t.split("\r\n")[0];
    assert.match(bas((await admin.get("/api/crm/customers/export.csv")).text), /Net harcama.*Eşya sahibi kazancı/);
    assert.doesNotMatch(bas((await ops.get("/api/crm/customers/export.csv")).text), /harcama|kazanc|E-posta/);
    assert.equal((await ops.get("/api/crm/rentals?sort=net")).status, 403);
    // Kanıt fotoğrafı ekipte hiçbir uçtan dönmez: yalnız sayı ve aşama
    assert.doesNotMatch((await admin.get(`/api/crm/disputes/${kid}/review`)).text, /"path"|"src"|\.webp/);
    assert.deepEqual(alanSuz({ a: [{ payout: 1, b: 2 }] }, gizliAlanlar(["ops"])), { a: [{ b: 2 }] });
    assert.equal(gizliAlanlar(["ops", "marketing"]).has("netVolumeKurus"), false, "birleşik rolde en geniş yetki");
    assert.equal(gizliAlanlar(["ops", "marketing"]).has("commissionKurus"), true);
  });

  it("hasar akışı: inceleme görevi → operasyon önerisi → geri gönderme → yeni öneri → yönetici kararı → geçmiş ve denetim", async () => {
    const gorev = async () => (await al(ops, "/api/crm/tasks?assignee=all&type=dispute_review")).tasks.find((g) => g.id === kid);
    const incele = (a = ops) => al(a, `/api/crm/disputes/${kid}/review`);
    assert.ok(await gorev(), "hasarlı iade kendiliğinden inceleme görevi olur");
    assert.equal((await incele()).state, "inspection");

    // Sahip kesinti ister: kiracı yanıt verene kadar operasyon öneri veremez
    await ayse.post(`/api/rentals/${kid}/deposit-claim`, { amountKurus: 1000, note: "Kırık parçanın onarım bedeli." });
    assert.equal((await incele()).state, "awaiting_renter");
    assert.equal(await gorev(), undefined);
    const oner = (kurus, neden = "Beyanlar ve teslim zamanı çatlağın kiralama sırasında oluştuğunu gösteriyor.") => ops.post(`/api/crm/disputes/${kid}/proposal`, { recommendedKurus: kurus, reason: neden });
    assert.equal((await oner(500)).status, 409);
    await mert.post(`/api/rentals/${kid}/deposit-claim/respond`, { decision: "reject" });
    const d = await incele();
    assert.deepEqual([d.state, d.limitKurus, d.can.propose, d.can.decide, d.finance], ["inspection", 1000, true, false, null]);
    assert.ok(d.statements.some((x) => /çatlak/.test(x.description)));

    // Kanıt fotoğrafı: ekip yalnız uyuşmazlık açıkken görür; pazarlama, üçüncü kişi ve girişsiz ziyaretçi hiçbir zaman
    const fd = new FormData();
    fd.append("dosya", new Blob([await sharp({ create: { width: 640, height: 480, channels: 3, background: "#7a6" } }).png().toBuffer()], { type: "image/png" }), "kanit.png");
    const yuk = await fetch(`${s.base}/api/rentals/${kid}/evidence`, { method: "POST", headers: { cookie: `${s.config.cookie.name}=${mert.cookie}`, "x-csrf-token": mert.csrf }, body: fd });
    assert.equal(yuk.status, 201, await yuk.text());
    const { photos: [foto] } = await incele();
    const bak = async (a, yol = foto.src) => (await sayfa(yol, a)).status;
    assert.equal(foto.uploader, "renter");
    const g = await sayfa(foto.thumb, ops);
    assert.deepEqual([g.status, g.headers.get("content-type"), g.headers.get("cache-control")], [200, "image/webp", "private, no-store"]);
    assert.deepEqual([await bak(ops), await bak(admin), await bak(paz), await bak(mert), await bak(null)], [200, 200, 403, 403, 401]);
    assert.equal(await bak(ops, foto.src.replace(`/${kid}/`, `/${kid + 1}/`)), 404, "başka kiralamanın adresinden açılmaz");
    db().prepare("UPDATE rentals SET dispute_status = 'none' WHERE id = ?").run(kid);
    assert.equal(await bak(admin), 404, "uyuşmazlık yoksa ekip göremez");
    db().prepare("UPDATE rentals SET dispute_status = 'open' WHERE id = ?").run(kid);

    assert.equal((await oner(1001)).status, 400, "istenenden fazlası önerilemez");
    assert.equal((await oner(500, "kısa")).status, 400);
    const p = await oner(600);
    assert.equal(p.status, 200, p.text);
    assert.deepEqual([p.json.state, p.json.proposal.recommendedKurus], ["awaiting_decision", 600]);
    assert.equal((await oner(300)).status, 409, "karar beklerken ikinci öneri yok");
    assert.equal(await gorev(), undefined, "karar bekleyen dosya operasyon görevi değildir");

    const yon = await al(admin, "/api/crm/workspace/executive");
    assert.deepEqual(yon.decisions.filter((x) => x.rentalId === kid).map((x) => [x.recommendedKurus, x.claimKurus]), [[600, 1000]]);
    const yd = await incele(admin);
    assert.ok(yd.finance.totalKurus > 0 && yd.finance.commissionKurus > 0 && yd.can.decide && yd.can.sendBack, "yönetici para tarafını görür");

    assert.equal((await admin.post(`/api/crm/disputes/${kid}/return`, { reason: "İade saatini sahibin beyanıyla karşılaştırıp yeniden yaz." })).json.state, "returned");
    assert.match((await gorev()).detail.returnReason, /İade saatini/);
    assert.equal((await oner(500, "İade saati iki beyanda da aynı; onarım bedelinin yarısı uygun.")).json.state, "awaiting_decision");

    assert.equal(db().prepare("SELECT count(*) AS n FROM dispute_decisions WHERE rental_id = ?").get(kid).n, 0, "öneri tek başına karar ya da kesinti yaratmaz");
    const k = await admin.post(`/api/admin/disputes/${kid}/decision`, { capturedKurus: 500, note: "Operasyon önerisi yerinde; onarımın yarısı kesilir." });
    assert.equal(k.status, 200, k.text);
    const son = await incele();
    assert.deepEqual([son.state, son.decision.capturedKurus, son.steps.map((x) => x.kind)], ["decided", 500, ["proposal", "return", "proposal"]]);
    assert.equal((await oner(100)).status, 409);
    assert.deepEqual([son.photos, son.evidence[0].photos, await bak(ops), await bak(admin)], [[], 1, 404, 404], "karardan sonra fotoğraf kapanır, sayısı kalır");
    const olay = db().prepare("SELECT action, metadata_json FROM audit_events WHERE target_type = 'rental' AND target_id = ? AND action LIKE 'dispute.%' ORDER BY id").all(kid);
    assert.deepEqual(olay.map((x) => x.action), ["dispute.photos_viewed", "dispute.photos_viewed", "dispute.proposed", "dispute.returned", "dispute.proposed", "dispute.decided"]);
    assert.ok(olay.every((x) => !/çatlağ|İade saati/.test(x.metadata_json ?? "")), "serbest metin denetim kaydına yazılmaz");
    assert.equal((await al(admin, "/api/crm/workspace/executive")).decisions.some((x) => x.rentalId === kid), false);
  });

  it("pazarlama: sorunu çözülmemiş müşteri kitleden düşer, çözülünce geri gelir; pazarlama yalnız sayı görür", async () => {
    const kitle = async (ek = "") => (await al(paz, `/api/admin/campaigns/audience?segment=all&channel=in_app${ek}`)).audience;
    const once = [await kitle(), await kitle("&audienceSource=all")];
    db().prepare("UPDATE rentals SET dispute_status = 'open' WHERE id = ?").run(kid); // yalnız test: karardan sonra yeniden açılmış gibi
    const acik = [await kitle(), await kitle("&audienceSource=all")];
    for (const i of [0, 1]) {
      assert.equal(acik[i].reachable, once[i].reachable - 2, "kiracı ve eşya sahibi");
      assert.equal(acik[i].suppressed, once[i].suppressed + 2);
      assert.equal(acik[i].segmentSize, once[i].segmentSize);
    }
    assert.equal((await al(paz, "/api/crm/workspace/marketing")).contactPolicy.suppressed, acik[1].suppressed);
    db().prepare("UPDATE rentals SET dispute_status = 'resolved' WHERE id = ?").run(kid);
    assert.deepEqual([await kitle(), await kitle("&audienceSource=all")], once);
  });

  it("özetler gerçek kayıtlarla aynı: bağımsız SQL ve öteki CRM uçlarıyla karşılaştırma", async () => {
    const n = (q, ...p) => db().prepare(q).get(...p).n;
    const [y, m, o] = [await al(admin, "/api/crm/workspace/executive"), await al(paz, "/api/crm/workspace/marketing"), await al(ops, "/api/crm/workspace/operations")];
    const gos = await al(admin, "/api/crm/dashboard?source=all"), fin = await al(admin, "/api/crm/finance?source=all"), is = await al(ops, "/api/crm/operations?source=all"), rfm = await al(paz, "/api/crm/rfm?source=all"), pasif = await al(paz, "/api/crm/analytics/churn?source=all");
    assert.deepEqual(y.metrics.netVolumeKurus, gos.metrics.netVolumeKurus);
    assert.deepEqual([y.metrics.commissionKurus, y.reconciliation.matched], [fin.metrics.commissionKurus, fin.reconciliation.matched]);
    // Fark sayısı kesilmeden döner; ödemesi olan kiralamanın bozuk defteri örnek kayıt sayılıp gizlenmez
    assert.equal(fin.reconciliation.differenceTotal, y.reconciliation.differences);
    assert.equal(fin.reconciliation.samplesWithoutPayment, db().prepare("SELECT count(*) n FROM rentals r JOIN listings l ON l.id = r.listing_id AND l.is_demo = 1 WHERE r.status = 'completed' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.rental_id = r.id)").get().n);
    assert.deepEqual([o.overdue.total, o.todayPickups.total, o.todayReturns.total, o.pending.total, o.tickets.open], [is.overdue.total, is.todayPickups.total, is.todayReturns.total, is.requests.waiting, is.tickets.total]);
    assert.equal(o.listings.pendingReview, n("SELECT count(*) AS n FROM listings WHERE status = 'pending_review' AND deleted_at IS NULL"));
    assert.equal(o.disputes.length, n("SELECT count(*) AS n FROM rentals WHERE dispute_status = 'open'"));
    assert.equal(o.tasks.all, (await al(ops, "/api/crm/tasks?assignee=all")).counts.all);
    assert.deepEqual(m.segments.map((x) => [x.code, x.customers, x.share]), rfm.segments.map((x) => [x.code, x.customers, x.share]));
    assert.equal(m.churn.signal, pasif.summary.signal);
    assert.equal(m.segments.reduce((t, x) => t + x.signal, 0), pasif.summary.signal);
    assert.equal(m.campaigns.drafts, n("SELECT count(*) AS n FROM campaigns WHERE status = 'draft'"));
    assert.equal(m.sending, "none", "gönderim yapılmış gibi gösterilmez");
    assert.ok([y.briefing, m.suggestions, o.priorities].every((x) => x.basis === "rules"));
  });

  it("asistan araçları role göre: başka rolün aracı bildirilmez", async () => {
    const { personelAraclari } = await import("../../ai-app/src/araclar.js");
    const ad = (...r) => personelAraclari(r).map((a) => a.name).sort();
    assert.deepEqual(ad("ops"), ["crm_rehberi", "donem_ozeti", "hizmet_ozeti", "kiralama_bak", "kiralama_listesi", "operasyon_ozeti"]);
    assert.deepEqual(ad("marketing"), ["crm_rehberi", "dagilim", "donem_ozeti", "kampanya_durumu", "kampanya_taslagi", "pazarlama_ozeti", "rfm_ozeti"]);
    assert.ok(ad("admin").includes("yonetici_ozeti") && !ad("admin").includes("operasyon_ozeti"));
    const sor = async (a) => { const r = await a.post("/api/crm/asistan", { message: "Bugünün önceliklerini söyle", source: "all" }); assert.equal(r.status, 200, r.text); return r.json; };
    const [y, o, p] = [await sor(admin), await sor(ops), await sor(paz)];
    assert.deepEqual([y, o, p].map((x) => x.steps[0].text), ["Genel durum", "Operasyon özeti", "Pazarlama özeti"]);
    assert.doesNotMatch(o.text + JSON.stringify(o.evidence) + p.text + JSON.stringify(p.evidence), /komisyon/i);
  });
});
