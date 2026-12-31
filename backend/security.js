/* =====================================================================
   Güvenlik katmanı (backend/security.js) · P04
   ---------------------------------------------------------------------
   - Güvenlik başlıkları (@fastify/helmet) ve CSP
   - Oturum: çerezdeki belirteç → sessions tablosu (yalnız SHA-256 özeti)
   - CSRF: Origin / Sec-Fetch-Site denetimi + oturuma bağlı X-CSRF-Token
   - Yetki: requireUser, requireRoles (rotalarda preHandler olarak)
   ===================================================================== */

import helmet from "@fastify/helmet";
import { AppError, authRequired, csrfError, forbidden, newToken, nowIso, safeEqual, sha256Hex } from "./lib/util.js";

// Sayfalardaki tek satır içi betik: document.documentElement.classList.add("js");
// Değişirse özet de değişmeli; backend/test/static.test.js bunu bütün HTML dosyalarında denetler.
export const SATIR_ICI_BETIK_OZETLERI = Object.freeze(["sha256-WZRJfWvsnNCPcxzZwvyhovnZGqhZaC+8gPGPRbx6wTk="]);

const GUVENLI_YONTEMLER = new Set(["GET", "HEAD", "OPTIONS"]);

export async function installSecurity(app, { config, db }) {
  await app.register(helmet, {
    global: true,
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'", ...SATIR_ICI_BETIK_OZETLERI.map((h) => `'${h}'`)],
        "style-src": ["'self'"],
        "style-src-attr": ["'unsafe-inline'"], // yalnız style="--değişken: …" öznitelikleri
        // Harita karoları: OpenStreetMap standart karo sunucusu (P05, kullanıcı onaylı).
        // Karo istekleri yalnız site kökünü Referer olarak gönderir (js/arama.js › referrerPolicy).
        "img-src": ["'self'", "data:", "https://tile.openstreetmap.org"],
        "font-src": ["'self'"],
        "media-src": ["'self'"],
        "connect-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        ...(config.isProduction ? { "upgrade-insecure-requests": [] } : {}),
      },
    },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: config.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
  });

  /* ---------- Oturum ---------- */
  const oturumBul = db.prepare(`
    SELECT s.id, s.user_id, s.csrf_token, s.expires_at, s.last_seen_at,
           u.email, u.status, u.email_verified_at, p.display_name
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN profiles p ON p.user_id = u.id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL`);
  const oturumKapat = db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL");
  const oturumDokun = db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?");
  const rolleriBul = db.prepare("SELECT role FROM user_roles WHERE user_id = ? ORDER BY role");

  app.decorateRequest("session", null);
  app.decorateRequest("user", null);

  app.addHook("onRequest", async (req) => {
    if (!req.url.startsWith("/api/") && !yonetimSayfasi(req.url)) return;
    const belirtec = req.cookies?.[config.cookie.name];
    if (typeof belirtec !== "string" || belirtec.length < 20 || belirtec.length > 100) return;
    const s = oturumBul.get(sha256Hex(belirtec));
    if (!s) return;
    const simdi = Date.now();
    const gecersiz =
      Date.parse(s.expires_at) <= simdi ||
      simdi - Date.parse(s.last_seen_at) > config.session.idleMs ||
      s.status !== "active" ||
      !s.email_verified_at;
    if (gecersiz) {
      oturumKapat.run(nowIso(simdi), s.id);
      return;
    }
    if (simdi - Date.parse(s.last_seen_at) > 60 * 1000) oturumDokun.run(nowIso(simdi), s.id);
    req.session = { id: s.id, csrfToken: s.csrf_token };
    req.user = {
      id: s.user_id,
      email: s.email,
      displayName: s.display_name,
      emailVerified: true,
      roles: rolleriBul.all(s.user_id).map((r) => r.role),
    };
  });

  /* ---------- API ortak başlıklar ---------- */
  app.addHook("onSend", async (req, reply, payload) => {
    // Varsayılan no-store; bir uç bilinçli olarak önbellek başlığı koyduysa (ör. /api/areas, yayındaki ilan fotoğrafı) o kalır.
    if (req.url.startsWith("/api/") && !reply.hasHeader("cache-control")) reply.header("Cache-Control", "no-store");
    if (yonetimSayfasi(req.url)) reply.header("Cache-Control", "no-store"); // çıkıştan sonra geri tuşu eski sayfayı göstermesin
    return payload;
  });

  /* ---------- CSRF: köken denetimi (bütün durum değiştiren API istekleri) ---------- */
  app.addHook("onRequest", async (req) => {
    if (!req.url.startsWith("/api/") || GUVENLI_YONTEMLER.has(req.method)) return;
    const koken = req.headers.origin;
    // Üretimde yalnız APP_ORIGIN. Yerelde ayrıca isteğin geldiği adres (port 0 ile açılan test sunucusu, başka port).
    const yerelAyniKoken = !config.isProduction && koken === `http://${req.headers.host}`;
    if (koken !== undefined && !config.allowedOrigins.has(koken) && !yerelAyniKoken) throw csrfError();
    const site = req.headers["sec-fetch-site"];
    if (site !== undefined && site !== "same-origin" && site !== "none") throw csrfError();
  });
}

/* ---------- Oturum yardımcıları ---------- */

export function createSessionStore({ config, db }) {
  const ekle = db.prepare(`INSERT INTO sessions (user_id, token_hash, csrf_token, user_agent, created_at, last_seen_at, expires_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const kapat = db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL");
  const hepsiniKapat = db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?");
  // A02 · Ayarlar › Aktif oturumlar. Geçerlilik koşulu yukarıdaki oturum denetimiyle aynıdır.
  const acikOlanlar = db.prepare(`SELECT id, user_agent, created_at, last_seen_at FROM sessions
                                   WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? AND last_seen_at >= ?
                                   ORDER BY last_seen_at DESC, id DESC LIMIT 50`);
  const kendiniKapat = db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL");
  const cerezAyari = (maxAge) => ({
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookie.secure,
    maxAge,
  });

  return {
    /** Yeni oturum açar, çerezi yazar; ham belirteç yalnız çerezde kalır. */
    create(reply, userId, userAgent) {
      const belirtec = newToken();
      const csrf = newToken();
      const simdi = Date.now();
      ekle.run(
        userId,
        sha256Hex(belirtec),
        csrf,
        userAgent ? String(userAgent).slice(0, 200) : null,
        nowIso(simdi),
        nowIso(simdi),
        nowIso(simdi + config.session.ttlMs),
      );
      reply.setCookie(config.cookie.name, belirtec, cerezAyari(Math.floor(config.session.ttlMs / 1000)));
      return csrf;
    },
    revoke(sessionId) {
      kapat.run(nowIso(), sessionId);
    },
    /** Kullanıcının bütün oturumlarını kapatır; exceptId verilirse o oturum kalır. */
    revokeAll(userId, exceptId = null) {
      hepsiniKapat.run(nowIso(), userId, exceptId);
    },
    /** Kullanıcının geçerli oturumları. Belirteç özeti ve CSRF belirteci bilerek seçilmez. */
    list(userId) {
      const simdi = Date.now();
      return acikOlanlar.all(userId, nowIso(simdi), nowIso(simdi - config.session.idleMs));
    },
    /** Yalnız kullanıcının kendi oturumunu kapatır; başkasının numarasıyla false döner. */
    revokeOwn(sessionId, userId) {
      return kendiniKapat.run(nowIso(), sessionId, userId).changes === 1;
    },
    clearCookie(reply) {
      reply.clearCookie(config.cookie.name, cerezAyari(0));
    },
  };
}

/* ---------- Yetki ---------- */

function csrfDenetle(req) {
  if (GUVENLI_YONTEMLER.has(req.method)) return;
  if (!safeEqual(req.headers["x-csrf-token"], req.session.csrfToken)) throw csrfError();
}

export async function requireUser(req) {
  if (!req.user) throw authRequired();
  csrfDenetle(req);
}

/** CRM ve yönetim sayfaları (/crm, /crm/…, /yonetim.html); kodlanmış ya da büyük harfli yazım da sayılır. */
export function yonetimSayfasi(url) {
  let y = url.split("?")[0];
  try { y = decodeURIComponent(y); } catch { return false; } // bozuk adres zaten sunulmaz
  return /^\/+(?:crm(?:\/|$)|yonetim\.html$)/i.test(y);
}

export function requireRoles(...roller) {
  const denetle = async (req) => {
    if (!req.user) throw authRequired();
    csrfDenetle(req);
    if (!req.user.roles.some((r) => roller.includes(r))) throw forbidden();
  };
  denetle.roller = Object.freeze([...roller]); // P18-F2: erişim matrisi bu bilgiden üretilir
  return denetle;
}

/**
 * P18-F2: rol korumalı uçların listesi. Rotalar kaydolurken toplanır; elle yazılmaz.
 * Kök uygulamaya rotalardan ÖNCE eklenir; alt bağlamlar kancayı devralır.
 * Bir uçta requireRoles yoksa listede yer almaz (girişsiz ya da yalnız giriş isteyen uçlar).
 */
export function yetkiKaydi(app) {
  const liste = [];
  app.addHook("onRoute", (r) => {
    const koruma = [r.preHandler].flat().find((f) => typeof f === "function" && f.roller);
    if (!koruma) return;
    for (const yontem of [r.method].flat()) if (yontem !== "HEAD") liste.push(Object.freeze({ method: yontem, path: r.url, roles: koruma.roller }));
  });
  return liste;
}

export { AppError };
