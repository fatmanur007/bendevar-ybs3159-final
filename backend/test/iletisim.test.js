/* P10 · Mesajlar, engelleme, şikâyet, değerlendirme, destek ve bildirimler.
   Kabul: yetkili iki hesap mesajlaşır, yabancı hesap erişemez; bildirimler olaylarla uyumlu ve tekrarsız;
   tamamlanmamış işleme değerlendirme eklenemez; şikâyet ve destek personele ulaşır; kişisel veri ve XSS. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { demoAvatarlariEkle } from "../../database/demo-avatar.js";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { iletisimGizle, metinTemizle, yazilabilir } from "../lib/iletisim.js";
import { zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);
const ONAY = { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Kapıda buluşalım." };
const anahtar = () => randomBytes(16).toString("base64url");

describe("iletişim, güven ve destek (P10)", () => {
  let s;
  let sahip; // Ayşe (demo), ilan sahibi
  let mert; // kiracı
  let kerem; // ikinci kiracı
  let yabanci; // hiçbir kiralamada tarafı olmayan hesap
  let yonetici;
  let operasyon;
  let pazarlama;
  let png;
  const bugun = bugunTR();
  const T = (n) => gunEkle(bugun, n);

  before(async () => {
    assert.ok(ILAN, "uygun demo ilan bulunamadı");
    s = await startTestServer();
    const giris = async (e) => {
      const a = s.agent();
      assert.equal((await a.login(e, DEMO_PAROLA)).status, 200);
      return a;
    };
    sahip = await giris("ayse@demo.bendevar.test");
    mert = await giris("mert@demo.bendevar.test");
    yonetici = await giris("yonetici@demo.bendevar.test");
    operasyon = await giris("operasyon@demo.bendevar.test");
    pazarlama = await giris("pazarlama@demo.bendevar.test");
    kerem = await yeniKullanici(s, "kerem.iletisim@ornek.test", undefined, "Kerem Test");
    yabanci = await yeniKullanici(s, "yabanci.iletisim@ornek.test", undefined, "Yabancı Kişi");
    s.db.prepare("DELETE FROM availability_blocks WHERE listing_id = ?").run(ILAN.id);
    png = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#58a" } })
      .withMetadata({ exif: { IFD0: { Copyright: "gizli-konum" } } }).jpeg().toBuffer();
  });
  after(() => s.close());

  const db = () => s.db;
  const bildirimler = (kullaniciId, tur) =>
    db().prepare("SELECT * FROM notifications WHERE user_id = ? AND type = ? ORDER BY id").all(kullaniciId, tur);
  const id = (e) => db().prepare("SELECT id FROM users WHERE email = ?").get(e).id;

  const talepEt = async (a, bas, bit) => {
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${bas}&end=${bit}`)).json.quote;
    const r = await a.post("/api/rentals", { listingId: ILAN.id, start: bas, end: bit, requestKey: anahtar(), expectedTotalKurus: q.totalKurus });
    assert.equal(r.status, 201, r.text);
    return r.json.rental.id;
  };
  const tamamla = async (a, bas, bit) => {
    const kid = await talepEt(a, bas, bit);
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, ONAY)).status, 200);
    const o = await odemeYap(a, kid);
    assert.equal(o.dogrulama.json.rental.status, "confirmed", o.dogrulama.text);
    assert.equal((await sahip.post(`/api/rentals/${kid}/handover`, {})).status, 200);
    assert.equal((await a.post(`/api/rentals/${kid}/handover`, {})).json.rental.status, "in_progress");
    await sahip.post(`/api/rentals/${kid}/return`, {});
    assert.equal((await a.post(`/api/rentals/${kid}/return`, {})).json.rental.status, "completed");
    return kid;
  };
  const konusmaAc = async (a, kid) => {
    const r = await a.post(`/api/rentals/${kid}/conversation`, {});
    assert.equal(r.status, 200, r.text);
    return r.json.conversation.id;
  };
  const yaz = (a, kid, body, clientKey = anahtar()) => a.post(`/api/conversations/${kid}/messages`, { body, clientKey });
  const fotoGonder = async (a, kid, dosya = png, tur = "image/jpeg") => {
    const fd = new FormData();
    fd.append("dosya", new Blob([dosya], { type: tur }), "foto.jpg");
    const res = await fetch(`${s.base}/api/conversations/${kid}/images?anahtar=${anahtar()}`, {
      method: "POST",
      headers: { cookie: `bv_oturum=${a.cookie}`, "x-csrf-token": a.csrf },
      body: fd,
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const dosyaAl = (a, yol) => fetch(s.base + yol, { headers: a ? { cookie: `bv_oturum=${a.cookie}` } : {} });

  /* ---------------- Yardımcılar ---------------- */
  it("metin temizleme ve iletişim bilgisi gizleme: telefon, e-posta, IBAN; tarih ve tutar etkilenmez", () => {
    assert.equal(metinTemizle("  a‮b\u0000c \r\n\r\n\r\n\r\nd  "), "abc\n\nd");
    const g = iletisimGizle("Ara: 0532 123 45 67 ya da +90 (532) 123-4567, posta ad.soyad@ornek.com, IBAN TR33 0006 1005 1978 6457 8413 26");
    assert.equal(g.gizlendi, true);
    assert.doesNotMatch(g.metin, /532|ornek\.com|TR33/);
    assert.match(g.metin, /\[telefon gizlendi\].*\[e-posta gizlendi\].*\[IBAN gizlendi\]/s);
    const d = iletisimGizle("14.12.2026 saat 10:30'da, 1.250,00 TL; 3 gün.");
    assert.equal(d.gizlendi, false);
    assert.equal(d.metin, "14.12.2026 saat 10:30'da, 1.250,00 TL; 3 gün.");
    assert.equal(iletisimGizle("ad (at) ornek . com").gizlendi, true, "yazıyla @");
  });

  /* ---------------- Mesajlaşma ve erişim ---------------- */
  it("talep sonrası iki taraf mesajlaşır; yabancı hesap konuşmayı göremez, yazamaz, okuyamaz", async () => {
    const kid = await talepEt(mert, T(40), T(42));
    assert.equal((await yabanci.post(`/api/rentals/${kid}/conversation`, {})).status, 404, "yabancı konuşma açamaz");
    const k = await konusmaAc(mert, kid);
    assert.equal(await konusmaAc(sahip, kid), k, "kiralama başına tek konuşma");

    const m1 = await yaz(mert, k, "Merhaba, matkap hâlâ müsait mi?");
    assert.equal(m1.status, 201, m1.text);
    const m2 = await yaz(sahip, k, "Evet, müsait. Görüşelim.");
    assert.equal(m2.status, 201);

    for (const [yontem, yol, govde] of [
      ["get", `/api/conversations/${k}`],
      ["post", `/api/conversations/${k}/messages`, { body: "Merhaba", clientKey: anahtar() }],
      ["post", `/api/conversations/${k}/read`, {}],
      ["post", `/api/conversations/${k}/block`, {}],
    ]) {
      const r = await yabanci[yontem](yol, govde);
      assert.equal(r.status, 404, `${yontem} ${yol}`);
      assert.doesNotMatch(r.text, /matkap|Görüşelim/);
    }
    assert.equal((await yabanci.get("/api/conversations")).json.conversations.length, 0);
    assert.equal((await s.agent().get(`/api/conversations/${k}`)).status, 401, "oturumsuz");

    const g = (await mert.get(`/api/conversations/${k}`)).json;
    assert.deepEqual(g.messages.map((m) => [m.mine, m.body]), [[true, "Merhaba, matkap hâlâ müsait mi?"], [false, "Evet, müsait. Görüşelim."]]);
    assert.equal(g.conversation.other.name, "Ayşe");
    assert.equal(g.conversation.contactShared, false);
    // Liste ve okunmadı
    const liste = (await mert.get("/api/conversations")).json.conversations;
    assert.equal(liste[0].id, k);
    assert.equal(liste[0].unread, 1);
    assert.equal(liste[0].lastMessage.preview, "Evet, müsait. Görüşelim.");
    assert.equal((await mert.post(`/api/conversations/${k}/read`, {})).status, 200);
    assert.equal((await mert.get("/api/conversations")).json.conversations[0].unread, 0);
    // Yeni mesajlar: ?after= ile yalnız sonrakiler
    const son = g.messages.at(-1).id;
    await yaz(sahip, k, "Saat 10 uygun mu?");
    const yeni = (await mert.get(`/api/conversations/${k}?after=${son}`)).json.messages;
    assert.deepEqual(yeni.map((m) => m.body), ["Saat 10 uygun mu?"]);
  });

  it("kapanan kiralamada konuşma 14 gün yazılabilir, sonra yalnız okunur", async () => {
    const gun = 86400000;
    const simdi = Date.now();
    const iso = (ms) => new Date(ms).toISOString();
    assert.equal(yazilabilir({ status: "pending", updated_at: iso(simdi - 90 * gun) }, simdi), true, "açık durum her zaman");
    assert.equal(yazilabilir({ status: "completed", updated_at: iso(simdi - 13 * gun) }, simdi), true);
    assert.equal(yazilabilir({ status: "cancelled", updated_at: iso(simdi - 15 * gun) }, simdi), false);

    const kid = await talepEt(mert, T(44), T(45));
    const k = await konusmaAc(mert, kid);
    assert.equal((await mert.post(`/api/rentals/${kid}/withdraw`, {})).status, 200);
    assert.equal((await yaz(mert, k, "Vazgeçtim, kusura bakma.")).status, 201, "kapanıştan hemen sonra yazılabilir");
    db().prepare("UPDATE rentals SET updated_at = ? WHERE id = ?").run(iso(simdi - 15 * gun), kid);
    const r = await yaz(sahip, k, "Sorun değil.");
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, "CONVERSATION_CLOSED");
    const oku = (await sahip.get(`/api/conversations/${k}`)).json;
    assert.equal(oku.conversation.canWrite, false);
    assert.equal(oku.messages.length, 1, "geçmiş okunabilir kalır");
  });

  it("yeni mesaj bildirimi okunmamış dizi başına bir kez; okununca yeni dizi yeni bildirim", async () => {
    const kid = await talepEt(mert, T(44), T(45));
    const k = await konusmaAc(mert, kid);
    const once = bildirimler(1, "message.new").length;
    await yaz(mert, k, "Birinci mesaj");
    await yaz(mert, k, "İkinci mesaj");
    await yaz(mert, k, "Üçüncü mesaj");
    const yeni = bildirimler(1, "message.new").slice(once);
    assert.equal(yeni.length, 1, "üç mesaj → tek bildirim");
    assert.equal(JSON.parse(yeni[0].payload_json).conversationId, k);
    // Sahibin bildirim listesi konuşma kimliğini taşır
    const b = (await sahip.get("/api/me/notifications")).json.notifications.find((n) => n.type === "message.new");
    assert.equal(b.data.conversationId, k);
    // Okuyunca mesaj bildirimleri de okundu olur
    await sahip.post(`/api/conversations/${k}/read`, {});
    assert.ok(bildirimler(1, "message.new").filter((n) => JSON.parse(n.payload_json).conversationId === k).every((n) => n.read_at));
    await yaz(mert, k, "Dördüncü mesaj");
    assert.equal(bildirimler(1, "message.new").length, once + 2);
  });

  it("telefon, e-posta, IBAN, bağlantı ve başka uygulama her durumda engellenir; mesaj saklanmaz (2026-12-22)", async () => {
    const kid = await talepEt(kerem, T(2), T(3));
    const k = await konusmaAc(kerem, kid);
    const say = () => db().prepare("SELECT count(*) AS n FROM messages WHERE conversation_id = ?").get(k).n;
    const once = say();
    for (const metin of ["Numaram 0532 111 22 33", "e-postam kerem@ornek.test", "IBAN TR33 0006 1005 1978 6457 8413 26",
                         "WhatsApp'tan yazar mısın?", "Instagram'dan bak", "www.ornek.com", "numaranı verir misin"]) {
      const r = await yaz(kerem, k, metin);
      assert.equal(r.status, 422, metin);
      assert.equal(r.json.error.code, "CONTACT_INFO_BLOCKED", metin);
    }
    assert.equal(say(), once, "engellenen mesaj saklanmaz");
    assert.equal((await yaz(kerem, k, "Cumartesi 10:00 kapıda teslim uygun mu?")).status, 201, "olağan mesaj geçer");

    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, ONAY)).status, 200);
    await odemeYap(kerem, kid);
    const sonra = await yaz(sahip, k, "Kapıdayım, 0532 999 88 77");
    assert.equal(sonra.status, 422, "kesinleşmiş kiralamada da engellenir");
    assert.equal((await yaz(sahip, k, "Kapıdayım, zili çalıyorum.")).status, 201);
  });

  it("XSS: HTML düz metin olarak saklanır ve JSON döner; denetim ve yön işaretleri silinir", async () => {
    const kid = await talepEt(kerem, T(46), T(47));
    const k = await konusmaAc(kerem, kid);
    const saldiri = `<script>alert(1)</script><img src=x onerror="alert(2)">‮txt.exe`;
    const r = await yaz(kerem, k, saldiri);
    assert.equal(r.status, 201);
    assert.equal(r.json.message.body, `<script>alert(1)</script><img src=x onerror="alert(2)">txt.exe`);
    const g = await sahip.get(`/api/conversations/${k}`);
    assert.match(g.headers.get("content-type"), /^application\/json/);
    assert.equal(g.headers.get("x-content-type-options"), "nosniff");
    assert.match(g.headers.get("content-security-policy") ?? "", /script-src/);
  });

  it("doğrulama, tekrar güvenliği ve spam: boş/uzun mesaj, aynı anahtar, aynı metin", async () => {
    const kid = await talepEt(kerem, T(48), T(49));
    const k = await konusmaAc(kerem, kid);
    assert.equal((await yaz(kerem, k, "   \n  ")).status, 400);
    assert.equal((await yaz(kerem, k, "x".repeat(2001))).status, 400);
    assert.equal((await kerem.post(`/api/conversations/${k}/messages`, { body: "a", clientKey: "kisa" })).status, 400);
    const ak = anahtar();
    const a1 = await yaz(kerem, k, "Teslim saatini konuşalım mı?", ak);
    const a2 = await yaz(kerem, k, "Teslim saatini konuşalım mı?", ak);
    assert.equal(a1.status, 201);
    assert.equal(a2.status, 200);
    assert.equal(a2.json.replay, true);
    assert.equal(a2.json.message.id, a1.json.message.id);
    assert.equal((await yaz(sahip, k, "Başka metin", ak)).json.error.code, "IDEMPOTENCY_CONFLICT");
    const tekrar = await yaz(kerem, k, "Teslim saatini konuşalım mı?");
    assert.equal(tekrar.status, 409);
    assert.equal(tekrar.json.error.code, "DUPLICATE_MESSAGE");
  });

  it("fotoğraf eki: güvenli hattan geçer (konum/EXIF silinir), yalnız iki tarafa sunulur, herkese açık uçta yok", async () => {
    const kid = await talepEt(kerem, T(50), T(51));
    const k = await konusmaAc(kerem, kid);
    assert.equal((await fotoGonder(yabanci, k)).status, 404);
    assert.equal((await fotoGonder(kerem, k, Buffer.from("<svg onload=alert(1)>"), "image/svg+xml")).status, 415);
    const r = await fotoGonder(kerem, k);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    const img = r.json.message.image;
    assert.match(img.src, new RegExp(`^/api/conversations/${k}/images/[a-f0-9]{32}$`));
    const dosya = await dosyaAl(sahip, img.src);
    assert.equal(dosya.status, 200);
    assert.equal(dosya.headers.get("content-type"), "image/webp");
    assert.match(dosya.headers.get("cache-control"), /no-store/);
    const meta = await sharp(Buffer.from(await dosya.arrayBuffer())).metadata();
    assert.equal(meta.exif, undefined, "EXIF silindi");
    assert.equal((await dosyaAl(yabanci, img.src)).status, 404);
    assert.equal((await dosyaAl(null, img.src)).status, 401);
    const a = img.src.split("/").pop();
    assert.equal((await dosyaAl(yabanci, `/api/images/${a}`)).status, 404, "ilan görseli ucundan sunulmaz");
    assert.equal((await kerem.get("/api/conversations")).json.conversations.find((c) => c.id === k).lastMessage.image, true);
  });

  it("konuşmada ilan kapağı, fiyat ve profil fotoğrafı; fotoğraf yalnız iki tarafa açık, demo betiği yalnız fotoğrafsız demo üyeye yazar", async () => {
    const k = await konusmaAc(mert, await talepEt(mert, T(60), T(61)));
    await yaz(mert, k, "Merhaba, eşya hâlâ müsait mi?");
    const once = (await sahip.get(`/api/conversations/${k}`)).json.conversation;
    assert.equal(once.other.avatar, null);
    assert.equal(once.listing.dailyPriceKurus, db().prepare("SELECT daily_price_kurus AS f FROM listings WHERE id = ?").get(ILAN.id).f);
    assert.ok(once.listing.image);
    assert.equal((await dosyaAl(sahip, `/api/conversations/${k}/avatar`)).status, 404, "fotoğraf yokken");

    const dizin = s.config.uploadDir;
    assert.deepEqual(await demoAvatarlariEkle(db(), dizin), ["ayse", "burak", "ece", "kaan", "mert", "selin"].map((a) => `${a}@demo.bendevar.test`));
    assert.deepEqual(await demoAvatarlariEkle(db(), dizin), [], "ikinci çalıştırma bir şey değiştirmez");
    assert.equal(db().prepare("SELECT count(*) AS n FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.is_demo = 0 AND p.avatar_path IS NOT NULL").get().n, 0);

    const { other } = (await sahip.get(`/api/conversations/${k}`)).json.conversation;
    assert.match(other.avatar, new RegExp(`^/api/conversations/${k}/avatar\\?v=[a-f0-9]{8}$`));
    assert.equal((await sahip.get("/api/conversations")).json.conversations.find((c) => c.id === k).other.avatar, other.avatar);
    const foto = await dosyaAl(sahip, other.avatar);
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get("content-type"), "image/webp");
    assert.equal((await dosyaAl(yabanci, other.avatar)).status, 404);
    assert.equal((await dosyaAl(null, other.avatar)).status, 401);
    const ben = (await mert.get(`/api/conversations/${k}`)).json.conversation.me;
    assert.equal(ben.name, "Mert");
    assert.equal((await dosyaAl(mert, ben.avatar)).status, 200);
  });

  it("çevrimiçi ve okundu: açık oturumdan ve okuma kaydından gelir; çıkışta ve engelde görünmez", async () => {
    const k = await konusmaAc(mert, await talepEt(mert, T(63), T(64)));
    const m = (await yaz(mert, k, "Okundu denemesi")).json.message;
    const gor = async () => (await mert.get(`/api/conversations/${k}`)).json.conversation;
    assert.ok((await gor()).readThrough < m.id);
    await sahip.post(`/api/conversations/${k}/read`, {});
    let c = await gor();
    assert.equal(c.readThrough, m.id);
    assert.equal(c.other.online, true);
    const eski = db().prepare("SELECT id, last_seen_at AS t FROM sessions WHERE user_id = 1").all();
    db().prepare("UPDATE sessions SET last_seen_at = ? WHERE user_id = 1").run(new Date(Date.now() - 180000).toISOString());
    assert.equal((await gor()).other.online, false, "üç dakikadır işlem yok");
    eski.forEach((x) => db().prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(x.t, x.id));
    await mert.post(`/api/conversations/${k}/block`, {});
    assert.equal((await gor()).other.online, false, "engel varken söylenmez");
    await mert.del(`/api/conversations/${k}/block`);
  });

  it("teklif: bekleyen talebi günceller, kapanan kiralamada yeni talep açar; yalnız karşı taraf kabul eder; komisyon %10 kalır", async () => {
    const kid = await talepEt(mert, T(66), T(68));
    const k = await konusmaAc(mert, kid);
    const teklif = (a, govde) => a.post(`/api/conversations/${k}/offers`, { clientKey: anahtar(), ...govde });
    const karar = (a, t, yol) => a.post(`/api/conversations/${k}/offers/${t.id}/${yol}`, {});
    const gunluk = ILAN.gunluk ?? db().prepare("SELECT daily_price_kurus AS f FROM listings WHERE id = ?").get(ILAN.id).f;

    assert.equal((await teklif(yabanci, { start: T(66), end: T(69) })).status, 404);
    assert.equal((await teklif(sahip, { start: T(66), end: T(69), totalKurus: gunluk * 3 })).status, 400, "liste tutarına eşit özel teklif olmaz");
    assert.equal((await teklif(sahip, { start: T(66), end: T(69), totalKurus: 0 })).status, 400);
    assert.equal((await teklif(sahip, { start: T(69), end: T(66) })).status, 400);

    const ilk = await teklif(mert, { start: T(66), end: T(69) });
    assert.equal(ilk.status, 201, ilk.text);
    assert.equal(ilk.json.message.offer.totalKurus, gunluk * 3);
    const toplam = gunluk * 3 - 1000;
    const oz = (await teklif(sahip, { start: T(66), end: T(69), totalKurus: toplam })).json.message.offer;
    assert.equal(oz.discountKurus, 1000);
    const durumlar = (await mert.get(`/api/conversations/${k}`)).json.offers.map((o) => o.status);
    assert.deepEqual(durumlar, ["pending", "replaced"], "yeni teklif açık olanın yerine geçer");
    assert.equal((await karar(sahip, oz, "accept")).status, 403);
    assert.equal((await karar(mert, ilk.json.message.offer, "accept")).status, 403);
    assert.equal((await karar(sahip, ilk.json.message.offer, "accept")).status, 409);
    assert.equal((await karar(yabanci, oz, "accept")).status, 404);

    const kabul = await karar(mert, oz, "accept");
    assert.equal(kabul.status, 200, kabul.text);
    assert.equal(kabul.json.rentalId, kid, "bekleyen talep güncellenir");
    assert.equal((await karar(mert, oz, "accept")).json.replay, true);
    const r = db().prepare("SELECT * FROM rentals WHERE id = ?").get(kid);
    assert.deepEqual([r.status, r.end_date, r.total_kurus, r.discount_kurus, r.commission_rate_bp], ["pending", T(69), toplam, 1000, 1000]);
    assert.equal(r.commission_kurus, Math.floor((toplam * 1000 + 5000) / 10000));

    // Onay ve ödeme her zamanki gibi; kiracı anlaşılan tutarı öder
    assert.equal((await sahip.post(`/api/rentals/${kid}/approve`, ONAY)).status, 200);
    assert.equal((await odemeYap(mert, kid)).dogrulama.json.rental.status, "confirmed");
    assert.equal((await teklif(mert, { start: T(67), end: T(70) })).status, 409, "dolu günlere teklif olmaz");

    // Talep artık beklemiyor: kabul yeni talep açar
    const yeni = (await teklif(mert, { start: T(71), end: T(72) })).json.message.offer;
    const kabul2 = await karar(sahip, yeni, "accept");
    assert.equal(kabul2.status, 200, kabul2.text);
    assert.notEqual(kabul2.json.rentalId, kid);
    const r2 = db().prepare("SELECT * FROM rentals WHERE id = ?").get(kabul2.json.rentalId);
    assert.deepEqual([r2.status, r2.renter_id, r2.owner_id, r2.total_kurus], ["pending", 2, 1, gunluk]);

    // Ret, geri çekme, süre
    const a = (await teklif(mert, { start: T(74), end: T(75) })).json.message.offer;
    assert.equal((await karar(mert, a, "decline")).status, 403);
    assert.equal((await karar(sahip, a, "withdraw")).status, 403);
    assert.equal((await karar(sahip, a, "decline")).status, 200);
    const b = (await teklif(sahip, { start: T(74), end: T(75) })).json.message.offer;
    db().prepare("UPDATE conversation_offers SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), b.id);
    assert.equal((await karar(mert, b, "accept")).status, 409, "süresi dolmuş");
    assert.equal((await mert.get(`/api/conversations/${k}`)).json.offers[0].status, "expired");
  });

  it("teklif: iptal edilmiş kiralamada düğme gösterilmez, yeni teklif ve bekleyen teklifin kabulü reddedilir; mesaj yazılabilir", async () => {
    const kid = await talepEt(mert, T(76), T(77));
    const k = await konusmaAc(mert, kid);
    assert.equal((await mert.get(`/api/conversations/${k}`)).json.conversation.canOffer, true);
    const bekleyen = (await mert.post(`/api/conversations/${k}/offers`, { clientKey: anahtar(), start: T(78), end: T(79) })).json.message.offer;
    assert.equal((await mert.post(`/api/rentals/${kid}/withdraw`, {})).status, 200);
    const c = (await mert.get(`/api/conversations/${k}`)).json.conversation;
    assert.deepEqual([c.canOffer, c.canWrite], [false, true]);
    const yeni = await mert.post(`/api/conversations/${k}/offers`, { clientKey: anahtar(), start: T(80), end: T(81) });
    assert.deepEqual([yeni.status, yeni.json.error.code], [409, "OFFER_NOT_ALLOWED"]);
    const kabul = await sahip.post(`/api/conversations/${k}/offers/${bekleyen.id}/accept`, {});
    assert.deepEqual([kabul.status, kabul.json.error.code], [409, "OFFER_NOT_ALLOWED"]);
    assert.equal((await yaz(mert, k, "Başka bir gün olur mu?")).status, 201);
  });

  /* ---------------- Engelleme ---------------- */
  it("engelleme: iki yönde mesaj ve yeni talep durur; engel kaldırılınca açılır", async () => {
    const kid = await talepEt(kerem, T(52), T(53));
    const k = await konusmaAc(kerem, kid);
    const e = await sahip.post(`/api/conversations/${k}/block`, {});
    assert.equal(e.json.conversation.blocked, "by_me");
    assert.equal(e.json.conversation.canWrite, false);
    assert.equal((await yaz(kerem, k, "Neden cevap yok?")).json.error.code, "BLOCKED");
    assert.equal((await yaz(sahip, k, "Deneme")).json.error.code, "BLOCKED");
    assert.equal((await kerem.get(`/api/conversations/${k}`)).json.conversation.blocked, "by_other");
    const q = (await s.agent().get(`/api/listings/${ILAN.id}/quote?start=${T(60)}&end=${T(61)}`)).json.quote;
    const t = await kerem.post("/api/rentals", { listingId: ILAN.id, start: T(60), end: T(61), requestKey: anahtar(), expectedTotalKurus: q.totalKurus });
    assert.equal(t.status, 403);
    assert.equal(t.json.error.code, "BLOCKED");
    assert.doesNotMatch(t.json.error.message, /engelled/i, "engelin yönü söylenmez");
    const liste = (await sahip.get("/api/me/blocks")).json.blocks;
    assert.equal(liste[0].name, "Kerem");
    assert.equal((await kerem.del(`/api/me/blocks/${liste[0].id}`)).status, 404, "başkasının engelini kaldıramaz");
    assert.equal((await sahip.del(`/api/me/blocks/${liste[0].id}`)).status, 200);
    assert.equal((await yaz(kerem, k, "Şimdi yazabiliyorum.")).status, 201);
  });

  /* ---------------- Değerlendirme ---------------- */
  it("değerlendirme yalnız ödenmiş ve tamamlanmış kiralamada, taraf başına bir kez; yayımlanır, 48 saat düzenlenir", async () => {
    const acik = await talepEt(mert, T(54), T(55));
    const red = await mert.post(`/api/rentals/${acik}/review`, { rating: 5 });
    assert.equal(red.status, 409);
    assert.equal(red.json.error.code, "NOT_REVIEWABLE", "tamamlanmamış işleme yorum yok");

    const kid = await tamamla(mert, T(0), T(1));
    assert.equal((await yabanci.post(`/api/rentals/${kid}/review`, { rating: 1 })).status, 404);
    const d = (await mert.get(`/api/rentals/${kid}`)).json.rental.communication;
    assert.equal(d.review.canWrite, true);
    assert.ok(d.review.dueAt);
    assert.equal((await mert.post(`/api/rentals/${kid}/review`, { rating: 6 })).status, 400);
    assert.equal((await mert.post(`/api/rentals/${kid}/review`, { rating: 5, body: "kısa" })).status, 400);
    // G11: uygunsuz metin kaydedilmez, uyarı gösterilir; kaçamak yazım da yakalanır
    for (const body of ["Tam bir şerefsiz, uzak durun.", "s i k t i r git buradan", "Eşya bozuktu 0r0spu çocuğu"]) {
      const kotu = await mert.post(`/api/rentals/${kid}/review`, { rating: 1, body });
      assert.deepEqual([kotu.status, kotu.json.error.code], [422, "CONTENT_NOT_ALLOWED"], body);
      assert.equal(kotu.json.error.message, "Değerlendirmeniz topluluk kurallarına uygun olmayan ifadeler içeriyor. Lütfen metninizi düzenleyerek tekrar deneyin.");
    }
    assert.equal(db().prepare("SELECT count(*) n FROM reviews WHERE rental_id = ?").get(kid).n, 0);
    const y = await mert.post(`/api/rentals/${kid}/review`, { rating: 5, body: "Matkap tertemizdi, Ayşe çok yardımcı oldu. Tel: 0532 123 45 67" });
    assert.equal(y.status, 201, y.text);
    assert.equal(y.json.review.mine.canEdit, true);
    assert.match(y.json.review.mine.body, /\[telefon gizlendi\]/, "herkese açık yorumda iletişim bilgisi gizli");
    assert.equal((await mert.post(`/api/rentals/${kid}/review`, { rating: 4 })).json.error.code, "ALREADY_REVIEWED");
    assert.equal(bildirimler(1, "review.received").length, 1);

    // Hemen yayımlanır: ilan sayfasında görünür
    const ilan = (await s.agent().get(`/api/listings/${ILAN.id}`)).json;
    assert.equal(ilan.reviews.count, 1);
    assert.equal(ilan.reviews.items[0].rating, 5);
    assert.equal(ilan.reviews.items[0].author, "Mert");

    // Sahip kiracıyı değerlendirir; sahip kendi ilanına "kiracı yorumu" yazamaz (yön tetikleyicisi)
    assert.equal((await sahip.post(`/api/rentals/${kid}/review`, { rating: 4, body: "Zamanında iade etti, teşekkürler." })).status, 201);
    assert.equal((await s.agent().get(`/api/listings/${ILAN.id}`)).json.reviews.count, 1, "sahibin yorumu ilan puanına girmez");
    const kendi = db().prepare("INSERT INTO reviews (rental_id, author_id, subject_user_id, direction, rating, created_at, updated_at) VALUES (?, 1, 2, 'renter_to_owner', 5, ?, ?)");
    assert.throws(() => kendi.run(kid, "2026-12-14T00:00:00Z", "2026-12-14T00:00:00Z"));
    const m = (await mert.get(`/api/rentals/${kid}`)).json.rental.communication;
    assert.equal(m.review.theirs.rating, 4);
    assert.equal(m.counterpartReviews.count, 1);

    // G02: herkese açık profilde yazan, puan, metin, tarih ve gerçek ortalama
    const pr = (await s.agent().get(`/api/listings/${ILAN.id}/owner`)).json;
    const bu = pr.reviews.find((x) => x.author === "Mert" && x.rating === 5);
    assert.ok(bu.body && /^\d{4}-\d\d-\d\d$/.test(bu.createdAt) && bu.profile.url);
    const ort = db().prepare("SELECT round(avg(rating), 1) o, count(*) n FROM reviews WHERE subject_user_id = 1 AND deleted_at IS NULL AND hidden_at IS NULL").get();
    assert.deepEqual([pr.owner.rating.average, pr.owner.rating.count], [ort.o, ort.n]);
    assert.deepEqual(pr.contact, { state: "guest", url: null });

    // G13: konuşmadan karşı tarafın profili; yalnız taraflara, hesap bilgisi olmadan
    const kno = (await mert.post(`/api/rentals/${kid}/conversation`, {})).json.conversation.id;
    const kp = await mert.get(`/api/conversations/${kno}/profile`);
    assert.deepEqual([kp.status, kp.json.owner.firstName, kp.json.contact.url], [200, pr.owner.firstName, `mesajlar.html?konusma=${kno}`]);
    assert.doesNotMatch(kp.text, /@|"email"|"phone"|line1|"lastName"/);
    assert.equal((await sahip.get(`/api/conversations/${kno}/profile`)).json.owner.firstName, "Mert");
    assert.equal((await yabanci.get(`/api/conversations/${kno}/profile`)).status, 404);
    assert.equal((await s.agent().get(`/api/conversations/${kno}/profile`)).status, 401);
    assert.match((await mert.get(`/api/listings/${ILAN.id}/owner`)).json.contact.url, /^mesajlar\.html\?konusma=\d+$/);
    assert.equal((await sahip.get(`/api/listings/${ILAN.id}/owner`)).json.contact.state, "self");
    db().prepare("UPDATE users SET status = 'suspended' WHERE id = 1").run();
    assert.equal((await mert.get(`/api/conversations/${kno}/profile`)).status, 404, "kapalı hesap");
    db().prepare("UPDATE users SET status = 'active' WHERE id = 1").run();
    assert.equal((await mert.patch(`/api/rentals/${kid}/review`, { body: "salak herif, aptal herif" })).status, 422, "düzenlemede de geçer");

    // Düzenleme: 48 saat içinde
    const dz = await mert.patch(`/api/rentals/${kid}/review`, { rating: 4 });
    assert.equal(dz.status, 200);
    assert.equal(dz.json.review.mine.rating, 4);
    assert.ok(dz.json.review.mine.editedAt);
    db().prepare("UPDATE reviews SET created_at = ? WHERE rental_id = ? AND author_id = 2").run(new Date(Date.now() - 49 * 3600000).toISOString(), kid);
    assert.equal((await mert.patch(`/api/rentals/${kid}/review`, { rating: 3 })).json.error.code, "EDIT_WINDOW_CLOSED");

    // Hesabım › Yorumlar
    const benim = (await mert.get("/api/me/reviews")).json;
    assert.equal(benim.written.length, 1);
    assert.equal(benim.received[0].rating, 4);
    assert.equal(benim.summary.asRenter.count, 1);

    // Süre dolunca yazılamaz
    const k2 = await tamamla(kerem, T(2), T(3)).catch(() => null);
    if (k2) {
      db().prepare("UPDATE rentals SET return_actual_at = ? WHERE id = ?").run(new Date(Date.now() - 31 * 86400000).toISOString(), k2);
      assert.equal((await kerem.post(`/api/rentals/${k2}/review`, { rating: 3 })).json.error.code, "REVIEW_WINDOW_CLOSED");
    }
  });

  /* ---------------- Şikâyet ve moderasyon ---------------- */
  it("şikâyet personele ulaşır; içerik gizlenince iki tarafa da gizli görünür; bildiren sonucu öğrenir", async () => {
    const kid = await talepEt(kerem, T(56), T(57));
    const k = await konusmaAc(kerem, kid);
    const kotu = await yaz(kerem, k, "Ödemeyi platform dışında havale ile yap, daha ucuz olur.");
    const mid = kotu.json.message.id;
    assert.equal((await kerem.post("/api/reports", { targetType: "message", messageId: mid, reason: "scam" })).status, 404, "kendi mesajını bildiremez");
    assert.equal((await yabanci.post("/api/reports", { targetType: "message", messageId: mid, reason: "scam" })).status, 404, "taraf değilse yok");
    assert.equal((await sahip.post("/api/reports", { targetType: "message", messageId: mid, reason: "other" })).status, 400, "diğer: açıklama gerekli");
    const r = await sahip.post("/api/reports", { targetType: "message", messageId: mid, reason: "off_platform_payment", details: "Platform dışı ödeme istedi." });
    assert.equal(r.status, 201, r.text);
    const tekrar = await sahip.post("/api/reports", { targetType: "message", messageId: mid, reason: "off_platform_payment" });
    assert.equal(tekrar.json.replay, true);
    assert.equal(tekrar.json.report.id, r.json.report.id);
    assert.equal((await sahip.post("/api/reports", { targetType: "user", rentalId: kid, reason: "harassment" })).status, 201);

    assert.equal((await mert.get("/api/admin/reports")).status, 403);
    assert.equal((await pazarlama.get("/api/admin/reports")).status, 403);
    const kuyruk = (await operasyon.get("/api/admin/reports")).json;
    const sk = kuyruk.reports.find((x) => x.id === r.json.report.id);
    assert.equal(sk.message.body, "Ödemeyi platform dışında havale ile yap, daha ucuz olur.");
    assert.equal(sk.reasonLabel, "Platform dışı ödeme isteği");
    assert.equal(sk.reportedUser.name, "Kerem Test");
    assert.ok(!("email" in sk.reporter) && !JSON.stringify(kuyruk).includes("@"), "e-posta dönmez");

    assert.equal((await operasyon.patch(`/api/admin/reports/${sk.id}`, { status: "resolved", hideContent: true })).status, 400, "gizleme nedeni gerekli");
    const c = await operasyon.patch(`/api/admin/reports/${sk.id}`, { status: "resolved", hideContent: true, note: "Platform dışı ödeme yönlendirmesi." });
    assert.equal(c.status, 200, c.text);
    for (const a of [sahip, kerem]) {
      const m = (await a.get(`/api/conversations/${k}`)).json.messages.find((x) => x.id === mid);
      assert.equal(m.hidden, true);
      assert.equal(m.body, null);
    }
    assert.equal(bildirimler(1, "report.closed").length, 1);
    assert.equal((await operasyon.patch(`/api/admin/reports/${sk.id}`, { status: "dismissed" })).json.error.code, "ALREADY_CLOSED");
    assert.ok(db().prepare("SELECT 1 FROM audit_events WHERE action = 'report.updated' AND target_id = ?").get(sk.id));
  });

  it("sahte değerlendirme bildirimi: üçüncü kişi bildirir, personel gizler, ilan sayfasından düşer", async () => {
    const rv = db().prepare("SELECT id FROM reviews WHERE direction = 'renter_to_owner' AND deleted_at IS NULL AND hidden_at IS NULL").get();
    assert.ok(rv);
    assert.equal((await mert.post("/api/reports", { targetType: "review", reviewId: rv.id, reason: "fake_review" })).status, 404, "yazar kendi yorumunu bildiremez");
    const r = await yabanci.post("/api/reports", { targetType: "review", reviewId: rv.id, reason: "fake_review", details: "Bu ürün hiç kiralanmamış gibi." });
    assert.equal(r.status, 201);
    await operasyon.patch(`/api/admin/reports/${r.json.report.id}`, { status: "resolved", hideContent: true, note: "Kurallara aykırı içerik." });
    assert.equal((await s.agent().get(`/api/listings/${ILAN.id}`)).json.reviews.count, 0);
    assert.equal(bildirimler(2, "review.hidden").length, 1, "yazar bilgilendirilir");
    const benim = (await mert.get("/api/me/reviews")).json.written[0];
    assert.equal(benim.hidden.reason, "Kurallara aykırı içerik.");
  });

  /* ---------------- Destek merkezi ---------------- */
  it("destek: talep, öncelik sunucuda, yalnız sahibi ve personel görür, yanıt geçmişi, durumlar ve bildirimler", async () => {
    const kid = await talepEt(mert, T(58), T(59));
    const baskasi = await sahip.post("/api/support/tickets", { category: "rental", subject: "Kiralama sorunu", body: "Bu kiralamayla ilgili bir sorunum var, yardım eder misiniz?", rentalId: 999999 });
    assert.equal(baskasi.status, 400);
    assert.equal((await yabanci.post("/api/support/tickets", { category: "payment", subject: "Ödeme", body: "Başkasının kiralamasına bağlanmaya çalışıyorum burada.", rentalId: kid })).status, 400);
    assert.equal((await mert.post("/api/support/tickets", { category: "payment", subject: "Ö", body: "kısa" })).status, 400);
    // Öncelik kullanıcıdan alınmaz: gönderilen alan atılır, sunucu belirler
    const sahte = await mert.post("/api/support/tickets", { category: "other", subject: "Genel soru", body: "Bu bir genel sorudur, önceliği ben seçmeye çalışıyorum.", priority: "urgent" });
    assert.equal(sahte.status, 201);
    assert.equal(db().prepare("SELECT priority FROM support_tickets WHERE id = ?").get(sahte.json.ticket.id).priority, "normal");

    const t = await mert.post("/api/support/tickets", { category: "payment", subject: "Ödeme iki kez mi çekildi?", body: "Kartımda iki işlem görüyorum, kontrol edebilir misiniz? <b>acil</b>", rentalId: kid });
    assert.equal(t.status, 201, t.text);
    const tid = t.json.ticket.id;
    assert.equal(t.json.ticket.status, "open");
    assert.ok(!("priority" in t.json.ticket), "öncelik kullanıcıya dönmez");
    assert.equal(db().prepare("SELECT priority FROM support_tickets WHERE id = ?").get(tid).priority, "high");
    const guv = await kerem.post("/api/support/tickets", { category: "safety", subject: "Teslimde tehdit edildim", body: "Teslim sırasında karşı taraf beni tehdit etti, ne yapmalıyım?" });
    assert.equal(db().prepare("SELECT priority FROM support_tickets WHERE id = ?").get(guv.json.ticket.id).priority, "urgent");

    for (const a of [yabanci, sahip]) assert.equal((await a.get(`/api/support/tickets/${tid}`)).status, 404);
    assert.equal((await pazarlama.get("/api/admin/support/tickets")).status, 403);
    const kuyruk = (await operasyon.get("/api/admin/support/tickets")).json;
    assert.equal(kuyruk.tickets[0].priority, "urgent", "acil önce");
    assert.ok(kuyruk.tickets.some((x) => x.id === tid && x.user.name === "Mert (demo)" && x.rental.id === kid));

    const y = await operasyon.post(`/api/admin/support/tickets/${tid}/messages`, { body: "Kontrol ettik: tek tahsilat var, diğeri bekleyen ön provizyon." });
    assert.equal(y.status, 201, y.text);
    assert.equal(y.json.ticket.status, "waiting_user");
    assert.ok(db().prepare("SELECT first_response_at FROM support_tickets WHERE id = ?").get(tid).first_response_at);
    assert.equal(bildirimler(2, "support.replied").length, 1);
    const gor = (await mert.get(`/api/support/tickets/${tid}`)).json;
    assert.deepEqual(gor.messages.map((m) => m.author), ["Sen", "BendeVar destek"], "personel adı gösterilmez");
    assert.equal(gor.messages[0].body, "Kartımda iki işlem görüyorum, kontrol edebilir misiniz? <b>acil</b>");

    assert.equal((await mert.post(`/api/support/tickets/${tid}/messages`, { body: "Teşekkürler, anladım." })).json.ticket.status, "open");
    const coz = await operasyon.patch(`/api/admin/support/tickets/${tid}`, { status: "resolved", assign: "me" });
    assert.equal(coz.json.ticket.status, "resolved");
    assert.equal(coz.json.ticket.assignedTo.name, "Operasyon (demo)");
    assert.equal(bildirimler(2, "support.resolved").length, 1);
    const ac = await mert.post(`/api/support/tickets/${tid}/reopen`, {});
    assert.equal(ac.json.ticket.status, "open");
    assert.equal((await mert.post(`/api/support/tickets/${tid}/close`, {})).json.ticket.status, "closed");
    assert.equal((await mert.post(`/api/support/tickets/${tid}/messages`, { body: "Bir şey daha" })).json.error.code, "TICKET_CLOSED");
    assert.equal((await operasyon.post(`/api/admin/support/tickets/${tid}/messages`, { body: "Ek bilgi" })).json.error.code, "TICKET_CLOSED");
    assert.equal((await operasyon.patch(`/api/admin/support/tickets/${tid}`, { status: "open" })).json.error.code, "INVALID_TRANSITION");

    // Çözülmüş talep 7 gün sonra kendiliğinden kapanır
    const t2 = (await kerem.post("/api/support/tickets", { category: "account", subject: "Profil adı", body: "Profil adımı nasıl değiştirebilirim acaba?" })).json.ticket.id;
    await operasyon.post(`/api/admin/support/tickets/${t2}/messages`, { body: "Hesabım › Profil bölümünden.", status: "resolved" });
    s.app.iletisimIsleri(Date.now() + 8 * 86400000);
    assert.equal(db().prepare("SELECT status FROM support_tickets WHERE id = ?").get(t2).status, "closed");
  });

  it("destek eki: talep sahibi yükler, yalnız sahibi ve personel görür; açık talep sınırı", async () => {
    const tid = (await kerem.post("/api/support/tickets", { category: "damage", subject: "Hasar fotoğrafı", body: "Teslim aldığım üründeki çiziğin fotoğrafını ekliyorum." })).json.ticket.id;
    const yukle = async (a) => {
      const fd = new FormData();
      fd.append("dosya", new Blob([png], { type: "image/jpeg" }), "kanit.jpg");
      const res = await fetch(`${s.base}/api/support/tickets/${tid}/attachments`, { method: "POST", headers: { cookie: `bv_oturum=${a.cookie}`, "x-csrf-token": a.csrf }, body: fd });
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    assert.equal((await yukle(mert)).status, 404);
    const r = await yukle(kerem);
    assert.equal(r.status, 201);
    const src = r.json.messages.at(-1).image.src;
    assert.equal((await dosyaAl(kerem, src)).status, 200);
    assert.equal((await dosyaAl(operasyon, src)).status, 200);
    assert.equal((await dosyaAl(mert, src)).status, 404);
    assert.equal((await dosyaAl(pazarlama, src)).status, 404);

    // En çok 5 açık talep (saatlik istek sınırına takılmamak için eksikler doğrudan eklenir)
    const kimlik = id("kerem.iletisim@ornek.test");
    const acik = db().prepare("SELECT count(*) AS n FROM support_tickets WHERE user_id = ? AND status NOT IN ('resolved', 'closed')").get(kimlik).n;
    const z = new Date().toISOString();
    for (let i = acik; i < 5; i++) {
      db().prepare(`INSERT INTO support_tickets (user_id, category, subject, first_response_due_at, created_at, updated_at)
                    VALUES (?, 'other', ?, ?, ?, ?)`).run(kimlik, `Soru ${i}`, z, z, z);
    }
    assert.equal((await kerem.post("/api/support/tickets", { category: "other", subject: "Fazla", body: "Bu talep sınırı aşmalı ve reddedilmeli." })).json.error.code, "TOO_MANY_OPEN");
  });

  /* ---------------- Bildirimler: hatırlatma ve e-posta kopyası ---------------- */
  it("yaklaşan teslim hatırlatması bir kez; e-posta kopyası yalnız izinle ve mesaj metni olmadan", async () => {
    const kid = await talepEt(kerem, T(1), T(2));
    await sahip.post(`/api/rentals/${kid}/approve`, ONAY);
    await odemeYap(kerem, kid);
    zamanAsimlariniIsle(db());
    zamanAsimlariniIsle(db());
    const kimlik = id("kerem.iletisim@ornek.test");
    const h = bildirimler(kimlik, "rental.handover_soon").filter((n) => JSON.parse(n.payload_json).rentalId === kid);
    assert.equal(h.length, 1, "tekrar çalışınca mükerrer yok");
    assert.equal(bildirimler(1, "rental.handover_soon").filter((n) => JSON.parse(n.payload_json).rentalId === kid).length, 1);

    // E-posta kopyası: geliştirme posta kutusu; mesaj içeriği yok
    const k = await konusmaAc(kerem, kid);
    s.app.iletisimIsleri(); // önceki testlerin bekleyen e-postaları
    const sayi = () => db().prepare("SELECT count(*) AS n FROM dev_mail_outbox WHERE to_email = 'ayse@demo.bendevar.test' AND subject LIKE '%Yeni mesaj%'").get().n;
    const once = sayi();
    await yaz(kerem, k, "Gizli içerik: kapı kodu 4512");
    s.app.iletisimIsleri();
    const posta = db().prepare("SELECT * FROM dev_mail_outbox WHERE to_email = 'ayse@demo.bendevar.test' AND subject LIKE '%Yeni mesaj%' ORDER BY id DESC").all();
    assert.equal(posta.length, once + 1);
    assert.doesNotMatch(posta[0].body, /4512|kapı kodu/);
    assert.match(posta[0].body, new RegExp(`mesajlar\\.html\\?konusma=${k}`));
    s.app.iletisimIsleri();
    assert.equal(sayi(), once + 1, "tekrar gönderilmez");

    // Ayar kapalıysa e-posta yok (uygulama içi bildirim yine oluşur)
    assert.equal((await sahip.patch("/api/me/settings", { notifyMessageEmail: false })).status, 200);
    await sahip.post(`/api/conversations/${k}/read`, {});
    await yaz(kerem, k, "Bir mesaj daha");
    s.app.iletisimIsleri();
    assert.equal(sayi(), once + 1);
    assert.equal(db().prepare("SELECT email_state FROM notifications WHERE user_id = 1 AND type = 'message.new' ORDER BY id DESC").get().email_state, "skipped");
  });
});
