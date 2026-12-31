/* Bugün müsait: kiralanabilirlik kayıtlardan hesaplanır (backend/lib/secki.js, routes/vitrin.js) */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { kuralaUyar } from "../lib/secki.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

let s, bugun;
const al = async (kisi = s.agent()) => (await kisi.get("/api/vitrin/bugun")).json;
const ilk = async () => (await al()).items[0];
const kapat = (id, bas, bit) => s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (?, ?, ?, ?)").run(id, bas, bit, "2026-12-25T00:00:00Z");
before(async () => { s = await startTestServer(); await kesfet36Ekle(s.db); bugun = bugunTR(); });
after(() => s.close());

test("yalnız yayındaki ilanlar, kamusal alanlar ve gerçek toplam döner", async () => {
  const v = await al();
  assert.equal(v.today, bugun);
  assert.equal(v.items.length, 5);
  assert.ok(v.total >= v.items.length);
  assert.equal(new Set(v.items.map((x) => x.category.slug)).size, 5, "beş ayrı kategori");
  for (const x of v.items) {
    assert.equal(x.week.length, 7);
    assert.equal(x.week[0].free, true);
    assert.deepEqual(Object.keys(x.owner).sort(), ["completedRentals", "emailVerified", "firstName", "loyalty", "rating"]);
    assert.ok(!/\s/.test(x.owner.firstName), "soyadı dönmez");
  }
  assert.ok(!/address|email"|phone|owner_id|lat/.test(JSON.stringify(v)));
});

test("sahibin bugün kapattığı ilan çıkar; ileride kapalı gün boşluğun sonunu belirler", async () => {
  const x = await ilk();
  const once = (await al()).total;
  kapat(x.id, gunEkle(bugun, 3), gunEkle(bugun, 5));
  const y = await ilk();
  assert.equal(y.id, x.id);
  assert.equal(y.freeUntil, gunEkle(bugun, 3));
  assert.deepEqual(y.week.map((g) => g.free), [true, true, true, false, false, true, true]);
  kapat(x.id, bugun, gunEkle(bugun, 1));
  const v = await al();
  assert.equal(v.total, once - 1);
  assert.ok(!v.items.some((i) => i.id === x.id));
});

test("en az gün kuralı boşluğa sığmıyorsa ilan bugün müsait sayılmaz", async () => {
  const x = await ilk();
  s.db.prepare("UPDATE listings SET min_days = 4 WHERE id = ?").run(x.id);
  assert.ok((await al()).items.some((i) => i.id === x.id));
  kapat(x.id, gunEkle(bugun, 2), gunEkle(bugun, 3));
  assert.ok(!(await al()).items.some((i) => i.id === x.id));
});

test("duraklatılan, silinen ve sahibi kapatılan ilan görünmez; kendi ilanı üyeye önerilmez", async () => {
  const [a, b, c] = (await al()).items;
  s.db.prepare("UPDATE listings SET status = 'paused' WHERE id = ?").run(a.id);
  s.db.prepare("UPDATE listings SET owner_id = 1 WHERE id = ?").run(b.id);
  const kisi = s.agent();
  assert.equal((await kisi.login("ayse@demo.bendevar.test", DEMO_PAROLA)).status, 200);
  const benim = await al(kisi);
  assert.ok(!benim.items.some((i) => i.id === a.id || i.id === b.id));
  s.db.prepare("UPDATE users SET status = 'suspended' WHERE id = (SELECT owner_id FROM listings WHERE id = ?)").run(c.id);
  assert.ok(!(await al()).items.some((i) => i.id === c.id));
});

test("süren kiralama ilanı düşürür; kiralama sınırı açıkken değeri onaysız ilan kiralanamaz sayılır", async () => {
  const x = await ilk();
  const kiraci = s.db.prepare("SELECT id FROM users WHERE id <> (SELECT owner_id FROM listings WHERE id = ?) AND status = 'active' LIMIT 1").get(x.id).id;
  const kolon = s.db.prepare("SELECT * FROM rentals WHERE status = 'in_progress' LIMIT 1").get();
  if (kolon) {
    const { id, ...r } = { ...kolon, listing_id: x.id, owner_id: s.db.prepare("SELECT owner_id o FROM listings WHERE id = ?").get(x.id).o, renter_id: kiraci, start_date: bugun, end_date: gunEkle(bugun, kolon.days) };
    const ad = Object.keys(r).filter((k) => k !== "idempotency_key");
    s.db.prepare(`INSERT INTO rentals (${ad.join(",")}) VALUES (${ad.map(() => "?").join(",")})`).run(...ad.map((k) => r[k]));
    assert.ok(!(await al()).items.some((i) => i.id === x.id));
  }
  s.db.prepare(`INSERT INTO rental_limit_policies (version, enabled, limit1_kurus, points2, returns2, limit2_kurus, points3, returns3, limit3_kurus, note, created_at)
                SELECT 99, 1, limit1_kurus, points2, returns2, limit2_kurus, points3, returns3, limit3_kurus, 'deneme sürümü', created_at FROM rental_limit_policies LIMIT 1`).run();
  const v = await al();
  const onayli = s.db.prepare("SELECT count(*) n FROM listing_values WHERE status = 'approved'").get().n;
  assert.ok(v.total <= onayli);
});

test("başlık kuralı Türkçe ekleri tanır, hariç sözü olan ilanı almaz", () => {
  const ilan = (title, own_slug = "x") => ({ title, own_slug });
  assert.ok(kuralaUyar({ sozler: ["cadir"] }, ilan("Geniş girişli aile çadırı")));
  assert.ok(kuralaUyar({ sozler: ["hali yikama"] }, ilan("Koltuk ve halı yıkama makinesi")));
  assert.ok(!kuralaUyar({ sozler: ["isikli"], haric: ["hoparlor"] }, ilan("Işıklı parti hoparlörü")));
  assert.ok(kuralaUyar({ sozler: ["yok"], altlar: ["kamp-cadir"] }, ilan("Tente", "kamp-cadir")));
});
