/* Örnek verili siteye gerçek hizmetleri bağlar: posta (Gmail), asistan (Gemini), sesli okuma (ElevenLabs), Google ile giriş.
   Değerler .env dosyasından yalnız bu sürece alınır; ekrana yazılmaz. Google yalnız Google Cloud'da kayıtlı
   adresi kabul eder: APP_ORIGIN + /api/auth/google/callback. Hesap bağlama (GOOGLE_LINKING), veri tabanı, yükleme klasörü ve ödeme ayarı da bilerek alınmaz. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

const ALINAN = /^(?:EMAIL_PROVIDER|EMAIL_DAILY_MAX|SMTP_USER|SMTP_APP_PASSWORD|SUPPORT_EMAIL|LLM_PROVIDER|GEMINI_API_KEY|GEMINI_MODEL|ASSISTANT_DAILY_MAX|ELEVENLABS_[A-Z_]+|GOOGLE_CLIENT_(?:ID|SECRET))$/;
const HIZMETLER = new Set(["generativelanguage.googleapis.com", "api.elevenlabs.io", "oauth2.googleapis.com"]);

export function baglantiAyarlari(proje) {
  const yol = path.join(proje, ".env");
  if (!existsSync(yol)) return {};
  return Object.fromEntries(Object.entries(parseEnv(readFileSync(yol, "utf8"))).filter(([k, v]) => ALINAN.test(k) && v));
}

/** Sunucunun dışarı isteği: yerel adresler ve bağlıysa yalnız yukarıdaki hizmetler. */
export function disIstekSuz(bagli) {
  const gercek = globalThis.fetch;
  globalThis.fetch = (u, o) => {
    const a = new URL(typeof u === "string" || u instanceof URL ? u : u.url);
    const izin = a.hostname === "localhost" || a.hostname === "127.0.0.1" || (bagli && a.protocol === "https:" && HIZMETLER.has(a.hostname));
    return izin ? gercek(u, o) : Promise.reject(new Error("Örnek sitede dış istek kapalı"));
  };
}
