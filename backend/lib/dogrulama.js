/* =====================================================================
   E-posta kodları: hesap doğrulama ve parola sıfırlama (backend/lib/dogrulama.js) · 2026-12-23
   ---------------------------------------------------------------------
   - Kod 6 haneli, 5 dakika geçerli, tek kullanımlık. Yeni kod eskisini geçersiz kılar.
   - Veri tabanında yalnız Argon2id özeti durur; kod günlüğe ve denetim kaydına yazılmaz.
   - Kod başına en çok 5 deneme (milyonda 5 tahmin). Deneme, karşılaştırmadan ÖNCE sayılır:
     aynı anda gönderilen istekler sınırı aşamaz. Adres başına günde en çok 10 kod.
   - gonder() yalnız posta sunucusu iletiyi kabul ederse başarıyla döner; yoksa hata fırlatır.
   ===================================================================== */

import { randomInt } from "node:crypto";
import { dummyVerify, hashPassword, verifyPassword } from "./password.js";
import { AppError, audit, nowIso, sha256Hex } from "./util.js";
import { gonderilebilirAdres } from "./eposta-gmail.js";

export const DENEME_SINIRI = 5;
const SAAT = 60 * 60 * 1000;

const kodGecersiz = () =>
  new AppError(400, "TOKEN_INVALID", "Kod yanlış, kullanılmış ya da süresi dolmuş. 5 yanlış denemeden sonra yeni kod istemen gerekir.");

// Her amacın kendi tablosu var: doğrulama kodu parola değiştiremez.
const TABLO = { dogrulama: "email_verification_codes", sifirlama: "password_reset_codes" };

/** Adres başına bekleme, saatlik ve günlük sınır; toplamda günlük sınır. Adresin kayıtlı olup olmadığına bakmaz. */
function gonderimSiniri({ beklemeMs, saatlik, adresGunluk, gunluk }) {
  // ponytail: bellekte, tek sunucu süreci için. Birden çok süreç olursa veri tabanına taşınmalı.
  const kayitlar = new Map();
  let hepsi = [];
  return function ayir(anahtar, simdi = Date.now()) {
    hepsi = hepsi.filter((t) => simdi - t < 24 * SAAT);
    for (const [k, l] of kayitlar) if (simdi - l.at(-1) >= 24 * SAAT) kayitlar.delete(k);
    const liste = (kayitlar.get(anahtar) ?? []).filter((t) => simdi - t < 24 * SAAT);
    const kalan = liste.length ? liste.at(-1) + beklemeMs - simdi : 0;
    if (kalan > 0) throw new AppError(429, "RESEND_WAIT", `Yeni kod istemek için ${Math.ceil(kalan / 1000)} saniye bekle.`);
    if (liste.length >= adresGunluk) throw new AppError(429, "RESEND_LIMIT", "Bu adres için bugün çok fazla kod istendi. Yarın yeniden dene.");
    if (liste.filter((t) => simdi - t < SAAT).length >= saatlik) throw new AppError(429, "RESEND_LIMIT", "Bu adres için çok fazla kod istendi. Bir saat sonra yeniden dene.");
    if (hepsi.length >= gunluk) throw new AppError(503, "EMAIL_UNAVAILABLE", "Bugünlük e-posta gönderim sınırına ulaşıldı. Lütfen yarın yeniden dene.");
    kayitlar.set(anahtar, [...liste, simdi]);
    hepsi.push(simdi);
    /** Gönderim başarısızsa hak geri verilir: kullanıcı boşuna beklemez. */
    return () => {
      const l = (kayitlar.get(anahtar) ?? []).filter((t) => t !== simdi);
      if (l.length) kayitlar.set(anahtar, l);
      else kayitlar.delete(anahtar);
      const i = hepsi.indexOf(simdi);
      if (i >= 0) hepsi.splice(i, 1);
    };
  };
}

export function dogrulamaServisi({ db, config, mailer, saglayici = null, log }) {
  const st = Object.fromEntries(Object.entries(TABLO).map(([amac, tablo]) => [amac, {
    yaz: db.prepare(`INSERT INTO ${tablo} (user_id, code_hash, attempts, created_at, expires_at) VALUES (?, ?, 0, ?, ?)
                     ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0,
                       created_at = excluded.created_at, expires_at = excluded.expires_at`),
    dene: db.prepare(`UPDATE ${tablo} SET attempts = attempts + 1
                       WHERE user_id = ? AND attempts < ${DENEME_SINIRI} AND expires_at > ? RETURNING code_hash`),
    kullan: db.prepare(`DELETE FROM ${tablo} WHERE user_id = ? AND code_hash = ?`),
  }]));
  const ayir = gonderimSiniri({ beklemeMs: config.verification.resendMs, saatlik: config.verification.hourlyMax, adresGunluk: config.verification.addressDailyMax, gunluk: config.verification.dailyMax });
  let sonSureMs = 0;

  return {
    /** Gerçek gönderim açık mı, yoksa kod yalnız yerel geliştirme kutusuna mı düşüyor? */
    teslim: saglayici ? "email" : "dev",

    /** Gönderimden önceki denetimler; hepsi hesabın varlığından bağımsızdır. Hakkı geri veren işlevi döner. */
    hazirla(email, amac = "dogrulama") {
      if (!saglayici && !config.devMailbox) {
        throw new AppError(503, "EMAIL_UNAVAILABLE", "E-posta gönderimi şu an kapalı. Kod gönderilemedi; lütfen daha sonra yeniden dene.");
      }
      if (saglayici && !gonderilebilirAdres(email)) {
        throw new AppError(400, "VALIDATION", "Bazı alanlar eksik ya da hatalı.", { email: "Bu adrese e-posta gönderilemiyor. Kendi e-posta adresini yaz." });
      }
      return ayir(`${amac}:${sha256Hex(email)}`);
    },

    async kodUret() {
      const kod = String(randomInt(1_000_000)).padStart(6, "0");
      return { kod, ozet: await hashPassword(kod) };
    },

    /** İşlem içinde çağrılabilir. */
    kaydet(userId, ozet, amac = "dogrulama", simdi = Date.now()) {
      st[amac].yaz.run(userId, ozet, nowIso(simdi), nowIso(simdi + config.tokens.codeMs));
    },

    /** ileti: { subject, text, html }. Posta sunucusu kabul etmezse hakkı geri verir ve hata fırlatır. */
    async gonder(email, ileti, { userId = null, geriVer }) {
      if (!saglayici) {
        mailer.send({ to: email, subject: ileti.subject, body: ileti.text });
        return;
      }
      const basla = Date.now();
      try {
        await saglayici.gonder({ to: email, ...ileti });
        sonSureMs = Date.now() - basla;
      } catch (hata) {
        geriVer();
        log.error({ code: hata.code }, "kod e-postası gönderilemedi"); // adres ve sunucu yanıtı yazılmaz
        audit(db, { action: "auth.code_email_failed", targetType: userId ? "user" : null, targetId: userId, metadata: { code: hata.code ?? "PROVIDER_ERROR" } });
        if (hata.kalici) {
          throw new AppError(400, "VALIDATION", "Bazı alanlar eksik ya da hatalı.", { email: "E-posta sunucusu bu adresi kabul etmedi. Adresi kontrol edip yeniden dene." });
        }
        throw new AppError(502, "EMAIL_SEND_FAILED", "Kodu gönderemedik. E-posta hizmetine ulaşılamıyor; birkaç dakika sonra yeniden dene.");
      }
    },

    /** Bilgi iletisi (ör. parolan değişti): yanıtı bekletmez, gitmezse işlemi bozmaz. */
    bildir(email, ileti) {
      if (!saglayici) return mailer.send({ to: email, subject: ileti.subject, body: ileti.text });
      saglayici.gonder({ to: email, ...ileti }).catch((hata) => log.warn({ code: hata.code }, "bilgi e-postası gönderilemedi"));
    },

    /** İleti gitmeyen adreste de benzer süre geçer: yanıt süresi hesabın varlığını ele vermesin. */
    bekle: () => new Promise((r) => setTimeout(r, sonSureMs)),

    /** Doğruysa kodu tüketecek işlevi döner (işlem içinde çağrılır, yarışta ikinci çağrı false alır). */
    async denetle(userId, kod, amac = "dogrulama") {
      const satir = userId && /^\d{6}$/.test(kod) ? st[amac].dene.get(userId, nowIso()) : null;
      if (!satir) {
        await dummyVerify(kod);
        throw kodGecersiz();
      }
      if (!(await verifyPassword(kod, satir.code_hash)).ok) throw kodGecersiz();
      return () => {
        if (st[amac].kullan.run(userId, satir.code_hash).changes !== 1) throw kodGecersiz();
      };
    },
  };
}
