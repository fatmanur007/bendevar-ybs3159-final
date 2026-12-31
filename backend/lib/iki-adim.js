/* =====================================================================
   İki adımlı doğrulama (backend/lib/iki-adim.js) · A02
   ---------------------------------------------------------------------
   Hazır standartlar, Node'un kendi crypto modülüyle (harici paket yok):
   - Kod: RFC 6238 TOTP (HMAC-SHA1, 30 sn, 6 hane), RFC 4648 Base32.
     RFC'nin deneme değerleri backend/test/ayarlar-a02.test.js içinde denetlenir.
   - Gizli anahtar: AES-256-GCM. Şifreleme anahtarı TWO_FACTOR_KEY ortam değişkenidir;
     kullanıcı numarası ek doğrulanan veridir, satırlar birbirinin yerine konamaz.
   - Kurtarma kodları: 80 bit rastgele; yalnız SHA-256 özeti saklanır.
   Özellik yalnız TWO_FACTOR_KEY verilmişse VE 0040 göçü uygulanmışsa açılır.
   Açılmış bir hesapta anahtar sonradan silinirse giriş kolaylaşmaz: kod kabul
   edilmez, yalnız kurtarma koduyla girilir.
   ===================================================================== */

import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt } from "node:crypto";
import { transaction } from "../../database/database.js";
import { newToken, nowIso, safeEqual, sha256Hex } from "./util.js";

const ADIM_SN = 30;
const HANE = 6;
const ALFABE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const KURTARMA_ADEDI = 10;
const BEKLEME_MS = 5 * 60 * 1000;
const EN_COK_DENEME = 5;

export function base32(buf) {
  let bit = 0, deger = 0, cikti = "";
  for (const b of buf) {
    deger = (deger << 8) | b;
    bit += 8;
    while (bit >= 5) { cikti += ALFABE[(deger >>> (bit - 5)) & 31]; bit -= 5; }
    deger &= (1 << bit) - 1;
  }
  return bit ? cikti + ALFABE[(deger << (5 - bit)) & 31] : cikti;
}

/** RFC 4226 HOTP; TOTP bunu zaman dilimiyle çağırır. */
export function hotp(gizli, sayac, hane = HANE) {
  const s = Buffer.alloc(8);
  s.writeBigUInt64BE(BigInt(sayac));
  const h = createHmac("sha1", gizli).update(s).digest();
  const k = h[h.length - 1] & 15;
  return String((h.readUInt32BE(k) & 0x7fffffff) % 10 ** hane).padStart(hane, "0");
}
export const zamanDilimi = (ms = Date.now()) => Math.floor(ms / 1000 / ADIM_SN);

/** ZWxhx-… yerine okunması kolay dörtlü gruplar; okurken boşluk, tire ve harf büyüklüğü önemsizdir. */
const kurtarmaUret = () => Array.from({ length: 16 }, () => ALFABE[randomInt(32)]).join("").replace(/(.{4})(?=.)/g, "$1-");
const kurtarmaSade = (k) => String(k).toUpperCase().replace(/[^A-Z2-7]/g, "");

export function ikiAdimServisi({ db, anahtarAl }) {
  const tablo = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_totp'").get());
  if (!tablo) {
    return { kullanilabilir: false, acik: () => false, durum: () => ({ available: false, enabled: false, recoveryCodesLeft: 0 }) };
  }
  const st = {
    oku: db.prepare("SELECT secret_enc, enabled_at, last_step FROM user_totp WHERE user_id = ?"),
    basla: db.prepare(`INSERT INTO user_totp (user_id, secret_enc, created_at) VALUES (?, ?, ?)
                       ON CONFLICT (user_id) DO UPDATE SET secret_enc = excluded.secret_enc, created_at = excluded.created_at, last_step = 0
                       WHERE enabled_at IS NULL`),
    ac: db.prepare("UPDATE user_totp SET enabled_at = ?, last_step = ? WHERE user_id = ? AND enabled_at IS NULL"),
    dilim: db.prepare("UPDATE user_totp SET last_step = ? WHERE user_id = ? AND last_step < ?"),
    sil: db.prepare("DELETE FROM user_totp WHERE user_id = ?"),
    kodSil: db.prepare("DELETE FROM user_recovery_codes WHERE user_id = ?"),
    kodEkle: db.prepare("INSERT INTO user_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)"),
    kodKullan: db.prepare("UPDATE user_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL"),
    kodSay: db.prepare("SELECT count(*) AS n FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL"),
  };

  function sifrele(kullanici, gizli) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", anahtarAl(), iv);
    c.setAAD(Buffer.from(`bendevar-totp:${kullanici}`));
    const govde = Buffer.concat([c.update(gizli), c.final()]);
    return ["v1", iv, c.getAuthTag(), govde].map((x) => (typeof x === "string" ? x : x.toString("base64url"))).join(".");
  }
  function coz(kullanici, kayit) {
    const [, iv, etiket, govde] = kayit.split(".").map((x) => Buffer.from(x, "base64url"));
    const c = createDecipheriv("aes-256-gcm", anahtarAl(), iv, { authTagLength: 16 });
    c.setAAD(Buffer.from(`bendevar-totp:${kullanici}`));
    c.setAuthTag(etiket);
    return Buffer.concat([c.update(govde), c.final()]);
  }
  /** Geçerliyse kullanılan zaman dilimi, değilse null. Saat kayması için bir önceki ve bir sonraki dilim de geçer. */
  function kodDilimi(kullanici, satir, kod) {
    if (!anahtarAl || !/^\d{6}$/.test(kod)) return null;
    let gizli;
    try { gizli = coz(kullanici, satir.secret_enc); } catch { return null; }
    const simdi = zamanDilimi();
    for (const d of [simdi, simdi - 1, simdi + 1]) if (d > satir.last_step && safeEqual(hotp(gizli, d), kod)) return d;
    return null;
  }
  const kodlariYenile = (kullanici) => {
    const kodlar = Array.from({ length: KURTARMA_ADEDI }, kurtarmaUret);
    st.kodSil.run(kullanici);
    for (const k of kodlar) st.kodEkle.run(kullanici, sha256Hex(kurtarmaSade(k)), nowIso());
    return kodlar;
  };

  /* Parolası doğrulanmış, ikinci adımı bekleyen girişler: bellekte 5 dakika, en çok 5 deneme. */
  const bekleyen = new Map();

  return {
    kullanilabilir: Boolean(anahtarAl),
    acik: (kullanici) => Boolean(st.oku.get(kullanici)?.enabled_at),
    durum(kullanici) {
      const acik = Boolean(st.oku.get(kullanici)?.enabled_at);
      return { available: Boolean(anahtarAl), enabled: acik, recoveryCodesLeft: acik ? st.kodSay.get(kullanici).n : 0 };
    },
    /** Yeni gizli anahtar (kurulum bitene kadar girişte sorulmaz). */
    kur(kullanici, eposta) {
      const gizli = randomBytes(20);
      if (st.basla.run(kullanici, sifrele(kullanici, gizli), nowIso()).changes !== 1) return null;
      const anahtar = base32(gizli);
      const u = new URLSearchParams({ secret: anahtar, issuer: "BendeVar", algorithm: "SHA1", digits: String(HANE), period: String(ADIM_SN) });
      return { secret: anahtar, uri: `otpauth://totp/${encodeURIComponent(`BendeVar:${eposta}`)}?${u}` };
    },
    /** İlk kod doğruysa açar ve kurtarma kodlarını bir kez döner. */
    etkinlestir(kullanici, kod) {
      return transaction(db, () => {
        const s = st.oku.get(kullanici);
        if (!s || s.enabled_at) return null;
        const d = kodDilimi(kullanici, s, kod);
        if (d === null || st.ac.run(nowIso(), d, kullanici).changes !== 1) return null;
        return kodlariYenile(kullanici);
      });
    },
    /** Uygulama kodu ya da kurtarma kodu. Doğruysa kullanılmış sayılır: "totp" | "recovery" | null. */
    dogrula(kullanici, girdi) {
      return transaction(db, () => {
        const s = st.oku.get(kullanici);
        if (!s?.enabled_at) return null;
        const kod = String(girdi).replace(/[\s-]/g, "");
        const d = kodDilimi(kullanici, s, kod);
        if (d !== null) return st.dilim.run(d, kullanici, d).changes === 1 ? "totp" : null;
        const k = kurtarmaSade(girdi);
        return k.length === 16 && st.kodKullan.run(nowIso(), kullanici, sha256Hex(k)).changes === 1 ? "recovery" : null;
      });
    },
    yeniKodlar: (kullanici) => transaction(db, () => kodlariYenile(kullanici)),
    kapat: (kullanici) => transaction(db, () => { st.kodSil.run(kullanici); st.sil.run(kullanici); }),

    /* ---------- Girişte ikinci adım ---------- */
    beklet(kayit) {
      const simdi = Date.now();
      for (const [k, v] of bekleyen) if (v.bitis <= simdi) bekleyen.delete(k);
      if (bekleyen.size >= 2000) bekleyen.delete(bekleyen.keys().next().value);
      const anahtar = newToken();
      bekleyen.set(anahtar, { ...kayit, kalan: EN_COK_DENEME, bitis: simdi + BEKLEME_MS });
      return anahtar;
    },
    beklemeMs: BEKLEME_MS,
    bekleyenOku(anahtar) {
      const b = typeof anahtar === "string" ? bekleyen.get(anahtar) : null;
      return b && b.bitis > Date.now() ? b : null;
    },
    bekleyenHata(anahtar) {
      const b = bekleyen.get(anahtar);
      if (b && --b.kalan <= 0) bekleyen.delete(anahtar);
    },
    bekleyenSil: (anahtar) => bekleyen.delete(anahtar),
  };
}
