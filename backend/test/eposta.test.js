/* Destek kutusu e-posta bildirimi (P15).
   Hiçbir test dış ağa çıkmaz: sahte sağlayıcı ya da 127.0.0.1'de çalışan sahte SMTP sunucusu kullanılır. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import util from "node:util";
import { PROJE_KOKU, loadConfig } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateDown, migrateUp } from "../../database/migrate.js";
import { basvuruKodu, epostaKuyrugu } from "../lib/basvuru.js";
import { GMAIL_BAGLANTI, gmailSaglayici, hataCevir } from "../lib/eposta-gmail.js";
import { destekBildirimi } from "../lib/eposta-sablon.js";
import { createMailer, nowIso } from "../lib/util.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const KUTU = "destek@bendevar-ornek.test";
const SIFRE = "abcdefghijklmnop"; // uydurma
const DAKIKA = 60 * 1000;
const SAAT = 60 * DAKIKA;

let sira = 0;
/** Başvuru ve bildirim işini formun yaptığı gibi yazar. */
function basvuruEkle(db, { email = "deniz@ornek.com", name = "Deniz Yıldız", body = "Merhaba, matkabın teslim saatini soruyorum.", sentetik = 0, simdi = nowIso() } = {}) {
  const kod = basvuruKodu();
  const id = Number(db.prepare(`INSERT INTO contact_messages (reference_code, submission_hash, topic, name, email, body, is_synthetic,
      privacy_notice_version, privacy_notice_ack_at, created_at, updated_at) VALUES (?, ?, 'odeme', ?, ?, ?, ?, 'taslak', ?, ?, ?)`)
    .run(kod, String(++sira).padStart(64, "0"), name, email, body, sentetik, simdi, simdi, simdi).lastInsertRowid);
  epostaKuyrugu(db).ekle(id, { simdi });
  return { id, kod };
}
const is = (db, id) => ({ ...db.prepare("SELECT * FROM contact_email_jobs WHERE message_id = ?").get(id) });
const hata = (ek) => Object.assign(new Error("deniz@ornek.com reddedildi"), ek);
const yeniDb = () => {
  const db = openDatabase(":memory:");
  migrateUp(db, { environment: "test" });
  return db;
};

/** En küçük SMTP sunucusu. davranis: { auth, rcpt, data } yanıtları; data: null → gövdeden sonra bağlantıyı koparır. */
async function sahteSmtp(davranis = {}) {
  const kayit = { komutlar: [], iletiler: [] };
  const soketler = new Set();
  const sunucu = net.createServer((s) => {
    soketler.add(s);
    s.on("close", () => soketler.delete(s));
    s.on("error", () => {});
    let tampon = "";
    let govde = false;
    const yaz = (m) => s.write(m + "\r\n");
    yaz("220 sahte ESMTP");
    s.on("data", (d) => {
      tampon += d.toString("utf8");
      for (;;) {
        if (govde) {
          const son = tampon.indexOf("\r\n.\r\n");
          if (son < 0) return;
          kayit.iletiler.push(tampon.slice(0, son));
          tampon = tampon.slice(son + 5);
          govde = false;
          if (davranis.data === null) return s.destroy();
          yaz(davranis.data ?? "250 2.0.0 OK kabul");
          continue;
        }
        const n = tampon.indexOf("\r\n");
        if (n < 0) return;
        const satir = tampon.slice(0, n);
        tampon = tampon.slice(n + 2);
        kayit.komutlar.push(satir);
        const k = satir.split(" ")[0].toUpperCase();
        if (k === "EHLO") { yaz("250-sahte"); yaz("250 AUTH PLAIN"); }
        else if (k === "AUTH") yaz(davranis.auth ?? "235 2.7.0 Accepted");
        else if (k === "RCPT") yaz(davranis.rcpt ?? "250 OK");
        else if (k === "DATA") { govde = true; yaz("354 Go"); }
        else if (k === "QUIT") { yaz("221 Bye"); s.end(); }
        else yaz("250 OK");
      }
    });
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  const { port } = sunucu.address();
  return {
    ...kayit,
    port,
    saglayici: (ek = {}) => gmailSaglayici({ kullanici: KUTU, parola: SIFRE, alici: KUTU, baglanti: { host: "127.0.0.1", port, secure: false, ...ek } }),
    kapat: () => new Promise((r) => { for (const s of soketler) s.destroy(); sunucu.close(r); }),
  };
}
/** quoted-printable / base64 parçaları okunur metne çevirir. */
function coz(ham) {
  return ham.split(/\r\n--[^\r\n]+/).map((p) => {
    const [bas, ...g] = p.split("\r\n\r\n");
    const govde = g.join("\r\n\r\n");
    if (/base64/i.test(bas)) return Buffer.from(govde, "base64").toString("utf8");
    if (/quoted-printable/i.test(bas)) {
      const b = govde.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16)));
      return Buffer.from(b, "latin1").toString("utf8");
    }
    return govde;
  }).join("\n");
}

describe("e-posta yapılandırması", () => {
  const tam = { NODE_ENV: "development", EMAIL_PROVIDER: "gmail", SMTP_USER: KUTU, SUPPORT_EMAIL: KUTU, SMTP_APP_PASSWORD: "abcd efgh ijkl mnop" };

  it("varsayılan kapalı; test ortamında gmail açılamaz", () => {
    assert.deepEqual({ ...loadConfig({ NODE_ENV: "development" }).email }, { provider: "none" });
    assert.throws(() => loadConfig({ ...tam, NODE_ENV: "test" }), /gerçek e-posta göndermez/);
  });

  it("şifre boşluklu yazılabilir; yapılandırma çıktısında görünmez", () => {
    const c = loadConfig(tam);
    assert.equal(c.email.parolaAl(), SIFRE);
    assert.equal(loadConfig({ ...tam, EMAIL_PROVIDER: " Gmail " }).email.provider, "gmail");
    assert.ok(!(JSON.stringify(c) + util.inspect(c, { depth: 9 })).includes(SIFRE));
  });

  it("denemede alıcı yalnız destek hesabının kendisidir; üretimde ayrı olabilir", () => {
    assert.throws(() => loadConfig({ ...tam, SUPPORT_EMAIL: "baska@ornek.com" }), /yalnız destek kutusuna/);
    const uretim = { ...tam, NODE_ENV: "production", APP_ORIGIN: "https://ornek.test", DATABASE_PATH: "/tmp/x.sqlite", UPLOAD_DIR: "/tmp/y" };
    assert.equal(loadConfig({ ...uretim, SUPPORT_EMAIL: "ekip@ornek.com" }).email.supportTo, "ekip@ornek.com");
  });

  it("eksik ya da yanlış alan açılışta durdurur ve hata metni değeri sızdırmaz", () => {
    const gizli = "cokgizlideger";
    for (const [alan, d] of [["SMTP_USER", ""], ["SMTP_USER", gizli], ["SUPPORT_EMAIL", gizli], ["SUPPORT_EMAIL", `a@b.com,${gizli}@c.com`], ["SMTP_APP_PASSWORD", ""], ["SMTP_APP_PASSWORD", gizli], ["EMAIL_PROVIDER", gizli]]) {
      assert.throws(() => loadConfig({ ...tam, [alan]: d }), (h) => h.message.includes(alan) && !h.message.includes(gizli), `${alan}=${d}`);
    }
  });

  it(".env.example gizli alanları boş; .env git dışında", () => {
    const ornek = readFileSync(path.join(PROJE_KOKU, ".env.example"), "utf8");
    for (const a of ["EMAIL_PROVIDER", "SMTP_USER", "SMTP_APP_PASSWORD", "SUPPORT_EMAIL"]) assert.match(ornek, new RegExp(`^${a}=\\r?$`, "m"));
    assert.match(readFileSync(path.join(PROJE_KOKU, ".gitignore"), "utf8"), /^\.env\r?$/m);
  });

  it("Gmail bağlantısı baştan TLS'tir ve sertifikayı doğrular", () => {
    assert.deepEqual([GMAIL_BAGLANTI.host, GMAIL_BAGLANTI.port, GMAIL_BAGLANTI.secure], ["smtp.gmail.com", 465, true]);
    assert.deepEqual({ ...GMAIL_BAGLANTI.tls }, { minVersion: "TLSv1.2", rejectUnauthorized: true });
  });
});

describe("bildirim şablonu", () => {
  const veri = { kod: "BV-AB23-CD45", konu: "Ödeme", ad: "Deniz <b>X</b>", eposta: "deniz@ornek.com", mesaj: "İlk satır\n<script>alert(1)</script> & \"tırnak\"", tarihIso: "2026-12-20T21:30:00.000Z", sentetik: false };

  it("başvuru no, gönderen, konu, mesaj ve tarih iki biçimde de var", () => {
    const i = destekBildirimi(veri);
    for (const p of ["BV-AB23-CD45", "Ödeme", "deniz@ornek.com", "21 Aralık 2026", "00:30", "İlk satır"]) {
      assert.ok(i.text.includes(p), `metin: ${p}`);
      assert.ok(i.html.includes(p), `html: ${p}`);
    }
    assert.ok(i.text.includes("Deniz <b>X</b>"));
  });

  it("HTML kaçışlanır, dış kaynak yok, konu satırında ziyaretçi metni yok", () => {
    const i = destekBildirimi(veri);
    assert.ok(i.html.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;tırnak&quot;"));
    assert.ok(!/<script|<b>|<img|https?:|href=/i.test(i.html));
    assert.equal(i.subject, "BendeVar başvurusu BV-AB23-CD45: Ödeme");
  });

  it("sentetik kayıt konu ve gövdede işaretlidir", () => {
    const i = destekBildirimi({ ...veri, sentetik: true });
    assert.match(i.subject, /^\[TEST\] /);
    assert.ok(i.text.includes("SENTETİK TEST") && i.html.includes("SENTETİK TEST"));
  });
});

describe("Gmail sağlayıcısı (yerel sahte SMTP)", () => {
  const ileti = (ek = {}) => ({ idempotencyKey: "destek-bv-ab23-cd45", replyTo: "deniz@ornek.com", ...destekBildirimi({ kod: "BV-AB23-CD45", konu: "Ödeme", ad: "Deniz\r\nBcc: kurban@ornek.com", eposta: "deniz@ornek.com", mesaj: "Merhaba\r\n.\r\nRCPT TO:<kurban@ornek.com>", tarihIso: "2026-12-20T10:00:00.000Z", sentetik: false }), ...ek });

  it("yalnız sabit alıcıya gönderir; çağıran alıcıyı değiştiremez; başlık ve komut enjekte edilemez", async () => {
    const s = await sahteSmtp();
    try {
      const y = await s.saglayici().gonder(ileti({ to: "kurban@ornek.com", cc: "kurban@ornek.com", bcc: "kurban@ornek.com", envelope: { to: ["kurban@ornek.com"] } }));
      assert.equal(y.messageId, "<destek-bv-ab23-cd45@bendevar-ornek.test>");
      assert.deepEqual(s.komutlar.filter((k) => /^RCPT/i.test(k)), [`RCPT TO:<${KUTU}>`]);
      assert.equal(s.iletiler.length, 1);
      const basliklar = s.iletiler[0].split("\r\n\r\n")[0];
      assert.match(basliklar, /^Message-ID: <destek-bv-ab23-cd45@bendevar-ornek\.test>$/im);
      assert.match(basliklar, /^Reply-To: <?deniz@ornek\.com>?$/im);
      assert.ok(!/kurban/.test(basliklar));
      const metin = coz(s.iletiler[0]);
      assert.ok(metin.includes("Merhaba") && metin.includes("BV-AB23-CD45"));
    } finally { await s.kapat(); }
  });

  it("tuhaf yanıt adresi Reply-To'ya konmaz, ileti yine gider", async () => {
    const s = await sahteSmtp();
    try {
      for (const replyTo of [null, "a@b.com, kurban@ornek.com", '"x"@ornek.com', "a@ornek.com (yorum)"]) await s.saglayici().gonder(ileti({ replyTo }));
      assert.equal(s.iletiler.length, 4);
      assert.ok(s.iletiler.every((i) => !/^Reply-To/im.test(i.split("\r\n\r\n")[0])));
    } finally { await s.kapat(); }
  });

  it("hatalar doğru sınıflanır ve şifre, adres, sunucu yanıtı sızmaz", async () => {
    const durumlar = [
      [{ auth: `535 5.7.8 Username ${KUTU} and Password ${SIFRE} not accepted` }, { code: "EAUTH", kalici: false, belirsiz: false }],
      [{ rcpt: "550 5.1.1 yok" }, { code: "EENVELOPE", kalici: true, belirsiz: false }],
      [{ rcpt: "451 4.3.0 sonra dene" }, { code: "EENVELOPE", kalici: false, belirsiz: false }],
      [{ data: "552 5.7.0 engellendi" }, { code: "EMESSAGE", kalici: true, belirsiz: false }],
      [{ data: "421 4.7.0 sonra dene" }, { kalici: false, belirsiz: false }],
      [{ data: null }, { kalici: false, belirsiz: true }], // gövde gitti, yanıt gelmedi
    ];
    for (const [davranis, beklenen] of durumlar) {
      const s = await sahteSmtp(davranis);
      try {
        await assert.rejects(s.saglayici().gonder(ileti()), (h) => {
          for (const [k, d] of Object.entries(beklenen)) assert.equal(h[k], d, `${JSON.stringify(davranis)} ${k}: ${h[k]}`);
          const dokum = util.inspect(h, { depth: 9, showHidden: true });
          return !dokum.includes(SIFRE) && !dokum.includes(KUTU);
        });
      } finally { await s.kapat(); }
    }
  });

  it("sunucu kapalıysa kesin gitmemiştir; TLS kurulamazsa şifre hiç gönderilmez", async () => {
    const s = await sahteSmtp();
    const saglayici = s.saglayici();
    try {
      await assert.rejects(s.saglayici({ secure: true }).gonder(ileti()), (h) => h.code === "ETLS" && h.belirsiz === false);
      assert.ok(!s.komutlar.some((k) => /AUTH/i.test(k)), "düz metin sunucuya kimlik gönderilmedi");
      assert.equal(s.iletiler.length, 0);
    } finally { await s.kapat(); }
    await assert.rejects(saglayici.gonder(ileti()), (h) => h.belirsiz === false && h.kalici === false);
  });

  it("denetle() giriş yapar ama ileti göndermez", async () => {
    const s = await sahteSmtp();
    try {
      await s.saglayici().denetle();
      assert.ok(s.komutlar.some((k) => /^AUTH/i.test(k)));
      assert.ok(!s.komutlar.some((k) => /^(MAIL|RCPT|DATA)/i.test(k)));
    } finally { await s.kapat(); }
    const r = await sahteSmtp({ auth: "535 hayır" });
    try { await assert.rejects(r.saglayici().denetle(), { code: "EAUTH" }); } finally { await r.kapat(); }
  });

  it("sertifika hatası 'gitmedi', bilinmeyen hata 'belirsiz' sayılır", () => {
    for (const originalCode of ["DEPTH_ZERO_SELF_SIGNED_CERT", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID"]) {
      assert.deepEqual({ ...hataCevir(hata({ code: "ESOCKET", originalCode })) }, { code: "ETLS", kalici: false, belirsiz: false });
    }
    assert.equal(hataCevir(hata({ code: "ESOCKET", originalCode: "ECONNRESET" })).belirsiz, true);
    assert.deepEqual({ ...hataCevir(new TypeError("x")) }, { code: "PROVIDER_ERROR", kalici: false, belirsiz: true });
    assert.equal(hataCevir(hata({ code: "ETIMEDOUT", timeoutType: "CONNECT_TIMEOUT" })).belirsiz, false);
    assert.equal(hataCevir(hata({ code: "ETIMEDOUT", timeoutType: "SOCKET_TIMEOUT" })).belirsiz, true);
  });
});

describe("destek bildirimi kuyruğu", () => {
  let db;
  beforeEach(() => { db?.close(); db = yeniDb(); });
  after(() => db.close());
  const kuyruk = (gonder) => epostaKuyrugu(db, { saglayici: { ad: "sahte", gonder } });

  it("sağlayıcı yokken bekler; bağlanınca bir kez gider", async () => {
    const { id, kod } = basvuruEkle(db);
    await epostaKuyrugu(db).calistir();
    assert.equal(is(db, id).status, "pending");
    const gidenler = [];
    const k = kuyruk(async (i) => { gidenler.push(i); return { messageId: "<m1>" }; });
    assert.deepEqual(await k.calistir(), { sent: 1, failed: 0 });
    await k.calistir();
    assert.equal(gidenler.length, 1);
    assert.equal(gidenler[0].idempotencyKey, `destek-${kod.toLowerCase()}`);
    assert.ok(!("to" in gidenler[0]), "kuyruk alıcı belirlemez");
    assert.deepEqual([is(db, id).status, is(db, id).provider_message_id, is(db, id).attempts], ["sent", "<m1>", 1]);
  });

  it("aynı anda çalışan turlar ve ayrı süreçler aynı işi iki kez göndermez", async () => {
    for (let i = 0; i < 5; i++) basvuruEkle(db);
    const sayac = new Map();
    const gonder = async (i) => {
      sayac.set(i.idempotencyKey, (sayac.get(i.idempotencyKey) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 5));
      return { messageId: "<m>" };
    };
    const [a, b] = [kuyruk(gonder), kuyruk(gonder)];
    await Promise.all([a.calistir(), a.calistir(), b.calistir(), b.calistir()]);
    assert.deepEqual([...sayac.values()], [1, 1, 1, 1, 1]);
  });

  it("geçici hata aralıklı yinelenir, üçüncüde 'failed'; başvuru durur", async () => {
    const { id } = basvuruEkle(db);
    const t = Date.now();
    let n = 0;
    const k = kuyruk(async () => { n++; throw hata({ code: "ETIMEDOUT", belirsiz: false }); });
    await k.calistir(t);
    assert.deepEqual([is(db, id).status, is(db, id).last_error], ["pending", "ETIMEDOUT"]);
    await k.calistir(t + DAKIKA);
    assert.equal(n, 1, "bekleme süresi dolmadan denenmez");
    await k.calistir(t + 6 * DAKIKA);
    await k.calistir(t + 20 * DAKIKA);
    await k.calistir(t + 5 * SAAT);
    assert.equal(n, 3);
    assert.deepEqual([is(db, id).status, is(db, id).sent_at], ["failed", null]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM contact_messages").get().n, 1);
  });

  it("kalıcı ret ve belirsiz sonuç yinelenmez", async () => {
    const t = Date.now();
    for (const [ek, kod] of [[{ code: "EMESSAGE", kalici: true }, "EMESSAGE"], [{ code: "ESOCKET", belirsiz: true }, "UNCERTAIN"]]) {
      const { id } = basvuruEkle(db);
      let n = 0;
      const k = kuyruk(async () => { n++; throw hata(ek); });
      await k.calistir(t);
      await k.calistir(t + SAAT);
      assert.equal(n, 1);
      assert.deepEqual([is(db, id).status, is(db, id).last_error], ["failed", kod]);
    }
    const { id } = basvuruEkle(db);
    await kuyruk(async () => ({})).calistir();
    assert.deepEqual([is(db, id).status, is(db, id).last_error], ["failed", "UNCERTAIN"], "ileti numarası yoksa gönderildi denmez");
  });

  it("giriş reddinde tur durur, kalan işler bekler", async () => {
    const ids = [basvuruEkle(db).id, basvuruEkle(db).id];
    let n = 0;
    await kuyruk(async () => { n++; throw hata({ code: "EAUTH" }); }).calistir();
    assert.equal(n, 1);
    assert.deepEqual(ids.map((i) => [is(db, i).status, is(db, i).attempts]), [["pending", 1], ["pending", 0]]);
  });

  it("gönderim sırasında kapanan sunucunun işi 15 dakika sonra belirsiz olur, yinelenmez", async () => {
    const { id } = basvuruEkle(db);
    const t = Date.now();
    db.prepare("UPDATE contact_email_jobs SET status = 'sending', updated_at = ? WHERE message_id = ?").run(nowIso(t), id);
    const k = kuyruk(() => assert.fail("gönderilmemeli"));
    await k.calistir(t + 10 * DAKIKA);
    assert.equal(is(db, id).status, "sending");
    await k.calistir(t + 16 * DAKIKA);
    assert.deepEqual([is(db, id).status, is(db, id).last_error], ["failed", "UNCERTAIN"]);
  });

  it("24 saatten eski iş gönderilmez; elle yeniden denenebilir", async () => {
    const t = Date.now();
    const { id } = basvuruEkle(db, { simdi: nowIso(t - 25 * SAAT) });
    await kuyruk(() => assert.fail("gönderilmemeli")).calistir(t);
    assert.deepEqual([is(db, id).status, is(db, id).last_error], ["failed", "EXPIRED"]);
    const k = kuyruk(async () => ({ messageId: "<m>" }));
    assert.equal(k.yenidenDene(id, nowIso(t)), true);
    await k.calistir(t);
    assert.equal(is(db, id).status, "sent");
    assert.equal(k.yenidenDene(id), false, "gönderilmiş iş yeniden sıraya girmez");
    assert.throws(() => db.prepare("UPDATE contact_email_jobs SET status = 'pending', sent_at = NULL WHERE message_id = ?").run(id), /gonderilmis/);
    assert.throws(() => epostaKuyrugu(db).ekle(id, { simdi: nowIso() }), /UNIQUE/, "başvuru başına tek iş");
  });

  it("kapanış süren gönderimi bekler", async () => {
    const { id } = basvuruEkle(db);
    const k = kuyruk(() => new Promise((r) => setTimeout(() => r({ messageId: "<m>" }), 30)));
    k.calistir();
    await k.bitir();
    assert.equal(is(db, id).status, "sent");
  });

  it("günlüğe kişisel veri yazılmaz", async () => {
    basvuruEkle(db);
    const satirlar = [];
    await epostaKuyrugu(db, { saglayici: { ad: "sahte", gonder: async () => { throw hata({ code: "x y" }); } }, log: { warn: (...a) => satirlar.push(JSON.stringify(a)) } }).calistir();
    assert.equal(satirlar.length, 1);
    assert.ok(!/ornek|Deniz|matkab/i.test(satirlar[0]));
    assert.ok(satirlar[0].includes("PROVIDER_ERROR"));
  });
});

describe("hesap içi destek talebi bildirimi", () => {
  let s, mert, ops;
  before(async () => {
    s = await startTestServer();
    [mert, ops] = [s.agent(), s.agent()];
    await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
  });
  after(() => s.close());
  const ac = async (ek = {}) => {
    const r = await mert.post("/api/support/tickets", { category: "payment", subject: "Gizli başlık <b>x</b>", body: "Ödemem iki kez görünüyor, bakar mısınız? <script>x</script>", ...ek });
    assert.equal(r.status, 201, r.text);
    return r.json.ticket.id;
  };
  const durum = async (id) => (await ops.get(`/api/admin/support/tickets/${id}`)).json.ticket.emailStatus;
  const calistir = (gonder) => epostaKuyrugu(s.db, { saglayici: { ad: "sahte", gonder } }).calistir();

  it("talep açılınca bir iş oluşur, bir kez gider; kullanıcı e-posta durumunu görmez", async () => {
    const id = await ac();
    assert.equal(await durum(id), "pending");
    assert.ok(!("emailStatus" in (await mert.get(`/api/support/tickets/${id}`)).json.ticket));
    const gidenler = [];
    const gonder = async (i) => { gidenler.push(i); return { messageId: "<t1>" }; };
    assert.deepEqual(await calistir(gonder), { sent: 1, failed: 0 });
    assert.deepEqual(await calistir(gonder), { sent: 0, failed: 0 });
    const [i] = gidenler;
    assert.equal(i.subject, `[TEST] BendeVar destek talebi #${id}: Ödeme`, "kullanıcı metni konu satırında yok");
    assert.match(i.idempotencyKey, new RegExp(`^destek-talep-${id}-[0-9a-z]+$`));
    assert.equal(i.replyTo, null, "demo adresine yanıt yönlendirilmez");
    assert.ok(!("to" in i));
    assert.ok(i.text.includes("Ödemem iki kez") && i.text.includes("Gizli başlık"));
    assert.ok(!/<script|<b>|https?:|href=/i.test(i.html));
    assert.equal(await durum(id), "sent");
    // Sonraki yanıt yeni ileti üretmez
    assert.equal((await mert.post(`/api/support/tickets/${id}/messages`, { body: "Ek bilgi yazıyorum." })).status, 201);
    assert.deepEqual(await calistir(gonder), { sent: 0, failed: 0 });
  });

  it("gönderim hatası talebi etkilemez; reddedilen talep iş bırakmaz; acil talep işaretlenir", async () => {
    const id = await ac({ category: "safety" });
    let konu;
    await calistir(async (i) => { konu = i.subject; throw hata({ code: "EMESSAGE", kalici: true }); });
    assert.equal(konu, `[TEST] ACİL: BendeVar destek talebi #${id}: Güvenlik`);
    assert.equal(await durum(id), "failed");
    assert.equal((await mert.get(`/api/support/tickets/${id}`)).json.ticket.status, "open");
    const n = () => s.db.prepare("SELECT count(*) AS n FROM support_email_jobs").get().n;
    const once = n();
    assert.equal((await mert.post("/api/support/tickets", { category: "other", subject: "x", body: "kısa" })).status, 400);
    assert.equal(n(), once);
  });

  it("giriş reddinde destek talepleri de o turda denenmez", async () => {
    basvuruEkle(s.db);
    const id = await ac({ category: "other" });
    let deneme = 0;
    await calistir(async () => { deneme += 1; throw hata({ code: "EAUTH" }); });
    assert.equal(deneme, 1);
    assert.equal(await durum(id), "pending");
  });
});

describe("CRM: bildirim durumu ve yeniden deneme", () => {
  let s, ops;
  before(async () => {
    s = await startTestServer();
    ops = s.agent();
    await ops.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
  });
  after(() => s.close());
  const oku = async (id) => (await ops.get(`/api/admin/contact/${id}`)).json;

  it("bekliyor, gönderildi, başarısız; P15 öncesi kayıtta bildirim yok", async () => {
    const [a, b, c, d] = [0, 1, 2, 3].map(() => basvuruEkle(s.db).id);
    s.db.prepare("DELETE FROM contact_email_jobs WHERE message_id = ?").run(d);
    const yanit = { [b]: async () => ({ messageId: "<m>" }), [c]: async () => { throw hata({ code: "EMESSAGE", kalici: true }); } };
    s.db.prepare("UPDATE contact_email_jobs SET next_attempt_at = '2099-01-01T00:00:00.000Z' WHERE message_id = ?").run(a);
    const isler = [b, c];
    await epostaKuyrugu(s.db, { saglayici: { ad: "sahte", gonder: () => yanit[isler.shift()]() } }).calistir();
    assert.deepEqual(await Promise.all([a, b, c, d].map(async (i) => (await oku(i)).message.notification?.status ?? null)), ["pending", "sent", "failed", null]);
    const liste = (await ops.get("/api/admin/contact")).json;
    assert.equal(liste.emailConnected, false);
    assert.deepEqual([a, b, c, d].map((i) => liste.messages.find((m) => m.id === i).emailStatus), ["pending", "sent", "failed", null]);
  });

  it("yalnız başarısız iş yeniden denenir; belirsizde onay ister; geçmişe yazılır", async () => {
    const { id } = basvuruEkle(s.db);
    const yol = `/api/admin/contact/${id}/notification/retry`;
    assert.equal((await ops.post(yol, {})).json.error.code, "NOT_FAILED");
    s.db.prepare("UPDATE contact_email_jobs SET status = 'failed', last_error = 'UNCERTAIN' WHERE message_id = ?").run(id);
    assert.deepEqual([(await ops.post(yol, {})).status, is(s.db, id).status], [409, "failed"]);
    const y = await ops.post(yol, { acceptDuplicate: true, to: "kurban@ornek.com" });
    assert.equal(y.status, 200, y.text);
    assert.equal(y.json.message.notification.status, "pending");
    assert.deepEqual(y.json.history.at(-1).detail, { previousError: "UNCERTAIN" });
    assert.equal((await ops.post("/api/admin/contact/9999/notification/retry", {})).status, 404);
  });

  it("yetkisiz ve CSRF'siz istek reddedilir", async () => {
    const { id } = basvuruEkle(s.db);
    s.db.prepare("UPDATE contact_email_jobs SET status = 'failed', last_error = 'ETIMEDOUT' WHERE message_id = ?").run(id);
    const yol = `/api/admin/contact/${id}/notification/retry`;
    assert.equal((await s.agent().post(yol, {})).status, 401);
    const pazarlama = s.agent();
    await pazarlama.login("pazarlama@demo.bendevar.test", DEMO_PAROLA);
    assert.equal((await pazarlama.post(yol, {})).status, 403);
    assert.equal((await ops.post(yol, {}, { withCsrf: false })).status, 403);
    assert.equal(is(s.db, id).status, "failed");
  });

  it("doğrulama ve parola sıfırlama postası eski yolunda, kuyruğa girmez", async () => {
    const once = s.db.prepare("SELECT count(*) AS n FROM contact_email_jobs").get().n;
    createMailer(s.db, s.config, { info() {}, warn() {} }).send({ to: "x@ornek.test", subject: "Doğrula", body: "kod" });
    const y = await s.agent().post("/api/auth/password-reset/request", { email: "operasyon@demo.bendevar.test" });
    assert.ok(y.status < 300, y.text);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM dev_mail_outbox WHERE to_email = 'operasyon@demo.bendevar.test'").get().n, 1);
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM contact_email_jobs").get().n, once);
  });
});

describe("0012 göçü", () => {
  it("P14 işleri korunur, bekleyen ziyaretçi iletisi kapatılır; geri alınca mesajlar durur", () => {
    const db = yeniDb();
    migrateDown(db, { environment: "test", steps: 22 });
    const T = nowIso();
    const ekle = db.prepare(`INSERT INTO contact_messages (reference_code, submission_hash, topic, name, email, body, is_synthetic, privacy_notice_version, privacy_notice_ack_at, created_at, updated_at)
                             VALUES (?, ?, 'odeme', 'Deniz', 'd@ornek.test', 'Yirmi karakterden uzun mesaj', 1, 'taslak', ?, ?, ?)`);
    const eskiIs = db.prepare("INSERT INTO contact_email_jobs (message_id, kind, status, next_attempt_at, provider, provider_message_id, sent_at, created_at, updated_at) VALUES (?, 'receipt', ?, ?, ?, ?, ?, ?, ?)");
    ["skipped", "pending", "sent"].forEach((d, i) => {
      const id = ekle.run(basvuruKodu(), String(i).padStart(64, "f"), T, T, T).lastInsertRowid;
      eskiIs.run(id, d, T, d === "sent" ? "x" : null, d === "sent" ? "<m>" : null, d === "sent" ? T : null, T, T);
    });
    const sutunlar = db.prepare("SELECT name FROM pragma_table_info('contact_messages')").all().map((r) => r.name).join(", "); // sonraki göçler sütun ekler; eski alanlar değişmemeli
    const mesajlar = () => JSON.stringify(db.prepare(`SELECT ${sutunlar} FROM contact_messages ORDER BY id`).all());
    const once = mesajlar();
    migrateUp(db, { environment: "test" });
    assert.equal(mesajlar(), once);
    assert.deepEqual(db.prepare("SELECT status, last_error FROM contact_email_jobs ORDER BY id").all().map((r) => [r.status, r.last_error]), [["skipped", null], ["skipped", "RETIRED"], ["sent", null]]);
    epostaKuyrugu(db).ekle(1, { simdi: T });
    assert.deepEqual(migrateDown(db, { environment: "test", steps: 22 }), ["0047", "0046", "0045", "0044", "0043", "0042", "0041", "0040", "0025", "0024", "0023", "0022", "0021", "0020", "0019", "0018", "0017", "0016", "0015", "0014", "0013", "0012"]);
    assert.equal(mesajlar(), once);
    assert.equal(db.prepare("SELECT count(*) AS n FROM contact_email_jobs").get().n, 3);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.close();
  });
});
