/* =====================================================================
   BendeVar 2.0 — Yapılandırma (backend/config.js) · P04
   ---------------------------------------------------------------------
   Ortam değişkenlerini okur, doğrular ve dondurulmuş bir nesne döner.
   Oturum ve belirteçler rastgele üretilip özetle saklandığı için imza anahtarı
   gerekmez. Dışarıdan gelen tek hesap sırrı Gmail uygulama şifresidir (P15).
   İsimler: .env.example
   ===================================================================== */

import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROJE_KOKU = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Tarayıcıya sunulan iki klasör: site sayfaları ve CRM. Adresler klasör adını içermez (eşleme: backend/app.js). */
export const WEB_KOKU = path.join(PROJE_KOKU, "website");
export const CRM_KOKU = path.join(PROJE_KOKU, "crm");
export const ORTAMLAR = Object.freeze(["development", "test", "production"]);

function tamSayi(deger, varsayilan, ad, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (deger === undefined || deger === "") return varsayilan;
  const n = Number(deger);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${ad} ${min}–${max} arasında bir tam sayı olmalı (şu an: "${deger}").`);
  }
  return n;
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || "development";
  if (!ORTAMLAR.includes(nodeEnv)) {
    throw new Error(`NODE_ENV şunlardan biri olmalı: ${ORTAMLAR.join(", ")} (şu an: "${nodeEnv}").`);
  }
  const uretim = nodeEnv === "production";

  const host = env.HOST || "127.0.0.1";
  const port = tamSayi(env.PORT, 8765, "PORT", { max: 65535 });
  const appOrigin = (env.APP_ORIGIN || `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}`).replace(/\/$/, "");

  let databasePath = env.DATABASE_PATH;
  if (!databasePath) {
    if (uretim) throw new Error("Üretimde DATABASE_PATH açıkça verilmeli.");
    databasePath = nodeEnv === "test" ? ":memory:" : path.join(PROJE_KOKU, "database", "data", "bendevar-dev.sqlite");
  } else if (databasePath !== ":memory:") {
    databasePath = path.resolve(PROJE_KOKU, databasePath);
  }

  // Yüklenen ilan fotoğrafları: statik kökün DIŞINDA. Varsayılan: veri tabanının yanındaki uploads/.
  let uploadDir = env.UPLOAD_DIR ? path.resolve(PROJE_KOKU, env.UPLOAD_DIR) : null;
  if (!uploadDir) {
    if (uretim) throw new Error("Üretimde UPLOAD_DIR açıkça verilmeli.");
    uploadDir = databasePath === ":memory:" ? path.join(os.tmpdir(), "bendevar-yukleme-test") : path.join(path.dirname(databasePath), "uploads");
  }
  // Statik sunucu yalnız website/ ve crm/ altını verir; yükleme dizini oralarda (ve eski css/, js/, assets/ adlarında) olamaz.
  const yuklemeGoreli = path.relative(PROJE_KOKU, uploadDir).split(path.sep)[0];
  if (yuklemeGoreli === "" || ["website", "crm", "assets", "css", "js"].includes(yuklemeGoreli)) {
    throw new Error("UPLOAD_DIR herkese açık statik dizinlerden biri olamaz.");
  }

  if (uretim && !appOrigin.startsWith("https://")) {
    throw new Error("Üretimde APP_ORIGIN https:// ile başlamalı.");
  }

  // Yerelde localhost ve 127.0.0.1 aynı sunucuyu gösterir; ikisi de izinli köken.
  const izinliKokenler = new Set([appOrigin]);
  if (!uretim) {
    const u = new URL(appOrigin);
    for (const h of ["127.0.0.1", "localhost"]) izinliKokenler.add(`${u.protocol}//${h}${u.port ? ":" + u.port : ""}`);
  }

  // Arama motorları (P13): varsayılan kapalı. Demo ya da hazırlık ortamı yanlışlıkla dizine açılamaz.
  const dizin = env.SITE_INDEXABLE || "false";
  if (!["true", "false"].includes(dizin)) throw new Error(`SITE_INDEXABLE true ya da false olmalı (şu an: "${dizin}").`);
  if (dizin === "true" && !uretim) throw new Error("SITE_INDEXABLE=true yalnız üretimde verilebilir.");

  return Object.freeze({
    nodeEnv,
    siteIndexable: dizin === "true",
    isProduction: uretim,
    host,
    port,
    appOrigin,
    allowedOrigins: izinliKokenler,
    databasePath,
    uploadDir,
    logLevel: env.LOG_LEVEL || (nodeEnv === "test" ? "silent" : "info"),
    cookie: Object.freeze({
      name: uretim ? "__Host-bv_oturum" : "bv_oturum",
      secure: uretim,
    }),
    session: Object.freeze({
      ttlMs: 7 * 24 * 60 * 60 * 1000, // mutlak ömür: 7 gün
      idleMs: 24 * 60 * 60 * 1000, // hareketsizlik: 24 saat
    }),
    tokens: Object.freeze({
      codeMs: 5 * 60 * 1000, // e-postayla giden 6 haneli kodlar: hesap doğrulama ve parola sıfırlama
    }),
    // Kod e-postaları: adres başına bekleme ve saatlik sınır; günlük toplam Gmail kotasını korur.
    verification: Object.freeze({
      resendMs: tamSayi(env.EMAIL_RESEND_SECONDS, 60, "EMAIL_RESEND_SECONDS", { max: 3600 }) * 1000,
      hourlyMax: 5,
      addressDailyMax: 10,
      dailyMax: tamSayi(env.EMAIL_DAILY_MAX, 300, "EMAIL_DAILY_MAX", { min: 1, max: 2000 }),
    }),
    rateLimit: Object.freeze({
      authMax: tamSayi(env.RATE_LIMIT_AUTH_MAX, 10, "RATE_LIMIT_AUTH_MAX", { min: 1, max: 10000 }),
      authWindowMs: 60 * 1000,
      contactMax: tamSayi(env.RATE_LIMIT_CONTACT_MAX, 8, "RATE_LIMIT_CONTACT_MAX", { min: 1, max: 10000 }), // 10 dakikada
      loginFailMax: 5,
      loginFailWindowMs: 15 * 60 * 1000,
    }),
    // Platform komisyonu: yeni kiralamalar için %10 (P16; önce %12'ydi). TEK merkez burasıdır. Her kiralama
    // talep anındaki oranı kendi satırında saklar: oran değişse de geçmiş kayıtlar değişmez.
    commissionRateBp: tamSayi(env.COMMISSION_RATE_BP, 1000, "COMMISSION_RATE_BP", { max: 10000 }),
    syntheticLive: nodeEnv === "development", // CRM'in sentetik verisi bugüne kadar ilerler; testlerde ders kapsamında sabit kalır
    devMailbox: !uretim,
    email: epostaAyarlari(env, nodeEnv),
    payments: odemeAyarlari(env, uretim),
    assistant: asistanAyarlari(env, nodeEnv),
    speech: sesAyarlari(env, nodeEnv),
    google: googleAyarlari(env),
    twoFactor: ikiAdimAyarlari(env),
    projectRoot: PROJE_KOKU,
    webRoot: WEB_KOKU,
    crmRoot: CRM_KOKU,
  });
}

/**
 * E-posta: hesap doğrulama ve parola sıfırlama kodu (hesabın kendi adresine) ve P15 destek kutusu bildirimi. Varsayılan kapalı.
 *   EMAIL_PROVIDER      none | gmail
 *   SMTP_USER           gönderen Gmail hesabı
 *   SMTP_APP_PASSWORD   16 harfli uygulama şifresi (hesap parolası değil)
 *   SUPPORT_EMAIL       destek bildiriminin tek alıcısı. Üretim dışında SMTP_USER ile aynı olmak zorunda: denemede başka kutuya ileti gidemez.
 * Hata metinleri alanın DEĞERİNİ yazmaz: şifre yanlış alana yapıştırılmış olabilir.
 */
function epostaAyarlari(env, nodeEnv) {
  const saglayici = (env.EMAIL_PROVIDER ?? "").trim().toLowerCase() || "none"; // "Gmail" de kabul
  if (!["none", "gmail"].includes(saglayici)) throw new Error("EMAIL_PROVIDER şunlardan biri olmalı: none, gmail.");
  if (saglayici === "none") return Object.freeze({ provider: "none" });
  if (nodeEnv === "test") throw new Error("Test ortamında EMAIL_PROVIDER=gmail olamaz: otomatik testler gerçek e-posta göndermez.");

  const adres = (ad) => {
    const d = (env[ad] ?? "").trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(d)) throw new Error(`${ad} geçerli bir e-posta adresi olmalı.`);
    return d;
  };
  const user = adres("SMTP_USER");
  const supportTo = adres("SUPPORT_EMAIL");
  const parola = (env.SMTP_APP_PASSWORD ?? "").replace(/\s/g, ""); // Google şifreyi dörtlü gruplar hâlinde gösterir
  if (!/^[a-z]{16}$/i.test(parola)) throw new Error("SMTP_APP_PASSWORD 16 harfli Gmail uygulama şifresi olmalı (hesap parolası değil).");
  if (nodeEnv !== "production" && supportTo !== user) {
    throw new Error("Üretim dışında SUPPORT_EMAIL ile SMTP_USER aynı olmalı: destek bildirimi denemede yalnız destek kutusuna gönderilir.");
  }
  // Şifre düz alan değil, işlev: yapılandırma günlüğe ya da JSON'a yazılırsa görünmez.
  return Object.freeze({ provider: "gmail", user, supportTo, parolaAl: () => parola });
}

/**
 * Gmail (Google) ile giriş. İki değer birlikte verilir; ikisi de boşsa seçenek kapalıdır ve arayüz bunu söyler.
 *   GOOGLE_CLIENT_ID      Google Cloud › OAuth istemci kimliği (Web uygulaması)
 *   GOOGLE_CLIENT_SECRET  aynı istemcinin gizli anahtarı
 *   GOOGLE_LINKING        "on" ise Ayarlar'da hesap bağlama da açılır; boşsa yalnız giriş çalışır (A03)
 * Google tarafındaki yetkili yönlendirme adresi: APP_ORIGIN + /api/auth/google/callback
 */
function googleAyarlari(env) {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const gizli = (env.GOOGLE_CLIENT_SECRET ?? "").trim();
  if (!clientId && !gizli) return Object.freeze({ enabled: false, linking: false });
  if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(clientId)) throw new Error("GOOGLE_CLIENT_ID …apps.googleusercontent.com ile biten istemci kimliği olmalı.");
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(gizli)) throw new Error("GOOGLE_CLIENT_SECRET eksik ya da biçimi hatalı.");
  return Object.freeze({ enabled: true, linking: (env.GOOGLE_LINKING ?? "").trim().toLowerCase() === "on", clientId, gizliAl: () => gizli }); // düz alan değil: JSON'a ve günlüğe yazılmaz
}

/**
 * İki adımlı doğrulama (A02). Boşsa özellik kapalıdır ve arayüz bunu söyler.
 *   TWO_FACTOR_KEY   32 bayt, base64 (kullanıcıların gizli anahtarlarını şifreler; değişirse eski kurulumlar okunamaz)
 */
function ikiAdimAyarlari(env) {
  const ham = (env.TWO_FACTOR_KEY ?? "").trim();
  if (!ham) return Object.freeze({ enabled: false });
  const anahtar = Buffer.from(ham, "base64");
  if (!/^[A-Za-z0-9+/_-]{43}=?$/.test(ham) || anahtar.length !== 32) throw new Error("TWO_FACTOR_KEY 32 baytlık base64 anahtar olmalı.");
  return Object.freeze({ enabled: true, anahtarAl: () => anahtar }); // düz alan değil: JSON'a ve günlüğe yazılmaz
}

/**
 * Asistan (P17). Anahtar yalnız sunucuda durur; istemci JavaScript'ine, masaüstü uygulamasına ve günlüğe girmez.
 *   LLM_PROVIDER        none | simulation | gemini (geliştirme varsayılanı: simulation; test ve üretim: none)
 *   GEMINI_API_KEY      Google AI Studio anahtarı
 *   GEMINI_MODEL        metin modeli
 *   ASSISTANT_DAILY_MAX bütün kullanıcılar için günlük model isteği sınırı (kota ve maliyet koruması)
 * Hata metinleri anahtarın DEĞERİNİ yazmaz.
 */
function asistanAyarlari(env, nodeEnv) {
  const provider = (env.LLM_PROVIDER ?? "").trim().toLowerCase() || (nodeEnv === "development" ? "simulation" : "none");
  if (!["none", "simulation", "gemini"].includes(provider)) throw new Error("LLM_PROVIDER şunlardan biri olmalı: none, simulation, gemini.");
  const dailyMax = tamSayi(env.ASSISTANT_DAILY_MAX, 300, "ASSISTANT_DAILY_MAX", { min: 1, max: 100000 });
  if (provider === "simulation" && nodeEnv === "production") throw new Error("Üretimde simülasyon asistanı açılamaz: kullanıcılar gerçek yapay zekâ sanabilir.");
  if (provider !== "gemini") return Object.freeze({ provider, dailyMax });
  if (nodeEnv === "test") throw new Error("Test ortamında LLM_PROVIDER=gemini olamaz: otomatik testler gerçek model çağırmaz.");
  const anahtar = (env.GEMINI_API_KEY ?? "").trim();
  if (!/^[A-Za-z0-9._-]{20,200}$/.test(anahtar)) throw new Error("LLM_PROVIDER=gemini için GEMINI_API_KEY gerekli (boş ya da biçimi hatalı).");
  const model = (env.GEMINI_MODEL ?? "").trim() || "gemini-3.6-flash";
  if (!/^gemini-[a-z0-9.-]{2,60}$/.test(model)) throw new Error("GEMINI_MODEL geçerli bir Gemini model adı olmalı.");
  return Object.freeze({ provider, dailyMax, model, anahtarAl: () => anahtar }); // düz alan değil: JSON'a ve günlüğe yazılmaz
}

/**
 * Asistanın sesli okuması (ElevenLabs). Anahtar boşsa kapalıdır; arayüz tarayıcının kendi Türkçe sesini kullanır.
 *   ELEVENLABS_API_KEY    yalnız sunucuda durur
 *   ELEVENLABS_VOICE_ID   boşsa hesaptaki seslerden seçilir
 *   ELEVENLABS_MODEL      varsayılan: eleven_v4
 *   ELEVENLABS_DAILY_CHARS  günlük karakter sınırı (kota koruması)
 */
function sesAyarlari(env, nodeEnv) {
  const anahtar = (env.ELEVENLABS_API_KEY ?? "").trim();
  if (!anahtar) return Object.freeze({ enabled: false });
  if (nodeEnv === "test") throw new Error("Test ortamında ELEVENLABS_API_KEY olamaz: otomatik testler gerçek hizmeti çağırmaz.");
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(anahtar)) throw new Error("ELEVENLABS_API_KEY biçimi hatalı.");
  const voiceId = (env.ELEVENLABS_VOICE_ID ?? "").trim() || null;
  if (voiceId && !/^[A-Za-z0-9]{10,40}$/.test(voiceId)) throw new Error("ELEVENLABS_VOICE_ID biçimi hatalı.");
  const model = (env.ELEVENLABS_MODEL ?? "").trim() || "eleven_v4";
  if (!/^eleven_[a-z0-9_]{2,40}$/.test(model)) throw new Error("ELEVENLABS_MODEL geçerli bir model adı olmalı.");
  const dailyChars = tamSayi(env.ELEVENLABS_DAILY_CHARS, 3000, "ELEVENLABS_DAILY_CHARS", { min: 100, max: 1000000 });
  return Object.freeze({ enabled: true, voiceId, model, dailyChars, anahtarAl: () => anahtar }); // düz alan değil: JSON'a ve günlüğe yazılmaz
}

/**
 * Ödeme (P09). Yalnız TEST etiketli simülasyon sağlayıcısı vardır; gerçek ödeme kuruluşu,
 * canlı anahtar ve gerçek tahsilat açık onay ister (docs/v2/p09-odeme.md).
 *   PAYMENT_PROVIDER         none | simulation (geliştirme/test varsayılanı: simulation; üretim: none)
 *   PAYMENT_WEBHOOK_SECRET   webhook imza anahtarı; verilmezse süreç başına rastgele üretilir
 *   COMMISSION_VAT_BP        komisyonun içindeki KDV oranı (varsayım; mali onay gerekir)
 *   SIM_PROVIDER_FEE_BP / SIM_PROVIDER_FEE_FIXED_KURUS  simülasyon ödeme kuruluşu ücreti (TEST varsayımı)
 */
function odemeAyarlari(env, uretim) {
  const saglayici = env.PAYMENT_PROVIDER || (uretim ? "none" : "simulation");
  if (!["none", "simulation"].includes(saglayici)) {
    throw new Error(`PAYMENT_PROVIDER şunlardan biri olmalı: none, simulation (şu an: "${saglayici}").`);
  }
  if (uretim && saglayici === "simulation") {
    throw new Error("Üretimde simülasyon ödeme sağlayıcısı açılamaz: kullanıcılar gerçek ödeme yaptığını sanabilir.");
  }
  const gizli = env.PAYMENT_WEBHOOK_SECRET || "";
  if (gizli && gizli.length < 32) throw new Error("PAYMENT_WEBHOOK_SECRET en az 32 karakter olmalı.");
  return Object.freeze({
    provider: saglayici,
    webhookSecret: gizli || randomBytes(32).toString("hex"),
    commissionVatBp: tamSayi(env.COMMISSION_VAT_BP, 2000, "COMMISSION_VAT_BP", { max: 10000 }),
    simFeeBp: tamSayi(env.SIM_PROVIDER_FEE_BP, 250, "SIM_PROVIDER_FEE_BP", { max: 2000 }),
    simFeeFixedKurus: tamSayi(env.SIM_PROVIDER_FEE_FIXED_KURUS, 25, "SIM_PROVIDER_FEE_FIXED_KURUS", { max: 10000 }),
  });
}
