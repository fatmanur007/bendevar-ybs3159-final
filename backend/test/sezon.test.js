/* Mevsim kampanyaları (backend/lib/sezon.js, routes/sezon.js, 0041) */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { DEMO_PAROLA } from "../../database/seed.js";
import { sezonDurumu } from "../lib/sezon.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { startTestServer } from "./helpers.js";

let s, a, bugun;
const kisi = async (rol) => {
  const { email } = s.db.prepare("SELECT u.email FROM users u JOIN user_roles r ON r.user_id = u.id WHERE r.role = ? LIMIT 1").get(rol);
  const k = s.agent(); await k.login(email, DEMO_PAROLA); return k;
};
const ayarla = (slug, bas, bit, etkin = 1) => s.db.prepare("UPDATE seasonal_campaigns SET start_date = ?, end_date = ?, is_active = ? WHERE slug = ?").run(bas, bit, etkin, slug);
before(async () => { s = await startTestServer(); await kesfet36Ekle(s.db); a = s.agent(); bugun = bugunTR(); });
after(() => s.close());

test("tam beş kampanya; başlamamış olan süren diye gösterilmez", async () => {
  ayarla("yeni-yil", gunEkle(bugun, -3), gunEkle(bugun, 3)); ayarla("yaz", gunEkle(bugun, 30), gunEkle(bugun, 60)); ayarla("bahar", gunEkle(bugun, -60), gunEkle(bugun, -30));
  const v = (await a.get("/api/sezon")).json;
  assert.deepEqual(v.campaigns.map((c) => c.title).sort((x, y) => x.localeCompare(y, "tr")), ["Bahçene Bahar Gelsin", "Bayramda Evler Hazır", "Doğaya Kaçış", "Mezuniyet Anı Senin", "Yeni Yıla Hazır Ol"].sort((x, y) => x.localeCompare(y, "tr")));
  const d = Object.fromEntries(v.campaigns.map((c) => [c.slug, c.status]));
  assert.deepEqual([d["yeni-yil"], d.yaz, d.bahar], ["active", "upcoming", "ended"]);
  assert.equal(v.campaigns[0].status, "active");
  assert.throws(() => s.db.prepare("INSERT INTO seasonal_campaigns VALUES ('altinci', '2027-01-01', '2027-01-02', 1, NULL, 'x')").run(), /CHECK/);
});

test("dönemin ilk ve son günü kampanyaya dahildir", () => {
  const r = { is_active: 1, start_date: "2027-03-01", end_date: "2027-03-11" };
  assert.deepEqual(["2027-02-28", "2027-03-01", "2027-03-11", "2027-03-12"].map((g) => sezonDurumu(r, g)), ["upcoming", "active", "active", "ended"]);
  assert.equal(sezonDurumu({ ...r, is_active: 0 }, "2027-03-05"), "off");
});

test("ürünler yayındaki ilanlardır, fiyatı değişmez, takvimi dikkate alınır; bir ilan bir kez görünür", async () => {
  const v = (await a.get("/api/sezon/yeni-yil")).json;
  const hepsi = v.groups.flatMap((g) => g.items);
  assert.ok(hepsi.length > 0);
  assert.equal(new Set(hepsi.map((x) => x.id)).size, hepsi.length);
  for (const x of hepsi) assert.equal(x.dailyPriceKurus, s.db.prepare("SELECT daily_price_kurus AS f FROM listings WHERE id = ? AND status = 'published'").get(x.id).f);
  assert.ok(!/indirim|discount/i.test(JSON.stringify(v)));
  const x = hepsi.find((y) => y.status.ok);
  s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (?, ?, ?, ?)").run(x.id, bugun, gunEkle(bugun, 1), "2026-12-25T00:00:00Z");
  const y = (await a.get("/api/sezon/yeni-yil")).json.groups.flatMap((g) => g.items).find((z) => z.id === x.id);
  assert.equal(y.status.ok, false);
  s.db.prepare("UPDATE listings SET status = 'paused' WHERE id = ?").run(x.id);
  assert.ok(!(await a.get("/api/sezon/yeni-yil")).json.groups.some((g) => g.items.some((z) => z.id === x.id)));
});

test("ilanı olmayan grup boş döner; yaklaşan kampanyada ilk günün takvimi okunur", async () => {
  const v = (await a.get("/api/sezon/yaz")).json;
  assert.equal(v.availabilityDay, gunEkle(bugun, 30));
  const b = (await a.get("/api/sezon/bahar")).json;
  assert.deepEqual(b.groups.find((g) => g.name === "Çim biçme").items, []);
  assert.equal(b.availabilityDay, null);
});

test("dönemi yalnız pazarlama değiştirir; yönetici okur; kapalı kampanya sitede yoktur", async () => {
  const pz = await kisi("marketing"), yo = await kisi("admin");
  assert.equal((await a.get("/api/admin/seasons")).status, 401);
  assert.equal((await yo.get("/api/admin/seasons")).json.canEdit, false);
  assert.equal((await yo.patch("/api/admin/seasons/yaz", { active: false })).status, 403);
  for (const g of [{ start: "2027-06-01", end: "2027-05-01" }, { start: "2027-13-01" }, { start: "2027-01-01", end: "2027-12-31" }, { title: "x" }, {}]) assert.equal((await pz.patch("/api/admin/seasons/yaz", g)).status, 400, JSON.stringify(g));
  assert.equal((await pz.patch("/api/admin/seasons/altinci", { active: false })).status, 400);
  const r = await pz.patch("/api/admin/seasons/yaz", { start: "2027-06-05", end: "2027-09-10", active: false });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.seasons.filter((x) => x.slug === "yaz").map((x) => [x.start, x.end, x.active, x.status]), [["2027-06-05", "2027-09-10", false, "off"]]);
  assert.equal((await a.get("/api/sezon")).json.campaigns.length, 4);
  assert.equal((await a.get("/api/sezon/yaz")).status, 404);
  assert.equal(s.db.prepare("SELECT count(*) n FROM audit_events WHERE action = 'season.updated'").get().n, 1);
});
