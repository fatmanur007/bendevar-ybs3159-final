/* Test yardımcıları: geçici veri tabanı + gerçek HTTP sunucusu + çerezli istemci */

import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { openDatabase } from "../../database/database.js";
import { migrateUp } from "../../database/migrate.js";
import { seed } from "../../database/seed.js";
import { IMZA_BASLIGI, webhookImzala } from "../lib/odeme-simulasyon.js";
import { AYDINLATMA_SURUMU } from "../lib/basvuru.js";

import { DEMO_PAROLA } from "../../database/seed.js";
export { DEMO_PAROLA };

export function tempDir() {
  return mkdtempSync(path.join(os.tmpdir(), "bendevar-test-"));
}

/** Geçici dosya veri tabanı, göçler (+ isteğe bağlı tohum), port 0'da dinleyen sunucu. */
export async function startTestServer({ seed: tohum = true, env = {}, asistanSaglayici = null, kimlikPostasi = null, googleGetir = null, seslendirici = null } = {}) {
  const dizin = tempDir();
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_PATH: path.join(dizin, "test.sqlite"),
    LOG_LEVEL: "silent",
    RATE_LIMIT_AUTH_MAX: "1000",
    EMAIL_RESEND_SECONDS: "0",
    ...env,
  });
  const db = openDatabase(config.databasePath);
  migrateUp(db, { environment: config.nodeEnv });
  if (tohum) await seed(db, config);
  const app = await buildApp({ config, db, asistanSaglayici, kimlikPostasi, googleGetir, seslendirici });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return {
    app,
    db,
    config,
    base,
    agent: () => createAgent(base, config.cookie.name),
    async close() {
      await app.close();
      db.close();
      rmSync(dizin, { recursive: true, force: true });
    },
  };
}

/** Çerezi ve CSRF belirtecini kendisi taşıyan basit HTTP istemcisi. */
export function createAgent(base, cerezAdi = "bv_oturum") {
  let cerez = null;
  let csrf = null;
  async function istek(method, yol, { body, headers = {}, withCsrf = true } = {}) {
    const h = { ...headers };
    if (body !== undefined && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) h["content-type"] = "application/json";
    if (cerez) h.cookie = `${cerezAdi}=${cerez}`;
    if (csrf && withCsrf && !["GET", "HEAD"].includes(method)) h["x-csrf-token"] ??= csrf;
    const res = await fetch(base + yol, {
      method,
      headers: h,
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      redirect: "manual",
    });
    const setCookies = res.headers.getSetCookie();
    for (const c of setCookies) {
      const [ilk] = c.split(";");
      const esit = ilk.indexOf("=");
      if (ilk.slice(0, esit) === cerezAdi) cerez = ilk.slice(esit + 1) || null;
    }
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    if (json?.csrfToken) csrf = json.csrfToken;
    return { status: res.status, headers: res.headers, json, text, setCookies };
  }
  return {
    get: (y, o) => istek("GET", y, o),
    post: (y, b, o = {}) => istek("POST", y, { ...o, body: b }),
    patch: (y, b, o = {}) => istek("PATCH", y, { ...o, body: b }),
    put: (y, o) => istek("PUT", y, o),
    del: (y, o) => istek("DELETE", y, o),
    login: (email, password) => istek("POST", "/api/auth/login", { body: { email, password } }),
    get cookie() {
      return cerez;
    },
    set cookie(v) {
      cerez = v;
    },
    get csrf() {
      return csrf;
    },
    set csrf(v) {
      csrf = v;
    },
  };
}

/** Geliştirme posta kutusundaki son iletiden kodu (6 hane) çıkarır. */
export async function sonKod(base, email, konuParcasi) {
  const r = await fetch(`${base}/api/dev/mailbox?to=${encodeURIComponent(email)}`).then((x) => x.json());
  const ileti = r.messages.find((m) => !konuParcasi || m.subject.includes(konuParcasi));
  if (!ileti) return null;
  return ileti.body.match(/\n\n(\d{6})\n\n/)?.[1] ?? null;
}

/** Kayıtta zorunlu KVKK onayı (metin sürümüyle). */
export const KVKK = Object.freeze({ privacyNoticeRead: true, noticeVersion: AYDINLATMA_SURUMU });

/** Kayıt + doğrulama + giriş; giriş yapmış istemci döner. */
export async function yeniKullanici(sunucu, email, parola = "Uzun-ve-guvenli-parola-1", ad = "Test Kişi") {
  const a = sunucu.agent();
  const k = await a.post("/api/auth/register", { email, password: parola, displayName: ad, ...KVKK });
  if (k.status !== 202) throw new Error(`kayıt başarısız: ${k.status} ${k.text}`);
  const kod = await sonKod(sunucu.base, email, "doğrula");
  const d = await a.post("/api/auth/verify-email", { email, code: kod });
  if (d.status !== 200) throw new Error(`doğrulama başarısız: ${d.status} ${d.text}`);
  const g = await a.login(email, parola);
  if (g.status !== 200) throw new Error(`giriş başarısız: ${g.status} ${g.text}`);
  return a;
}

/** İlan onayı: karar yalnız operasyonda (POST /api/admin/listings/:id/decision). */
const yoneticiler = new WeakMap();
export async function ilanKarari(sunucu, id, action = "approve", reason) {
  let y = yoneticiler.get(sunucu);
  if (!y) {
    y = sunucu.agent();
    const g = await y.login("operasyon@demo.bendevar.test", DEMO_PAROLA);
    if (g.status !== 200) throw new Error(`operasyon girişi başarısız: ${g.status}`);
    yoneticiler.set(sunucu, y);
  }
  return y.post(`/api/admin/listings/${id}/decision`, { action, ...(reason ? { reason } : {}) });
}

/* ---------- P09: simülasyon ödemesi ---------- */

/** Ödeme niyeti açar; beklenen tutarları ayrıntıdan okur (istemcinin yaptığı gibi). */
export async function odemeBaslat(kiraci, id, { purpose = "rental", anahtar = randomBytes(16).toString("base64url"), tutar, depozito } = {}) {
  const k = (await kiraci.get(`/api/rentals/${id}`)).json?.rental;
  const yanit = await kiraci.post(`/api/rentals/${id}/payment/checkout`, {
    purpose,
    idempotencyKey: anahtar,
    expectedChargeKurus: tutar ?? (purpose === "rental" ? k.price.totalKurus : 0),
    expectedDepositKurus: depozito ?? k.price.depositKurus,
  });
  const token = yanit.json?.paymentPageUrl ? new URL(yanit.json.paymentPageUrl, "http://yerel").searchParams.get("token") : null;
  return { yanit, token, anahtar };
}

/** TEST ödeme sayfasında senaryo seçer ve tarayıcı dönüşünü (verify) taklit eder. */
export async function odemeYap(kiraci, id, { senaryo = "success", purpose = "rental" } = {}) {
  const b = await odemeBaslat(kiraci, id, { purpose });
  if (!b.token) throw new Error(`ödeme başlatılamadı: ${b.yanit.status} ${b.yanit.text}`);
  const t = await kiraci.post(`/api/sandbox/checkout/${b.token}/complete`, { scenario: senaryo });
  if (t.status !== 200) throw new Error(`senaryo uygulanamadı: ${t.status} ${t.text}`);
  const dogrulama = await kiraci.post(`/api/rentals/${id}/payment/verify`, {});
  return { ...b, dogrulama };
}

/** Sağlayıcı yerine imzalı webhook gönderir. */
export async function webhookGonder(sunucu, nesne, { gizli = sunucu.config.payments.webhookSecret, t = Date.now(), ham } = {}) {
  const govde = ham ?? JSON.stringify(nesne);
  const res = await fetch(`${sunucu.base}/api/payments/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", [IMZA_BASLIGI]: webhookImzala(gizli, govde, t) },
    body: govde,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text };
}
