/* Gmail ile giriş: gerçek HTTP, sahte Google (dışarıya istek yok) */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { donusTemizle } from "../lib/google-giris.js";
import { KVKK, startTestServer, yeniKullanici } from "./helpers.js";

const KIMLIK = "deneme-1.apps.googleusercontent.com";
const jwt = (icerik) => `x.${Buffer.from(JSON.stringify(icerik)).toString("base64url")}.x`;

describe("Gmail ile giriş", () => {
  let s, istekler, kisi;
  before(async () => {
    istekler = [];
    s = await startTestServer({
      env: { GOOGLE_CLIENT_ID: KIMLIK, GOOGLE_CLIENT_SECRET: "deneme-gizli-anahtar-000" },
      googleGetir: async (adres, o) => {
        istekler.push({ adres, govde: new URLSearchParams(o.body) });
        return { ok: true, json: async () => ({ id_token: jwt(kisi) }) };
      },
    });
  });
  after(() => s.close());

  const cerez = (r, ad) => r.setCookies.find((c) => c.startsWith(ad + "="))?.split(";")[0] ?? "";
  /** Düğmeye basar; Google'a giden adresten state ve nonce'u okur. */
  const baslat = async (donus = "hesap.html") => {
    const r = await s.agent().get("/api/auth/google?donus=" + encodeURIComponent(donus));
    assert.equal(r.status, 302);
    const u = new URL(r.headers.get("location"));
    return { u, state: u.searchParams.get("state"), nonce: u.searchParams.get("nonce"), cerez: cerez(r, "bv_google"), ham: r };
  };
  const don = (b, ek = {}) => s.agent().get(`/api/auth/google/callback?code=${ek.code ?? "kod"}&state=${ek.state ?? b.state}`, { headers: { cookie: ek.cerez ?? b.cerez } });
  const kimlik = (nonce, ek = {}) => ({ iss: "https://accounts.google.com", aud: KIMLIK, exp: Date.now() / 1000 + 600, nonce, email: "yeni.kisi@gmail.com", email_verified: true, name: "Yeni Kişi", ...ek });
  const hesap = (email) => s.db.prepare("SELECT * FROM users WHERE email = ?").get(email);

  it("ayar yoksa kapalı, varsa açık; Google adresi kod akışı, PKCE, state ve nonce taşır", async () => {
    const kapali = await startTestServer({ seed: false });
    assert.deepEqual((await kapali.agent().get("/api/auth/options")).json, { google: false });
    const y = await kapali.agent().get("/api/auth/google");
    assert.deepEqual([y.status, y.headers.get("location")], [302, "/giris.html?google=yok"], "ölü bağlantı yok");
    assert.equal((await kapali.agent().get("/api/auth/google/callback?code=x&state=y")).status, 404);
    await kapali.close();
    assert.deepEqual((await s.agent().get("/api/auth/options")).json, { google: true });
    const b = await baslat();
    assert.equal(b.u.origin, "https://accounts.google.com");
    const p = Object.fromEntries(b.u.searchParams);
    assert.deepEqual([p.client_id, p.response_type, p.code_challenge_method, p.scope], [KIMLIK, "code", "S256", "openid email profile"]);
    assert.ok(b.state.length > 30 && b.nonce.length > 30 && b.state !== b.nonce);
    assert.match(b.ham.setCookies.join(), /bv_google=[^;]+;.*HttpOnly/i);
    assert.doesNotMatch(b.u.href, /gizli/, "gizli anahtar tarayıcıya gitmez");
  });

  it("yeni kişi: KVKK onayı olmadan hesap açılmaz; onaylayınca doğrulanmış hesap ve oturum açılır", async () => {
    const b = await baslat();
    kisi = kimlik(b.nonce);
    const r = await don(b);
    assert.equal(r.headers.get("location"), "/kayit.html?google=1");
    assert.equal(hesap("yeni.kisi@gmail.com"), undefined, "onaydan önce hesap yok");
    assert.equal(istekler.at(-1).adres, "https://oauth2.googleapis.com/token");
    assert.ok(istekler.at(-1).govde.get("code_verifier").length > 30);
    const cookie = cerez(r, "bv_google_kayit");
    const a = s.agent();
    assert.deepEqual((await a.get("/api/auth/google/pending", { headers: { cookie } })).json, { email: "yeni.kisi@gmail.com", displayName: "Yeni Kişi", returnTo: "/hesap.html" });
    assert.equal((await a.post("/api/auth/google/complete", { displayName: "Yeni Kişi" }, { headers: { cookie } })).status, 400);
    assert.equal((await a.post("/api/auth/google/complete", { displayName: "Yeni Kişi", ...KVKK, noticeVersion: "eski" }, { headers: { cookie } })).status, 409);
    assert.equal(hesap("yeni.kisi@gmail.com"), undefined);
    const t = await a.post("/api/auth/google/complete", { displayName: "Yeni Kişi", ...KVKK }, { headers: { cookie } });
    assert.equal(t.status, 201, t.text);
    assert.equal(t.json.returnTo, "/hesap.html");
    assert.ok(hesap("yeni.kisi@gmail.com").email_verified_at);
    assert.equal((await a.get("/api/me")).json.user.email, "yeni.kisi@gmail.com");
    assert.equal((await s.agent().get("/api/auth/google/pending", { headers: { cookie } })).status, 410, "bekleyen kayıt tek kullanımlık");
  });

  it("hesabı olan kişi doğrudan girer; ikinci hesap açılmaz", async () => {
    const b = await baslat("mesajlar.html?kiralama=3");
    kisi = kimlik(b.nonce);
    const r = await don(b);
    assert.equal(r.headers.get("location"), "/mesajlar.html?kiralama=3");
    assert.ok(cerez(r, s.config.cookie.name).length > 20);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM users WHERE email = 'yeni.kisi@gmail.com'").get().n, 1);
  });

  it("state çerezle eşleşmezse ya da ikinci kez kullanılırsa giriş olmaz", async () => {
    const b = await baslat();
    kisi = kimlik(b.nonce);
    const baska = await baslat();
    const n = istekler.length;
    assert.equal((await don(b, { cerez: baska.cerez })).headers.get("location"), "/giris.html?google=sure");
    assert.equal((await don(b, { cerez: "" })).headers.get("location"), "/giris.html?google=sure");
    assert.equal(istekler.length, n, "Google'a istek gitmez");
    const c = await baslat();
    kisi = kimlik(c.nonce);
    assert.notEqual((await don(c)).headers.get("location"), "/giris.html?google=sure");
    assert.equal((await don(c)).headers.get("location"), "/giris.html?google=sure");
  });

  it("belirtecin yayıncısı, alıcısı, süresi, nonce'u ya da adresi uygun değilse reddedilir", async () => {
    for (const [ek, neden] of [
      [{ iss: "https://kotu.example" }, "hata"],
      [{ aud: "baska.apps.googleusercontent.com" }, "hata"],
      [{ exp: Date.now() / 1000 - 5 }, "hata"],
      [{ nonce: "baska" }, "hata"],
      [{ email_verified: false }, "adres"],
      [{ email: "ayse@demo.bendevar.test" }, "adres"], // Gmail ya da Workspace adresi değil: başkasının hesabı alınamaz
    ]) {
      const b = await baslat();
      kisi = { ...kimlik(b.nonce), ...ek };
      const r = await don(b);
      assert.equal(r.headers.get("location"), `/giris.html?google=${neden}`, JSON.stringify(ek));
      assert.equal(cerez(r, s.config.cookie.name), "");
    }
    const b = await baslat();
    assert.equal((await s.agent().get(`/api/auth/google/callback?error=access_denied&state=${b.state}`, { headers: { cookie: b.cerez } })).headers.get("location"), "/giris.html?google=iptal");
  });

  it("başkasının önceden açtığı doğrulanmamış hesap ele geçirilemez: eski parola geçersiz olur", async () => {
    const parola = "Saldirgan-parolasi-1";
    await s.agent().post("/api/auth/register", { email: "kurban@gmail.com", password: parola, displayName: "Taklit", ...KVKK });
    const b = await baslat();
    kisi = kimlik(b.nonce, { email: "kurban@gmail.com", name: "Asıl Kişi" });
    const r = await don(b);
    assert.equal(r.headers.get("location"), "/kayit.html?google=1");
    const t = await s.agent().post("/api/auth/google/complete", { displayName: "Asıl Kişi", ...KVKK }, { headers: { cookie: cerez(r, "bv_google_kayit") } });
    assert.equal(t.status, 201, t.text);
    assert.equal((await s.agent().login("kurban@gmail.com", parola)).status, 401);
  });

  it("askıya alınmış hesap Gmail ile de giremez; dönüş adresi site dışına çıkamaz", async () => {
    await yeniKullanici(s, "kapali@gmail.com");
    s.db.prepare("UPDATE users SET status = 'suspended' WHERE email = 'kapali@gmail.com'").run();
    const b = await baslat();
    kisi = kimlik(b.nonce, { email: "kapali@gmail.com" });
    assert.equal((await don(b)).headers.get("location"), "/giris.html?google=kapali");
    for (const d of ["https://kotu.example", "//kotu.example", "/\\kotu.example", "javascript:alert(1)", "giris.html", ""]) assert.equal(donusTemizle(d), "/urunler.html", d);
    assert.equal(donusTemizle("ilan.html?id=4#yorumlar"), "/ilan.html?id=4#yorumlar");
  });
});
