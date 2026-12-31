/* =====================================================================
   İletişim formu yardımcıları (backend/lib/basvuru.js) · P14
   ---------------------------------------------------------------------
   - formBelirteci : imzalı, süreli form belirteci (çok hızlı gönderen betikleri eler).
   - sentetikMi    : gerçek kişiye ait olamayacak, ayrılmış alan adları (RFC 2606 / 6761).
   - basvuruKodu   : tahmin edilemeyen başvuru numarası (BV-XXXX-XXXX; 0/O, 1/I/L yok).
   - epostaKuyrugu : destek kutusuna bildirim kuyruğu (P15): iletişim formu ve hesap içi destek talepleri.
                     Sağlayıcı yoksa iş bekler.
                     "sent" = sağlayıcı iletiyi KABUL ETTİ; kutuya ulaştığının kanıtı değildir.

   Sağlayıcı: { ad, gonder({ idempotencyKey, replyTo, subject, text, html }) → Promise<{ messageId }> }
   Alıcı bu arayüzde yoktur; sağlayıcı kurulurken sunucu ayarından sabitlenir.
   Hata alanları: code, kalici (yeniden deneme boşuna), belirsiz (gitmiş olabilir; yinelenmez).
   ===================================================================== */

import { createHmac, randomBytes, randomInt } from "node:crypto";
import { destekVar } from "./destek-durum.js";
import { destekBildirimi, talepBildirimi } from "./eposta-sablon.js";
import { nowIso, safeEqual, sha256Hex } from "./util.js";

export const AYDINLATMA_SURUMU = "kvkk-2026-12-27-1";
export const KONULAR = Object.freeze({
  kiralama: "Kiralama", odeme: "Ödeme", hasar: "Hasar ve iade", hesap: "Hesap ve veriler", ilan: "İlan verme", oneri: "Öneri ve iş birliği",
});

export const TALEP_KONULARI = Object.freeze({
  account: "Hesap", listing: "İlan", rental: "Kiralama", payment: "Ödeme", damage: "Hasar ve kesinti", safety: "Güvenlik", other: "Diğer",
});

/** Sitede açılan talep konu kodunu, örnek kayıt konu adını taşır; ekranda ve süzgeçte ikisi aynı addır. */
export const konuAdi = (k) => TALEP_KONULARI[k] ?? k ?? "Belirtilmedi";
export const konuUyar = (kayit, aranan) => konuAdi(kayit) === konuAdi(aranan);

/* ---------- Form belirteci ---------- */
export const EN_AZ_SURE_MS = 3 * 1000;
export const BELIRTEC_OMRU_MS = 2 * 60 * 60 * 1000;

export function formBelirteci(anahtar = randomBytes(32)) {
  const imzala = (veri) => createHmac("sha256", anahtar).update(veri).digest("base64url");
  return {
    uret(simdiMs = Date.now()) {
      const veri = `${simdiMs}.${randomBytes(16).toString("base64url")}`;
      return `${veri}.${imzala(veri)}`;
    },
    /** "ok" | "gecersiz" | "erken" | "suresi_doldu" */
    denetle(belirtec, simdiMs = Date.now()) {
      const [zaman, rastgele, imza, ...fazla] = String(belirtec).split(".");
      if (fazla.length || !/^\d{13}$/.test(zaman) || !rastgele || !safeEqual(imza, imzala(`${zaman}.${rastgele}`))) return "gecersiz";
      const yas = simdiMs - Number(zaman);
      if (yas > BELIRTEC_OMRU_MS) return "suresi_doldu";
      return yas < EN_AZ_SURE_MS ? "erken" : "ok";
    },
    ozet: (belirtec) => sha256Hex(belirtec),
  };
}

/* ---------- Sentetik kayıt ---------- */
const AYRILMIS = /(?:^|\.)(?:test|example|invalid|localhost|example\.(?:com|net|org))$/;
export const sentetikMi = (eposta) => AYRILMIS.test(eposta.slice(eposta.lastIndexOf("@") + 1).toLowerCase());

/* ---------- Başvuru numarası ---------- */
const HARFLER = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function basvuruKodu() {
  const dort = () => Array.from({ length: 4 }, () => HARFLER[randomInt(HARFLER.length)]).join("");
  return `BV-${dort()}-${dort()}`;
}

/* ---------- E-posta kuyruğu (P14 → P15: destek kutusuna bildirim) ---------- */
const EN_COK_DENEME = 3;
const BEKLEME_MS = 5 * 60 * 1000;
const GECERLILIK_MS = 24 * 60 * 60 * 1000; // sağlayıcı sonradan bağlanırsa eski başvurular topluca gönderilmez
const TAKILDI_MS = 15 * 60 * 1000;

/** Bir iş tablosunun sorguları ve o işten ileti kuran işlev. Tablo adları koddan gelir, istekten değil. */
function isTuru(db, { tablo, kimlik, kosul, bekleyen, ileti }) {
  return {
    ileti,
    eskiler: db.prepare(`UPDATE ${tablo} SET status = 'failed', last_error = 'EXPIRED', updated_at = ?1 WHERE ${kosul} AND status = 'pending' AND queued_at < ?2`),
    takilan: db.prepare(`UPDATE ${tablo} SET status = 'failed', last_error = 'UNCERTAIN', updated_at = ?1 WHERE ${kosul} AND status = 'sending' AND updated_at < ?2`),
    bekleyen: db.prepare(`${bekleyen} AND j.status = 'pending' AND j.next_attempt_at <= ? ORDER BY j.id LIMIT 20`),
    al: db.prepare(`UPDATE ${tablo} SET status = 'sending', attempts = attempts + 1, provider = ?, updated_at = ? WHERE id = ? AND status = 'pending'`),
    gitti: db.prepare(`UPDATE ${tablo} SET status = 'sent', provider_message_id = ?, sent_at = ?, last_error = NULL, updated_at = ? WHERE id = ? AND status = 'sending'`),
    olmadi: db.prepare(`UPDATE ${tablo} SET status = ?, last_error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ? AND status = 'sending'`),
    yeniden: db.prepare(`UPDATE ${tablo} SET status = 'pending', attempts = 0, last_error = NULL, queued_at = ?1, next_attempt_at = ?1, updated_at = ?1
                          WHERE ${kosul} AND ${kimlik} = ?2 AND status = 'failed'`),
  };
}

export function epostaKuyrugu(db, { saglayici = null, log } = {}) {
  const basvuruEkle = db.prepare("INSERT INTO contact_email_jobs (message_id, kind, status, queued_at, next_attempt_at, created_at, updated_at) VALUES (?1, 'support_notification', 'pending', ?2, ?2, ?2, ?2)");
  const talepEkle = db.prepare("INSERT INTO support_email_jobs (ticket_id, status, queued_at, next_attempt_at, created_at, updated_at) VALUES (?1, 'pending', ?2, ?2, ?2, ?2)");
  const basvurular = isTuru(db, {
    tablo: "contact_email_jobs", kimlik: "message_id", kosul: "kind = 'support_notification'",
    bekleyen: `SELECT j.id, j.attempts, m.reference_code, m.topic, m.name, m.email, m.body, m.is_synthetic, m.created_at, ${destekVar(db) ? "m.subject, m.rental_number" : "NULL AS subject, NULL AS rental_number"}
                 FROM contact_email_jobs j JOIN contact_messages m ON m.id = j.message_id WHERE j.kind = 'support_notification'`,
    ileti: (i) => ({
      idempotencyKey: `destek-${i.reference_code.toLowerCase()}`,
      replyTo: i.is_synthetic ? null : i.email,
      ...destekBildirimi({
        kod: i.reference_code, konu: KONULAR[i.topic], baslik: i.subject, kiralama: i.rental_number, ad: i.name, eposta: i.email,
        mesaj: i.body, tarihIso: i.created_at, sentetik: i.is_synthetic === 1,
      }),
    }),
  });
  const talepler = isTuru(db, {
    tablo: "support_email_jobs", kimlik: "ticket_id", kosul: "1",
    bekleyen: `SELECT j.id, j.attempts, t.id AS talep, t.category, t.priority, t.subject, t.rental_id, t.created_at, u.email, p.display_name,
                      (SELECT m.body FROM support_ticket_messages m WHERE m.ticket_id = t.id AND m.is_staff = 0 AND m.body IS NOT NULL ORDER BY m.id LIMIT 1) AS body
                 FROM support_email_jobs j JOIN support_tickets t ON t.id = j.ticket_id JOIN users u ON u.id = t.user_id LEFT JOIN profiles p ON p.user_id = u.id
                WHERE u.status <> 'deleted'`,
    ileti: (i) => ({
      // Talep numarası veri tabanı sıfırlanınca yinelenebilir; açılış anı ileti numarasını benzersiz tutar
      idempotencyKey: `destek-talep-${i.talep}-${Date.parse(i.created_at).toString(36)}`,
      replyTo: sentetikMi(i.email) ? null : i.email,
      ...talepBildirimi({
        no: i.talep, konu: TALEP_KONULARI[i.category], oncelik: i.priority, baslik: i.subject, kiralama: i.rental_id, ad: i.display_name ?? "Adsız hesap",
        eposta: i.email, mesaj: i.body ?? "", tarihIso: i.created_at, sentetik: sentetikMi(i.email),
      }),
    }),
  });
  let suren = null;

  async function tur(simdiMs) {
    const sonuc = { sent: 0, failed: 0 };
    for (const s of [basvurular, talepler]) if (!(await turunuGonder(s, simdiMs, sonuc))) break;
    return sonuc;
  }

  /** @returns false: giriş reddedildi, bu turda başka ileti denenmez. */
  async function turunuGonder(s, simdiMs, sonuc) {
    const basla = performance.now();
    const an = (ek = 0) => nowIso(simdiMs + Math.round(performance.now() - basla) + ek);
    // Gönderim sırasında sunucu kapandıysa sonuç bilinmez: yinelenmez, çalışan karar verir.
    s.takilan.run(an(), an(-TAKILDI_MS));
    s.eskiler.run(an(), an(-GECERLILIK_MS));
    for (const i of s.bekleyen.all(an())) {
      if (!s.al.run(saglayici.ad, an(), i.id).changes) continue; // başka bir süreç aldı
      let y;
      try {
        y = await saglayici.gonder(s.ileti(i));
        if (typeof y?.messageId !== "string" || !y.messageId) throw Object.assign(new Error("ileti numarası yok"), { belirsiz: true });
      } catch (hata) {
        const deneme = i.attempts + 1;
        const kod = hata?.belirsiz ? "UNCERTAIN" : /^[A-Z0-9_]{1,40}$/.test(hata?.code ?? "") ? hata.code : "PROVIDER_ERROR";
        const bitti = Boolean(hata?.belirsiz || hata?.kalici || deneme >= EN_COK_DENEME);
        s.olmadi.run(bitti ? "failed" : "pending", kod, an(deneme * BEKLEME_MS), an(), i.id);
        log?.warn({ isId: i.id, kod, deneme, bitti }, "destek bildirimi gönderilemedi");
        sonuc.failed += 1;
        if (kod === "EAUTH") return false; // giriş reddedildi: aynı turda Gmail'e yeniden yüklenme
        continue;
      }
      s.gitti.run(y.messageId, an(), an(), i.id);
      sonuc.sent += 1;
    }
    return true;
  }

  return {
    bagli: Boolean(saglayici),
    /** Başvuruyla aynı işlemde çağrılır: kayıt varsa iş de vardır. */
    ekle(mesajId, { simdi }) {
      basvuruEkle.run(mesajId, simdi);
    },
    /** Destek talebiyle aynı işlemde çağrılır. */
    talepEkle(talepId, { simdi }) {
      talepEkle.run(talepId, simdi);
    },
    /** Yalnız başarısız işi yeniden sıraya koyar; gönderilmiş ya da süren işe dokunmaz. */
    yenidenDene: (mesajId, simdi = nowIso()) => basvurular.yeniden.run(simdi, mesajId).changes === 1,
    /** Aynı anda tek tur çalışır; süren varsa onun sonucu döner. */
    calistir(simdiMs = Date.now()) {
      if (!saglayici) return Promise.resolve({ sent: 0, failed: 0 });
      suren ??= tur(simdiMs).finally(() => { suren = null; });
      return suren;
    },
    /** Kapanışta süren gönderimin sonucu yazılsın diye beklenir. */
    bitir: async () => { await suren?.catch(() => {}); },
  };
}
