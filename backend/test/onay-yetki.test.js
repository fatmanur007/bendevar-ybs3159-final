/* G05 + G10 + G12 (2026-12-27): yönetici onaylı ilan, rol bazlı yönlendirme, CRM sayfa kapısı, bildirim sayacı. */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { DEMO_PAROLA, ilanKarari, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = {
  categoryId: 101, title: "Katlanır piknik masası", description: "Dört kişilik katlanır masa. Taşıma çantası var, ayakları kilitlenir.",
  condition: "good", dailyPriceKurus: 12000, depositKurus: 20000, minDays: 1, maxDays: 10, deliveryPickup: true, deliveryByOwner: false,
  areaSlug: "bandirma-haydar-cavus", rules: "Kuru bezle silip geri ver.", wizardStep: 6,
};

describe("yönetici onayı ve rol yönlendirmesi", () => {
  let s, ayse, mert, yonetici, operasyon, id;
  const db = () => s.db;
  const bildirimler = async (a) => (await a.get("/api/me/notifications")).json;
  async function yeniIlan(kim, ek = {}) {
    const adres = (await kim.get("/api/me/addresses")).json.addresses[0] ?? (await kim.post("/api/me/addresses", { label: "Ev", line1: "Deneme Sokak 1", neighborhood: "Haydar Çavuş", district: "Bandırma", city: "Balıkesir" })).json.address;
    const y = await kim.post("/api/owner/listings", { ...ILAN, pickupAddressId: adres.id, ...ek });
    assert.equal(y.status, 201, y.text);
    const no = y.json.listing.id;
    const fd = new FormData();
    fd.append("alt", "Katlanır masanın önden görünüşü");
    fd.append("dosya", new Blob([await sharp({ create: { width: 800, height: 600, channels: 3, background: "#4a7" } }).jpeg().toBuffer()], { type: "image/jpeg" }), "a.jpg");
    const f = await fetch(`${s.base}/api/owner/listings/${no}/images`, { method: "POST", body: fd, headers: { cookie: `${s.config.cookie.name}=${kim.cookie}`, "x-csrf-token": kim.csrf } });
    assert.equal(f.status, 201);
    return no;
  }

  before(async () => {
    s = await startTestServer();
    [ayse, mert, yonetici, operasyon] = [s.agent(), s.agent(), s.agent(), s.agent()];
    for (const [a, e] of [[ayse, "ayse"], [mert, "mert"], [yonetici, "yonetici"], [operasyon, "operasyon"]]) assert.equal((await a.login(`${e}@demo.bendevar.test`, DEMO_PAROLA)).status, 200);
  });
  after(() => s.close());

  it("yeni ilan onaysız yayına çıkmaz; hiçbir herkese açık yerde görünmez, talep alamaz", async () => {
    id = await yeniIlan(ayse);
    const g = await ayse.post(`/api/owner/listings/${id}/submit`, {});
    assert.deepEqual([g.json.listing.status, g.json.listing.statusLabel, g.json.moderation.reasons], ["pending_review", "Onay Bekliyor", []]);
    assert.equal((await ayse.get("/api/owner/listings")).json.listings.find((l) => l.id === id).statusLabel, "Onay Bekliyor", "sahibi kendi ilanını görür");
    for (const a of [mert, s.agent()]) {
      assert.equal((await a.get(`/api/listings/${id}`)).status, 404);
      assert.equal((await a.get(`/api/listings/${id}/owner`)).status, 404);
      assert.ok(!(await a.get("/api/listings?q=piknik")).json.items.some((x) => x.id === id));
      assert.ok(!(await a.get("/api/listings/1/owner")).text.includes("Katlanır piknik masası"), "sahibin profilinde yok");
    }
    const q = await mert.post("/api/rentals", { listingId: id, start: "2027-03-01", end: "2027-03-02", expectedTotalKurus: 12000 });
    assert.ok(q.status >= 400 && q.status < 500, q.text);
    assert.equal(db().prepare("SELECT count(*) n FROM rentals WHERE listing_id = ?").get(id).n, 0);
    assert.ok((await bildirimler(ayse)).notifications.some((n) => n.type === "listing.review_pending" && n.data.listingId === id));
  });

  it("CRM kuyruğu bütün bilgileri gösterir; kararı yalnız ekip verir, sahibi kendi ilanını onaylayamaz", async () => {
    const k = (await yonetici.get("/api/admin/listings?status=pending_review")).json;
    assert.ok(k.listings.some((l) => l.id === id && l.cover) && k.counts.pending_review >= 1);
    const v = (await yonetici.get(`/api/admin/listings/${id}`)).json;
    assert.deepEqual([v.listing.title, v.listing.dailyPriceKurus, v.listing.owner.email, v.listing.area, v.images.length], [ILAN.title, 12000, "ayse@demo.bendevar.test", "Haydar Çavuş, Bandırma", 1]);
    assert.ok(v.listing.description && v.listing.category && v.listing.createdAt && v.images[0].full);
    // Fotoğraf: inceleyen ekip ve sahibi görür, başkası göremez
    const foto = "/" + v.images[0].full.replace(/^\//, "");
    for (const [a, d] of [[yonetici, 200], [operasyon, 200], [ayse, 200], [mert, 404], [s.agent(), 404]]) assert.equal((await a.get(foto)).status, d);
    assert.deepEqual(v.actions, [], "yönetici yalnız görür");
    assert.deepEqual((await operasyon.get(`/api/admin/listings/${id}`)).json.actions.map((a) => a.action), ["approve", "reject", "request_changes", "suspend"]);
    for (const a of [ayse, mert, yonetici]) assert.equal((await a.post(`/api/admin/listings/${id}/decision`, { action: "approve" })).status, 403);
    assert.equal((await s.agent().post(`/api/admin/listings/${id}/decision`, { action: "approve" })).status, 401);
    // Yetkili kendi ilanına karar veremez
    const kendi = await yeniIlan(operasyon);
    await operasyon.post(`/api/owner/listings/${kendi}/submit`, {});
    const o = await operasyon.post(`/api/admin/listings/${kendi}/decision`, { action: "approve" });
    assert.deepEqual([o.status, o.json.error.code], [403, "OWN_RECORD"]);
    const baska = await yeniKullanici(s, "ikinci-operasyon@example.test");
    db().prepare("INSERT INTO user_roles (user_id, role, granted_at) SELECT id, 'ops', '2026-12-25T00:00:00Z' FROM users WHERE email = 'ikinci-operasyon@example.test'").run();
    assert.equal((await baska.post(`/api/admin/listings/${kendi}/decision`, { action: "approve" })).json.listing.status, "published", "başka yetkili onaylar");
  });

  it("düzeltme isteği: gerekçe zorunlu, sahibi görür, düzeltip yeniden gönderir; ret ayrı durumdur", async () => {
    assert.equal((await operasyon.post(`/api/admin/listings/${id}/decision`, { action: "request_changes" })).status, 400);
    const not = "Masanın ayaklarını gösteren bir fotoğraf ekler misin?";
    const r = await operasyon.post(`/api/admin/listings/${id}/decision`, { action: "request_changes", reason: not });
    assert.deepEqual([r.json.listing.statusLabel, r.json.listing.needsChanges], ["Düzeltme Bekliyor", true]);
    const son = r.json.history[0];
    assert.ok(son.staffName && son.createdAt && son.reason === not && son.toLabel === "Düzeltme istendi", "karar tarihi ve veren kayıtlı");
    const olay = db().prepare("SELECT actor_user_id, actor_kind FROM listing_status_events WHERE listing_id = ? ORDER BY id DESC").get(id);
    assert.equal(olay.actor_user_id, db().prepare("SELECT id FROM users WHERE email = 'operasyon@demo.bendevar.test'").get().id);
    const l = (await ayse.get(`/api/owner/listings/${id}`)).json.listing;
    assert.deepEqual([l.statusLabel, l.statusReason, l.canEdit, l.actions.includes("submit")], ["Düzeltme Bekliyor", not, true, true]);
    assert.ok((await bildirimler(ayse)).notifications.some((n) => n.type === "listing.changes_requested" && n.data.reason === not && n.data.title === ILAN.title));
    assert.equal((await mert.get(`/api/listings/${id}`)).status, 404);
    assert.ok((await yonetici.get("/api/admin/listings?status=changes_requested")).json.listings.some((x) => x.id === id));
    assert.ok(!(await yonetici.get("/api/admin/listings?status=rejected")).json.listings.some((x) => x.id === id));
    assert.equal((await ayse.post(`/api/owner/listings/${id}/submit`, {})).json.listing.status, "pending_review");
    const ret = await operasyon.post(`/api/admin/listings/${id}/decision`, { action: "reject", reason: "Bu ürün kiralamaya uygun değil." });
    assert.equal(ret.json.listing.statusLabel, "Reddedildi");
    assert.ok((await bildirimler(ayse)).notifications.some((n) => n.type === "listing.rejected" && n.data.reason === "Bu ürün kiralamaya uygun değil."));
  });

  it("onayla kendiliğinden yayınlanır; duraklatıp açmak ve düzenlemek yeniden onay istemez", async () => {
    await ayse.post(`/api/owner/listings/${id}/submit`, {});
    assert.equal((await ilanKarari(s, id)).json.listing.status, "published");
    assert.equal((await ilanKarari(s, id)).status, 200, "ikinci onay zararsız");
    assert.equal(db().prepare("SELECT count(*) n FROM listing_status_events WHERE listing_id = ? AND to_status = 'published'").get(id).n, 1);
    assert.equal((await s.agent().get(`/api/listings/${id}`)).status, 200);
    assert.ok((await mert.get("/api/listings?q=piknik")).json.items.some((x) => x.id === id));
    assert.ok((await bildirimler(ayse)).notifications.some((n) => n.type === "listing.approved" && n.data.listingId === id));
    await ayse.post(`/api/owner/listings/${id}/pause`, {});
    assert.equal((await ayse.post(`/api/owner/listings/${id}/resume`, {})).json.listing.status, "published");
    assert.equal((await ayse.patch(`/api/owner/listings/${id}`, { dailyPriceKurus: 13000 })).json.listing.status, "published");
  });

  it("giriş: yetkili CRM'ye, üye siteye yönlenir; karar role bakar, e-postaya değil", async () => {
    const gir = async (e) => (await s.agent().login(e, DEMO_PAROLA)).json.home;
    assert.deepEqual([await gir("yonetici@demo.bendevar.test"), await gir("operasyon@demo.bendevar.test"), await gir("mert@demo.bendevar.test")], ["/crm/yonetici", "/crm/operasyon", null]);
    assert.equal(await gir("pazarlama@demo.bendevar.test"), "/crm/pazarlama");
    const yid = db().prepare("SELECT id FROM users WHERE email = 'yonetici@demo.bendevar.test'").get().id;
    const roller = db().prepare("SELECT * FROM user_roles WHERE user_id = ?").all(yid);
    db().prepare("DELETE FROM user_roles WHERE user_id = ?").run(yid);
    assert.equal(await gir("yonetici@demo.bendevar.test"), null, "adres aynı, rol yok: site");
    assert.equal((await yonetici.get("/api/crm/session")).status, 403, "açık oturum da yetkisini hemen kaybeder");
    for (const r of roller) db().prepare(`INSERT INTO user_roles (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`).run(...Object.values(r));
  });

  it("CRM sayfası: girişsiz giriş ekranına, üye 403, yetkili açar; çıkıştan sonra kapanır", async () => {
    const al = (yol, a) => fetch(s.base + yol, { redirect: "manual", headers: a ? { cookie: `${s.config.cookie.name}=${a.cookie}` } : {} });
    for (const yol of ["/crm", "/crm/", "/crm/yonetim", "/crm/yonetici", "/crm/pazarlama", "/crm/operasyon", "/crm/pano.html", "/crm/index.html", "/yonetim.html", "/YONETIM.html", "/%63rm/", "/crm/?x=1"]) {
      const g = await al(yol);
      assert.equal(g.status, 302, yol);
      assert.match(g.headers.get("location"), /^\/giris\.html\?donus=/, yol);
      const u = await al(yol, mert);
      assert.equal(u.status, 403, yol);
      assert.match(await u.text(), /ekibine açık/);
    }
    const y = await al("/crm/", yonetici);
    assert.deepEqual([y.status, y.headers.get("cache-control")], [200, "no-store"]);
    const eski = yonetici.cookie;
    assert.equal((await yonetici.post("/api/auth/logout", {})).status, 204);
    assert.equal((await al("/crm/", { cookie: eski })).status, 302, "eski çerez geçersiz");
    assert.equal((await fetch(s.base + "/api/crm/session", { headers: { cookie: `${s.config.cookie.name}=${eski}` } })).status, 401);
  });

  it("bildirim tarafı: gelen talep eşya sahibine, onun yanıtı kiralayana düşer; sayaç ve okuma taraf başınadır", async () => {
    const [ilan] = db().prepare("SELECT l.id, l.owner_id FROM listings l JOIN users u ON u.id = l.owner_id WHERE u.email = 'ayse@demo.bendevar.test' AND l.status = 'published'").all();
    const al = async (a, rol) => (await a.get("/api/me/notifications?role=" + rol)).json;
    const once = { owner: await al(ayse, "owner"), renter: await al(ayse, "renter") };
    const gun = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const q = (await mert.get(`/api/listings/${ilan.id}/quote?start=${gun(40)}&end=${gun(42)}`)).json.quote;
    const t = await mert.post("/api/rentals", { listingId: ilan.id, start: gun(40), end: gun(42), requestKey: crypto.randomUUID(), expectedTotalKurus: q.totalKurus });
    assert.equal(t.status, 201, t.text);
    const no = t.json.rental.id, talep = (n) => n.type === "rental.requested" && n.data.rentalId === no;
    const sahip = await al(ayse, "owner"), kira = await al(ayse, "renter");
    assert.ok(sahip.notifications.some((n) => talep(n) && n.role === "owner" && !n.read));
    assert.ok(!kira.notifications.some(talep));
    assert.deepEqual(sahip.unreadByRole, { owner: once.owner.unreadByRole.owner + 1, renter: once.owner.unreadByRole.renter });
    assert.ok(sahip.notifications.every((n) => n.role === "owner") && kira.notifications.every((n) => n.role === "renter"));

    assert.equal((await ayse.post(`/api/rentals/${no}/approve`, { pickupTime: "10:00", returnTime: "18:00" })).status, 200);
    const onay = (n) => n.type === "rental.approved" && n.data.rentalId === no;
    assert.ok((await al(mert, "renter")).notifications.some(onay));
    assert.ok(!(await al(mert, "owner")).notifications.some(onay));

    // Kiralayan tarafını okumak eşya sahibi sayacını değiştirmez
    const kiraOkundu = (await ayse.post("/api/me/notifications/read", { role: "renter" })).json;
    assert.deepEqual(kiraOkundu.unreadByRole, { owner: sahip.unreadByRole.owner, renter: 0 });
    assert.equal((await ayse.post("/api/me/notifications/read", { role: "owner" })).json.unread, 0);
    assert.equal((await ayse.get("/api/me/notifications?role=admin")).status, 400);
  });

  it("bildirim sayacı: yalnız görüntülenenler okunur, kayıt kişiye özeldir ve kalıcıdır", async () => {
    const uid = db().prepare("SELECT id FROM users WHERE email = 'ayse@demo.bendevar.test'").get().id;
    const ekle = db().prepare("INSERT INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, 'listing.approved', '{}', ?, ?)");
    for (let i = 0; i < 55; i++) ekle.run(uid, "deneme:" + i, new Date().toISOString());
    const v = await bildirimler(ayse);
    assert.equal(v.notifications.length, 50);
    const gorulen = v.notifications.filter((n) => !n.read).map((n) => n.id);
    const baska = await mert.post("/api/me/notifications/read", { ids: gorulen });
    assert.equal(baska.status, 200);
    assert.equal((await bildirimler(ayse)).unread, v.unread, "başkası okundu yapamaz");
    const kalan = (await ayse.post("/api/me/notifications/read", { ids: gorulen })).json.unread;
    assert.equal(kalan, v.unread - gorulen.length);
    assert.ok(kalan >= 5, "listede görünmeyen eskiler okunmamış kalır");
    const oteki = s.agent();
    await oteki.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    assert.equal((await bildirimler(oteki)).unread, kalan, "öteki cihazda da aynı");
    ekle.run(uid, "deneme:yeni", new Date().toISOString());
    assert.equal((await bildirimler(ayse)).unread, kalan + 1);
  });
});
