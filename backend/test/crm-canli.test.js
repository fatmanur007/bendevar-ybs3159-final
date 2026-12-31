/* Canlı göstergeler: her işlemden sonra veritabanı sayısı ile CRM göstergesi karşılaştırılır; değişiklik açık ekranlara iletilir.
   Kayıtlar geçici veritabanında ve sitenin kendi uçlarından açılır; ödeme TEST simülasyonudur. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { KONULAR } from "../lib/crm-canli.js";
import { egilim } from "../lib/crm-gosterge.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, ilanKarari, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
const T = (n) => gunEkle(bugunTR(), n);

/** Gerçek SSE istemcisi: gelen "durum" olaylarını biriktirir. */
function akis(s, ajan) {
  const olaylar = [];
  const bekleyen = new Set();
  let kapandi = false;
  const istek = http.get(s.base + "/api/crm/stream", { headers: { accept: "text/event-stream", cookie: `bv_oturum=${ajan.cookie}` } }, (y) => {
    let t = "";
    y.setEncoding("utf8");
    y.on("data", (p) => {
      t += p;
      for (let i; (i = t.indexOf("\n\n")) >= 0; t = t.slice(i + 2)) { const d = /^data: (.*)$/m.exec(t.slice(0, i)); if (d && t.startsWith("event: durum")) { olaylar.push(JSON.parse(d[1])); for (const f of [...bekleyen]) f(); } }
    });
    y.on("close", () => { kapandi = true; for (const f of [...bekleyen]) f(); });
  });
  istek.on("error", () => {});
  const bekle = (kosul, ad, ms = 5000) => new Promise((ok, hata) => {
    const dene = () => { if (kosul()) { clearTimeout(z); bekleyen.delete(dene); ok(); } };
    const z = setTimeout(() => { bekleyen.delete(dene); hata(new Error("Olay gelmedi: " + ad)); }, ms);
    bekleyen.add(dene);
    dene();
  });
  return { olaylar, bekle, kapandi: () => kapandi, kapat: () => istek.destroy(), degisen: (n) => Object.keys(KONULAR).filter((k) => olaylar.at(-1).topics[k] !== olaylar[n].topics[k]) };
}

describe("CRM göstergeleri veritabanıyla aynı", () => {
  let s, sahip, deniz, ops, yonetici, pazarlama, A, B;
  const db = () => s.db;
  const n = (sql, ...p) => db().prepare("SELECT count(*) AS n FROM " + sql).get(...p).n;
  const g = async (modul, ek = "") => { const r = await yonetici.get(`/api/crm/indicators?source=web&module=${modul}${ek}`); assert.equal(r.status, 200, r.text); return r.json.data; };
  const DESTEK = { waiting: "'open'", processing: "'in_progress','waiting_user'", resolved: "'resolved'", closed: "'closed'" };
  const KIRA = { pending: "'pending','approved'", upcoming: "'confirmed'", active: "'in_progress'", completed: "'completed'", cancelled: "'cancelled','rejected','expired'" };

  /** Veritabanındaki sayılar ile göstergelerin tamamı; kovaların toplamı da denetlenir. */
  async function karsilastir(ad) {
    const [o, m, k, e, i, d] = await Promise.all(["overview", "customers", "rentals", "items", "listings", "support"].map((x) => g(x)));
    const MUSTERI = "crm_customers k LEFT JOIN users u ON u.id = k.user_id WHERE k.source <> 'synthetic' AND (u.id IS NULL OR u.status <> 'deleted') AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = k.user_id)";
    assert.equal(m.total, n(MUSTERI), ad + ": müşteri");
    assert.equal(k.total, n("rentals"), ad + ": kiralama");
    for (const [a, l] of Object.entries(KIRA)) assert.equal(k[a], n(`rentals WHERE status IN (${l})`), `${ad}: kiralama ${a}`);
    assert.equal(k.pending + k.upcoming + k.active + k.completed + k.cancelled, k.total, ad + ": kiralama kovaları");
    const ILANLAR = "listings WHERE deleted_at IS NULL AND status <> 'removed'";
    assert.equal(e.total, n(ILANLAR), ad + ": eşya");
    assert.equal(e.rented + e.maintenance + e.available + e.passive, e.total, ad + ": eşya kovaları");
    assert.equal(i.total, n(ILANLAR), ad + ": ilan");
    assert.equal(i.published, n(ILANLAR + " AND status = 'published'"), ad + ": yayında");
    assert.equal(i.published + i.pending + i.changes + i.rejected + i.suspended + i.passive, i.total, ad + ": ilan kovaları");
    for (const x of [e, i]) assert.equal(x.categories.reduce((t, c) => t + c.count, 0), x.total, ad + ": kategori dağılımı");
    assert.equal(d.total, n("support_tickets"), ad + ": destek");
    for (const [a, l] of Object.entries(DESTEK)) assert.equal(d[a], n(`support_tickets WHERE status IN (${l})`), `${ad}: destek ${a}`);
    assert.equal(d.open, d.waiting + d.processing);
    // Genel bakış aynı sayıları gösterir
    for (const [x, y] of [[o.customers, m], [o.rentals, k], [o.items, e], [o.listings, i], [o.support, d]]) for (const a of Object.keys(x)) assert.deepEqual(x[a], y[a], `${ad}: genel bakış ${a}`);
    return { m, k, e, i, d };
  }
  /** İşlemi yapar; iki açık ekranın da, yalnız beklenen konularda, olay aldığını doğrular. */
  async function canli(ad, konular, is, haric = []) {
    const [a, b] = [A.olaylar.length - 1, B.olaylar.length - 1];
    const sonuc = await is();
    for (const [x, i] of [[A, a], [B, b]]) {
      await x.bekle(() => konular.every((k) => x.degisen(i).includes(k)), `${ad} (${konular})`);
      for (const k of haric) assert.ok(!x.degisen(i).includes(k), `${ad}: ${k} değişmemeliydi`);
    }
    return sonuc;
  }
  const talepAc = async (kisi, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await kisi.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: randomBytes(16).toString("base64url"), renterName: "Deniz Yıldız", expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };

  before(async () => {
    s = await startTestServer();
    const gir = async (k) => { const a = s.agent(); assert.equal((await a.login(`${k}@demo.bendevar.test`, DEMO_PAROLA)).status, 200, k); return a; };
    [sahip, ops, yonetici, pazarlama] = [await gir("ayse"), await gir("operasyon"), await gir("yonetici"), await gir("pazarlama")];
    [A, B] = [akis(s, yonetici), akis(s, ops)]; // 10: aynı anda açık iki CRM ekranı
    await Promise.all([A, B].map((x) => x.bekle(() => x.olaylar.length > 0, "ilk durum")));
  });
  after(async () => { A.kapat(); B.kapat(); await s.close(); });

  it("başlangıçta bütün göstergeler veritabanıyla aynı", () => karsilastir("başlangıç"));

  it("1 yeni müşteri: toplam ve yeni müşteri 1 artar; destek ve kampanya ekranı yenilenmez", async () => {
    const once = await g("customers");
    deniz = await canli("kayıt", ["customers"], () => yeniKullanici(s, "deniz@ornek.test", undefined, "Deniz"), ["support", "campaigns", "listings"]);
    const { m } = await karsilastir("yeni müşteri");
    assert.deepEqual([m.total, m.new], [once.total + 1, once.new + 1]);
    assert.equal(m.trend.daily.at(-1).customers, once.trend.daily.at(-1).customers + 1, "kazanım grafiği");
  });

  let kira;
  it("2 yeni kiralama: toplam ve bekleyen artar; var olan müşteri yeni müşteri sayılmaz", async () => {
    const [k0, m0] = [await g("rentals"), await g("customers")];
    kira = await canli("kiralama", ["rentals"], () => talepAc(deniz, T(20), T(23)), ["support", "campaigns"]);
    const { k, m } = await karsilastir("yeni kiralama");
    assert.deepEqual([k.total, k.pending, k.active], [k0.total + 1, k0.pending + 1, k0.active]);
    assert.deepEqual([k.netVolumeKurus, m.new, m.total], [k0.netVolumeKurus, m0.new, m0.total], "ödenmemiş talep gelir değildir");
    assert.equal(k.trend.daily.at(-1).created, k0.trend.daily.at(-1).created + 1);
  });

  let ilan;
  it("3 ve 4 yeni eşya ve ilan: toplamlar ve kategori dağılımı artar, onaydan sonra yayında artar", async () => {
    const [e0, i0] = [await g("items"), await g("listings")];
    // Sitedeki taslak: var olan yayın kaydının alanlarıyla, eşya sahibinin kaydı olarak
    ilan = await canli("ilan", ["listings"], async () => {
      const x = db().prepare("SELECT * FROM listings WHERE id = ?").get(ILAN.id);
      delete x.id;
      const alan = Object.keys(x);
      return Number(db().prepare(`INSERT INTO listings (${alan.join(",")}) VALUES (${alan.map(() => "?").join(",")})`).run(...alan.map((a) => ({ title: "Deneme matkabı", status: "pending_review", published_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })[a] ?? (a === "published_at" ? null : x[a]))).lastInsertRowid);
    }, ["support", "rentals"]);
    let r = await karsilastir("yeni ilan");
    assert.deepEqual([r.e.total, r.i.total, r.i.pending, r.i.published], [e0.total + 1, i0.total + 1, i0.pending + 1, i0.published]);
    const fark = r.e.categories.filter((c) => (e0.categories.find((x) => x.key === c.key)?.count ?? 0) !== c.count);
    assert.equal(fark.length, 1, "yalnız ilanın kategorisi değişir");
    await canli("onay", ["listings"], async () => { const y = await ilanKarari(s, ilan, "approve"); if (y?.status) assert.equal(y.status, 200, y.text); });
    r = await karsilastir("ilan onayı");
    assert.deepEqual([r.i.pending, r.i.published, r.e.available], [i0.pending, i0.published + 1, e0.available + 1]);
  });

  let talep;
  it("5 destek talebi: açık ve yanıt bekleyen artar; kiralama ve ilan konuları değişmez", async () => {
    const d0 = await g("support");
    const y = await canli("destek", ["support"], () => deniz.post("/api/support/tickets", { category: "other", subject: "Deneme talebi", body: "Göstergeler için açılan deneme talebi." }), ["rentals", "listings", "campaigns"]);
    assert.equal(y.status, 201, y.text);
    talep = y.json.ticket.id;
    const { d } = await karsilastir("destek");
    assert.deepEqual([d.total, d.open, d.waiting], [d0.total + 1, d0.open + 1, d0.waiting + 1]);
  });

  it("6 destek çözülür: açık azalır, çözümlenen artar", async () => {
    const d0 = await g("support");
    const y = await canli("çözüm", ["support"], () => ops.patch("/api/admin/support/tickets/" + talep, { status: "resolved" }));
    assert.equal(y.status, 200, y.text);
    const { d } = await karsilastir("çözüm");
    assert.deepEqual([d.open, d.resolved, d.total], [d0.open - 1, d0.resolved + 1, d0.total]);
    assert.equal(d.trend.daily.at(-1).resolved, d0.trend.daily.at(-1).resolved + 1);
  });

  it("7 kiralama onay, test ödemesi, teslim ve iadeyle tamamlanır: her adımda tek kovada sayılır, gelir yalnız sonda artar", async () => {
    const id = await talepAc(deniz, T(40), T(43));
    const gec = async (to, ek = {}) => {
      const stage = (await yonetici.get("/api/crm/rentals/" + id)).json.rental.stage;
      const r = await yonetici.post(`/api/crm/rentals/${id}/status`, { to, expectedStage: stage, ...ek });
      assert.equal(r.status, 200, r.text);
    };
    const k0 = await g("rentals");
    await canli("onay", ["rentals"], () => gec("approved", { pickupTime: "11:00", returnTime: "17:00" }), ["support", "campaigns"]);
    assert.equal((await karsilastir("onay")).k.pending, k0.pending);
    await canli("ödeme", ["rentals"], () => odemeYap(deniz, id));
    let { k } = await karsilastir("ödeme");
    assert.deepEqual([k.pending, k.upcoming, k.netVolumeKurus], [k0.pending - 1, k0.upcoming + 1, k0.netVolumeKurus]);
    db().prepare("UPDATE rentals SET start_date = ?, end_date = ? WHERE id = ?").run(T(0), T(3), id); // teslim günü bugün olsun
    if (db().prepare("SELECT deposit_kurus AS d FROM rentals WHERE id = ?").get(id).d > 0) await odemeYap(deniz, id, { purpose: "deposit" });
    const e0 = await g("items");
    await canli("teslim", ["rentals"], () => gec("active"));
    const t = await karsilastir("teslim");
    assert.deepEqual([t.k.upcoming, t.k.active, t.e.rented], [k0.upcoming, k0.active + 1, e0.rented]);
    await canli("iade", ["rentals"], () => gec("completed"), ["support", "campaigns"]);
    const son = await karsilastir("iade");
    k = son.k;
    const kira_ = db().prepare("SELECT * FROM rentals WHERE id = ?").get(id);
    assert.deepEqual([k.active, k.completed, k.total, son.e.rented], [k0.active, k0.completed + 1, k0.total, e0.rented - 1]);
    assert.equal(k.netVolumeKurus - k0.netVolumeKurus, kira_.subtotal_kurus - kira_.discount_kurus);
    assert.equal(k.commissionKurus - k0.commissionKurus, kira_.commission_kurus);
  });

  it("8 güncelleme: geri çekilen talep iptale geçer, toplam ve gelir değişmez", async () => {
    const k0 = await g("rentals");
    await canli("geri çekme", ["rentals"], async () => assert.equal((await deniz.post(`/api/rentals/${kira}/withdraw`, {})).status, 200));
    const { k } = await karsilastir("geri çekme");
    assert.deepEqual([k.total, k.pending, k.cancelled, k.netVolumeKurus], [k0.total, k0.pending - 1, k0.cancelled + 1, k0.netVolumeKurus]);
  });

  it("9 silme: silinen ilan hiçbir göstergede kalmaz; kalıcı silinen kayıt da fark edilir", async () => {
    const [e0, i0] = [await g("items"), await g("listings")];
    await canli("silme", ["listings"], async () => { const t = new Date().toISOString(); db().prepare("UPDATE listings SET deleted_at = ?, status = 'archived', updated_at = ? WHERE id = ?").run(t, t, ilan); }, ["support"]);
    const { e, i } = await karsilastir("silme");
    assert.deepEqual([e.total, i.total, i.published], [e0.total - 1, i0.total - 1, i0.published - 1]);
    // Takvimdeki bakım kaydı: güncelleme zamanı olmayan tabloda ekleme ve silme
    const hedef = db().prepare("SELECT id FROM listings l WHERE status = 'published' AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.listing_id = l.id AND r.status IN ('confirmed','in_progress')) AND NOT EXISTS (SELECT 1 FROM availability_blocks b WHERE b.listing_id = l.id)").get().id;
    await canli("bakım", ["listings"], async () => db().prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, created_at) VALUES (?, ?, ?, 'maintenance', ?)").run(hedef, T(-1), T(2), new Date().toISOString()));
    const b = (await karsilastir("bakım")).e;
    assert.deepEqual([b.maintenance, b.available], [e.maintenance + 1, e.available - 1]);
    await canli("bakım biter", ["listings"], async () => db().prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(hedef));
    assert.equal((await karsilastir("bakım biter")).e.maintenance, e.maintenance);
  });

  it("tarih ve kategori süzgeci sayıları ve grafikleri birlikte daraltır; boş dönem sıfırdır", async () => {
    const [bas, bit] = [T(-6), T(0)];
    const k = await g("rentals", `&start=${bas}&end=${bit}`);
    const gun = "date(created_at, '+3 hours') BETWEEN ? AND ?";
    assert.equal(k.total, n(`rentals WHERE ${gun}`, bas, bit));
    assert.equal(k.trend.daily.reduce((t, x) => t + x.created, 0), k.total, "grafik toplamı karta eşit");
    assert.equal(k.trend.daily.length, 7);
    assert.equal((await g("support", `&start=${bas}&end=${bit}`)).total, n(`support_tickets WHERE ${gun}`, bas, bit));
    const l = (await yonetici.get("/api/crm/listings?source=web")).json;
    for (const c of l.categories) assert.equal((await g("listings", "&category=" + encodeURIComponent(c))).total, (await yonetici.get("/api/crm/listings?source=web&category=" + encodeURIComponent(c))).json.total, c);
    const bos = await g("rentals", "&start=2001-01-01&end=2001-01-05");
    assert.deepEqual([bos.total, bos.netVolumeKurus, bos.trend.daily.length], [0, 0, 5]);
    assert.equal((await g("support", "&start=2001-01-01&end=2001-01-05")).avgResolutionHours, null, "ölçülecek kayıt yoksa 0 uydurulmaz");
    for (const y of ["start=2026-13-40", "start=2026-02-02&end=2026-02-01", "module=yok"]) assert.equal((await yonetici.get("/api/crm/indicators?" + y)).status, 400, y);
  });

  it("gelir yalnız ödemesi alınmış, tamamlanmış kiralamadan gelir ve öteki ekranlarla aynıdır", async () => {
    const k = await g("rentals");
    const f = (await yonetici.get("/api/crm/finance?source=web&start=2026-01-01&end=" + T(0))).json;
    const liste = (await yonetici.get("/api/crm/rentals?source=web&valid=1")).json;
    assert.deepEqual([k.paidRentals, k.netVolumeKurus], [liste.totals.valid, liste.totals.netKurus]);
    if (f.scope.start >= "2026-01-01" && f.metrics) assert.equal(f.metrics.netVolumeKurus.value, (await g("rentals", `&start=${f.period.start}&end=${f.period.end}`)).netVolumeKurus);
    assert.equal((await g("listings")).published, (await yonetici.get("/api/crm/listings?source=web&status=published")).json.total);
    assert.equal((await g("support")).open, (await yonetici.get("/api/crm/service/tickets?source=web&status=unresolved")).json.total);
    assert.equal((await g("rentals")).overdue, (await yonetici.get("/api/crm/rentals?source=web&focus=overdue")).json.total);
  });

  it("yetki: gelir operasyona, öteki modüller pazarlamaya, finans konusu yönetici dışına gitmez", async () => {
    assert.equal((await s.agent().get("/api/crm/indicators")).status, 401);
    assert.equal((await s.agent().get("/api/crm/stream")).status, 401);
    for (const u of ["indicators", "stream", "changes"]) assert.equal((await deniz.get("/api/crm/" + u)).status, 403, u);
    const o = (await ops.get("/api/crm/indicators?module=overview")).json;
    assert.ok(o.data.rentals.total >= 0 && !JSON.stringify(o).match(/commissionKurus|netVolumeKurus|netSpendKurus/));
    assert.equal((await pazarlama.get("/api/crm/indicators?module=customers")).status, 200);
    for (const m of ["rentals", "items", "listings"]) assert.equal((await pazarlama.get("/api/crm/indicators?module=" + m)).status, 200, m);
    for (const m of ["overview", "support"]) assert.equal((await pazarlama.get("/api/crm/indicators?module=" + m)).status, 403, m);
    assert.ok("finance" in (await yonetici.get("/api/crm/changes")).json.topics);
    for (const a of [ops, pazarlama]) { const t = (await a.get("/api/crm/changes")).json.topics; assert.ok(!("finance" in t) && !("system" in t)); }
    assert.ok(!/@|kurus|Deniz/i.test(JSON.stringify(A.olaylar)), "olay kayıt içeriği taşımaz");
  });

  it("bekleyen istek değişince hemen yanıtlanır; aynı değilse beklemez", async () => {
    const d = (await ops.get("/api/crm/changes")).json;
    assert.equal((await ops.get("/api/crm/changes?wait=1&since=eski")).json.stamp, d.stamp);
    const t0 = Date.now();
    const bekleyen = ops.get("/api/crm/changes?wait=1&since=" + d.stamp);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal((await deniz.post("/api/support/tickets", { category: "other", subject: "İkinci deneme", body: "Bekleyen isteği uyandıran deneme talebi." })).status, 201);
    const y = (await bekleyen).json;
    assert.notEqual(y.topics.support, d.topics.support);
    assert.equal(y.topics.listings, d.topics.listings);
    assert.ok(Date.now() - t0 < 4000);
  });

  it("oturum kapanınca akış da kapanır", async () => {
    const x = s.agent();
    await x.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    const c = akis(s, x);
    await c.bekle(() => c.olaylar.length > 0, "ilk durum");
    await x.post("/api/auth/logout", {});
    await deniz.post("/api/support/tickets", { category: "other", subject: "Üçüncü deneme", body: "Kapanan oturuma bildirim gitmemeli." });
    await c.bekle(() => c.kapandi(), "akışın kapanması");
    assert.equal(c.olaylar.length, 1);
  });

  it("eğilim: günler boşluksuz, aylar en çok 12", () => {
    const e = egilim({ a: ["2026-02-27", "2026-03-01", "2026-03-01"] }, { ilk: "2024-01-01", bas: null, bit: "2026-03-01" });
    assert.equal(e.daily.length, 30);
    assert.deepEqual(e.daily.slice(-3).map((x) => x.a), [1, 0, 2]);
    assert.deepEqual([e.monthly.length, e.monthly.at(-1), e.monthly.at(-2).a], [12, { key: "2026-03", a: 2 }, 1]);
  });
});
