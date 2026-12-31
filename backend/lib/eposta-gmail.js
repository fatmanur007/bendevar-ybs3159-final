/* =====================================================================
   Gmail SMTP sağlayıcısı (backend/lib/eposta-gmail.js) · P15
   ---------------------------------------------------------------------
   Nodemailer 10.6.8 ile smtp.gmail.com:465 (baştan TLS, sertifika doğrulanır).
   - Destek bildirimi: alıcı KURULUŞTA sabitlenir (SUPPORT_EMAIL); gonder() alıcı parametresi almaz.
   - Doğrulama ve sıfırlama kodu (2026-12-23): gmailKimlikPostasi, hesabın kendi adresine gönderir.
   - Ziyaretçinin yazdıkları konu satırına girmez. Reply-To, adres ayrıştırıcıya serbest
     metin olarak değil, sıkı biçim denetiminden geçmiş { name, address } olarak verilir.
   - Dönen sonuç "Gmail iletiyi KABUL ETTİ" demektir; kutuya ulaştığının kanıtı değildir.
   - Hata nesnesi yalnız { code, kalici, belirsiz } taşır: SMTP yanıtı, adres ve şifre dışarı çıkmaz.
   ===================================================================== */

import nodemailer from "nodemailer";

export const GMAIL_BAGLANTI = Object.freeze({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  tls: Object.freeze({ minVersion: "TLSv1.2", rejectUnauthorized: true }),
  connectionTimeout: 20 * 1000,
  greetingTimeout: 15 * 1000,
  socketTimeout: 45 * 1000,
});

const SADE_ADRES = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

// Gövde aktarılmadan ÖNCE oluştuğu kesin olan hatalar. Bunlardan olmayan ve sunucu yanıtı
// taşımayan her hata "belirsiz" sayılır: ileti gitmiş olabilir, kendiliğinden yinelenmez.
const GITMEDI_KOD = new Set(["EAUTH", "ENOAUTH", "EDNS", "ETLS", "EENVELOPE", "ECONFIG", "EMAXRECIPIENTS"]);
const GITMEDI_SOKET = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENETDOWN"]);
const GITMEDI_SURE = new Set(["CONNECT_TIMEOUT", "GREETING_TIMEOUT", "UPGRADE_TIMEOUT"]);
// Nodemailer el sıkışma ve sertifika hatalarını ESOCKET olarak verir; asıl neden originalCode'dadır.
// Bağlantı kurulduktan SONRA da görülebilen TLS hataları (bozuk kayıt vb.) bilerek dışarıda bırakıldı.
const TLS_KURULAMADI = /^(?:CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_|HOSTNAME_MISMATCH$|INVALID_CA$|INVALID_PURPOSE$|ERR_TLS_CERT_ALTNAME_INVALID$|ERR_SSL_(?:WRONG_VERSION_NUMBER|UNSUPPORTED_PROTOCOL|TLSV1_ALERT_PROTOCOL_VERSION|NO_PROTOCOLS_AVAILABLE)$)/;

export function hataCevir(hata) {
  const kod = TLS_KURULAMADI.test(hata?.originalCode ?? "") ? "ETLS" : /^[A-Z0-9_]{1,30}$/.test(hata?.code ?? "") ? hata.code : "PROVIDER_ERROR";
  const yanitli = Number.isInteger(hata?.responseCode) && hata.responseCode >= 400;
  const gitmedi = yanitli || GITMEDI_KOD.has(kod) || GITMEDI_SOKET.has(hata?.originalCode) || GITMEDI_SOKET.has(kod) || GITMEDI_SURE.has(hata?.timeoutType);
  return Object.assign(new Error("e-posta gönderilemedi"), {
    code: kod,
    kalici: yanitli && hata.responseCode >= 500 && kod !== "EAUTH", // yanlış şifre iletinin kusuru değildir
    belirsiz: !gitmedi,
  });
}

function tasiyiciKur({ kullanici, parola, baglanti, ...ek }) {
  return nodemailer.createTransport({
    ...GMAIL_BAGLANTI,
    ...ek,
    ...baglanti,
    auth: { user: kullanici, pass: parola },
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });
}

// Ayrılmış alan adlarına (RFC 2606/6761) posta gitmez: demo ve test adresleri için boşuna gönderim yapılmaz.
const AYRILMIS_ALAN = /(?:^|\.)(?:test|example|invalid|localhost|local|example\.(?:com|net|org))$/;
export const gonderilebilirAdres = (email) => SADE_ADRES.test(email) && !AYRILMIS_ALAN.test(email.slice(email.lastIndexOf("@") + 1));

/** Hesabın kendi adresine kod ve bilgi iletisi. Kullanıcı ekranda beklediği için süre sınırları kısadır. */
export function gmailKimlikPostasi({ kullanici, parola, baglanti = {} }) {
  const tasiyici = tasiyiciKur({ kullanici, parola, baglanti, connectionTimeout: 10 * 1000, greetingTimeout: 10 * 1000, socketTimeout: 15 * 1000 });
  return {
    async gonder({ to, subject, text, html }) {
      if (!gonderilebilirAdres(to)) throw Object.assign(new Error("adres uygun değil"), { code: "EENVELOPE", kalici: true, belirsiz: false });
      let y;
      try {
        y = await tasiyici.sendMail({
          from: { name: "BendeVar", address: kullanici },
          to: { name: "", address: to },
          envelope: { from: kullanici, to: [to] },
          headers: { "Auto-Submitted": "auto-generated" },
          subject,
          text,
          html,
        });
      } catch (hata) {
        throw hataCevir(hata);
      }
      if (!/^250\b/.test(y?.response ?? "") || y.accepted?.length !== 1 || y.rejected?.length) {
        throw Object.assign(new Error("kabul yanıtı yok"), { code: "NOT_ACCEPTED", kalici: false, belirsiz: true });
      }
    },
  };
}

/** @param baglanti yalnız testler verir (yerel sahte SMTP); ortam değişkeninden ayarlanamaz. */
export function gmailSaglayici({ kullanici, parola, alici, baglanti = {} }) {
  const tasiyici = tasiyiciKur({ kullanici, parola, baglanti });
  const alan = kullanici.slice(kullanici.lastIndexOf("@") + 1);
  return {
    ad: "gmail",
    async gonder({ idempotencyKey, replyTo, subject, text, html }) {
      const messageId = `<${idempotencyKey}@${alan}>`; // her denemede aynı
      let y;
      try {
        y = await tasiyici.sendMail({
          from: { name: "BendeVar İletişim Formu", address: kullanici },
          to: { name: "BendeVar Destek", address: alici },
          envelope: { from: kullanici, to: [alici] },
          ...(replyTo && SADE_ADRES.test(replyTo) ? { replyTo: { name: "", address: replyTo } } : {}),
          messageId,
          subject,
          text,
          html,
        });
      } catch (hata) {
        throw hataCevir(hata);
      }
      // messageId'yi Nodemailer döner, Gmail değil: tek başına kabul kanıtı sayılmaz.
      const kabul = /^250\b/.test(y?.response ?? "") && y.accepted?.length === 1 && !y.rejected?.length;
      if (!kabul) throw Object.assign(new Error("kabul yanıtı yok"), { code: "NOT_ACCEPTED", kalici: false, belirsiz: true });
      return { messageId };
    },
    /** Bağlanır ve giriş yapar; ileti GÖNDERMEZ (npm run email:check). */
    async denetle() {
      try {
        await tasiyici.verify();
      } catch (hata) {
        throw hataCevir(hata);
      }
    },
  };
}
