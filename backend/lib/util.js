/* Küçük yardımcılar: zaman, belirteç, hata, denetim kaydı, e-posta */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const nowIso = (ms = Date.now()) => new Date(ms).toISOString();

/** Kriptografik rastgele belirteç (32 bayt, base64url, 43 karakter). */
export const newToken = () => randomBytes(32).toString("base64url");
export const sha256Hex = (metin) => createHash("sha256").update(String(metin)).digest("hex");

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function emailProblem(email) {
  if (!email) return "E-posta adresini yaz.";
  if (email.length > 254 || !EPOSTA.test(email)) return "E-posta adresi geçerli görünmüyor. Örnek: ad@ornek.com";
  return "";
}

/* ---------- Hata ---------- */

export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const validationError = (fields) =>
  new AppError(400, "VALIDATION", "Bazı alanlar eksik ya da hatalı.", fields);
export const notFound = (message = "Kayıt bulunamadı.") => new AppError(404, "NOT_FOUND", message);
export const authRequired = () => new AppError(401, "AUTH_REQUIRED", "Bu işlem için giriş yapman gerekiyor.");
export const forbidden = () => new AppError(403, "FORBIDDEN", "Bu işlem için yetkin yok.");
export const csrfError = () =>
  new AppError(403, "CSRF", "İstek doğrulanamadı. Sayfayı yenileyip yeniden dene.");
export const rateLimited = () =>
  new AppError(429, "RATE_LIMITED", "Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene.");

/** Alan hatalarını topla; en az bir hata varsa fırlat. */
export function throwIfProblems(sorunlar) {
  const dolu = Object.fromEntries(Object.entries(sorunlar).filter(([, v]) => v));
  if (Object.keys(dolu).length) throw validationError(dolu);
}

/* ---------- Denetim kaydı ---------- */

/** metadata'ya parola, belirteç, e-posta ya da adres YAZILMAZ. */
export function audit(db, { actorUserId = null, action, targetType = null, targetId = null, metadata = null }) {
  db.prepare(
    "INSERT INTO audit_events (actor_user_id, action, target_type, target_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(actorUserId, action, targetType, targetId, metadata ? JSON.stringify(metadata) : null, nowIso());
}

/* ---------- E-posta ---------- */

/**
 * Gerçek e-posta sağlayıcısı yok (P04 sandbox). development/test ortamında
 * ileti dev_mail_outbox tablosuna yazılır; üretimde gönderilmez ve uyarı
 * günlüğe düşer. Günlüğe alıcı ya da içerik yazılmaz.
 */
export function createMailer(db, config, log) {
  const ekle = db.prepare("INSERT INTO dev_mail_outbox (to_email, subject, body, created_at) VALUES (?, ?, ?, ?)");
  return {
    send({ to, subject, body }) {
      if (config.devMailbox) {
        ekle.run(to, subject, body, nowIso());
        log.info({ subject }, "Geliştirme posta kutusuna e-posta yazıldı");
      } else {
        log.warn({ subject }, "E-posta sağlayıcısı yapılandırılmadı; e-posta gönderilmedi");
      }
    },
  };
}

/** Yönetim aramaları için: Türkçe büyük/küçük harf ve aksan farkını kaldırır, noktalama kalır. SQL'de tr_ara(). */
export function trAra(metin) {
  return String(metin ?? "").toLocaleLowerCase("tr").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
}
/** tr_ara(sutun) LIKE ? ESCAPE '\\' için kalıp; boş aramada null. */
export const araKalibi = (q) => (q ? `%${trAra(q).replace(/[\\%_]/g, (c) => "\\" + c)}%` : null);
