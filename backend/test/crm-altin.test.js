/* P18-A · Hafta 11'in doğrulama örnekleri (altın veri) ve veri seti sürüm 2 kuralları.
   Beklenen sayılar hocanın sunumundaki sayılardır; motor (backend/lib/crm-metrik.js) bunları üretmeli. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { REFERANS_KODU, sentetikYukle, veriSetleri } from "../../database/crm-sentetik.js";
import { crmKayitlariUret } from "../../database/crm-uretici.js";
import { icerikOzeti } from "../../database/analitik-demo.js";
import { donemOlculeri, fPuani, kohortHesapla, rPuani, rfmHesapla, talepDurumDagilimi, tutarDagilimi } from "../lib/crm-metrik.js";
import { sentetikDenetim, veriProfili } from "../lib/crm-kalite.js";

/** Tek kalemli geçerli kiralama (kuruş). Komisyon %10. */
const k = (id, renterId, day, tl, o = {}) => ({
  id, renterId, ownerId: "S", day, valid: true, channel: "web", gross: tl * 100, discount: 0, refund: 0, net: tl * 100, commission: tl * 10,
  createdAt: `${day}T09:00:00.000Z`, items: [], ...o,
});
const EKIM = { bas: "2026-10-01", bit: "2026-10-31" };

describe("Hafta 11 altın veri (adım 16)", () => {
  // C1: Ekim'de 200 + 300 TL; C2: Ekim'de 100 TL ama İPTAL; C3: yalnız Eylül'de 150 TL
  const altin = () => ({
    rentals: [k(1, "C1", "2026-10-05", 200), k(2, "C1", "2026-10-20", 300), k(3, "C2", "2026-10-11", 100, { valid: false, status: "cancelled" }), k(4, "C3", "2026-09-10", 150)],
    tickets: [],
  });

  it("Ekim: net 500 TL, 2 geçerli kiralama, ortalama 250 TL, 1 aktif kiralayan, tekrar %100; iptal ve önceki ay girmez", () => {
    const d = donemOlculeri(altin(), EKIM);
    assert.deepEqual(
      [d.netVolumeKurus, d.validRentals, d.avgRentalKurus, d.activeRenters, d.repeatRate, d.newRenters, d.commissionKurus],
      [50000, 2, 25000, 1, 100, 1, 5000],
    );
  });

  it("C2'nin kiralaması tamamlanınca: 600 TL, 3 kiralama, ortalama 200 TL, 2 kiralayan, tekrar %50", () => {
    const v = altin();
    v.rentals[2] = { ...v.rentals[2], valid: true, status: "completed" };
    const d = donemOlculeri(v, EKIM);
    assert.deepEqual([d.netVolumeKurus, d.validRentals, d.avgRentalKurus, d.activeRenters, d.repeatRate], [60000, 3, 20000, 2, 50]);
  });

  it("boş dönem: tutar 0, oranlar ve süreler hesaplanamaz (null), sıfıra bölünmez", () => {
    const d = donemOlculeri(altin(), { bas: "2026-03-01", bit: "2026-03-31" });
    assert.deepEqual([d.netVolumeKurus, d.validRentals, d.activeRenters], [0, 0, 0]);
    assert.deepEqual([d.avgRentalKurus, d.repeatRate, d.avgResolutionHours, d.avgFirstResponseHours], [null, null, null, null]);
  });

  it("kohort: Eylül'ün 200 kişisinden 76'sı Ekim'de döner → %38; Ekim'de iki kez kiralayan bir kez sayılır; bitmemiş ay kısmi", () => {
    const R = [];
    let id = 0;
    for (let n = 0; n < 200; n++) {
      R.push(k(++id, `K${n}`, `2026-09-1${n % 9}`, 100));
      if (n < 76) R.push(k(++id, `K${n}`, "2026-10-05", 100));
      if (n < 10) R.push(k(++id, `K${n}`, "2026-10-25", 100)); // aynı ay ikinci kez
    }
    const o = kohortHesapla(R, { bas: "2026-01-01", bit: "2026-11-15" });
    const eylul = o.cohorts.find((c) => c.month === "2026-09");
    assert.equal(eylul.size, 200, "payda sabit: kohortun ilk ayındaki kişi sayısı");
    const m1 = eylul.cells.find((c) => c.month === "2026-10");
    assert.deepEqual([m1.customers, m1.rate, m1.partial], [76, 38, false]);
    const m2 = eylul.cells.find((c) => c.month === "2026-11");
    assert.deepEqual([m2.customers, m2.rate, m2.partial], [0, 0, true], "gözlenen sıfır %0'dır; ay bitmediği için kısmi");
    assert.equal(eylul.cells.find((c) => c.month === "2026-12"), undefined, "gelecek ay için hücre üretilmez (gözlenmedi)");
  });

  it("RFM sınırları: 14 gün R5, 15 gün R4, 120 gün R2, 121 gün R1; 1 kiralama F1, 2 F2, 8 F5", () => {
    assert.deepEqual([14, 15, 120, 121].map(rPuani), [5, 4, 2, 1]);
    assert.deepEqual([1, 2, 8].map(fPuani), [1, 2, 5]);
  });

  it("RFM: hiç geçerli kiralaması olmayan kişi puanlanmaz (ayrı tutulur)", () => {
    const m = rfmHesapla([k(1, "A", "2026-10-01", 100), k(2, "B", "2026-10-02", 100, { valid: false })], "2026-10-31");
    assert.deepEqual([...m.keys()], ["A"]);
  });

  it("iade, kiralamanın tamamlandığı dönemden bir kez düşer; iadenin yapıldığı ay etkilenmez", () => {
    // 30 Ekim'de tamamlandı, 300 TL; 2 Kasım'da 100 TL kısmi iade
    const v = { rentals: [k(1, "A", "2026-10-30", 300, { refund: 10000, net: 20000, commission: 2000, refundedAt: "2026-11-02T10:00:00.000Z" })], tickets: [] };
    const ekim = donemOlculeri(v, EKIM);
    const kasim = donemOlculeri(v, { bas: "2026-11-01", bit: "2026-11-30" });
    assert.deepEqual([ekim.refundKurus, ekim.netVolumeKurus, ekim.commissionKurus], [10000, 20000, 2000]);
    assert.deepEqual([kasim.refundKurus, kasim.netVolumeKurus, kasim.validRentals], [0, 0, 0], "iade ikinci kez düşülmez");
  });
});

describe("Yönetici paneli hesapları (P18-B)", () => {
  it("aktif eşya sahibi: yalnız geçerli kiralamanın sahibi; iptal edilen ya da başka dönemdeki kiralama saymaz", () => {
    const v = { rentals: [k(1, "A", "2026-10-05", 200, { ownerId: "S1" }), k(2, "B", "2026-10-06", 300, { ownerId: "S1" }), k(3, "C", "2026-10-07", 100, { ownerId: "S2", valid: false }), k(4, "D", "2026-09-07", 100, { ownerId: "S3" })], tickets: [] };
    assert.equal(donemOlculeri(v, EKIM).activeOwners, 1);
  });

  it("tutar dağılımı: alt sınır dahil, üst hariç; boş dönemde bütün aralıklar 0", () => {
    const v = { rentals: [k(1, "A", "2026-10-05", 149.99), k(2, "B", "2026-10-06", 150), k(3, "C", "2026-10-07", 1000), k(4, "D", "2026-10-08", 999.99)], tickets: [] };
    assert.deepEqual(tutarDagilimi(v, EKIM).map((x) => x.rentals), [1, 1, 0, 1, 1]);
    assert.deepEqual(tutarDagilimi(v, { bas: "2026-03-01", bit: "2026-03-31" }).map((x) => x.rentals), [0, 0, 0, 0, 0]);
  });

  it("destek durumu: yalnız dönemde açılan talepler, bugünkü durumlarıyla", () => {
    const t = (id, an, status) => ({ id, createdAt: an, status, channel: "web" });
    const v = { rentals: [], tickets: [t(1, "2026-10-02T08:00:00.000Z", "open"), t(2, "2026-10-03T08:00:00.000Z", "resolved"), t(3, "2026-09-30T20:59:00.000Z", "open"), t(4, "2026-10-31T20:59:00.000Z", "in_progress")] };
    const d = Object.fromEntries(talepDurumDagilimi(v, EKIM).map((x) => [x.status, x.tickets]));
    assert.deepEqual(d, { open: 1, in_progress: 1, waiting_user: 0, resolved: 1, closed: 0 }, "30 Eylül 23:59 (TR) Eylül'dür; 31 Ekim 23:59 (TR) Ekim'dir");
  });
});

describe("Sentetik veri seti sürüm 2", () => {
  const yeniDb = () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    return db;
  };
  const CFG = { nodeEnv: "test" };

  it("aynı tohum aynı kayıtları üretir; sonuçlar davranıştan çıkar (ret, süre dolumu, iptal ayrı)", () => {
    const a = crmKayitlariUret(20261207);
    assert.equal(icerikOzeti(a), icerikOzeti(crmKayitlariUret(20261207)));
    const durum = new Set(a.rentals.map((r) => `${r.rental_status}/${r.decision}`));
    for (const x of ["Cancelled/Rejected", "Cancelled/Expired", "Cancelled/Approved", "Completed/Approved"]) assert.ok(durum.has(x), x);
    assert.ok(a.rentals.every((r) => !r.cancelled_by || (r.rental_status === "Cancelled" && r.decision === "Approved")), "iptal eden yalnız onaylanmış iptalde");
  });

  it("eski referans sürüm silinmez: arşive alınır, hiçbir göstergeye ve müşteri listesine girmez", () => {
    const db = yeniDb();
    const T = "2026-01-02T09:00:00.000Z";
    const eski = Number(db.prepare(`INSERT INTO crm_datasets (code, label, seed, scope_start, scope_end, commission_bp, content_sha256, is_reference, loaded_at)
                                   VALUES ('ders-eski', 'Eski sürüm', 1, '2026-01-01', '2026-10-31', 1000, ?, 1, ?)`).run("a".repeat(64), T).lastInsertRowid);
    const kisi = (ref) => Number(db.prepare("INSERT INTO crm_customers (source, dataset_id, external_ref, display_name, customer_kind, created_at, updated_at) VALUES ('synthetic', ?, ?, ?, 'both', ?, ?)")
      .run(eski, ref, `Eski (sentetik ${ref})`, T, T).lastInsertRowid);
    const [a, b] = [kisi("C1"), kisi("C2")];
    db.prepare("INSERT INTO crm_syn_rentals (dataset_id, external_ref, renter_customer_id, owner_customer_id, channel, status, start_date, end_date, created_at) VALUES (?, 'R1', ?, ?, 'web', 'confirmed', '2026-01-05', '2026-01-06', ?)").run(eski, a, b, T);

    assert.equal(sentetikYukle(db, CFG).loaded, true);
    const s = veriSetleri(db);
    assert.deepEqual(s.map((x) => [x.code, x.is_reference]).sort((p, q) => p[0].localeCompare(q[0])), [[REFERANS_KODU, 1], ["ders-eski", 0]]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM crm_customers WHERE dataset_id = ?").get(eski).n, 2, "eski kayıtlar yerinde");
    assert.equal(db.prepare("SELECT count(*) AS n FROM crm_v_rentals WHERE source = 'synthetic' AND reference = 'R1'").get().n, 0, "görünüm yalnız referansı okur");
    assert.throws(() => {
      db.prepare("UPDATE crm_datasets SET content_sha256 = ? WHERE code = ?").run("b".repeat(64), REFERANS_KODU);
      sentetikYukle(db, CFG);
    }, /silinmez/, "aynı kodla farklı içerik: sessizce silmek yerine durur");
    db.close();
  });

  it("16 denetim çalışır ve geçer; bozuk bir kayıt yalnız kendi denetimini düşürür ve örnek gösterir", () => {
    const db = yeniDb();
    sentetikYukle(db, CFG);
    const ds = db.prepare("SELECT id FROM crm_datasets WHERE is_reference = 1").get().id;
    const ilk = sentetikDenetim(db, ds);
    assert.equal(ilk.length, 16);
    assert.deepEqual(ilk.filter((x) => x.status !== "pass").map((x) => `${x.code}: ${x.observed}`), []);
    const r = db.prepare("SELECT id, external_ref AS ref FROM crm_syn_rentals WHERE dataset_id = ? AND status = 'completed' AND refunded_at IS NOT NULL LIMIT 1").get(ds);
    db.prepare("UPDATE crm_syn_rentals SET refunded_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(r.id); // geri ödeme, iadeden önce
    const son = sentetikDenetim(db, ds);
    const k10 = son.find((x) => x.code === "K10");
    assert.deepEqual([k10.status, k10.errors, k10.samples], ["fail", 1, [r.ref]]);
    assert.equal(son.filter((x) => x.status === "pass").length, 15, "diğer denetimler çalışmaya devam eder");
    db.close();
  });

  it("sahip kararı kaydı olmayan sürümde iptal oranı uydurulmaz: ÇALIŞTIRILMADI", () => {
    const db = yeniDb();
    sentetikYukle(db, CFG);
    const ds = db.prepare("SELECT id FROM crm_datasets WHERE is_reference = 1").get().id;
    db.prepare("UPDATE crm_syn_rentals SET decision = NULL, decided_at = NULL, cancelled_by = NULL WHERE dataset_id = ?").run(ds);
    const k14 = sentetikDenetim(db, ds).find((x) => x.code === "K14");
    assert.deepEqual([k14.status, k14.pass, k14.errors], ["not_run", false, null]);
    assert.match(k14.observed, /ayrılamıyor/);
    db.close();
  });

  it("veri profili: hedef ve gerçekleşen yan yana; iptal %3–6 bandında, ret ve süre dolumu ayrı", () => {
    const db = yeniDb();
    sentetikYukle(db, CFG);
    const p = veriProfili(db, db.prepare("SELECT id FROM crm_datasets WHERE is_reference = 1").get().id);
    const al = (ad) => p.find((x) => x.metric.startsWith(ad));
    assert.equal(al("Müşteri").actual, 800);
    const iptal = Number(al("Onaydan sonra iptal").actual.replace("%", "").replace(",", "."));
    assert.ok(iptal >= 3 && iptal <= 6, String(iptal));
    assert.ok(al("Sahibin reddi").actual && al("24 saatte").actual);
    assert.equal(al("Rezervasyon").actual, null, "BendeVar'da ayrı rezervasyon yok: uydurulmaz");
    db.close();
  });
});
