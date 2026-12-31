/* =====================================================================
   Parola özeti (backend/lib/password.js) · P04
   ---------------------------------------------------------------------
   Argon2id, Node'un yerleşik crypto.argon2 işleviyle (harici paket yok).
   Ayarlar OWASP Password Storage Cheat Sheet'in en düşük önerisi:
   19 MiB bellek, 2 tur, paralellik 1. Çıktı PHC biçiminde saklanır:
     $argon2id$v=19$m=19456,t=2,p=1$<tuz>$<özet>
   Ayar yükseltilirse eski özetler girişte yeniden hesaplanır (needsRehash).
   ===================================================================== */

import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

export const PAROLA_AYARI = Object.freeze({ memory: 19456, passes: 2, parallelism: 1, tagLength: 32 });
export const PAROLA_MIN = 12;
export const PAROLA_MAX = 128;

const b64 = (buf) => buf.toString("base64").replace(/=+$/, "");
const normalize = (parola) => String(parola).normalize("NFC");

async function hesapla(parola, tuz, ayar) {
  return argon2Async("argon2id", {
    message: Buffer.from(normalize(parola), "utf8"),
    nonce: tuz,
    memory: ayar.memory,
    passes: ayar.passes,
    parallelism: ayar.parallelism,
    tagLength: ayar.tagLength,
  });
}

export async function hashPassword(parola) {
  const tuz = randomBytes(16);
  const ozet = await hesapla(parola, tuz, PAROLA_AYARI);
  const a = PAROLA_AYARI;
  return `$argon2id$v=19$m=${a.memory},t=${a.passes},p=${a.parallelism}$${b64(tuz)}$${b64(ozet)}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** { ok, needsRehash } döner. Biçim bozuksa ok:false. */
export async function verifyPassword(parola, kayit) {
  const m = PHC.exec(kayit ?? "");
  if (!m) return { ok: false, needsRehash: false };
  const ayar = { memory: +m[1], passes: +m[2], parallelism: +m[3] };
  const beklenen = Buffer.from(m[5], "base64");
  if (beklenen.length < 16 || ayar.memory > 1 << 21 || ayar.passes > 20 || ayar.parallelism > 16) {
    return { ok: false, needsRehash: false };
  }
  const hesaplanan = await hesapla(parola, Buffer.from(m[4], "base64"), { ...ayar, tagLength: beklenen.length });
  const ok = timingSafeEqual(hesaplanan, beklenen);
  const needsRehash =
    ok &&
    (ayar.memory < PAROLA_AYARI.memory ||
      ayar.passes < PAROLA_AYARI.passes ||
      beklenen.length !== PAROLA_AYARI.tagLength);
  return { ok, needsRehash };
}

// Var olmayan hesapla girişte de aynı süre harcansın diye kullanılan sahte özet.
let sahteOzet;
export async function dummyVerify(parola) {
  sahteOzet ??= await hashPassword(randomBytes(24).toString("base64"));
  await verifyPassword(parola, sahteOzet);
  return { ok: false, needsRehash: false };
}

/** Parola kuralı: 12–128 karakter, en az 1 rakam ve 1 büyük harf; e-posta adresiyle aynı olamaz. Aynı kural: js/bv-api.js › parolaKurallari. */
export function passwordProblem(parola, email) {
  if (typeof parola !== "string" || parola.length === 0) return "Parolanı yaz.";
  const uzunluk = [...normalize(parola)].length;
  if (uzunluk < PAROLA_MIN) return `Parola en az ${PAROLA_MIN} karakter olmalı.`;
  if (uzunluk > PAROLA_MAX) return `Parola en fazla ${PAROLA_MAX} karakter olabilir.`;
  if (!/[0-9]/.test(parola)) return "Parolada en az 1 rakam olmalı.";
  if (!/\p{Lu}/u.test(normalize(parola))) return "Parolada en az 1 büyük harf olmalı.";
  if (email && normalize(parola).toLowerCase() === String(email).toLowerCase()) return "Parola e-posta adresinle aynı olamaz.";
  return "";
}
