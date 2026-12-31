/* P13 · Tek parça uçtan uca senaryo. Hazır demo hesabı yerine iki YENİ (sentetik) kullanıcı:
   kayıt → ilan → arama → favori → talep → onay → TEST ödeme → mesaj → teslim → iade → değerlendirme → destek → yönetim.
   Adımlar sıralıdır; biri düşerse sonrakiler de düşer. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici, ilanKarari } from "./helpers.js";

describe("uçtan uca kiralama (P13)", () => {
  let s, A, B, ilanId, kiralamaId, toplam;
  const bas = bugunTR();
  const bit = gunEkle(bas, 2);
  const anahtar = () => randomBytes(16).toString("base64url");

  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());

  it("1. A (kiracı) ve B (sahip) kayıt olur, e-postasını doğrular, giriş yapar", async () => {
    A = await yeniKullanici(s, "a.kiraci@ornek.test", undefined, "Arda Kiracı");
    B = await yeniKullanici(s, "b.sahip@ornek.test", undefined, "Beste Sahip");
    assert.equal((await A.get("/api/auth/session")).json.user.displayName, "Arda Kiracı");
  });

  it("2. B özel adresiyle ilan açar, fotoğraf yükler, yayınlar", async () => {
    const adres = await B.post("/api/me/addresses", { label: "Ev", line1: "Sentetik Sokak 7", neighborhood: "Moda", district: "Kadıköy", city: "İstanbul" });
    assert.equal(adres.status, 201, adres.text);
    ilanId = (await B.post("/api/owner/listings", { title: "Uçtan uca kamp sandalyesi", wizardStep: 1 })).json.listing.id;
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3a7a55" } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("alt", "Katlanır kamp sandalyesi");
    fd.append("dosya", new Blob([jpeg], { type: "image/jpeg" }), "s.jpg");
    const f = await fetch(`${s.base}/api/owner/listings/${ilanId}/images`, {
      method: "POST",
      body: fd,
      headers: { cookie: `${s.config.cookie.name}=${B.cookie}`, "x-csrf-token": B.csrf },
    });
    assert.equal(f.status, 201);
    const d = await B.patch(`/api/owner/listings/${ilanId}`, {
      categoryId: 101,
      description: "Uçtan uca test için sentetik ilan. Katlanır, hafif ve taşıma çantası var.",
      condition: "good",
      dailyPriceKurus: 10000,
      depositKurus: 30000,
      minDays: 1,
      maxDays: 10,
      deliveryPickup: true,
      deliveryByOwner: false,
      pickupAddressId: adres.json.address.id,
      areaSlug: "kadikoy-moda",
      wizardStep: 6,
    });
    assert.deepEqual(d.json.listing?.missing, {}, d.text);
    const y = await B.post(`/api/owner/listings/${ilanId}/submit`, {});
    assert.equal(y.json.listing?.status, "pending_review", y.text);
    assert.equal((await ilanKarari(s, ilanId)).json.listing?.status, "published");
  });

  it("3. A semt ve tarihle arar, ilanı açar, favoriye ekler; özel adres görünmez", async () => {
    const ara = await A.get(`/api/listings?q=sandalye&area=kadikoy-moda&start=${bas}&end=${bit}`);
    assert.equal(ara.status, 200, ara.text);
    assert.ok(ara.json.items.some((x) => x.id === ilanId), "aramada bulunmalı");
    const detay = await A.get(`/api/listings/${ilanId}`);
    assert.equal(detay.status, 200);
    assert.doesNotMatch(detay.text, /Sentetik Sokak/);
    assert.ok((await A.put(`/api/me/favorites/${ilanId}`)).status < 300);
    const fav = await A.get("/api/me/favorites");
    assert.ok(fav.text.includes(String(ilanId)), fav.text);
  });

  it("4. A talep gönderir, B onaylar", async () => {
    const q = (await A.get(`/api/listings/${ilanId}/quote?start=${bas}&end=${bit}`)).json.quote;
    toplam = q.totalKurus;
    assert.equal(toplam, 20000);
    const t = await A.post("/api/rentals", { listingId: ilanId, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: toplam });
    assert.equal(t.status, 201, t.text);
    kiralamaId = t.json.rental.id;
    assert.match((await B.get("/api/owner/requests")).text, /kamp sandalyesi/);
    const o = await B.post(`/api/rentals/${kiralamaId}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." });
    assert.equal(o.status, 200, o.text);
  });

  it("5. A önce başarısız, sonra başarılı TEST ödemesi yapar; günler başkasına kapanır", async () => {
    const red = await odemeYap(A, kiralamaId, { senaryo: "card_declined" });
    assert.notEqual(red.dogrulama.json.rental?.status, "confirmed");
    const ok = await odemeYap(A, kiralamaId);
    assert.equal(ok.dogrulama.json.rental.status, "confirmed", ok.dogrulama.text);
    const C = s.agent();
    await C.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const cift = await C.post("/api/rentals", { listingId: ilanId, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: toplam });
    assert.equal(cift.status, 409, cift.text);
    assert.equal((await C.get(`/api/rentals/${kiralamaId}`)).status, 404, "yabancı kiralamayı göremez");
    const ara = await C.get(`/api/listings?q=sandalye&start=${bas}&end=${bit}`);
    assert.ok(!ara.json.items.some((x) => x.id === ilanId), "dolu günde aramada çıkmaz");
  });

  it("6. mesajlaşma, iki taraflı teslim ve iade", async () => {
    const k = (await A.post(`/api/rentals/${kiralamaId}/conversation`, {})).json.conversation.id;
    assert.equal((await A.post(`/api/conversations/${k}/messages`, { body: "Saat onda oradayım.", clientKey: anahtar() })).status, 201);
    assert.match((await B.get(`/api/conversations/${k}`)).text, /Saat onda/);
    for (const [adim, son] of [["handover", "in_progress"], ["return", "completed"]]) {
      assert.equal((await B.post(`/api/rentals/${kiralamaId}/${adim}`, {})).status, 200);
      const r = await A.post(`/api/rentals/${kiralamaId}/${adim}`, {});
      assert.equal(r.json.rental?.status, son, r.text);
    }
  });

  it("7. iki taraf değerlendirir; A'nın yorumu ilanda görünür", async () => {
    assert.equal((await A.post(`/api/rentals/${kiralamaId}/review`, { rating: 5, body: "Sandalye temizdi, teslim çok kolay oldu." })).status, 201);
    assert.equal((await B.post(`/api/rentals/${kiralamaId}/review`, { rating: 5, body: "Zamanında iade etti, teşekkürler." })).status, 201);
    assert.equal((await A.get(`/api/listings/${ilanId}`)).json.reviews.count, 1);
  });

  it("8. 48 saat sonra depozito çözülür; komisyon %10, sahip payı %90", async () => {
    const sonra = Date.now() + 49 * 3600 * 1000;
    await s.app.odeme.isleriCalistir(sonra);
    await s.app.odeme.isleriCalistir(sonra);
    assert.equal(s.db.prepare("SELECT status FROM deposits WHERE rental_id = ?").get(kiralamaId).status, "released");
    const satir = s.db.prepare("SELECT kind, SUM(amount_kurus) AS n FROM ledger_entries WHERE rental_id = ? GROUP BY kind").all(kiralamaId);
    const d = Object.fromEntries(satir.map((x) => [x.kind, x.n]));
    assert.equal(d.commission, 2000);
    assert.equal(d.owner_share, 18000);
  });

  it("9. A destek talebi açar, operasyon yanıtlar; yönetici kaydı ve analitiği görür", async () => {
    const t = await A.post("/api/support/tickets", {
      category: "rental",
      subject: "Fatura sorusu",
      body: "Bu kiralama için belge alabilir miyim acaba?",
      rentalId: kiralamaId,
    });
    assert.equal(t.status, 201, t.text);
    const ops = s.agent();
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    const y = await ops.post(`/api/admin/support/tickets/${t.json.ticket.id}/messages`, { body: "Demo ortamında belge düzenlenmiyor." });
    assert.ok(y.status < 300, y.text);
    assert.match((await A.get(`/api/support/tickets/${t.json.ticket.id}`)).text, /belge düzenlenmiyor/);
    const yonetici = s.agent();
    await yonetici.login("yonetici@demo.bendevar.test", DEMO_PAROLA);
    assert.equal((await yonetici.get(`/api/admin/rentals/${kiralamaId}`)).status, 200);
    assert.equal((await yonetici.get("/api/admin/payments/reconciliation")).status, 200);
    const an = await yonetici.get("/api/admin/analytics");
    assert.equal(an.status, 200, an.text);
    assert.equal((await A.get("/api/admin/summary")).status, 403, "müşteri yönetimi göremez");
  });

  it("10. çıkıştan sonra hesap verisi kapalı", async () => {
    assert.ok((await A.post("/api/auth/logout", {})).status < 300);
    assert.equal((await A.get("/api/me/rentals")).status, 401);
  });
});
