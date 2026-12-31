/* =====================================================================
   Hesap güvenliği uçları (backend/routes/me-guvenlik.js) · A02 · /api/me altında
   ---------------------------------------------------------------------
   GET    /security                 Google bağlantısı ve iki adım durumu
   GET    /sessions                 yalnız kendi açık oturumların
   DELETE /sessions/:id             kendi oturumlarından birini kapat
   POST   /sessions/close-others    bu oturum dışındakileri kapat
   POST   /export                   verilerimin kopyası (parola ister)
   GET    /closure-check            hesabı kapatmaya engel olan süren işler (yalnız okur)
   POST   /google/link|unlink       (parola ister)
   POST   /two-factor/setup|enable|disable|recovery-codes
   - Hepsi oturum, durum değiştirenler X-CSRF-Token da ister (requireUser).
   - Yanıtlarda oturum belirteci, özeti, CSRF belirteci ve ham tarayıcı kimliği yer almaz.
   - Parola isteyen uçlarda kullanıcı başına yanlış deneme sınırı vardır.
   ===================================================================== */

import { cihazOzeti } from "../lib/cihaz.js";
import { hesapHaberi } from "../lib/eposta-sablon.js";
import { GOOGLE_SURE_MS } from "../lib/google-giris.js";
import { verifyPassword } from "../lib/password.js";
import { AppError, audit, notFound, rateLimited, throwIfProblems } from "../lib/util.js";
import { veriKopyasi } from "../lib/veri-kopyasi.js";
import { requireUser } from "../security.js";
import { createThrottle } from "./auth.js";

const S = (maxLength) => ({ type: "string", maxLength });
const govde = (props) => ({ body: { type: "object", additionalProperties: false, required: Object.keys(props), properties: props } });
const KIMLIK = { params: { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } } };

export async function meGuvenlikRoutes(app, { ctx }) {
  const { config, db, sessions, dogrulama, ikiAdim, googleBag } = ctx;
  const google = ctx.google ?? null;
  app.addHook("preHandler", requireUser);

  const kisiyeSinir = (max, timeWindow) => ({ rateLimit: { max, timeWindow, keyGenerator: (req) => (req.user ? `u${req.user.id}` : req.ip) } });
  const dakikalik = kisiyeSinir(Math.max(30, config.rateLimit.authMax), 60 * 1000);
  const parolali = kisiyeSinir(config.rateLimit.authMax, config.rateLimit.authWindowMs);
  const yanlislar = createThrottle({ max: config.rateLimit.loginFailMax, windowMs: config.rateLimit.loginFailWindowMs });

  const st = {
    kullanici: db.prepare("SELECT email, password_hash FROM users WHERE id = ?"),
    sureni: db.prepare(`SELECT count(*) AS n FROM rentals WHERE ?1 IN (renter_id, owner_id) AND status IN ('approved', 'confirmed', 'in_progress')`),
    bekleyen: db.prepare("SELECT count(*) AS n FROM rentals WHERE ?1 IN (renter_id, owner_id) AND status = 'pending'"),
    anlasmazlik: db.prepare("SELECT count(*) AS n FROM rentals WHERE ?1 IN (renter_id, owner_id) AND dispute_status = 'open'"),
    hasar: db.prepare(`SELECT count(*) AS n FROM damage_reports d JOIN rentals r ON r.id = d.rental_id
                        WHERE ?1 IN (r.renter_id, r.owner_id)
                          AND (d.status = 'open' OR EXISTS (SELECT 1 FROM deposit_claims c WHERE c.damage_report_id = d.id AND c.status = 'proposed'))`),
    para: db.prepare(`SELECT
        (SELECT count(*) FROM payments p JOIN rentals r ON r.id = p.rental_id WHERE ?1 IN (r.renter_id, r.owner_id) AND p.status = 'processing')
      + (SELECT count(*) FROM deposits d JOIN rentals r ON r.id = d.rental_id WHERE ?1 IN (r.renter_id, r.owner_id) AND d.status = 'held')
      + (SELECT count(*) FROM refunds f JOIN payments p ON p.id = f.payment_id JOIN rentals r ON r.id = p.rental_id WHERE ?1 IN (r.renter_id, r.owner_id) AND f.status = 'pending')
      + (SELECT count(*) FROM payouts WHERE owner_id = ?1 AND status IN ('pending', 'on_hold', 'released')) AS n`),
  };
  const kopya = veriKopyasi(db);
  const kayit = (req, action, metadata) => audit(db, { actorUserId: req.user.id, action, targetType: "user", targetId: req.user.id, metadata });

  /** İşlemden önce parolayı yeniden sorar. Beş yanlıştan sonra 15 dakika kapanır. */
  async function parolaIste(req) {
    const k = `p${req.user.id}`;
    if (yanlislar.locked(k)) throw rateLimited();
    const { ok } = await verifyPassword(req.body.password, st.kullanici.get(req.user.id).password_hash);
    if (!ok) {
      yanlislar.fail(k);
      kayit(req, "auth.reauth_failed");
      throwIfProblems({ password: "Parolan doğru değil." });
    }
    yanlislar.clear(k);
  }
  const haberVer = (req, konu, metin) => dogrulama.bildir(req.user.email, hesapHaberi({ konu, metin }));

  app.get("/security", async (req) => ({
    google: { available: Boolean(google) && googleBag.hazir, ...googleBag.durum(req.user.id) },
    twoFactor: ikiAdim.durum(req.user.id),
  }));

  /* ---------- Oturumlar ---------- */
  app.get("/sessions", { config: dakikalik }, async (req) => ({
    sessions: sessions.list(req.user.id)
      .map((s) => ({ id: s.id, current: s.id === req.session.id, device: cihazOzeti(s.user_agent), createdAt: s.created_at, lastSeenAt: s.last_seen_at }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
  }));

  app.delete("/sessions/:id", { config: dakikalik, schema: KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    if (id === req.session.id) throw new AppError(409, "CURRENT_SESSION", "Bu cihazdaki oturumu buradan kapatamazsın. Menüdeki Çıkış yap'ı kullan.");
    if (!sessions.revokeOwn(id, req.user.id)) throw notFound("Bu oturum zaten kapalı.");
    kayit(req, "auth.session_revoked");
    return reply.code(204).send();
  });

  app.post("/sessions/close-others", { config: dakikalik }, async (req) => {
    const adet = sessions.list(req.user.id).filter((s) => s.id !== req.session.id).length;
    sessions.revokeAll(req.user.id, req.session.id);
    if (adet) kayit(req, "auth.sessions_revoked", { count: adet });
    return { closed: adet };
  });

  /* ---------- Verilerimin kopyası ---------- */
  app.post("/export", { config: kisiyeSinir(5, 60 * 60 * 1000), schema: govde({ password: S(1024) }) }, async (req, reply) => {
    await parolaIste(req);
    kayit(req, "account.exported");
    const gun = new Date().toISOString().slice(0, 10);
    return reply.type("application/json; charset=utf-8").header("Content-Disposition", `attachment; filename="bendevar-verilerim-${gun}.json"`).send(kopya(req.user.id));
  });

  /* ---------- Hesabı kapatma: yalnız durum gösterir, hiçbir şeyi değiştirmez ---------- */
  app.get("/closure-check", { config: dakikalik }, async (req) => {
    const n = (s) => s.get(req.user.id).n;
    return { activeRentals: n(st.sureni), pendingRequests: n(st.bekleyen), openDisputes: n(st.anlasmazlik), openDamageReports: n(st.hasar), unsettledPayments: n(st.para) };
  });

  /* ---------- Google bağlantısı ---------- */
  const googleGerek = () => { if (!google || !googleBag.hazir) throw new AppError(409, "NOT_AVAILABLE", "Google bağlantısı bu sitede henüz açık değil."); };
  app.post("/google/link", { config: parolali, schema: govde({ password: S(1024) }) }, async (req, reply) => {
    googleGerek();
    await parolaIste(req); // geçerli bir parolası olduğu da böylece kesinleşir: bağlantı kalkınca hesabına girebilir
    const { adres, state } = google.baslat("", { bagla: req.user.id });
    reply.setCookie("bv_google", state, { path: "/api/auth/google", httpOnly: true, sameSite: "lax", secure: config.cookie.secure, maxAge: GOOGLE_SURE_MS / 1000 });
    return { url: adres };
  });
  app.post("/google/unlink", { config: parolali, schema: govde({ password: S(1024) }) }, async (req) => {
    if (!googleBag.hazir) googleGerek();
    await parolaIste(req);
    if (!googleBag.kaldir(req.user.id)) throw notFound("Bağlı bir Google hesabı yok.");
    kayit(req, "auth.google_unlinked");
    haberVer(req, "Google bağlantısı kaldırıldı", "Hesabındaki Google bağlantısı az önce kaldırıldı.");
    return { google: { available: Boolean(google), ...googleBag.durum(req.user.id) } };
  });

  /* ---------- İki adımlı doğrulama ---------- */
  const ikiGerek = () => { if (!ikiAdim.kullanilabilir) throw new AppError(409, "NOT_AVAILABLE", "İki adımlı doğrulama bu sitede henüz açık değil."); };
  const kodIste = (req) => {
    const k = `k${req.user.id}`;
    if (yanlislar.locked(k)) throw rateLimited();
    if (!ikiAdim.dogrula(req.user.id, req.body.code)) {
      yanlislar.fail(k);
      throwIfProblems({ code: "Kod doğru değil ya da süresi geçti." });
    }
    yanlislar.clear(k);
  };
  app.post("/two-factor/setup", { config: parolali, schema: govde({ password: S(1024) }) }, async (req) => {
    ikiGerek();
    await parolaIste(req);
    const k = ikiAdim.kur(req.user.id, req.user.email);
    if (!k) throw new AppError(409, "ALREADY_ENABLED", "İki adımlı doğrulama zaten açık.");
    return k;
  });
  app.post("/two-factor/enable", { config: parolali, schema: govde({ code: S(20) }) }, async (req) => {
    ikiGerek();
    const k = `k${req.user.id}`;
    if (yanlislar.locked(k)) throw rateLimited();
    const kodlar = ikiAdim.etkinlestir(req.user.id, req.body.code.replace(/\s/g, ""));
    if (!kodlar) {
      yanlislar.fail(k);
      throwIfProblems({ code: "Kod doğru değil ya da süresi geçti." });
    }
    yanlislar.clear(k);
    sessions.revokeAll(req.user.id, req.session.id); // ikinci adımdan geçmemiş eski oturum kalmasın
    kayit(req, "auth.two_factor_enabled");
    haberVer(req, "iki adımlı doğrulama açıldı", "Hesabında iki adımlı doğrulama az önce açıldı.");
    return { recoveryCodes: kodlar, twoFactor: ikiAdim.durum(req.user.id) };
  });
  // Kapatmak için anahtar gerekmez: anahtar kaybolduysa kurtarma koduyla kapatılabilmeli
  app.post("/two-factor/disable", { config: parolali, schema: govde({ password: S(1024), code: S(40) }) }, async (req) => {
    if (!ikiAdim.acik(req.user.id)) throw notFound("İki adımlı doğrulama zaten kapalı.");
    await parolaIste(req);
    kodIste(req);
    ikiAdim.kapat(req.user.id);
    kayit(req, "auth.two_factor_disabled");
    haberVer(req, "iki adımlı doğrulama kapatıldı", "Hesabında iki adımlı doğrulama az önce kapatıldı.");
    return { twoFactor: ikiAdim.durum(req.user.id) };
  });
  app.post("/two-factor/recovery-codes", { config: parolali, schema: govde({ password: S(1024), code: S(40) }) }, async (req) => {
    if (!ikiAdim.acik(req.user.id)) throw notFound("İki adımlı doğrulama kapalı.");
    await parolaIste(req);
    kodIste(req);
    const kodlar = ikiAdim.yeniKodlar(req.user.id);
    kayit(req, "auth.recovery_codes_renewed");
    return { recoveryCodes: kodlar, twoFactor: ikiAdim.durum(req.user.id) };
  });
}
