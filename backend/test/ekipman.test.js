/* Fotoğraf denetimi ve parça doğrulaması (lib/foto-denetim.js, lib/ekipman.js, routes/ekipman.js) */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { BULANIK_ESIK, fotoOlc } from "../lib/foto-denetim.js";
import { parcaTutar } from "../lib/ekipman.js";
import { startTestServer, yeniKullanici } from "./helpers.js";

let s, sahip, operasyon, ilanId, foto1, foto2;
/** Kare desenli, ayrıntılı bir fotoğraf; tohum değişince kare de değişir. */
function kare(tohum) {
  const w = 800, h = 600, b = Buffer.alloc(w * h * 3);
  let r = tohum;
  const blok = Array.from({ length: 48 }, () => (r = (r * 1103515245 + 12345) & 0x7fffffff) % 256);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.fill((blok[(y / 100 | 0) * 8 + (x / 100 | 0)] + ((x >> 2) ^ (y >> 2)) % 40) % 256, (y * w + x) * 3, (y * w + x) * 3 + 3);
  return sharp(b, { raw: { width: w, height: h, channels: 3 } });
}
async function yukle(a, id, veri) {
  const fd = new FormData();
  fd.append("dosya", new Blob([veri], { type: "image/jpeg" }), "f.jpg");
  const r = await fetch(`${s.base}/api/owner/listings/${id}/images`, { method: "POST", body: fd, headers: { cookie: `${s.config.cookie.name}=${a.cookie}`, "x-csrf-token": a.csrf } });
  return { status: r.status, json: await r.json() };
}
const parca = (l, ad) => l.equipment.items.find((x) => x.label === ad);
const oku = async () => (await sahip.get(`/api/owner/listings/${ilanId}`)).json.listing;
const karar = (g, a = operasyon) => a.post(`/api/admin/listings/${ilanId}/equipment`, g);
const LISTE = (...p) => `Şarjlı matkap, duvara ve ahşaba uygun, az kullanıldı.\n\nİçinde neler var: ${p.join("; ")}.`;

before(async () => {
  s = await startTestServer();
  sahip = await yeniKullanici(s, "ekip-sahip@example.test");
  operasyon = await yeniKullanici(s, "ekip-operasyon@example.test");
  const no = (e) => s.db.prepare("SELECT id FROM users WHERE email = ?").get(e).id;
  s.db.prepare("INSERT INTO user_roles (user_id, role, granted_at) VALUES (?, 'ops', '2026-12-25T00:00:00Z')").run(no("ekip-operasyon@example.test"));
  const kat = s.db.prepare("INSERT INTO categories (slug, name, parent_id, sort_order, is_active, created_at) VALUES ('tamirat-delme', 'Matkap', NULL, 99, 1, '2026-12-25T00:00:00Z')").run().lastInsertRowid;
  const r = await sahip.post("/api/owner/listings", { categoryId: Number(kat), title: "Şarjlı matkap seti", description: LISTE("Batarya (2 adet)", "Taşıma çantası"), condition: "good" });
  assert.equal(r.status, 201);
  ilanId = r.json.listing.id;
});
after(() => s.close());

test("parça adı eşleştirmesi farklı kabloları karıştırmaz", () => {
  for (const [b, z, e] of [["2 batarya", "Batarya", true], ["Şarj aleti", "Şarj cihazı", true], ["Güç kablosu", "Şarj kablosu", false], ["HDMI kablosu", "Güç kablosu", false], ["Taşıma çantası", "Şarj cihazı", false]]) assert.equal(parcaTutar(b, z), e, `${b} / ${z}`);
});

test("ölçüm bulanığı ayırır, düzenleme izini okur, dosyayı değiştirmez", async () => {
  const net = await kare(7).jpeg().toBuffer();
  const ayni = Buffer.from(net);
  assert.ok((await fotoOlc(net)).sharpness > BULANIK_ESIK);
  assert.ok((await fotoOlc(await kare(7).blur(12).jpeg().toBuffer())).sharpness < BULANIK_ESIK);
  assert.equal((await fotoOlc(net)).editor, null);
  assert.match((await fotoOlc(await kare(7).jpeg().withExif({ IFD0: { Software: "Adobe Photoshop 26.0" } }).toBuffer())).editor, /Photoshop/);
  assert.deepEqual(net, ayni);
});

test("başlangıçta hiçbir parça doğrulanmış değildir; listede olmayan zorunlu parça sorulur", async () => {
  const l = await oku();
  assert.equal(l.equipment.verifiedCount, 0);
  assert.equal(l.equipment.complete, false);
  assert.equal(parca(l, "Batarya (2 adet)").status, "unverified"); // ek fotoğraf isteğe bağlı: eksikliği uyarı değildir
  assert.equal(parca(l, "Taşıma çantası").status, "unverified");
  assert.equal(parca(l, "Şarj cihazı").awaitsAnswer, true);
  // Beyan edilmiş parça "yok" denerek geçiştirilemez; olmayan parça beyan edilmeden "var" sayılmaz
  assert.equal((await sahip.put(`/api/owner/listings/${ilanId}/equipment`, { body: { key: "batarya", included: false } })).status, 409);
  assert.equal((await sahip.put(`/api/owner/listings/${ilanId}/equipment`, { body: { key: "sarj-cihazi", included: true } })).status, 409);
  const r = await sahip.put(`/api/owner/listings/${ilanId}/equipment`, { body: { key: "sarj-cihazi", included: false } });
  assert.equal(parca(r.json.listing, "Şarj cihazı").statusLabel, "Pakette yok");
});

test("yüklemede aynı kare ve bulanık fotoğraf uyarı olur, ilanı engellemez", async () => {
  foto1 = (await yukle(sahip, ilanId, await kare(7).jpeg().toBuffer())).json.image.id;
  const iki = await yukle(sahip, ilanId, await kare(7).jpeg({ quality: 60 }).toBuffer());
  const uc = await yukle(sahip, ilanId, await kare(99).blur(12).jpeg().toBuffer());
  assert.equal(uc.status, 201);
  assert.deepEqual(uc.json.listing.photoWarnings.map((u) => [u.imageId, u.kind]), [[iki.json.image.id, "duplicate"], [uc.json.image.id, "blurry"]]);
  const r = await sahip.put(`/api/owner/listings/${ilanId}/equipment`, { body: { key: "batarya", imageId: uc.json.image.id } });
  assert.equal(parca(r.json.listing, "Batarya (2 adet)").status, "photo_needed"); // bulanık fotoğraf yetmez
  for (const id of [iki.json.image.id, uc.json.image.id]) await sahip.del(`/api/owner/listings/${ilanId}/images/${id}`);
  foto2 = (await yukle(sahip, ilanId, await kare(31).jpeg().toBuffer())).json.image.id;
  assert.deepEqual((await oku()).photoWarnings, []);
});

test("eşleşen fotoğraf yine doğrulanmamıştır; kararı yalnız ekip verir", async () => {
  const r = await sahip.put(`/api/owner/listings/${ilanId}/equipment`, { body: { key: "batarya", imageId: foto2 } });
  assert.equal(parca(r.json.listing, "Batarya (2 adet)").statusLabel, "Henüz doğrulanamadı");
  assert.equal((await karar({ key: "batarya", label: "Batarya (2 adet)", action: "verified", imageId: foto2 }, sahip)).status, 403);
  assert.equal((await s.agent().get(`/api/admin/listings/${ilanId}/equipment`)).status, 401);
  assert.equal((await karar({ key: "batarya", label: "Batarya (2 adet)", action: "verified" })).status, 400); // fotoğraf görmeden olmaz
  assert.equal((await karar({ key: "batarya", label: "Batarya (3 adet)", action: "verified", imageId: foto2 })).status, 409);
  assert.equal((await karar({ key: "batarya", label: "Batarya (2 adet)", action: "mismatch", note: "kısa" })).status, 400);
  const k = await karar({ key: "batarya", label: "Batarya (2 adet)", action: "verified", imageId: foto2 });
  assert.equal(k.status, 200);
  assert.equal(k.json.complete, false); // eşyanın kendisine daha bakılmadı
  const son = await karar({ key: "esyanin-kendisi", label: "Eşyanın kendisi", action: "verified", imageId: foto1 });
  assert.equal(son.json.complete, true);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM notifications WHERE type = 'listing.equipment_verified'").get().n, 1);
});

test("adet, fotoğraf ya da eşya değişince doğrulama düşer", async () => {
  const yaz = (g) => sahip.patch(`/api/owner/listings/${ilanId}`, g);
  let l = (await yaz({ description: LISTE("Batarya (3 adet)", "Taşıma çantası") })).json.listing;
  assert.equal(parca(l, "Batarya (3 adet)").status, "unverified");
  l = (await yaz({ description: LISTE("Batarya (2 adet)", "Taşıma çantası") })).json.listing;
  assert.equal(parca(l, "Batarya (2 adet)").status, "verified");
  await sahip.del(`/api/owner/listings/${ilanId}/images/${foto2}`);
  l = await oku();
  assert.equal(parca(l, "Batarya (2 adet)").status, "unverified");
  l = (await yaz({ title: "Darbeli matkap seti" })).json.listing;
  assert.equal(parca(l, "Eşyanın kendisi").status, "unverified");
  assert.equal(l.equipment.complete, false);
});

test("uyumsuzluk sahibine gerekçesiyle, kiracıya yalnız doğrulanmadı diye görünür", async () => {
  const k = await karar({ key: "batarya", label: "Batarya (2 adet)", action: "mismatch", imageId: foto1, note: "Fotoğrafta tek batarya görünüyor; ikincisini de göster." });
  assert.equal(k.json.items.find((x) => x.key === "batarya").statusLabel, "Beyan ile görsel arasında uyumsuzluk bulunuyor");
  assert.match(parca(await oku(), "Batarya (2 adet)").note, /tek batarya/);
  const { ekipmanServisi } = await import("../lib/ekipman.js");
  const d = ekipmanServisi(s.db).kiraciyaOzet(s.db.prepare("SELECT * FROM listings WHERE id = ?").get(ilanId));
  assert.deepEqual(d.items.find((x) => x.key === "batarya"), { key: "batarya", label: "Batarya (2 adet)", status: "unverified", statusLabel: "Henüz doğrulanamadı" });
  assert.deepEqual(d.notIncluded, ["Şarj cihazı"]);
});

test("başlık başka kategoriye benziyorsa yalnız öneri verilir", async () => {
  const kat = s.db.prepare("INSERT INTO categories (slug, name, parent_id, sort_order, is_active, created_at) VALUES ('foto-video', 'Fotoğraf ve video', NULL, 98, 1, '2026-12-25T00:00:00Z')").run().lastInsertRowid;
  const l = (await sahip.patch(`/api/owner/listings/${ilanId}`, { categoryId: Number(kat) })).json.listing;
  assert.equal(l.photoWarnings.find((u) => u.kind === "category")?.text.includes("Tamirat ve yenileme"), true);
});

test("kendi ilanı için yetkili de karar veremez", async () => {
  const id = (await operasyon.post("/api/owner/listings", { title: "Çalışanın matkabı", description: LISTE("Batarya") })).json.listing.id;
  const r = await operasyon.post(`/api/admin/listings/${id}/equipment`, { key: "batarya", label: "Batarya", action: "photo_needed", note: "Bataryayı yakından göster." });
  assert.equal(r.json.error.code, "OWN_RECORD");
});
