/* P07: eşya sahibi merkezi — taslak, fotoğraf, yayın, moderasyon, sahiplik, takvim, hesap */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { openDatabase } from "../../database/database.js";
import { migrateDown, migrateUp } from "../../database/migrate.js";
import { metinKurallari } from "../lib/moderasyon.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, startTestServer, yeniKullanici, ilanKarari } from "./helpers.js";

/** Konum (GPS) ve cihaz bilgisi gömülü bir JPEG: yükleme zincirinin bunları silmesi gerekir. */
async function gpsliJpeg({ genislik = 800, yukseklik = 600, renk = "#3a7a55" } = {}) {
  return sharp({ create: { width: genislik, height: yukseklik, channels: 3, background: renk } })
    .jpeg()
    .withExif({
      IFD0: { Make: "GizliMarka", Model: "GizliModel" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 1/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "29/1 1/1 0/1" },
    })
    .toBuffer();
}

async function yukle(s, a, ilanId, veri, { alt, ad = "foto.jpg", tur = "image/jpeg", csrf = true } = {}) {
  const fd = new FormData();
  if (alt !== undefined) fd.append("alt", alt);
  fd.append("dosya", new Blob([veri], { type: tur }), ad);
  const h = { cookie: `${s.config.cookie.name}=${a.cookie}` };
  if (csrf) h["x-csrf-token"] = a.csrf;
  const r = await fetch(`${s.base}/api/owner/listings/${ilanId}/images`, { method: "POST", body: fd, headers: h });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json };
}

const TAM_ILAN = {
  categoryId: 101,
  title: "Zıpzıp darbeli matkap seti",
  brand: "Örnek Marka",
  model: "DM-18",
  description: "Az kullanılmış, şarjlı darbeli matkap. Çantasında iki batarya ve uç seti var. Duvara ve ahşaba uygun.",
  condition: "like_new",
  dailyPriceKurus: 15000,
  depositKurus: 50000,
  minDays: 1,
  maxDays: 14,
  deliveryPickup: false,
  deliveryByOwner: true,
  deliveryRadiusKm: 5,
  areaSlug: "kadikoy-moda",
  rules: "Kullandıktan sonra uçları çantasına geri koy.",
};

describe("eşya sahibi merkezi (P07)", () => {
  let s;
  let sahip;
  let kiraci;
  let ilanId;
  let gorselAnahtari;
  const anahtar = (src) => src.match(/\/api\/images\/([a-f0-9]{32})/)?.[1];

  before(async () => {
    s = await startTestServer();
    sahip = await yeniKullanici(s, "sahip@ornek.test", "Uzun-ve-guvenli-parola-1", "Selin Sahip");
    kiraci = await yeniKullanici(s, "kiraci@ornek.test", "Uzun-ve-guvenli-parola-1", "Kerem Kiracı");
  });
  after(async () => s.close());

  /* ---------------- Kabul akışı ---------------- */
  it("kayıtlı kullanıcı eksik bir taslak oluşturur; taslak kalıcıdır", async () => {
    const r = await sahip.post("/api/owner/listings", { title: "Matkap", wizardStep: 1 });
    assert.equal(r.status, 201);
    assert.equal(r.json.listing.status, "draft");
    assert.equal(r.json.listing.title, "Matkap");
    assert.ok(r.json.listing.missing.categoryId && r.json.listing.missing.images);
    ilanId = r.json.listing.id;
    const l = await sahip.get("/api/owner/listings");
    assert.equal(l.json.listings.length, 1);
    assert.equal(l.json.listings[0].statusLabel, "Taslak");
  });

  it("eksik taslak yayınlanamaz; alanlar ve adımlar döner, ilan taslak kalır", async () => {
    const r = await sahip.post(`/api/owner/listings/${ilanId}/submit`, {});
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "LISTING_INCOMPLETE");
    for (const a of ["categoryId", "condition", "description", "images", "dailyPriceKurus", "areaSlug"]) assert.ok(r.json.error.fields[a], a);
    const g = await sahip.get(`/api/owner/listings/${ilanId}`);
    assert.equal(g.json.listing.status, "draft");
    assert.equal(g.json.listing.fieldSteps.images, 2);
  });

  it("fotoğraf ekler: GPS ve cihaz bilgisi silinir, WebP'ye çevrilir", async () => {
    const ham = await gpsliJpeg();
    assert.ok((await sharp(ham).metadata()).exif, "test dosyasında EXIF olmalı");
    const r = await yukle(s, sahip, ilanId, ham, { alt: "Matkap ve çantası masanın üstünde" });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.image.alt, "Matkap ve çantası masanın üstünde");
    gorselAnahtari = anahtar(r.json.image.src);
    assert.ok(gorselAnahtari);
    // Sahibi görür; çıktı meta verisiz WebP
    const res = await fetch(`${s.base}/api/images/${gorselAnahtari}`, { headers: { cookie: `${s.config.cookie.name}=${sahip.cookie}` } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    const cikti = Buffer.from(await res.arrayBuffer());
    const m = await sharp(cikti).metadata();
    assert.equal(m.format, "webp");
    assert.equal(m.exif, undefined);
    assert.equal(m.xmp, undefined);
    assert.ok(!cikti.includes("GizliMarka") && !cikti.includes("GizliModel"));
    const kucuk = await fetch(`${s.base}/api/images/${gorselAnahtari}?boyut=kucuk`, { headers: { cookie: `${s.config.cookie.name}=${sahip.cookie}` } });
    assert.equal((await sharp(Buffer.from(await kucuk.arrayBuffer())).metadata()).width, 640);
  });

  it("taslağın fotoğrafı başkasına ve oturumsuz ziyaretçiye görünmez", async () => {
    assert.equal((await fetch(`${s.base}/api/images/${gorselAnahtari}`)).status, 404);
    const r = await fetch(`${s.base}/api/images/${gorselAnahtari}`, { headers: { cookie: `${s.config.cookie.name}=${kiraci.cookie}` } });
    assert.equal(r.status, 404);
  });

  it("düzenler ve yayımlar; diğer kullanıcı aramada ve ilan sayfasında görür", async () => {
    const d = await sahip.patch(`/api/owner/listings/${ilanId}`, { ...TAM_ILAN, wizardStep: 6 });
    assert.equal(d.status, 200, JSON.stringify(d.json));
    assert.deepEqual(d.json.listing.missing, {});
    assert.equal(d.json.listing.areaLabel, "17 Eylül, Bandırma");
    assert.equal(d.json.listing.estimate.examples[0].ownerEarningKurus, 13500); // 150 TL − %10
    const y = await sahip.post(`/api/owner/listings/${ilanId}/submit`, {});
    assert.equal(y.status, 200, JSON.stringify(y.json));
    assert.equal(y.json.moderation.outcome, "pending_review");
    assert.equal(y.json.listing.statusLabel, "Onay Bekliyor");
    assert.equal((await kiraci.get(`/api/listings/${ilanId}`)).status, 404, "onaylanmamış ilan başkasına kapalı");
    const k = await ilanKarari(s, ilanId);
    assert.equal(k.json.listing.status, "published", k.text);

    const ara = await kiraci.get("/api/listings?q=z%C4%B1pz%C4%B1p");
    assert.ok(ara.json.items.some((x) => x.id === ilanId), "aramada görünmeli");
    const kat = await kiraci.get("/api/listings?category=ev-tamirat&q=zipzip");
    const kart = kat.json.items.find((x) => x.id === ilanId);
    assert.ok(kart, "üst kategori süzgeci alt kategorideki ilanı bulmalı");
    assert.equal(kart.subcategory, "Elektrikli el aletleri");
    assert.match(kart.image.src, /^\/api\/images\/[a-f0-9]{32}\?boyut=kucuk$/);
    const detay = await kiraci.get(`/api/listings/${ilanId}`);
    assert.equal(detay.status, 200);
    assert.equal(detay.json.listing.brand, "Örnek Marka");
    assert.equal(detay.json.listing.rules, "Kullandıktan sonra uçları çantasına geri koy.");
    assert.equal(detay.json.listing.delivery.radiusKm, 5);
    // Yayındaki ilanın fotoğrafı herkese açık
    const foto = await fetch(`${s.base}/api/images/${gorselAnahtari}`);
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get("cache-control"), "public, max-age=600");
  });

  it("duraklatınca aramadan çıkar, sayfa 410, fotoğraf 404; devam edince geri gelir", async () => {
    const p = await sahip.post(`/api/owner/listings/${ilanId}/pause`, {});
    assert.equal(p.json.listing.status, "paused");
    const ara = await kiraci.get("/api/listings?q=zipzip");
    assert.ok(!ara.json.items.some((x) => x.id === ilanId));
    assert.equal((await kiraci.get(`/api/listings/${ilanId}`)).status, 410);
    assert.equal((await fetch(`${s.base}/api/images/${gorselAnahtari}`)).status, 404);
    const iki = await sahip.post(`/api/owner/listings/${ilanId}/pause`, {});
    assert.equal(iki.status, 409);
    assert.equal(iki.json.error.code, "INVALID_TRANSITION");
    const d = await sahip.post(`/api/owner/listings/${ilanId}/resume`, {});
    assert.equal(d.json.listing.status, "published");
    assert.ok((await kiraci.get("/api/listings?q=zipzip")).json.items.some((x) => x.id === ilanId));
  });

  /* ---------------- Sahiplik ---------------- */
  it("başka kullanıcının ilanına yetkisiz erişim engellenir (404, varlığı sızmaz)", async () => {
    const yollar = [
      ["get", `/api/owner/listings/${ilanId}`],
      ["patch", `/api/owner/listings/${ilanId}`, { title: "Ele geçirildi" }],
      ["post", `/api/owner/listings/${ilanId}/pause`, {}],
      ["post", `/api/owner/listings/${ilanId}/archive`, {}],
      ["del", `/api/owner/listings/${ilanId}`],
      ["post", `/api/owner/listings/${ilanId}/blocks`, { start: gunEkle(bugunTR(), 2), end: gunEkle(bugunTR(), 3) }],
      ["put", `/api/owner/listings/${ilanId}/images/order`, { body: { imageIds: [1] } }],
    ];
    for (const [y, yol, govde] of yollar) {
      const r = y === "put" ? await kiraci.put(yol, govde) : govde === undefined ? await kiraci[y](yol) : await kiraci[y](yol, govde);
      assert.equal(r.status, 404, `${y} ${yol}`);
      assert.equal(r.json.error.code, "NOT_FOUND");
    }
    const yok = await kiraci.get("/api/owner/listings/999999");
    assert.deepEqual(yok.json, (await kiraci.get(`/api/owner/listings/${ilanId}`)).json, "var olan ve olmayan ilan aynı yanıtı vermeli");
    const foto = await yukle(s, kiraci, ilanId, await gpsliJpeg());
    assert.equal(foto.status, 404);
    // İlan değişmedi
    assert.equal((await sahip.get(`/api/owner/listings/${ilanId}`)).json.listing.title, TAM_ILAN.title);
  });

  it("başkasının özel adresi teslim adresi yapılamaz", async () => {
    const demo = s.agent();
    await demo.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    const adresler = await demo.get("/api/me/addresses");
    const baskasininAdresi = adresler.json.addresses[0].id;
    const r = await sahip.patch(`/api/owner/listings/${ilanId}`, { deliveryPickup: true, pickupAddressId: baskasininAdresi });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.fields.pickupAddressId, "Bu adres bulunamadı.");
  });

  it("CSRF belirteci olmadan değişiklik ve yükleme reddedilir; oturumsuz 401", async () => {
    const r = await sahip.patch(`/api/owner/listings/${ilanId}`, { title: "CSRF denemesi" }, { withCsrf: false });
    assert.equal(r.status, 403);
    assert.equal((await yukle(s, sahip, ilanId, await gpsliJpeg(), { csrf: false })).status, 403);
    assert.equal((await s.agent().get("/api/owner/listings")).status, 401);
  });

  /* ---------------- Yükleme güvenliği ---------------- */
  it("SVG, çalıştırılabilir dosya, sahte uzantı, küçük ve bozuk görsel reddedilir", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>alert(1)</script></svg>');
    const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(2000, 1)]);
    const metin = Buffer.from("bu bir fotograf degil ".repeat(100));
    const bozuk = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);
    const kucuk = await sharp({ create: { width: 200, height: 150, channels: 3, background: "#888" } }).png().toBuffer();
    const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(100, 0)]);
    for (const [veri, ad, tur, kod] of [
      [svg, "foto.svg", "image/svg+xml", 415],
      [exe, "foto.jpg", "image/jpeg", 415],
      [metin, "foto.png", "image/png", 415],
      [bozuk, "foto.jpg", "image/jpeg", 415],
      [gif, "foto.gif", "image/gif", 415],
      [kucuk, "foto.png", "image/png", 422],
    ]) {
      const r = await yukle(s, sahip, ilanId, veri, { ad, tur });
      assert.equal(r.status, kod, `${ad}: ${JSON.stringify(r.json)}`);
    }
    assert.equal((await sahip.get(`/api/owner/listings/${ilanId}`)).json.listing.images.length, 1);
  });

  it("10 MB üstü dosya 413; JSON gövdeli yükleme 415", async () => {
    const buyuk = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(10 * 1024 * 1024 + 10, 1)]);
    const r = await yukle(s, sahip, ilanId, buyuk);
    assert.equal(r.status, 413);
    assert.equal(r.json.error.code, "FILE_TOO_LARGE");
    const j = await sahip.post(`/api/owner/listings/${ilanId}/images`, { dosya: "x" });
    assert.equal(j.status, 415);
  });

  it("en çok 8 fotoğraf; sıralama ve açıklama değişir; yayındaki ilanın son fotoğrafı silinemez", async () => {
    const yeni = await sahip.post("/api/owner/listings", { title: "Fotoğraf sınırı" });
    const id = yeni.json.listing.id;
    const kimlikler = [];
    for (let i = 0; i < 8; i++) {
      const r = await yukle(s, sahip, id, await gpsliJpeg({ renk: `#${(i + 2).toString(16)}0${i}0a0` }));
      assert.equal(r.status, 201, JSON.stringify(r.json));
      kimlikler.push(r.json.image.id);
    }
    assert.equal(kimlikler.length, 8);
    const fazla = await yukle(s, sahip, id, await gpsliJpeg());
    assert.equal(fazla.status, 409);
    assert.equal(fazla.json.error.code, "IMAGE_LIMIT");
    const ters = [...kimlikler].reverse();
    const sira = await sahip.put(`/api/owner/listings/${id}/images/order`, { body: { imageIds: ters } });
    assert.equal(sira.status, 200);
    assert.deepEqual(sira.json.images.map((g) => g.id), ters);
    const eksik = await sahip.put(`/api/owner/listings/${id}/images/order`, { body: { imageIds: ters.slice(1) } });
    assert.equal(eksik.status, 400);
    const alt = await sahip.patch(`/api/owner/listings/${id}/images/${ters[0]}`, { alt: "Kısa" });
    assert.equal(alt.status, 400);
    const alt2 = await sahip.patch(`/api/owner/listings/${id}/images/${ters[0]}`, { alt: "Matkabın yandan görünüşü" });
    assert.equal(alt2.json.image.alt, "Matkabın yandan görünüşü");
    // Yayındaki ilanın tek fotoğrafı silinemez
    const ana = await sahip.get(`/api/owner/listings/${ilanId}`);
    const son = await sahip.del(`/api/owner/listings/${ilanId}/images/${ana.json.listing.images[0].id}`);
    assert.equal(son.status, 409);
    // Taslak silinince fotoğraf dosyaları da gider
    const k = anahtar(sira.json.images[0].src);
    assert.equal((await sahip.del(`/api/owner/listings/${id}`)).status, 204);
    const r = await fetch(`${s.base}/api/images/${k}`, { headers: { cookie: `${s.config.cookie.name}=${sahip.cookie}` } });
    assert.equal(r.status, 404);
  });

  /* ---------------- Moderasyon ---------------- */
  it("kurala takılan ilan incelemeye gider: aramada yok, sayfa 404, gerekçe sahibe görünür", async () => {
    const t = await sahip.post("/api/owner/listings", {
      ...TAM_ILAN,
      title: "Replika marka kol saati",
      description: "Çok temiz durumda saat. Ayrıntı için 0532 123 45 67 numarasından WhatsApp ile yaz, kapora alırım.",
    });
    const id = t.json.listing.id;
    assert.equal((await yukle(s, sahip, id, await gpsliJpeg())).status, 201);
    const y = await sahip.post(`/api/owner/listings/${id}/submit`, {});
    assert.equal(y.json.moderation.outcome, "pending_review");
    assert.equal(y.json.listing.status, "pending_review");
    assert.equal(y.json.listing.statusLabel, "Onay Bekliyor");
    assert.match(y.json.listing.statusReason, /Sahte, çakma ya da replika/);
    assert.match(y.json.listing.statusReason, /telefon, e-posta/);
    assert.match(y.json.listing.statusReason, /Platform dışı/);
    assert.ok(!(await kiraci.get("/api/listings?q=replika")).json.items.some((x) => x.id === id));
    assert.equal((await kiraci.get(`/api/listings/${id}`)).status, 404);
    const olay = s.db.prepare("SELECT actor_kind, rule_codes, rules_version FROM listing_status_events WHERE listing_id = ? ORDER BY id DESC").get(id);
    assert.equal(olay.actor_kind, "system");
    assert.deepEqual(JSON.parse(olay.rule_codes).sort(), ["contact_info", "counterfeit", "off_platform"]);
    const b = await sahip.get("/api/me/notifications");
    assert.ok(b.json.notifications.some((n) => n.type === "listing.review_pending" && n.data.listingId === id));

    // Sahip geri çeker → taslak; yönetici reddi (P11 ekranı yok; veri tabanından) → yeniden gönderim her zaman incelemeye
    assert.equal((await sahip.post(`/api/owner/listings/${id}/withdraw`, {})).json.listing.status, "draft");
    s.db.prepare("UPDATE listings SET status = 'rejected', status_reason = 'Replika ürün kiralanamaz.' WHERE id = ?").run(id);
    s.db.prepare("INSERT INTO listing_status_events (listing_id, from_status, to_status, actor_kind, actor_user_id, reason, created_at) VALUES (?, 'pending_review', 'rejected', 'staff', 3, 'Replika ürün kiralanamaz.', ?)").run(id, new Date().toISOString());
    const red = await sahip.get(`/api/owner/listings/${id}`);
    assert.equal(red.json.listing.statusLabel, "Reddedildi");
    assert.equal(red.json.listing.statusReason, "Replika ürün kiralanamaz.");
    await sahip.patch(`/api/owner/listings/${id}`, { title: "Kol saati", description: "Çok temiz durumda klasik kol saati, kutusuyla birlikte verilir." });
    const tekrar = await sahip.post(`/api/owner/listings/${id}/submit`, {});
    assert.equal(tekrar.json.listing.status, "pending_review", "reddedilmiş ilan kurala takılmasa da insan incelemesine gider");
    // Geri çekip taslaktan yeniden göndermek de incelemeyi atlatmaz
    await sahip.post(`/api/owner/listings/${id}/withdraw`, {});
    assert.equal((await sahip.post(`/api/owner/listings/${id}/submit`, {})).json.listing.status, "pending_review");
  });

  it("yayındaki ilan kurala takılacak biçimde düzenlenirse incelemeye geçer", async () => {
    const r = await sahip.patch(`/api/owner/listings/${ilanId}`, { description: `${TAM_ILAN.description} Ayrıntılar www.ornek-site.com adresinde.` });
    assert.equal(r.json.moderation.outcome, "pending_review");
    assert.equal(r.json.listing.status, "pending_review");
    assert.equal((await kiraci.get(`/api/listings/${ilanId}`)).status, 404);
    // Sahip metni düzeltip geri çeker ve yeniden yayınlar
    await sahip.post(`/api/owner/listings/${ilanId}/withdraw`, {});
    await sahip.patch(`/api/owner/listings/${ilanId}`, { description: TAM_ILAN.description });
    assert.equal((await sahip.post(`/api/owner/listings/${ilanId}/submit`, {})).json.listing.status, "pending_review");
    assert.equal((await ilanKarari(s, ilanId)).json.listing.status, "published");
  });

  it("yayındaki ilan eksik bırakılamaz; arşivlenen düzenlenemez, taslağa döner", async () => {
    const r = await sahip.patch(`/api/owner/listings/${ilanId}`, { title: "" });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, "LISTING_INCOMPLETE");
    const eksik = await sahip.post("/api/owner/listings", { title: "Eksik taslak" });
    const ek = await sahip.post(`/api/owner/listings/${eksik.json.listing.id}/archive`, {});
    assert.equal(ek.status, 409);
    assert.equal(ek.json.error.code, "DRAFT_INCOMPLETE");
    const a = await sahip.post("/api/owner/listings", { ...TAM_ILAN, title: "Arşiv denemesi" });
    const id = a.json.listing.id;
    const ar = await sahip.post(`/api/owner/listings/${id}/archive`, {});
    assert.equal(ar.json.listing?.status, "archived", JSON.stringify(ar.json));
    assert.equal((await sahip.patch(`/api/owner/listings/${id}`, { title: "Değişmez" })).status, 409);
    assert.equal((await sahip.post(`/api/owner/listings/${id}/restore`, {})).json.listing.status, "draft");
    // Yayınlanmış ilan silinemez, arşivlenir
    assert.equal((await sahip.del(`/api/owner/listings/${ilanId}`)).status, 409);
  });

  it("veri tabanı: taslak dışındaki ilan eksik olamaz", () => {
    assert.throws(
      () => s.db.prepare("INSERT INTO listings (owner_id, status, published_at, created_at, updated_at) VALUES (1, 'published', 'x', 'x', 'x')").run(),
      /CHECK constraint failed/,
    );
    assert.throws(
      () => s.db.prepare("UPDATE listings SET status = 'rejected', status_reason = NULL WHERE id = ?").run(ilanId),
      /CHECK constraint failed/,
    );
  });

  /* ---------------- Takvim ---------------- */
  it("kapalı gün ekler/kaldırır; çakışma ve geçmiş gün reddedilir; herkese açık takvimde görünür", async () => {
    const bugun = bugunTR();
    const ekle = await sahip.post(`/api/owner/listings/${ilanId}/blocks`, { start: gunEkle(bugun, 5), end: gunEkle(bugun, 8), reason: "maintenance", note: "Bakım" });
    assert.equal(ekle.status, 201, JSON.stringify(ekle.json));
    assert.equal(ekle.json.listing.calendar.blocks.length, 1);
    const cakisan = await sahip.post(`/api/owner/listings/${ilanId}/blocks`, { start: gunEkle(bugun, 7), end: gunEkle(bugun, 9) });
    assert.equal(cakisan.status, 409);
    const gecmis = await sahip.post(`/api/owner/listings/${ilanId}/blocks`, { start: gunEkle(bugun, -2), end: gunEkle(bugun, 1) });
    assert.equal(gecmis.status, 400);
    const ters = await sahip.post(`/api/owner/listings/${ilanId}/blocks`, { start: gunEkle(bugun, 9), end: gunEkle(bugun, 9) });
    assert.equal(ters.status, 400);
    const acik = await kiraci.get(`/api/listings/${ilanId}`);
    assert.ok(acik.json.calendar.unavailable.some((a) => a.start === gunEkle(bugun, 5)));
    assert.ok(!JSON.stringify(acik.json).includes("Bakım"), "kapalı günün notu herkese görünmez");
    assert.equal((await sahip.del(`/api/owner/listings/${ilanId}/blocks/${ekle.json.block.id}`)).status, 204);
  });

  /* ---------------- Talepler, kazanç, kiralamalarım, bildirimler ---------------- */
  it("gelen talep sahibin panelinde, kiracının kiralamalarında görünür; kazanç tahminidir", async () => {
    const bugun = bugunTR();
    const t = await kiraci.post("/api/rentals", {
      listingId: ilanId, start: gunEkle(bugun, 20), end: gunEkle(bugun, 23), requestKey: "p07-talep-anahtari-0001", expectedTotalKurus: 45000,
    });
    assert.equal(t.status, 201, JSON.stringify(t.json));
    const talepler = await sahip.get("/api/owner/requests");
    const talep = talepler.json.requests.find((r) => r.id === t.json.rental.id);
    assert.equal(talep.renterName, "Kerem");
    assert.equal(talep.statusLabel, "Onay bekliyor");
    assert.equal(talep.ownerEarningKurus, 40500);
    assert.ok(!JSON.stringify(talepler.json).includes("kiraci@ornek.test"), "kiracının e-postası sahibe gitmez");
    assert.deepEqual(talep.actions, ["approve", "reject"], "sahip talebi panelden yanıtlayabilir");
    const k = await sahip.get("/api/owner/earnings");
    assert.equal(k.json.paymentsLive, false);
    assert.equal(k.json.groups.pending.ownerEarningKurus, 40500);
    assert.equal(k.json.groups.paid.ownerEarningKurus, 0);
    const ozet = await sahip.get("/api/owner/summary");
    assert.equal(ozet.json.pendingRequests, 1);
    const kendi = await kiraci.get("/api/me/rentals");
    assert.equal(kendi.json.rentals[0].listing.id, ilanId);
    assert.equal(kendi.json.rentals[0].canWithdraw, true);
    // Kiracı başkasının talep listesini göremez
    assert.equal((await kiraci.get("/api/owner/requests")).json.requests.length, 0);
    const b = await sahip.get("/api/me/notifications");
    const yeni = b.json.notifications.find((n) => n.type === "rental.requested");
    assert.equal(yeni.listingTitle, TAM_ILAN.title);
    assert.ok(b.json.unread >= 1);
    const okundu = await sahip.post("/api/me/notifications/read", {});
    assert.equal(okundu.json.unread, 0);
  });

  it("ayarlar veri tabanında kalıcı; pazarlama izni geçmişe yazılır", async () => {
    assert.equal((await sahip.get("/api/me/settings")).json.settings.defaultMode, "renter");
    const r = await sahip.patch("/api/me/settings", { defaultMode: "owner", notifyMessageEmail: false, marketingEmail: true });
    assert.equal(r.json.settings.defaultMode, "owner");
    assert.equal(r.json.settings.notifyMessageEmail, false);
    assert.equal(r.json.settings.marketingEmail, true);
    const tekrar = await sahip.get("/api/me/settings");
    assert.deepEqual(tekrar.json, r.json);
    const izinler = s.db.prepare("SELECT source, granted FROM consents c JOIN users u ON u.id = c.user_id WHERE u.email = 'sahip@ornek.test' AND c.purpose = 'marketing_email' ORDER BY c.id").all();
    assert.deepEqual(izinler.map((i) => [i.source, i.granted]), [["register", 0], ["settings", 1]]);
    assert.equal((await sahip.patch("/api/me/settings", { defaultMode: "admin" })).status, 400);
  });
});

describe("moderasyon kuralları", () => {
  const temiz = (metin) => metinKurallari({ title: metin, description: "", daily_price_kurus: 10000 }).kodlar;
  it("sıradan ilanlar kurala takılmaz", () => {
    for (const m of ["Şarjlı darbeli matkap", "İlaçlama makinesi", "4 kişilik kamp çadırı", "Fotoğraf makinesi ve 50 mm lens", "Bahçe hortumu 20 metre"]) {
      assert.deepEqual(temiz(m), [], m);
    }
  });
  it("yasaklı ya da şüpheli ifadeler ve iletişim bilgisi yakalanır (Türkçe harfler sadeleştirilir)", () => {
    assert.deepEqual(temiz("Av tüfeği"), ["weapon"]);
    assert.deepEqual(temiz("REPLİKA çanta"), ["counterfeit"]);
    assert.deepEqual(temiz("Ehliyet kiralık"), ["documents_stolen"]);
    assert.deepEqual(temiz("Bilgi: ornek@site.com"), ["contact_info"]);
    assert.deepEqual(temiz("Ara +90 532 123 45 67"), ["contact_info"]);
    assert.deepEqual(temiz("IBAN TR12 0006 1005 1978 6457 8413 26"), ["off_platform", "contact_info"]);
    assert.deepEqual(metinKurallari({ title: "Kamera", daily_price_kurus: 2_500_000 }).kodlar, ["price_unusual"]);
  });
});

describe("0006 göçü geri alma", () => {
  it("eksik taslakları atar, tam ilanları ve yeni durumları eski şemaya taşır", () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "test" });
    const T = "2026-12-01T09:00:00.000Z";
    db.prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (1, 'a@ornek.test', '$argon2id$v=19$m=19456,t=2,p=1$AAAA$AAAA', ?, ?)").run(T, T);
    db.prepare("INSERT INTO categories (id, slug, name, created_at) VALUES (1, 'ev-tamirat', 'Ev', ?)").run(T);
    const tam = `INSERT INTO listings (id, owner_id, category_id, title, condition, daily_price_kurus, public_city, public_district, status, status_reason, created_at, updated_at)
                 VALUES (?, 1, 1, 'Matkap', 'good', 1000, 'İstanbul', 'Kadıköy', ?, ?, ?, ?)`;
    db.prepare(tam).run(1, "pending_review", null, T, T);
    db.prepare(tam).run(2, "suspended", "Kural ihlali", T, T);
    db.prepare("INSERT INTO listings (id, owner_id, title, created_at, updated_at) VALUES (3, 1, 'Eksik', ?, ?)").run(T, T);
    db.prepare("INSERT INTO listing_images (listing_id, path, alt_text, created_at) VALUES (3, 'yukleme/x.webp', 'Eksik ilan', ?)").run(T);
    migrateDown(db, { environment: "test", steps: 28 }); // 0047, 0046, 0045, 0044, 0043, 0042, 0041, 0040, 0025, 0024, 0023, 0022, 0021, 0020, 0019, 0018, 0017, 0016, 0015, 0014, 0013, 0012, 0011, 0010, 0009, 0008, 0007 ve 0006
    assert.deepEqual(db.prepare("SELECT id, status FROM listings ORDER BY id").all().map((r) => [r.id, r.status]), [[1, "draft"], [2, "removed"]]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM listing_images").get().n, 0);
    migrateUp(db, { environment: "test" });
    assert.equal(db.prepare("SELECT count(*) AS n FROM listings").get().n, 2);
    db.close();
  });
});
