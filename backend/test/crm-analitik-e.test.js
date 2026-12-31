/* P18-E · Analitik ve kampanya: kohort pay/payda, RFM gözlem penceresi, segment karşılaştırması,
   pasifleşme sinyali, geliştirme ölçüleri. Testler geçici bir veri tabanında çalışır; ileti gönderilmez. */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { sentetikYukle } from "../../database/crm-sentetik.js";
import {
  PASIF_KURAL, RFM_DONEM_GUN, TAMAMLAYICI, esyaTuru, gelistirmeOlculeri, kohortHesapla, pasiflesmeSinyali, rfmHesapla, segmentKarsilastirmasi,
} from "../lib/crm-metrik.js";
import { gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

let no = 0;
const kira = (renterId, day, o = {}) => ({
  id: ++no, renterId, ownerId: 9999, day, valid: true, net: 10000, commission: 1000, channel: "web",
  createdAt: `${o.olusma ?? day}T09:00:00.000Z`, items: o.items ?? [{ category: o.kategori ?? "El aletleri", title: o.baslik ?? "Akülü matkap · Ece 1", net: 10000, commission: 1000 }], ...o.ek,
});

describe("E1 · Kohort pay ve payda", () => {
  it("200 kişiden 76: hücre pay, payda ve oranı birlikte verir", () => {
    const k = [];
    for (let i = 1; i <= 200; i++) k.push(kira(i, "2026-01-10"));
    for (let i = 1; i <= 76; i++) k.push(kira(i, "2026-02-12"));
    const v = kohortHesapla(k, { bas: "2026-01-01", bit: "2026-03-15" });
    const ocak = v.cohorts.find((c) => c.month === "2026-01");
    assert.equal(ocak.size, 200);
    assert.deepEqual([ocak.cells[1].customers, ocak.cells[1].rate], [76, 38]);
    assert.equal(ocak.cells[2].partial, true, "Mart tamamlanmadı");
    assert.equal(ocak.cells[2].customers, 0);
    const subat = v.cohorts.find((c) => c.month === "2026-02");
    assert.equal(subat.size, 0, "Şubatta ilk kiralayan yok");
    assert.equal(subat.cells[0].rate, null, "boş kohortta oran hesaplanmaz");
    const mart = v.cohorts.find((c) => c.month === "2026-03");
    assert.equal(mart.cells.length, 1, "gözlenmeyen M1, M2 hücreleri dönmez; ekranda “Gözlenmedi” yazar");
  });
});

describe("E2 · RFM gözlem penceresi", () => {
  const ref = "2026-12-31";
  const k = [
    kira(1, "2026-01-05"), kira(1, "2026-03-05"), kira(1, "2026-08-01"), kira(1, "2026-12-20"),
    kira(2, "2026-02-01"), kira(2, "2026-05-01"), // 180 ve 90 günlük pencerede kiralaması yok
    kira(3, "2025-06-01"), // 365 günün de dışında
  ];
  it("pencere F ve M'yi değiştirir, R'yi değiştirmez", () => {
    const p = Object.fromEntries([90, 180, 365].map((w) => [w, rfmHesapla(k, ref, w)]));
    for (const id of [1, 2, 3]) {
      assert.equal(p[90].get(id).recencyDays, p[365].get(id).recencyDays, `kişi ${id}: R aynı`);
      assert.equal(p[180].get(id).r, p[365].get(id).r);
    }
    assert.deepEqual([p[365].get(1).frequency, p[180].get(1).frequency, p[90].get(1).frequency], [4, 2, 1]);
    assert.deepEqual([p[365].get(1).monetaryKurus, p[90].get(1).monetaryKurus], [40000, 10000]);
    assert.deepEqual([p[365].get(2).frequency, p[180].get(2).frequency, p[180].get(2).f, p[180].get(2).m], [2, 0, 1, 1]);
    assert.equal(p[365].get(3).recencyDays, 578, "R tüm geçmişten (2025-06-01 → 2026-12-31)");
  });
  it("varsayılan pencere 365 gündür; eski çağrı aynı sonucu verir", () => {
    assert.equal(RFM_DONEM_GUN, 365);
    assert.deepEqual([...rfmHesapla(k, ref)], [...rfmHesapla(k, ref, 365)]);
  });
});

describe("E3 · Segment karşılaştırması (saf hesap)", () => {
  // 3 şampiyon (çok sık, yeni, yüksek harcama), 3 risk altında (eskiden sık, uzun süredir yok)
  const k = [];
  for (const id of [1, 2, 3]) for (let i = 0; i < 9; i++) k.push(kira(id, gunEkle("2026-05-25", -i * 6), { ek: { net: 200000 } }));
  for (const id of [4, 5, 6]) for (let i = 0; i < 6; i++) k.push(kira(id, gunEkle("2025-12-20", -i * 10), { ek: { net: 200000 } }));
  k.push(kira(1, "2026-06-10"), kira(4, "2026-06-20"), kira(5, "2026-06-05", { olusma: "2026-07-05" })); // 5: pencere dışında oluşturuldu
  const kampanya = { id: 1, channel: "email", start: "2026-06-01" };
  const izin = (customerId, granted) => ({ id: customerId, customerId, channel: "email", granted, createdAt: "2026-01-01T00:00:00.000Z" });
  const gonder = (customerId) => ({ campaignId: 1, customerId, kind: "sent", at: "2026-06-01T08:00:00.000Z" });
  const temel = { rentals: k, campaign: kampanya, events: [gonder(1), gonder(2), gonder(4), gonder(6)], consents: [izin(1, true), izin(2, true), izin(4, true), izin(6, false)], kapsamBit: "2026-12-31" };

  it("teklif alan ve almayan ayrılır; izinsiz gönderim iki gruba da girmez", () => {
    const v = segmentKarsilastirmasi(temel);
    assert.equal(v.asOf, "2026-05-31", "segment kampanyadan bir gün önce");
    const [s, r] = v.segments;
    assert.equal(s.code, "champions");
    assert.deepEqual([s.offered.customers, s.offered.returned, s.notOffered.customers, s.notOffered.returned], [2, 1, 1, 0]);
    assert.equal(s.offered.rate, 50);
    assert.equal(r.code, "at_risk");
    assert.deepEqual([r.members, r.excludedWithoutConsent, r.offered.customers, r.offered.returned, r.notOffered.customers, r.notOffered.returned], [3, 1, 1, 1, 1, 0]);
    assert.equal(v.window.end, "2026-06-30");
  });
  it("maliyet girilmezse dönen başına maliyet hesaplanamaz", () => {
    const [s] = segmentKarsilastirmasi(temel).segments;
    assert.deepEqual([s.costKurus, s.costPerReturnerKurus, s.costReason], [null, null, "Maliyet girilmedi"]);
  });
  it("maliyet girilince: teklif başına maliyet × teklif alan ÷ dönen", () => {
    const [s, r] = segmentKarsilastirmasi({ ...temel, teklifMaliyetiKurus: 1500 }).segments;
    assert.deepEqual([s.costKurus, s.costPerReturnerKurus], [3000, 3000]);
    assert.deepEqual([r.costKurus, r.costPerReturnerKurus], [1500, 1500]);
    const bos = segmentKarsilastirmasi({ ...temel, events: [gonder(2)], teklifMaliyetiKurus: 1500 }).segments[0];
    assert.deepEqual([bos.costPerReturnerKurus, bos.costReason], [null, "Teklif alan gruptan dönen yok"]);
  });
});

describe("E4 · Pasifleşme sinyali (kural)", () => {
  const ref = "2026-12-31";
  it("kişisel aralık: en az 3 kiralama; 1,5 ve 2 kat sınırları dahil", () => {
    const k = [kira(1, "2026-09-01"), kira(1, "2026-09-21"), kira(1, "2026-10-11")]; // 20 gün aralık; son kiralamadan bu yana 81 gün
    const c = pasiflesmeSinyali(k, ref).customers[0];
    assert.deepEqual([c.basis, c.expectedDays, c.daysSinceLast, c.state], ["personal", 20, 81, "signal"]);
    assert.equal(pasiflesmeSinyali(k, "2026-11-10").customers[0].state, "within", "30 gün = 1,5 kat, sınırda beklenen aralıkta");
    assert.equal(pasiflesmeSinyali(k, "2026-11-11").customers[0].state, "late");
    assert.equal(pasiflesmeSinyali(k, "2026-11-20").customers[0].state, "late", "40 gün = 2 kat, sınırda gecikmiş");
    assert.equal(pasiflesmeSinyali(k, "2026-11-21").customers[0].state, "signal");
  });
  it("az kiralamada kategori ortancası; yeterli gözlem yoksa ölçülemez", () => {
    const k = [];
    for (let id = 10; id < 15; id++) k.push(kira(id, "2026-01-01", { kategori: "Elektronik" }), kira(id, gunEkle("2026-01-01", 10 + id), { kategori: "Elektronik" }));
    k.push(kira(20, "2026-12-01", { kategori: "Elektronik" }), kira(21, "2026-12-01", { kategori: "Kamp" }));
    const v = pasiflesmeSinyali(k, ref);
    const e = v.categories.find((c) => c.category === "Elektronik");
    assert.deepEqual([e.gaps, e.medianDays], [5, 22]);
    const x = v.customers.find((c) => c.customerId === 20);
    assert.deepEqual([x.basis, x.expectedDays, x.state], ["category", 22, "within"]);
    assert.equal(v.customers.find((c) => c.customerId === 21).state, "unmeasured");
    assert.equal(v.summary.total, 7);
  });
  it("beklenen aralık en az 7 gün; referanstan sonraki ve geçersiz kiralama sayılmaz", () => {
    const k = [kira(1, "2026-12-01"), kira(1, "2026-12-02"), kira(1, "2026-12-03"), kira(1, "2027-01-05"), { ...kira(1, "2026-12-04"), valid: false }];
    const c = pasiflesmeSinyali(k, "2026-12-13").customers[0];
    assert.deepEqual([c.validRentals, c.expectedDays, c.daysSinceLast, c.state], [3, PASIF_KURAL.enKisaAralik, 10, "within"]);
  });
});

describe("E5 · Geliştirme ölçüleri", () => {
  const f = { bas: "2026-01-01", bit: "2026-12-31", kanal: "all" };
  const kalem = (baslik) => ({ category: "x", title: baslik, net: 100, commission: 10 });
  const k = [
    kira(1, "2026-03-01", { items: [kalem("4 kişilik çadır · Can 1"), kalem("Uyku tulumu · Elif 2")] }), // fırsat + kabul
    kira(2, "2026-03-02", { items: [kalem("Uyku tulumu · Elif 2")] }), // fırsat, kabul yok
    kira(3, "2026-03-03", { items: [kalem("Dekupaj testere · Umut 2"), kalem("Katlanır el arabası · Can 4")] }), // çok kalemli, kuralda yok
    kira(4, "2026-03-04", { items: [kalem("Avuç taşlama · Ayşe 2")] }),
    { ...kira(5, "2026-03-05", { items: [kalem("Ring light · Deniz 1"), kalem("Fotoğraf tripodu · Ece 1")] }), valid: false },
  ];
  it("çok kalemli oran: pay ve payda görünür", () => {
    assert.deepEqual(gelistirmeOlculeri({ rentals: k }, f, "synthetic").multiItem, { rentals: 4, multiItemRentals: 2, rate: 50 });
    assert.equal(gelistirmeOlculeri({ rentals: [] }, f, "synthetic").multiItem.rate, null);
  });
  it("tamamlayıcı kabulü yalnız sentetikte; fırsat ve kabul sayılır", () => {
    const c = gelistirmeOlculeri({ rentals: k }, f, "synthetic").complement;
    assert.deepEqual([c.opportunities, c.accepted, c.rate], [2, 1, 50]);
    assert.deepEqual(c.pairs, [{ pair: "4 kişilik çadır + Uyku tulumu", rentals: 1 }]);
    const w = gelistirmeOlculeri({ rentals: k }, f, "web").complement;
    assert.deepEqual([w.rate, w.opportunities], [null, null]);
    assert.match(w.reason, /öneri kaydı tutulmuyor/);
  });
  it("kural simetrik değil ama her tamamlayıcı bilinen bir türdür", () => {
    assert.equal(esyaTuru("Uyku tulumu · Elif 2"), "Uyku tulumu");
    const turler = new Set(Object.keys(TAMAMLAYICI));
    for (const l of Object.values(TAMAMLAYICI)) for (const t of l) assert.ok(turler.has(t), t);
  });
});

describe("P18-E uçları", () => {
  let s, yonetici, operasyon, pazarlama;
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
  before(async () => {
    s = await startTestServer();
    assert.equal(sentetikYukle(s.db, s.config).loaded, true);
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
  });
  after(() => s.close());

  it("yetki: girişsiz 401, operasyon 403; yönetici ve pazarlama 200", async () => {
    for (const y of ["/crm/analytics/segments", "/crm/analytics/churn?source=synthetic", "/crm/analytics/growth?source=synthetic"]) {
      assert.equal((await s.agent().get("/api" + y)).status, 401, y);
      assert.equal((await operasyon.get("/api" + y)).status, 403, y);
      await al(yonetici, y);
      await al(pazarlama, y);
    }
  });

  it("RFM: pencere seçilir, toplam ve R değişmez; geçersiz pencere 400", async () => {
    const v = Object.fromEntries(await Promise.all([90, 180, 365].map(async (w) => [w, await al(yonetici, `/crm/rfm?source=synthetic&window=${w}`)])));
    assert.deepEqual([v[90].windowDays, v[365].windowDays, v[365].defaultWindowDays], [90, 365, 365]);
    assert.deepEqual(v[365].windowOptions, [90, 180, 365]);
    assert.equal(v[90].total, v[365].total, "kiralayan sayısı pencereyle değişmez");
    const r = (x) => [1, 2, 3, 4, 5].map((n) => x.matrix.filter((h) => h.r === n).reduce((a, h) => a + h.customers, 0));
    assert.deepEqual(r(v[90]), r(v[365]), "R dağılımı aynı");
    assert.notDeepEqual(v[90].matrix.map((h) => h.customers), v[365].matrix.map((h) => h.customers), "F değişir");
    const varsayilan = await al(yonetici, "/crm/rfm?source=synthetic");
    assert.deepEqual(varsayilan.segments, v[365].segments, "pencere verilmezse eski davranış");
    await al(yonetici, "/crm/rfm?source=synthetic&window=100", 400);
  });

  it("segment karşılaştırması: maliyet yoksa hesaplanamaz, girilirse formül tutar", async () => {
    const v = await al(pazarlama, "/crm/analytics/segments");
    assert.ok(v.campaigns.length > 0);
    assert.deepEqual(v.comparison.segments.map((x) => x.code), ["champions", "at_risk"]);
    for (const x of v.comparison.segments) {
      assert.equal(x.costPerReturnerKurus, null);
      assert.equal(x.costReason, "Maliyet girilmedi");
      assert.equal(x.offered.customers + x.notOffered.customers + x.excludedWithoutConsent, x.members);
    }
    const m = await al(pazarlama, `/crm/analytics/segments?campaign=${v.campaign.id}&offerCostKurus=500`);
    for (const x of m.comparison.segments) {
      assert.equal(x.costKurus, 500 * x.offered.customers);
      if (x.offered.returned) assert.equal(x.costPerReturnerKurus, Math.round(x.costKurus / x.offered.returned));
    }
    await al(pazarlama, "/crm/analytics/segments?offerCostKurus=-1", 400);
    await al(pazarlama, "/crm/analytics/segments?campaign=999999", 404);
    assert.equal(s.db.prepare("SELECT count(*) n FROM crm_campaign_simulations").get().n, 0, "karşılaştırma kayıt yazmaz");
  });

  it("pasifleşme: pazarlama kişi listesi görmez; toplamlar tutar", async () => {
    const p = await al(pazarlama, "/crm/analytics/churn?source=synthetic");
    assert.deepEqual([p.customers, p.customersHidden], [null, true]);
    const y = await al(yonetici, "/crm/analytics/churn?source=synthetic");
    const t = y.summary;
    assert.equal(t.within + t.late + t.signal + t.unmeasured, t.total);
    assert.equal(y.segments.reduce((a, x) => a + x.customers, 0), t.total);
    assert.ok(y.customers.length <= 50 && y.customers.every((c) => ["late", "signal"].includes(c.state) && c.customer));
    await al(yonetici, "/crm/analytics/churn?source=synthetic&asOf=1999-01-01", 400);
  });

  it("geliştirme: sentetikte iki ölçü, webde öneri ölçüsü hesaplanmaz", async () => {
    const v = await al(pazarlama, "/crm/analytics/growth?source=synthetic");
    assert.ok(v.multiItem.rentals > 0 && v.multiItem.multiItemRentals <= v.multiItem.rentals);
    assert.ok(v.complement.accepted <= v.complement.opportunities);
    const w = await al(pazarlama, "/crm/analytics/growth?source=web");
    assert.equal(w.complement.rate, null);
    assert.ok(w.complement.reason);
  });
});
