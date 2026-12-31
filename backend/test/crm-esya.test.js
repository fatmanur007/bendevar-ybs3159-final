/* Eşya ve ilan ayrımı, ortak süzgeçler, analitik eğilimleri ve tarayıcıdaki canlı bağlantının dayanıklılığı.
   Kayıtlar geçici veritabanındadır; ödeme TEST simülasyonudur. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import vm from "node:vm";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import { esyalar, grup } from "../lib/crm-esya.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const T = (n) => gunEkle(bugunTR(), n);
const bos = { kirada: new Set(), bakim: new Set(), kapali: new Set() };
const kayit = (id, ek) => ({ id, source: "web", title: "Darbeli matkap", category: "Tamirat", brand: null, model: null, untitled: false, owner: { id: 7, name: "Ayşe" }, status: "published", statusLabel: "Yayında", reference: "#" + id, createdAt: `2026-01-0${id}T10:00:00Z`, rentals: 1, netKurus: 100, ...ek });

describe("eşya, ilanlardan nasıl bulunur", () => {
  it("aynı sahibin aynı adlı ilanları tek eşya; harf ve boşluk farkı ayırmaz", () => {
    const l = esyalar([kayit(1), kayit(2, { title: "DARBELİ  matkap ", status: "paused" }), kayit(3, { status: "removed" })], bos);
    assert.equal(l.length, 1);
    assert.deepEqual([l[0].listings.length, l[0].rentals, l[0].netKurus, l[0].active, l[0].state], [2, 2, 200, true, "available"]);
  });
  it("sahip, kategori, marka ya da model farklıysa ayrı eşya; adsız ve sahipsiz kayıt birleştirilmez", () => {
    assert.equal(esyalar([kayit(1), kayit(2, { owner: { id: 8 } }), kayit(3, { category: "Teknoloji" }), kayit(4, { brand: "Bosch" }), kayit(5, { model: "GSB" })], bos).length, 5);
    assert.equal(esyalar([kayit(1, { untitled: true }), kayit(2, { untitled: true }), kayit(3, { owner: null }), kayit(4, { owner: null })], bos).length, 4);
  });
  it("tek durum: kirada > bakımda > uygun > pasif", () => {
    const iki = [kayit(1), kayit(2)];
    const d = (o) => esyalar(iki, { ...bos, ...o })[0].state;
    assert.equal(d({ kirada: new Set([2]), bakim: new Set([1]) }), "rented");
    assert.equal(d({ bakim: new Set([1]) }), "maintenance");
    assert.equal(d({ kapali: new Set([1]) }), "available", "öteki ilanı açık");
    assert.equal(d({ kapali: new Set([1, 2]) }), "passive");
  });
});

describe("eşya ve ilan sayıları, ortak süzgeçler", () => {
  let s, yonetici, ops, pazarlama;
  const al = async (y, kim = yonetici) => { const yol = /^\/(items|listings|rentals|finance|service\/tickets)\b/.test(y) ? y + (y.includes("?") ? "&" : "?") + "source=all" : y; const r = await kim.get("/api/crm" + yol); assert.equal(r.status, 200, yol + " " + r.text); return r.json; };
  const g = async (m, ek = "") => (await al(`/indicators?module=${m}${ek}`)).data;
  const KAT = (c) => "&category=" + encodeURIComponent(c);
  before(async () => {
    s = await startTestServer();
    sentetikYukle(s.db, s.config);
    const gir = async (k) => { const a = s.agent(); assert.equal((await a.login(`${k}@demo.bendevar.test`, DEMO_PAROLA)).status, 200); return a; };
    [yonetici, ops, pazarlama] = [await gir("yonetici"), await gir("operasyon"), await gir("pazarlama")];
  });
  after(() => s.close());

  it("aynı eşyaya ikinci ilan: ilan sayısı artar, eşya sayısı artmaz; ilan pasife çekilince eşya aktif kalır", async () => {
    const [e0, i0] = [await g("items"), await g("listings")];
    assert.equal(e0.listings, i0.total, "bütün ilanlar bir eşyaya bağlı");
    const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published").id;
    const x = s.db.prepare("SELECT * FROM listings WHERE id = ?").get(ILAN);
    delete x.id;
    const alan = Object.keys(x);
    const yeni = Number(s.db.prepare(`INSERT INTO listings (${alan.join(",")}) VALUES (${alan.map(() => "?").join(",")})`).run(...alan.map((a) => (a === "created_at" || a === "updated_at" ? new Date().toISOString() : x[a]))).lastInsertRowid);
    const [e1, i1] = [await g("items"), await g("listings")];
    assert.deepEqual([e1.total, e1.multiListed, i1.total, i1.published], [e0.total, e0.multiListed + 1, i0.total + 1, i0.published + 1]);
    s.db.prepare("UPDATE listings SET status = 'paused', updated_at = ? WHERE id = ?").run(new Date().toISOString(), yeni);
    const [e2, i2] = [await g("items"), await g("listings")];
    assert.deepEqual([e2.active, e2.total, i2.published, i2.passive], [e0.active, e0.total, i0.published, i0.passive + 1]);
    const l = await al("/items?listed=multi");
    assert.equal(l.total, e2.multiListed);
    assert.ok(l.items.find((y) => y.listings.some((z) => z.id === yeni)).listings.length === 2);
    const o = (await al("/indicators?module=overview")).data;
    assert.deepEqual([o.items.total, o.listings.total], [e2.total, i2.total], "genel bakış aynı");
  });

  it("eşya kartı = eşya listesi, ilan kartı = ilan listesi: durum, kategori ve tarihle", async () => {
    const e = await g("items");
    assert.equal((await al("/items")).total, e.total);
    for (const d of ["active", "available", "rented", "maintenance", "passive"]) assert.equal((await al("/items?state=" + d)).total, e[d], d);
    for (const c of e.categories) assert.deepEqual([(await al("/items?" + KAT(c.key).slice(1))).total, (await g("items", KAT(c.key))).total], [c.count, c.count], c.key);
    const i = await g("listings");
    for (const c of i.categories) assert.deepEqual([(await al("/listings?" + KAT(c.key).slice(1))).total, (await g("listings", KAT(c.key))).total], [c.count, c.count], c.key);
    for (const [a, b] of [[T(-29), T(0)], [T(0), T(0)], ["2026-02-01", "2026-06-30"]]) {
      assert.equal((await al(`/items?from=${a}&to=${b}`)).total, (await g("items", `&start=${a}&end=${b}`)).total);
      assert.equal((await al(`/listings?from=${a}&to=${b}`)).total, (await g("listings", `&start=${a}&end=${b}`)).total);
    }
  });

  it("kiralama: her tarih alanı, kategori ve kanalda kart = liste; dağılım toplamı tutarlı", async () => {
    const kategoriler = (await al("/rentals")).categories;
    assert.ok(kategoriler.every((c) => grup(c) === c));
    for (const alan of ["created", "start", "end", "completed"]) for (const ek of ["", "&channel=app", KAT(kategoriler[0])]) {
      const [a, b] = ["2026-03-01", "2026-05-31"];
      const k = await g("rentals", `&start=${a}&end=${b}&dateField=${alan}${ek}`);
      const l = await al(`/rentals?from=${a}&to=${b}&dateField=${alan}${ek}`);
      assert.equal(k.total, l.total, alan + ek);
      assert.equal(k.pending + k.upcoming + k.active + k.completed + k.cancelled, k.total);
    }
  });

  it("müşteri ve destek: tarih süzgecinde kart = liste", async () => {
    const [a, b] = ["2026-02-01", "2026-04-30"];
    const m = await g("customers", `&start=${a}&end=${b}`);
    assert.equal(m.total, (await al(`/customers?archived=all&createdFrom=${a}&createdTo=${b}`)).total);
    assert.equal(m.segments.reduce((t, x) => t + x.count, 0), m.total);
    const d = await g("support", `&start=${a}&end=${b}`);
    for (const [ek, n] of [["", d.total], ["&stage=waiting", d.waiting], ["&stage=processing", d.processing], ["&status=unresolved", d.open], ["&status=resolved", d.resolved]]) assert.equal((await al(`/service/tickets?from=${a}&to=${b}${ek}`)).total, n, ek);
    const kutu = await al("/support/inbox?all=1");
    const site = await al("/support/inbox?kind=mesaj");
    assert.equal(kutu.total - site.total, (await g("support")).total, "destek kutusu = talepler + iletişim formu");
  });

  it("analitik: kart, eğilim ve modül ekranları aynı sayıyı verir; alanlar role göre süzülür", async () => {
    const [a, b] = ["2026-03-01", "2026-03-31"];
    const y = await g("analytics", `&start=${a}&end=${b}`);
    const [k, m, d, i, f] = await Promise.all([g("rentals", `&start=${a}&end=${b}`), g("customers", `&start=${a}&end=${b}`), g("support", `&start=${a}&end=${b}`), g("listings", `&start=${a}&end=${b}`), al(`/finance?start=${a}&end=${b}`)]);
    const topla = (l, x) => l.reduce((t, p) => t + p[x], 0);
    for (const e of ["daily", "monthly"]) {
      assert.equal(topla(y.rentals.trend[e], "created"), k.total, e);
      assert.equal(topla(y.rentals.trend[e], "completed"), k.completedInPeriod, e);
      assert.equal(topla(y.revenue.trend[e], "netVolumeKurus"), k.netVolumeKurus, e);
      assert.equal(topla(y.revenue.trend[e], "commissionKurus"), k.commissionKurus, e);
      assert.equal(topla(y.customers.trend[e], "customers"), m.new, e);
      assert.equal(topla(y.support.trend[e], "created"), d.total, e);
      assert.equal(topla(y.listings.trend[e], "created"), i.total, e);
    }
    assert.equal(k.netVolumeKurus, f.metrics.netVolumeKurus.value, "finansla aynı gelir");
    assert.ok(k.netVolumeKurus > 0 && y.listingPerformance.length > 0 && y.topItems.length > 0);
    const p = await al("/indicators?module=analytics", pazarlama);
    assert.ok(!("support" in p.data) && !JSON.stringify(p).includes("commissionKurus"));
    assert.equal((await ops.get("/api/crm/indicators?module=analytics")).status, 403);
    assert.doesNotMatch(JSON.stringify(await al("/items", ops)), /netKurus|commissionKurus/);
    const bosluk = await g("analytics", "&start=2001-01-01&end=2001-01-05");
    assert.deepEqual([bosluk.rentals.total, bosluk.topItems, bosluk.listingPerformance], [0, [], []], "boş dönemde değer uydurulmaz");
  });
});

/* ---------- Tarayıcı tarafı: gerçek dosya, sahte ağ ve saat ---------- */
const kaynak = (ad) => readFileSync(new URL("../../crm/js/" + ad, import.meta.url), "utf8");

describe("ortak dönemler", () => {
  const w = {};
  vm.runInNewContext(kaynak("crm-kartlar.js"), { window: w, Intl, Date });
  const { donemAraligi, donemKodu, DONEMLER, ilkSiklik, bosNotu } = w.BVKart;
  const A = (k, b = "2026-03-15") => { const x = donemAraligi(k, b); return [x.start, x.end]; };
  it("bugün, son 7 ve 30 gün, bu ay, geçen ay, bu yıl", () => {
    assert.deepEqual(A("bugun"), ["2026-03-15", "2026-03-15"]);
    assert.deepEqual(A("7"), ["2026-03-09", "2026-03-15"]);
    assert.deepEqual(A("30"), ["2026-02-14", "2026-03-15"]);
    assert.deepEqual(A("ay"), ["2026-03-01", "2026-03-15"]);
    assert.deepEqual(A("gecen"), ["2026-02-01", "2026-02-28"]);
    assert.deepEqual(A("gecen", "2026-01-10"), ["2025-12-01", "2025-12-31"]);
    assert.deepEqual(A("yil"), ["2026-01-01", "2026-03-15"]);
  });
  it("uzun dönemde grafik aylık açılır; boş günlük görünüm yalnız son 30 günü anlattığını yazar", () => {
    const y = (start, end) => ({ today: "2026-12-27", period: { start, end } });
    assert.deepEqual([ilkSiklik(y("2026-01-01", "2026-12-27")), ilkSiklik(y("2026-12-01", "2026-12-27")), ilkSiklik(y(null, null))], ["monthly", "daily", "daily"]);
    assert.match(bosNotu(y("2026-01-01", "2026-12-27"), "daily"), /Son 30 günde/);
    assert.equal(bosNotu(y("2026-12-01", "2026-12-27"), "daily"), "Bu aralıkta kayıt yok.");
  });
  it("seçili aralık geri okunur; hazır döneme uymayan özeldir", () => {
    for (const [k] of DONEMLER) { const [a, b] = A(k); assert.equal(donemKodu(a, b, "2026-03-15"), k); }
    assert.equal(donemKodu("2026-02-03", "2026-02-09", "2026-03-15"), "ozel");
  });
});

describe("canlı bağlantı kopmaya dayanır", () => {
  /** Sahte tarayıcı: akışlar elle sürülür, saat elle ilerler. */
  function tarayici() {
    let saat = 0, no = 0;
    const isler = new Map(), dinleyen = {}, akislar = [], degisen = [];
    const kur = (f, ms, tekrar) => { isler.set(++no, { f, an: saat + ms, ms: tekrar ? ms : 0 }); return no; };
    const dinle = (ad, f) => (dinleyen[ad] ??= new Set()).add(f);
    const kes = (ad, f) => dinleyen[ad]?.delete(f);
    class EventSource {
      static CLOSED = 2; static OPEN = 1;
      constructor() { this.readyState = 0; this.d = {}; akislar.push(this); }
      addEventListener(ad, f) { this.d[ad] = f; }
      close() { this.readyState = 2; }
      ver(ad, v) { this.readyState = 1; this.d[ad]?.({ data: JSON.stringify(v) }); }
    }
    const document = { hidden: false, addEventListener: dinle, removeEventListener: kes, createElement: () => ({ setAttribute() {} }) };
    const w = { EventSource };
    const ortam = { window: w, document, EventSource, matchMedia: () => ({ matches: true }), Intl, AbortSignal, JSON, Object, Math, Error, String, Promise, encodeURIComponent,
      Date: class extends Date { constructor(...a) { super(...(a.length ? a : [saat])); } static now() { return saat; } },
      setTimeout: (f, ms) => kur(f, ms, false), setInterval: (f, ms) => kur(f, ms, true), clearTimeout: (i) => isler.delete(i), clearInterval: (i) => isler.delete(i),
      addEventListener: dinle, removeEventListener: kes, fetch: () => new Promise(() => {}) };
    vm.runInNewContext(kaynak("crm-canli.js"), ortam);
    const kap = { dataset: {}, classList: { add() {} }, replaceChildren() {} };
    w.BVCanli.basla({ kap, degisti: (k) => degisen.push([...k]), oturumYok() {} });
    return { kap, akislar, degisen, document, olay: (ad) => { for (const f of [...(dinleyen[ad] ?? [])]) f({}); },
      ilerle(ms) { const son = saat + ms; for (;;) { const [i, x] = [...isler].filter(([, y]) => y.an <= son).sort((a, b) => a[1].an - b[1].an)[0] ?? []; if (!x) break; saat = x.an; if (x.ms) x.an += x.ms; else isler.delete(i); x.f(); } saat = son; } };
  }
  const D = (stamp, rentals, support = "1") => ({ stamp, topics: { rentals, support } });

  it("aynı olay iki kez gelirse bir kez işlenir; yalnız değişen konu bildirilir", () => {
    const t = tarayici();
    t.akislar[0].ver("durum", D("a", "1"));
    t.akislar[0].ver("durum", D("b", "2"));
    t.akislar[0].ver("durum", D("b", "2"));
    assert.deepEqual(t.degisen, [["rentals"]]);
  });
  it("internet kesilince yazı değişir, gelince hemen bağlanılır ve kaçan değişiklik alınır", () => {
    const t = tarayici();
    t.akislar[0].ver("durum", D("a", "1"));
    assert.equal(t.kap.dataset.durum, "canli");
    t.olay("offline");
    assert.equal(t.kap.dataset.durum, "kopuk");
    t.olay("online");
    assert.equal(t.akislar.length, 2);
    t.akislar[1].ver("durum", D("c", "1", "2"));
    assert.equal(t.kap.dataset.durum, "canli");
    assert.deepEqual(t.degisen, [["support"]]);
    t.akislar[0].ver("durum", D("x", "9"));
    assert.equal(t.degisen.length, 1, "eski bağlantıdan gelen haber yok sayılır");
  });
  it("sessizce ölen akış 45 saniyede fark edilir; işaret geldikçe bağlantı korunur", () => {
    const t = tarayici();
    t.akislar[0].ver("durum", D("a", "1"));
    for (let i = 0; i < 6; i += 1) { t.ilerle(15000); t.akislar[0].ver("nabiz", 1); }
    assert.equal(t.akislar.length, 1);
    t.ilerle(45000);
    assert.equal(t.akislar.length, 2);
    t.akislar[1].ver("durum", D("a", "1"));
    assert.deepEqual([t.kap.dataset.durum, t.degisen.length], ["canli", 0], "değişiklik yoksa ekran yenilenmez");
  });
  it("arka plandaki sekme bağlantısını bırakır, dönünce eşitlenir", () => {
    const t = tarayici();
    t.akislar[0].ver("durum", D("a", "1"));
    t.document.hidden = true; t.olay("visibilitychange");
    assert.equal(t.akislar[0].readyState, 2);
    t.document.hidden = false; t.olay("visibilitychange");
    t.akislar[1].ver("durum", D("b", "2"));
    assert.deepEqual(t.degisen, [["rentals"]]);
  });
});
