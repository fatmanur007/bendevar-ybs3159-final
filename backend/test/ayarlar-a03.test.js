/* A03 · Ayarlar: ilanda kullanılan adres, kapatma denetiminde hasar kaydı, yerel QR kod, iki adımda anahtar ve cihaz kaybı.
   Geçici veri tabanı, sahte ödeme; dış istek yok. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { hotp, ikiAdimServisi, zamanDilimi } from "../lib/iki-adim.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import "../../website/js/qr.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici, ilanKarari } from "./helpers.js";

const P = "Uzun-ve-guvenli-parola-1";
const ADRES = { label: "Atölye", line1: "Gizli Deneme Sokağı No 7", line2: null, neighborhood: "Paşabayır", district: "Bandırma", city: "Balıkesir", postalCode: null };
const T = (n) => gunEkle(bugunTR(), n);
const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);

describe("İlanda kullanılan adres", () => {
  let s, a, mert, no;
  const adresler = async (x = a) => (await x.get("/api/me/addresses")).json;
  const kullanan = async (id) => (await adresler()).usedByListings.filter((l) => l.addressId === id);
  const yeniAdres = async (label) => (await a.post("/api/me/addresses", { ...ADRES, label })).json.address.id;
  const talep = async (bas = 3) => {
    const q = (await mert.get(`/api/listings/${ILAN.id}/quote?start=${T(bas)}&end=${T(bas + 1)}`)).json.quote;
    return mert.post("/api/rentals", { listingId: ILAN.id, start: T(bas), end: T(bas + 1), requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
  };
  const adresi = () => s.db.prepare("SELECT pickup_address_id AS n FROM listings WHERE id = ?").get(ILAN.id).n;
  /** Yayındaki ilan ve süren kiralama hiçbir an silinmiş adres göstermez. */
  const bozuk = () => s.db.prepare(`SELECT count(*) AS n FROM listings l JOIN private_addresses p ON p.id = l.pickup_address_id
    WHERE p.deleted_at IS NOT NULL AND l.delivery_pickup = 1 AND (l.status IN ('published','paused','pending_review','suspended')
      OR EXISTS (SELECT 1 FROM rentals r WHERE r.listing_id = l.id AND r.status IN ('pending','approved','confirmed','in_progress')))`).get().n;

  before(async () => {
    s = await startTestServer();
    a = s.agent(); mert = s.agent();
    await a.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    no = adresi();
  });
  after(() => s.close());

  it("yayındaki ilanın adresi silinemez; hangi ilanlar olduğu yalnız sahibine söylenir", async () => {
    const r = await a.del("/api/me/addresses/" + no);
    assert.deepEqual([r.status, r.json.error.code], [409, "ADDRESS_IN_LISTINGS"]);
    const l = (await kullanan(no)).find((x) => x.id === ILAN.id);
    assert.deepEqual(Object.keys(l).sort(), ["addressId", "canEdit", "id", "statusLabel", "title"]);
    assert.deepEqual([l.title, l.statusLabel, l.canEdit], [ILAN.baslik ?? l.title, "Yayında", true]);
    assert.equal(s.db.prepare("SELECT deleted_at AS d FROM private_addresses WHERE id = ?").get(no).d, null);
    const o = await mert.del("/api/me/addresses/" + no);
    assert.deepEqual([o.status, o.json.error.code], [404, "NOT_FOUND"], "başkası adresin varlığını ya da kullanıldığını öğrenemez");
    assert.ok(!(await adresler(mert)).usedByListings.some((x) => x.addressId === no || x.id === ILAN.id));
  });

  it("duraklatılmış ve incelemedeki ilanın adresi de korunur: adressiz yayına dönülemez", async () => {
    for (const d of ["paused", "pending_review"]) {
      const eski = s.db.prepare("SELECT status FROM listings WHERE id = ?").get(ILAN.id).status;
      s.db.prepare("UPDATE listings SET status = ? WHERE id = ?").run(d, ILAN.id);
      assert.equal((await a.del("/api/me/addresses/" + no)).json.error.code, "ADDRESS_IN_LISTINGS", d);
      s.db.prepare("UPDATE listings SET status = ? WHERE id = ?").run(eski, ILAN.id);
    }
  });

  it("ilanlara başkasının ya da silinmiş adres verilemez; geçerli adres seçilince eski adres silinir, ilan yayında kalır", async () => {
    const baskasi = (await mert.post("/api/me/addresses", ADRES)).json.address.id, silinen = await yeniAdres("Geçici"), yeni = await yeniAdres("Yeni");
    assert.equal((await a.del("/api/me/addresses/" + silinen)).status, 204);
    for (const x of [baskasi, silinen, null]) assert.equal((await a.patch("/api/owner/listings/" + ILAN.id, { pickupAddressId: x })).status, 400);
    for (const l of await kullanan(no)) assert.equal((await a.patch("/api/owner/listings/" + l.id, { pickupAddressId: yeni })).status, 200);
    assert.equal((await a.del("/api/me/addresses/" + no)).status, 204);
    assert.equal(s.db.prepare("SELECT status FROM listings WHERE id = ?").get(ILAN.id).status, "published");
    no = yeni;
  });

  it("yanıt bekleyen talep varken arşivlenen ilanın adresi de silinmez", async () => {
    const r = await talep();
    assert.equal(r.status, 201, r.text);
    s.db.prepare("UPDATE listings SET status = 'archived' WHERE id = ?").run(ILAN.id);
    const diger = (await kullanan(no)).filter((l) => l.id !== ILAN.id), bos = await yeniAdres("Boş");
    for (const l of diger) await a.patch("/api/owner/listings/" + l.id, { pickupAddressId: bos });
    assert.equal((await a.del("/api/me/addresses/" + no)).json.error.code, "ADDRESS_IN_USE");
    s.db.prepare("UPDATE listings SET status = 'published' WHERE id = ?").run(ILAN.id);
    assert.equal((await mert.post(`/api/rentals/${r.json.rental.id}/withdraw`, {})).status, 200);
  });

  it("silinmiş adresli taslak yeniden yayınlanamaz", async () => {
    const t = await yeniAdres("Taslak");
    s.db.prepare("UPDATE listings SET status = 'draft', pickup_address_id = ? WHERE id = ?").run(t, ILAN.id);
    assert.equal((await a.del("/api/me/addresses/" + t)).status, 204, "taslak yayında değil: adres silinebilir");
    const r = await a.post(`/api/owner/listings/${ILAN.id}/submit`, {});
    assert.deepEqual([r.status, Boolean(r.json.error.fields.pickupAddressId)], [400, true]);
    await a.patch("/api/owner/listings/" + ILAN.id, { pickupAddressId: no });
    assert.equal((await a.post(`/api/owner/listings/${ILAN.id}/submit`, {})).status, 200);
    assert.equal((await ilanKarari(s, ILAN.id)).status, 200);
  });

  it("aynı anda gelen silme, ilan düzenleme, talep ve onay hiçbir sırada ortada adres bırakmaz", async () => {
    const sayac = {};
    for (let i = 0; i < 12; i++) {
      const eski = adresi(), yeni = await yeniAdres("Yarış " + i);
      const bekleyen = i % 3 === 0 ? (await talep(4 + i)).json.rental : null;
      const isler = [
        () => a.del("/api/me/addresses/" + eski), () => a.patch("/api/owner/listings/" + ILAN.id, { pickupAddressId: yeni }),
        () => (bekleyen ? a.post(`/api/rentals/${bekleyen.id}/approve`, { pickupTime: "10:00", returnTime: "18:30" }) : talep(4 + i)), () => a.del("/api/me/addresses/" + yeni),
      ];
      const r = await Promise.all((i % 2 ? isler.reverse() : isler).map((f) => f()));
      for (const x of r) { sayac[x.status] = (sayac[x.status] ?? 0) + 1; assert.ok(x.status < 500, x.text); }
      assert.equal(bozuk(), 0, "tur " + i);
      for (const k of (await mert.get("/api/me/rentals")).json.rentals) if (k.status === "pending") await mert.post(`/api/rentals/${k.id}/withdraw`, {}); else if (k.status === "approved") await mert.post(`/api/rentals/${k.id}/cancel`, {});
      for (const x of (await adresler()).addresses) if (x.id !== adresi() && x.label.startsWith("Yarış")) await a.del("/api/me/addresses/" + x.id);
    }
    for (const d of [200, 201, 204, 409]) assert.ok(sayac[d] >= 1, d + " yok: " + JSON.stringify(sayac)); // her iş gerçekten denendi
  });

  it("süren kiralamada teslim adresi ilan düzenlemeden de değişmez; kiralama bitince değişir", async () => {
    const eski = adresi(), yeni = await yeniAdres("Kaçış"), ilan = "/api/owner/listings/" + ILAN.id;
    const id = (await talep(40)).json.rental.id;
    assert.equal((await a.patch(ilan, { pickupAddressId: yeni })).status, 200, "yalnız talep varken seçilebilir");
    assert.equal((await a.patch(ilan, { pickupAddressId: eski })).status, 200);
    await a.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:30" });
    const y = await a.patch(ilan, { pickupAddressId: yeni });
    assert.deepEqual([y.status, Boolean(y.json.error.fields.pickupAddressId)], [400, true]);
    assert.equal((await a.patch(ilan, { deliveryPickup: false, deliveryByOwner: true, deliveryRadiusKm: 5 })).status, 400);
    assert.equal((await a.patch(ilan, { pickupAddressId: eski, minDays: 1 })).status, 200, "aynı adresle başka alanlar düzenlenebilir");
    assert.equal(adresi(), eski);
    assert.equal((await mert.post(`/api/rentals/${id}/cancel`, {})).status, 200);
    assert.equal((await a.patch(ilan, { pickupAddressId: yeni })).status, 200);
  });

  it("hata metni ve denetim kaydı adresin kendisini taşımaz", async () => {
    const r = await a.del("/api/me/addresses/" + adresi());
    const d = r.text + JSON.stringify(s.db.prepare("SELECT * FROM audit_events WHERE action LIKE 'address.%'").all());
    assert.equal(r.status, 409);
    assert.ok(!d.includes(ADRES.line1) && !d.includes(ADRES.neighborhood));
  });
});

describe("Kapatma denetiminde hasar kaydı", () => {
  let s;
  before(async () => { s = await startTestServer(); });
  after(() => s.close());
  it("açık hasar kaydı iki tarafta da görünür; geri çekilince kalkar; başkasını etkilemez", async () => {
    const sahip = s.agent(), mert = s.agent();
    await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const say = async (x) => { const r = (await x.get("/api/me/closure-check")).json; return [r.openDamageReports, r.openDisputes]; };
    const once = [await say(sahip), await say(mert)], ucuncu = await yeniKullanici(s, "ucuncu@ornek.test");
    const q = (await mert.get(`/api/listings/${ILAN.id}/quote?start=${T(0)}&end=${T(1)}`)).json.quote;
    const id = (await mert.post("/api/rentals", { listingId: ILAN.id, start: T(0), end: T(1), requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus })).json.rental.id;
    await sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:30" });
    await odemeYap(mert, id);
    for (const x of [sahip, mert]) assert.equal((await x.post(`/api/rentals/${id}/handover`, {})).status, 200);
    const r = await sahip.post(`/api/rentals/${id}/return`, { condition: "damaged", note: "Gövdesinde derin bir çatlak var, deneme kaydı." });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([await say(sahip), await say(mert)], once.map(([h, u]) => [h + 1, u + 1]));
    assert.deepEqual(await say(ucuncu), [0, 0]);
    await mert.post(`/api/rentals/${id}/return`, {});
    assert.equal((await sahip.post(`/api/rentals/${id}/damage/${r.json.rental.damageReports[0].id}/withdraw`, {})).status, 200);
    assert.deepEqual([await say(sahip), await say(mert)], once);
  });
});

/* ---------- Yerel QR kod: üreticiden bağımsız okuma (biçim bilgisi, maske, blok sırası, hata düzeltme denetimi) ---------- */
function qrOku(m) {
  const N = m.length, v = (N - 17) / 4, bilgi = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const bicim = bilgi.reduce((t, [x, y], i) => t | (Number(m[y][x]) << i), 0) ^ 0b101010000010010;
  assert.equal(bicim >>> 13, 0, "düzey M"); const mk = (bicim >>> 10) & 7;
  const f = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2][mk];
  const TABLO = { 5: [24, [43, 43]], 6: [16, [27, 27, 27, 27]], 7: [18, [31, 31, 31, 31]], 8: [22, [38, 38, 39, 39]], 9: [22, [36, 36, 36, 37, 37]], 10: [26, [43, 43, 43, 43, 44]] }; // ISO/IEC 18004 çizelge 9, düzey M
  const HIZA = { 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] }[v], [ec, bloklar] = TABLO[v];
  const sabit = (r, c) => (r < 9 && c < 9) || (r < 9 && c >= N - 8) || (r >= N - 8 && c < 9) || r === 6 || c === 6 || (v >= 7 && ((r < 6 && c >= N - 11) || (c < 6 && r >= N - 11)))
    || HIZA.some((y) => HIZA.some((x) => Math.abs(r - y) <= 2 && Math.abs(c - x) <= 2 && !((y === 6 && x === 6) || (y === 6 && x === N - 7) || (y === N - 7 && x === 6))));
  const bit = []; let yukari = true;
  for (let c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = yukari ? N - 1 - i : i; for (const k of [c, c - 1]) if (!sabit(r, k)) bit.push(Number(m[r][k]) ^ Number(f(r, k) === 0)); } yukari = !yukari; }
  const bayt = []; for (let i = 0; i + 8 <= bit.length; i += 8) bayt.push(parseInt(bit.slice(i, i + 8).join(""), 2));
  const veri = bloklar.map(() => []), son = Math.max(...bloklar); let j = 0;
  for (let i = 0; i < son; i++) bloklar.forEach((n, b) => { if (i < n) veri[b].push(bayt[j++]); });
  for (let i = 0; i < ec; i++) bloklar.forEach((_, b) => veri[b].push(bayt[j++]));
  const us = [1], log = []; for (let i = 0; i < 255; i++) { log[us[i]] = i; us.push(us[i] & 128 ? (us[i] << 1) ^ 285 : us[i] << 1); }
  for (const b of veri) for (let k = 0; k < ec; k++) assert.equal(b.reduce((t, x) => (t ? us[(log[t] + k) % 255] : 0) ^ x, 0), 0, "hata düzeltme baytları geçerli");
  const akis = veri.flatMap((b, i) => b.slice(0, bloklar[i])).map((x) => x.toString(2).padStart(8, "0")).join("");
  assert.equal(akis.slice(0, 4), "0100", "bayt kipi"); const uzL = v < 10 ? 8 : 16, uz = parseInt(akis.slice(4, 4 + uzL), 2);
  return Buffer.from(Array.from({ length: uz }, (_, i) => parseInt(akis.slice(4 + uzL + i * 8, 12 + uzL + i * 8), 2))).toString();
}

describe("Yerel QR kod", () => {
  it("bağımsız okuyucu aynı metni geri okur; sığmayan metin için kod çizilmez", () => {
    const uri = (e) => `otpauth://totp/${encodeURIComponent("BendeVar:" + e)}?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=BendeVar&algorithm=SHA1&digits=6&period=30`;
    for (const e of ["a@b.co", "kisa@ornek.test", "biraz.daha.uzun.bir.adres@ornek.test", "çığöşü@ornek.test", "x".repeat(60) + "@ornek.test"]) {
      assert.equal(qrOku(globalThis.BVQr.matris(uri(e))), uri(e));
    }
    assert.equal(globalThis.BVQr.svg("x".repeat(700), "a"), null);
    assert.match(globalThis.BVQr.svg(uri("a@b.co"), "Kurulum"), /^<svg class="ay-qr" viewBox="0 0 \d+ \d+" role="img" aria-label="Kurulum"/);
  });
  it("dosya ağ, depolama ya da günlük kullanmaz", () => {
    const kod = readFileSync(new URL("../../website/js/qr.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(kod, /fetch|XMLHttp|sendBeacon|WebSocket|Image\(|localStorage|sessionStorage|console|https?:|import/);
  });
});

describe("İki adım: süre, cihaz ve anahtar kaybı", () => {
  const coz32 = (t) => { let bit = 0, d = 0; const c = []; for (const h of t) { d = (d << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(h); bit += 5; if (bit >= 8) { c.push((d >>> (bit - 8)) & 255); bit -= 8; d &= (1 << bit) - 1; } } return Buffer.from(c); };
  let s, a, gizli, kodlar, kisi;
  before(async () => {
    s = await startTestServer({ seed: false, env: { TWO_FACTOR_KEY: randomBytes(32).toString("base64") } });
    a = await yeniKullanici(s, "cihaz@ornek.test");
    const k = (await a.post("/api/me/two-factor/setup", { password: P })).json;
    gizli = coz32(k.secret);
    kodlar = (await a.post("/api/me/two-factor/enable", { code: hotp(gizli, zamanDilimi()) })).json.recoveryCodes;
    kisi = s.db.prepare("SELECT id FROM users WHERE email = 'cihaz@ornek.test'").get().id;
  });
  after(() => s.close());

  it("süresi geçmiş ve henüz gelmemiş kod geçmez; komşu dilim geçer", () => {
    const h = ikiAdimServisi({ db: s.db, anahtarAl: s.config.twoFactor.anahtarAl });
    const sifirla = () => s.db.prepare("UPDATE user_totp SET last_step = 0").run();
    for (const k of [-3, -2, 2, 3]) { sifirla(); assert.equal(h.dogrula(kisi, hotp(gizli, zamanDilimi() + k)), null, "kayma " + k); }
    sifirla(); assert.equal(h.dogrula(kisi, hotp(gizli, zamanDilimi())), "totp");
    assert.equal(h.dogrula(kisi, hotp(gizli, zamanDilimi() - 1)), null, "kullanılandan eski kod sonradan geçmez");
  });

  it("kurulum tamamlanınca gizli anahtar hiçbir uçtan ve kayıttan geri okunamaz", async () => {
    assert.equal((await a.post("/api/me/two-factor/setup", { password: P })).status, 409);
    const d = (await a.get("/api/me/security")).text + (await a.post("/api/me/export", { password: P })).text + JSON.stringify([
      s.db.prepare("SELECT * FROM audit_events").all(), s.db.prepare("SELECT * FROM dev_mail_outbox").all(), s.db.prepare("SELECT * FROM user_totp").all()]);
    assert.doesNotMatch(d, /otpauth/);
    for (const x of [gizli.toString("base64"), gizli.toString("base64url"), gizli.toString("hex"), ...kodlar]) assert.ok(!d.includes(x));
  });

  it("sunucu anahtarı değişir ya da kaybolursa: kod geçmez, ikinci adım atlanmaz, kurtarma koduyla girilip kapatılabilir", () => {
    for (const [i, anahtarAl] of [() => randomBytes(32), null].entries()) {
      const h = ikiAdimServisi({ db: s.db, anahtarAl });
      s.db.prepare("UPDATE user_totp SET last_step = 0").run();
      assert.equal(h.acik(kisi), true, "ikinci adım yine sorulur");
      assert.equal(h.dogrula(kisi, hotp(gizli, zamanDilimi())), null);
      assert.equal(h.dogrula(kisi, kodlar[i]), "recovery");
      assert.equal(h.dogrula(kisi, kodlar[i]), null, "aynı kurtarma kodu ikinci kez geçmez");
    }
  });
});

describe("Google ile giriş açıkken bağlama ayrıca açılmadıkça kapalıdır", () => {
  it("giriş ve yeni hesap eskisi gibi çalışır; bağlama ucu reddeder, kayıt oluşmaz", async () => {
    const KIMLIK = "deneme-1.apps.googleusercontent.com"; let kisi;
    const s = await startTestServer({
      seed: false, env: { GOOGLE_CLIENT_ID: KIMLIK, GOOGLE_CLIENT_SECRET: "deneme-gizli-anahtar-000" },
      googleGetir: async () => ({ ok: true, json: async () => ({ id_token: `x.${Buffer.from(JSON.stringify(kisi)).toString("base64url")}.x` }) }),
    });
    try {
      const a = await yeniKullanici(s, "giris@gmail.com");
      assert.deepEqual((await a.get("/api/me/security")).json.google, { available: false, linked: false, disabled: false, emailHint: null, linkedAt: null });
      const r = await a.post("/api/me/google/link", { password: P });
      assert.deepEqual([r.status, r.json.error.code], [409, "NOT_AVAILABLE"]);
      assert.equal((await a.post("/api/me/google/unlink", { password: P })).status, 409);
      assert.equal((await a.get("/api/auth/options")).json.google, true, "Google ile giriş açık");
      const b = await s.agent().get("/api/auth/google?donus=hesap.html"), u = new URL(b.headers.get("location"));
      kisi = { iss: "https://accounts.google.com", aud: KIMLIK, exp: Date.now() / 1000 + 600, nonce: u.searchParams.get("nonce"), sub: "sub-1", email: "giris@gmail.com", email_verified: true, name: "Deneme" };
      const cerez = b.setCookies.find((c) => c.startsWith("bv_google=")).split(";")[0];
      const d = await s.agent().get(`/api/auth/google/callback?code=k&state=${u.searchParams.get("state")}`, { headers: { cookie: cerez } });
      assert.ok(d.setCookies.some((c) => /^bv_oturum=[^;]{20,}/.test(c)), "aynı e-postayla giriş sürer");
      assert.equal(s.db.prepare("SELECT count(*) AS n FROM user_identities").get().n, 0);
    } finally { await s.close(); }
  });
});
