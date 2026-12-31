/* Galeri konseptleri ve kiralama planı (backend/lib/konsept.js, routes/vitrin.js) */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { kesfet36Ekle } from "../../database/demo-kesfet36.js";
import { readFileSync } from "node:fs";
import { KONSEPTLER } from "../lib/konsept.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { startTestServer } from "./helpers.js";

let s, a, alis, iade;
const al = async (yol) => (await a.get(yol)).json;
const ihtiyac = async (slug, key, ek = "") => (await al(`/api/konseptler/${slug}${ek}`)).needs.find((n) => n.key === key);
before(async () => { s = await startTestServer(); await kesfet36Ekle(s.db); a = s.agent(); alis = gunEkle(bugunTR(), 2); iade = gunEkle(alis, 3); });
after(() => s.close());

test("altı konsept; sayı ve ücret aralığı yayındaki ilanlardan gelir", async () => {
  const v = await al("/api/konseptler");
  assert.deepEqual(v.concepts.map((c) => c.name), ["Bahçe sineması", "Deniz kenarında kamp", "Ev tadilatı", "Doğum günü", "Bahçe düzenleme", "Fotoğraf çekimi"]);
  const film = v.concepts[0];
  const d = await al("/api/konseptler/film");
  const f = [...new Map(d.needs.flatMap((n) => n.items).map((x) => [x.id, x.dailyPriceKurus])).values()];
  assert.equal(film.count, f.length);
  assert.equal(film.minKurus, Math.min(...f));
  assert.equal(film.maxKurus, Math.max(...f));
  assert.equal((await a.get("/api/konseptler/yok")).status, 404);
});

test("konsept ve sahne fotoğrafı, adı ve ücreti aynı yayındaki ilandan gelir; ilan kapanınca kalkar, yenisi yazılır", async () => {
  const kapak = (id) => s.db.prepare("SELECT path FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id LIMIT 1").get(id).path;
  const v = (await al("/api/konseptler")).concepts;
  for (const k of v) assert.equal(k.image, kapak(k.imageListingId), k.slug);
  assert.equal(new Set(v.map((k) => k.imageListingId)).size, v.length);

  const { items } = await al("/api/galeri/esyalar");
  const html = readFileSync(new URL("../../website/galeri.html", import.meta.url), "utf8");
  const gecen = [...html.matchAll(/data-esya="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(gecen.length, 12);
  assert.ok(gecen.every((ad) => ad in items) && !/data-ilan=/.test(html));
  for (const x of Object.values(items).filter(Boolean)) {
    const i = (await al(`/api/listings/${x.id}`)).listing;
    assert.deepEqual([x.title, x.dailyPriceKurus, x.image.src], [i.title, i.dailyPriceKurus, kapak(x.id)]);
  }
  const ilk = items.matkap.id;
  s.db.prepare("UPDATE listings SET status = 'paused' WHERE id = ?").run(ilk);
  assert.notEqual((await al("/api/galeri/esyalar")).items.matkap?.id, ilk);
  s.db.prepare("UPDATE listings SET status = 'published' WHERE id = ?").run(ilk);
  // Hiç uyan ilan kalmazsa null döner; sayfa "Şu an uygun ilan yok" yazar
  const kapali = s.db.prepare("SELECT id FROM listings WHERE status = 'published' AND (title LIKE '%tripod%' OR title LIKE '%gimbal%' OR category_id IN (SELECT id FROM categories WHERE slug = 'foto-destek'))").all();
  for (const x of kapali) s.db.prepare("UPDATE listings SET status = 'paused' WHERE id = ?").run(x.id);
  assert.equal((await al("/api/galeri/esyalar")).items.tripod, null);
  for (const x of kapali) s.db.prepare("UPDATE listings SET status = 'published' WHERE id = ?").run(x.id);
});

test("ilanı olmayan ihtiyaç boş döner; tek ilanda aralık verilmez; kısa söz başka kelimeyle karışmaz", async () => {
  assert.deepEqual({ ...(await ihtiyac("bahce", "cim")), items: 0 }, { key: "cim", name: "Çim biçme", preselect: true, count: 0, minKurus: null, maxKurus: null, items: 0 });
  assert.equal((await ihtiyac("film", "projeksiyon")).maxKurus, null);
  assert.ok((await ihtiyac("kamp", "su")).items.every((x) => !/süpürge/i.test(x.title)));
});

test("seçilen günlerde dolu ilan nedeniyle işaretlenir ve sayıya girmez", async () => {
  const x = (await ihtiyac("film", "projeksiyon")).items[0];
  s.db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (?, ?, ?, ?)").run(x.id, gunEkle(alis, 1), gunEkle(alis, 2), "2026-12-25T00:00:00Z");
  const n = await ihtiyac("film", "projeksiyon", `?alis=${alis}&iade=${iade}`);
  assert.equal(n.count, 0);
  assert.deepEqual(n.items[0].status, { ok: false, reason: "Bu günlerde dolu" });
  // İade günü başkasının başlangıcı olabilir: [alış, iade)
  assert.equal((await ihtiyac("film", "projeksiyon", `?alis=${alis}&iade=${gunEkle(alis, 1)}`)).count, 1);
});

test("toplam ilan sayfasındaki fiyatla aynıdır; depozito toplama girmez; dolu ilan ayrılır", async () => {
  const cadir = (await ihtiyac("kamp", "cadir")).items[0], masa = (await ihtiyac("kamp", "oturma")).items[0], dolu = (await ihtiyac("film", "projeksiyon")).items[0];
  s.db.prepare("UPDATE listings SET deposit_kurus = 50000 WHERE id = ?").run(cadir.id);
  const v = await al(`/api/plan/hesap?ilanlar=${cadir.id},${masa.id},${dolu.id}&alis=${alis}&iade=${iade}`);
  const q = await Promise.all([cadir, masa].map(async (x) => (await al(`/api/listings/${x.id}/quote?start=${alis}&end=${iade}`)).quote));
  assert.equal(v.dates.days, 3);
  assert.equal(v.totals.payableKurus, q[0].totalKurus + q[1].totalKurus);
  assert.equal(v.totals.rentalKurus, (cadir.dailyPriceKurus + masa.dailyPriceKurus) * 3);
  assert.equal(v.totals.depositKurus, 50000);
  assert.deepEqual([v.totals.items, v.totals.excluded], [2, 1]);
  assert.ok(!/komisyon|_/.test(JSON.stringify(v)), "komisyon dışarı verilmez");
});

test("hatalı gün, tekrar eden ya da çok sayıda ilan reddedilir; plan hiçbir kayıt yazmaz", async () => {
  const say = () => s.db.prepare("SELECT (SELECT count(*) FROM rentals) r, (SELECT count(*) FROM availability_blocks) b").get();
  const once = say();
  for (const yol of [`ilanlar=1&alis=${iade}&iade=${alis}`, `ilanlar=1&alis=2020-01-01&iade=${iade}`, "ilanlar=1", `ilanlar=1,1&alis=${alis}&iade=${iade}`, `ilanlar=&alis=${alis}&iade=${iade}`,
    `ilanlar=${Array.from({ length: 21 }, (_, i) => i + 1)}&alis=${alis}&iade=${iade}`, `ilanlar=1;drop&alis=${alis}&iade=${iade}`]) assert.equal((await a.get("/api/plan/hesap?" + yol)).status, 400, yol);
  const yok = await al(`/api/plan/hesap?ilanlar=999999&alis=${alis}&iade=${iade}`);
  assert.deepEqual([yok.items[0].ok, yok.totals.payableKurus], [false, 0]);
  assert.deepEqual(say(), once);
});

test("konsept tanımında fiyat ya da ilan numarası yoktur", () => {
  assert.ok(!/\d{2,}(?!.*webp)/.test(JSON.stringify(KONSEPTLER.map((k) => ({ ...k, needs: k.needs.map((n) => [n.key, n.name, n.kural]) })))));
});
