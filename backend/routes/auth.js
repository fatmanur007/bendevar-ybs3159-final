/* =====================================================================
   Kimlik uçları (backend/routes/auth.js) · P04
   ---------------------------------------------------------------------
   Kayıt → e-posta doğrulama → giriş → çıkış; parola sıfırlama.
   - Hesabın var olup olmadığı yanıtlardan anlaşılmaz: kayıt, yeniden
     doğrulama ve sıfırlama isteği aynı yanıtı döner; var olmayan
     hesapla girişte de aynı süre harcanır (sahte özet doğrulaması).
   - Doğrulama ve sıfırlama 6 haneli kodla yapılır (lib/dogrulama.js). Kod
     isteyen uçlar, posta sunucusu iletiyi kabul etmeden başarı DÖNMEZ.
   - IP başına hız sınırı (@fastify/rate-limit) + e-posta başına hatalı
     giriş sınırı (bellekte; sunucu yeniden başlarsa sıfırlanır).
   ===================================================================== */

import { isConstraintError, transaction } from "../../database/database.js";
import { ekipAdresi } from "../lib/crm-yetki.js";
import { AYDINLATMA_SURUMU } from "../lib/basvuru.js";
import { kayitYontemiVar } from "../lib/crm-veri.js";
import { yolAnahtari } from "../lib/gorsel.js";
import { hesapHaberi, kodIletisi, parolaDegisti, zatenHesap } from "../lib/eposta-sablon.js";
import { GOOGLE_SURE_MS } from "../lib/google-giris.js";
import { dummyVerify, hashPassword, passwordProblem, verifyPassword } from "../lib/password.js";
import {
  AppError,
  audit,
  csrfError,
  emailProblem,
  newToken,
  normalizeEmail,
  nowIso,
  rateLimited,
  safeEqual,
  sha256Hex,
  throwIfProblems,
} from "../lib/util.js";

const govde = (props, required) => ({
  body: { type: "object", additionalProperties: false, required, properties: props },
});
const S = (maxLength) => ({ type: "string", maxLength });

export function createThrottle({ max, windowMs }) {
  const kayitlar = new Map();
  const temizle = (k, simdi) => {
    const liste = (kayitlar.get(k) ?? []).filter((t) => simdi - t < windowMs);
    if (liste.length) kayitlar.set(k, liste);
    else kayitlar.delete(k);
    return liste;
  };
  return {
    locked: (k) => temizle(k, Date.now()).length >= max,
    fail(k) {
      const simdi = Date.now();
      kayitlar.set(k, [...temizle(k, simdi), simdi]);
      if (kayitlar.size > 10000) kayitlar.delete(kayitlar.keys().next().value);
    },
    clear: (k) => kayitlar.delete(k),
  };
}

const adSorunu = (ad) => (ad.length < 2 ? "Adını ve soyadını yaz." : ad.length > 60 ? "Ad soyad en fazla 60 karakter olabilir." : "");

export async function authRoutes(app, { ctx }) {
  const { config, db, sessions, dogrulama, ikiAdim, googleBag } = ctx;
  const sinir = { rateLimit: { max: config.rateLimit.authMax, timeWindow: config.rateLimit.authWindowMs } };
  const girisSiniri = createThrottle({ max: config.rateLimit.loginFailMax, windowMs: config.rateLimit.loginFailWindowMs });

  const st = {
    kullanici: db.prepare(`SELECT u.id, u.email, u.password_hash, u.status, u.email_verified_at, p.display_name
                             FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.email = ?`),
    kimlikle: db.prepare(`SELECT u.id, u.email, u.status, u.email_verified_at, p.display_name
                            FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`),
    roller: db.prepare("SELECT role FROM user_roles WHERE user_id = ? ORDER BY role"),
    kullaniciEkle: db.prepare(`INSERT INTO users (email, password_hash, status, is_demo, created_at, updated_at)
                               VALUES (?, ?, 'active', 0, ?, ?)`),
    profilEkle: db.prepare(`INSERT INTO profiles (user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)`),
    izinEkle: db.prepare(`INSERT INTO consents (user_id, purpose, granted, document_version, source, created_at)
                          VALUES (?, 'marketing_email', ?, NULL, 'register', ?)`),
    aydinlatmaEkle: db.prepare(`INSERT INTO consents (user_id, purpose, granted, document_version, source, created_at)
                                VALUES (?, 'privacy_notice', 1, ?, 'register', ?)`),
    bekleyenGuncelle: db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NULL"),
    adYaz: db.prepare("UPDATE profiles SET display_name = ?, updated_at = ? WHERE user_id = ?"),
    dogrula: db.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?"),
    parolaYaz: db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?"),
    foto: db.prepare("SELECT avatar_path FROM profiles WHERE user_id = ?"),
    girisYaz: db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?"),
    yontemGoogle: kayitYontemiVar(db) && db.prepare("UPDATE users SET signup_method = 'google' WHERE id = ?"), // 0046; varsayılan: email
  };

  /* ---------- İki adımlı doğrulama (A02) ----------
     Parola ya da Google doğrulandı ama oturum AÇILMADI: kısa ömürlü, HttpOnly çerez ikinci adımı bekler.
     Hesapta iki adım kapalıysa bu yol hiç kullanılmaz. */
  const ikiCerezi = (maxAge) => ({ path: "/api/auth", httpOnly: true, sameSite: "lax", secure: config.cookie.secure, maxAge });
  const ikinciAdimaBeklet = (reply, kayit) => reply.setCookie("bv_iki", ikiAdim.beklet(kayit), ikiCerezi(ikiAdim.beklemeMs / 1000));

  const disKullanici = (u) => ({
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    emailVerified: Boolean(u.email_verified_at),
    roles: st.roller.all(u.id).map((r) => r.role),
  });

  /* Girişten sonra nereye gidilir: ekip rolü olan hesap CRM'ye, öteki üyeler geldiği sayfaya. Rol veri tabanından
     okunur; e-posta adresine bakılmaz. Kişi zaten bir CRM ekranından geldiyse o ekran korunur. */
  const girisSonrasi = (kisiId, donus) => {
    const ekip = ekipAdresi(st.roller.all(kisiId).map((r) => r.role));
    return ekip && !/^\/?(?:crm\/|yonetim\.html)/.test(donus ?? "") ? ekip : donus ?? null;
  };

  const disSatir = (id) => st.kimlikle.get(id);

  const dakika = config.tokens.codeMs / 60000;
  const dakikaMetni = `Kod ${dakika} dakika geçerli.`;
  /** Yalnız ileti kabul edildikten sonra döner. "dev": gerçek gönderim kapalı, kod yerel kutuda; arayüz bunu açıkça söyler. */
  const kodYaniti = (gonderildi) => ({
    message: dogrulama.teslim === "email" ? `${gonderildi} ${dakikaMetni} Gelen kutunda göremezsen spam klasörüne de bak.`
      : `Bu kopyada gerçek e-posta gönderimi kapalı. Kod yalnız sunucunun yerel posta kutusuna yazıldı. ${dakikaMetni}`,
    delivery: dogrulama.teslim,
    resendAfterSeconds: config.verification.resendMs / 1000,
  });
  const KAYIT_METNI = "Doğrulama kodunu e-posta adresine gönderdik.";

  /* ---------- Kayıt ---------- */
  app.post(
    "/register",
    {
      config: sinir,
      schema: govde(
        { email: S(320), password: S(1024), displayName: S(200), marketingEmail: { type: "boolean" },
          privacyNoticeRead: { type: "boolean" }, noticeVersion: S(40) },
        ["email", "password", "displayName"],
      ),
    },
    async (req, reply) => {
      const email = normalizeEmail(req.body.email);
      const ad = req.body.displayName.trim().replace(/\s+/g, " ");
      throwIfProblems({
        email: emailProblem(email),
        password: passwordProblem(req.body.password, email),
        displayName: adSorunu(ad),
        privacyNoticeRead: req.body.privacyNoticeRead === true ? "" : "Devam edebilmek için lütfen KVKK Aydınlatma Metni'ni okuyup onaylayın.",
      });
      // Kişinin okuduğu metin, kayda yazılacak sürümle aynı olmalı.
      if (req.body.noticeVersion !== AYDINLATMA_SURUMU) {
        throw new AppError(409, "NOTICE_CHANGED", "Aydınlatma metni güncellendi. Sayfayı yenileyip yeniden oku.");
      }

      const geriVer = dogrulama.hazirla(email);
      // Özetler her durumda hesaplanır: var olan hesapta da yanıt süresi aynı kalsın.
      const [ozet, { kod, ozet: kodOzeti }] = await Promise.all([hashPassword(req.body.password), dogrulama.kodUret()]);
      const varOlan = st.kullanici.get(email);
      if (varOlan && (varOlan.status !== "active" || varOlan.email_verified_at)) {
        audit(db, { action: "auth.register_existing", targetType: "user", targetId: varOlan.id });
        await dogrulama.gonder(email, zatenHesap({ askida: varOlan.status !== "active" }), { userId: varOlan.id, geriVer });
        return reply.code(202).send(kodYaniti(KAYIT_METNI));
      }

      // Doğrulanmamış hesap henüz kimsenin değildir: yeniden kayıtta son yazılan ad ve parola geçerli olur.
      // Yeni kod eskisini geçersiz kıldığı için eski kayıt denemesinin kodu bu parolayı etkinleştiremez.
      let id = varOlan?.id;
      transaction(db, () => {
        const simdi = nowIso();
        if (varOlan) {
          if (st.bekleyenGuncelle.run(ozet, simdi, id).changes !== 1) throw new AppError(409, "CONFLICT", "Hesap az önce doğrulandı. Giriş yapmayı dene.");
          st.adYaz.run(ad, simdi, id);
        } else {
          try {
            id = Number(st.kullaniciEkle.run(email, ozet, simdi, simdi).lastInsertRowid);
          } catch (hata) {
            if (isConstraintError(hata, "unique")) throw rateLimited(); // eşzamanlı aynı kayıt
            throw hata;
          }
          st.profilEkle.run(id, ad, simdi, simdi);
        }
        st.izinEkle.run(id, req.body.marketingEmail === true ? 1 : 0, simdi);
        st.aydinlatmaEkle.run(id, AYDINLATMA_SURUMU, simdi);
        dogrulama.kaydet(id, kodOzeti);
        audit(db, { actorUserId: id, action: "auth.register", targetType: "user", targetId: id });
      });
      await dogrulama.gonder(email, kodIletisi("dogrulama", { kod, dakika }), { userId: id, geriVer });
      return reply.code(202).send(kodYaniti(KAYIT_METNI));
    },
  );

  /* ---------- E-posta doğrulama ---------- */
  app.post("/verify-email", { config: sinir, schema: govde({ email: S(320), code: S(20) }, ["email", "code"]) }, async (req) => {
    const u = st.kullanici.get(normalizeEmail(req.body.email));
    const kullan = await dogrulama.denetle(u && u.status === "active" && !u.email_verified_at ? u.id : null, req.body.code.replace(/\s/g, ""));
    transaction(db, () => {
      const simdi = nowIso();
      kullan();
      st.dogrula.run(simdi, simdi, u.id);
      audit(db, { actorUserId: u.id, action: "auth.email_verified", targetType: "user", targetId: u.id });
    });
    ctx.kampanya?.yeniKayit();
    return { message: "E-posta adresin doğrulandı. Artık giriş yapabilirsin." };
  });

  app.post("/resend-verification", { config: sinir, schema: govde({ email: S(320) }, ["email"]) }, async (req, reply) => {
    const email = normalizeEmail(req.body.email);
    throwIfProblems({ email: emailProblem(email) });
    const geriVer = dogrulama.hazirla(email);
    const { kod, ozet } = await dogrulama.kodUret();
    const u = st.kullanici.get(email);
    if (u && u.status === "active" && !u.email_verified_at) {
      dogrulama.kaydet(u.id, ozet);
      await dogrulama.gonder(email, kodIletisi("dogrulama", { kod, dakika }), { userId: u.id, geriVer });
    } else {
      await dogrulama.bekle();
    }
    return reply.code(202).send(kodYaniti("Bu adresle doğrulanmamış bir hesap varsa yeni kod gönderdik; önceki kod artık geçmez."));
  });

  /* ---------- Giriş / çıkış / oturum ---------- */
  app.post(
    "/login",
    { config: sinir, schema: govde({ email: S(320), password: S(1024) }, ["email", "password"]) },
    async (req, reply) => {
      const email = normalizeEmail(req.body.email);
      const anahtar = sha256Hex(email);
      if (girisSiniri.locked(anahtar)) throw rateLimited();

      const u = email ? st.kullanici.get(email) : undefined;
      const sonuc =
        u && u.status === "active" ? await verifyPassword(req.body.password, u.password_hash) : await dummyVerify(req.body.password);
      if (!sonuc.ok) {
        girisSiniri.fail(anahtar);
        audit(db, { action: "auth.login_failed", targetType: u ? "user" : null, targetId: u?.id ?? null });
        throw new AppError(401, "INVALID_CREDENTIALS", "E-posta veya parola hatalı.");
      }
      if (!u.email_verified_at) {
        throw new AppError(
          403,
          "EMAIL_NOT_VERIFIED",
          "E-posta adresini henüz doğrulamadın. Gelen kutundaki kodu kullan ya da yeni bir kod iste.",
        );
      }
      girisSiniri.clear(anahtar);
      if (sonuc.needsRehash) st.parolaYaz.run(await hashPassword(req.body.password), nowIso(), u.id);
      if (ikiAdim.acik(u.id)) {
        ikinciAdimaBeklet(reply, { userId: u.id, yontem: "auth.login" });
        return { twoFactorRequired: true };
      }

      if (req.session) sessions.revoke(req.session.id); // eski oturum kapanır, yenisi açılır
      const csrfToken = sessions.create(reply, u.id, req.headers["user-agent"]);
      st.girisYaz.run(nowIso(), u.id);
      audit(db, { actorUserId: u.id, action: "auth.login", targetType: "user", targetId: u.id });
      return { user: disKullanici(u), csrfToken, home: girisSonrasi(u.id) };
    },
  );

  app.post("/login/two-factor", { config: sinir, schema: govde({ code: S(40) }, ["code"]) }, async (req, reply) => {
    const anahtar = req.cookies?.bv_iki;
    const b = ikiAdim.bekleyenOku?.(anahtar) ?? null;
    const u = b && disSatir(b.userId);
    if (!u || u.status !== "active" || !u.email_verified_at) throw new AppError(410, "TWO_FACTOR_EXPIRED", "Girişin süresi doldu. Baştan giriş yap.");
    const kilit = `2fa:${u.id}`;
    if (girisSiniri.locked(kilit)) throw rateLimited();
    const yol = ikiAdim.dogrula(u.id, req.body.code);
    if (!yol) {
      girisSiniri.fail(kilit);
      ikiAdim.bekleyenHata(anahtar);
      audit(db, { action: "auth.two_factor_failed", targetType: "user", targetId: u.id });
      throwIfProblems({ code: "Kod doğru değil ya da süresi geçti." });
    }
    girisSiniri.clear(kilit);
    ikiAdim.bekleyenSil(anahtar);
    reply.clearCookie("bv_iki", ikiCerezi(0));
    if (req.session) sessions.revoke(req.session.id);
    const csrfToken = sessions.create(reply, u.id, req.headers["user-agent"]);
    st.girisYaz.run(nowIso(), u.id);
    audit(db, { actorUserId: u.id, action: b.yontem, targetType: "user", targetId: u.id, metadata: { secondFactor: yol } });
    return { user: disKullanici(u), csrfToken, returnTo: girisSonrasi(u.id, b.donus), home: girisSonrasi(u.id) };
  });

  app.post("/logout", async (req, reply) => {
    if (req.session) {
      if (!safeEqual(req.headers["x-csrf-token"], req.session.csrfToken)) throw csrfError();
      sessions.revoke(req.session.id);
      audit(db, { actorUserId: req.user.id, action: "auth.logout", targetType: "user", targetId: req.user.id });
    }
    sessions.clearCookie(reply);
    return reply.code(204).send();
  });

  app.get("/session", async (req) => {
    if (!req.user) return { authenticated: false };
    const foto = yolAnahtari(st.foto.get(req.user.id)?.avatar_path);
    return {
      authenticated: true,
      user: { ...req.user, avatar: foto ? `/api/me/avatar?boyut=kucuk&v=${foto.slice(0, 8)}` : null },
      csrfToken: req.session.csrfToken,
      home: ekipAdresi(req.user.roles),
      coupon: ctx.kampanya?.karsilama(req.user.id) ?? null, // henüz gösterilmemiş yeni kupon; bir kez karşılanır
    };
  });

  /* ---------- Google ile giriş (lib/google-giris.js) ----------
     Hesabı olan kişi doğrudan girer; olmayan, KVKK metnini okuyup onaylayınca hesabı açılır. */
  const google = ctx.google ?? null;
  app.get("/options", async () => ({ google: Boolean(google) }));
  // Ayar girilmemişse düğme (betiksiz tarayıcıda da) ölü bağlantı olmaz: giriş sayfası durumu söyler
  if (!google) app.get("/google", async (_req, reply) => reply.redirect("/giris.html?google=yok"));

  if (google) {
    const cerezAyari = (maxAge) => ({ path: "/api/auth/google", httpOnly: true, sameSite: "lax", secure: config.cookie.secure, maxAge });
    const giriseDon = (reply, neden) => reply.redirect(`/giris.html?google=${neden}`);
    const ayarlaraDon = (reply, neden) => reply.redirect(`/hesap.html?google=${neden}#ayarlar/guvenlik`);
    const oturumAc = (req, reply, id) => {
      if (req.session) sessions.revoke(req.session.id);
      const csrfToken = sessions.create(reply, id, req.headers["user-agent"]);
      st.girisYaz.run(nowIso(), id);
      audit(db, { actorUserId: id, action: "auth.login_google", targetType: "user", targetId: id });
      return csrfToken;
    };

    app.get("/google", { config: sinir }, async (req, reply) => {
      const { adres, state } = google.baslat(req.query?.donus);
      reply.setCookie("bv_google", state, cerezAyari(GOOGLE_SURE_MS / 1000));
      return reply.redirect(adres);
    });

    app.get("/google/callback", { config: sinir }, async (req, reply) => {
      const { code, state, error } = req.query ?? {};
      const b = google.bekleyenAl(typeof state === "string" ? state : "", req.cookies?.bv_google);
      reply.clearCookie("bv_google", cerezAyari(0));
      if (!b) return giriseDon(reply, "sure");
      // Ayarlar'dan başlatılan bağlama: yalnız başlatan kişinin süren oturumunda tamamlanır; oturum açmaz, hesap birleştirmez
      if (b.bagla) {
        if (req.user?.id !== b.bagla) return ayarlaraDon(reply, "oturum");
        if (error || typeof code !== "string" || !code) return ayarlaraDon(reply, "iptal");
        let k;
        try { k = await google.kimlik(code, b); } catch { k = { hata: "hata" }; }
        const sonuc = k.hata ?? googleBag.bagla(b.bagla, k);
        if (!sonuc) {
          audit(db, { actorUserId: b.bagla, action: "auth.google_linked", targetType: "user", targetId: b.bagla });
          ctx.dogrulama.bildir(req.user.email, hesapHaberi({ konu: "Google hesabı bağlandı", metin: "Hesabına az önce bir Google hesabı bağlandı." }));
        }
        return ayarlaraDon(reply, sonuc || "baglandi");
      }
      if (error || typeof code !== "string" || !code) return giriseDon(reply, "iptal");
      let kisi;
      try {
        kisi = await google.kimlik(code, b);
      } catch (hata) {
        req.log.warn({ neden: hata.name }, "Google girişi tamamlanamadı");
        kisi = { hata: "hata" };
      }
      if (kisi.hata) return giriseDon(reply, kisi.hata);
      const bagli = googleBag.kisi(kisi.sub); // önce Google kimliği, yoksa bugünkü gibi doğrulanmış Gmail adresi
      const u = bagli ? disSatir(bagli) : st.kullanici.get(kisi.email);
      if (u && u.status !== "active") return giriseDon(reply, "kapali");
      const engel = u && !bagli ? googleBag.engel(u.id) : "";
      if (engel) return giriseDon(reply, engel);
      if (u && u.email_verified_at) {
        if (ikiAdim.acik(u.id)) {
          ikinciAdimaBeklet(reply, { userId: u.id, yontem: "auth.login_google", donus: b.donus });
          return reply.redirect("/giris.html?adim=iki");
        }
        oturumAc(req, reply, u.id);
        return reply.redirect(girisSonrasi(u.id, b.donus));
      }
      reply.setCookie("bv_google_kayit", google.kayitBeklet({ ...kisi, donus: b.donus }), cerezAyari(GOOGLE_SURE_MS / 1000));
      return reply.redirect("/kayit.html?google=1");
    });

    const bekleyenKayit = (req) => {
      const k = google.kayitOku(req.cookies?.bv_google_kayit);
      if (!k) throw new AppError(410, "GOOGLE_EXPIRED", "Google ile girişin süresi doldu. Yeniden dene.");
      return k;
    };
    app.get("/google/pending", async (req) => {
      const k = bekleyenKayit(req);
      return { email: k.email, displayName: k.ad, returnTo: k.donus };
    });

    app.post(
      "/google/complete",
      { config: sinir, schema: govde({ displayName: S(200), marketingEmail: { type: "boolean" }, privacyNoticeRead: { type: "boolean" }, noticeVersion: S(40) }, ["displayName"]) },
      async (req, reply) => {
        const k = bekleyenKayit(req);
        const ad = req.body.displayName.trim().replace(/\s+/g, " ");
        throwIfProblems({
          displayName: adSorunu(ad),
          privacyNoticeRead: req.body.privacyNoticeRead === true ? "" : "Devam edebilmek için lütfen KVKK Aydınlatma Metni'ni okuyup onaylayın.",
        });
        if (req.body.noticeVersion !== AYDINLATMA_SURUMU) {
          throw new AppError(409, "NOTICE_CHANGED", "Aydınlatma metni güncellendi. Sayfayı yenileyip yeniden oku.");
        }
        // Google hesabıyla açılan hesabın kullanılabilir bir parolası yoktur; isterse "Şifremi unuttum" ile belirler.
        const ozet = await hashPassword(newToken());
        const u = st.kullanici.get(k.email);
        if (u && (u.status !== "active" || u.email_verified_at)) throw new AppError(409, "CONFLICT", "Bu adresle bir hesap var. Giriş yapmayı dene.");
        const id = transaction(db, () => {
          const simdi = nowIso();
          let kimlik = u?.id;
          if (u) {
            // Doğrulanmamış eski kayıt denemesi: adresin sahibi şimdi belli oldu, eski parola geçersiz kılınır
            st.parolaYaz.run(ozet, simdi, u.id);
            st.adYaz.run(ad, simdi, u.id);
            sessions.revokeAll(u.id);
          } else {
            kimlik = Number(st.kullaniciEkle.run(k.email, ozet, simdi, simdi).lastInsertRowid);
            st.profilEkle.run(kimlik, ad, simdi, simdi);
          }
          st.dogrula.run(simdi, simdi, kimlik);
          if (st.yontemGoogle) st.yontemGoogle.run(kimlik);
          st.izinEkle.run(kimlik, req.body.marketingEmail === true ? 1 : 0, simdi);
          st.aydinlatmaEkle.run(kimlik, AYDINLATMA_SURUMU, simdi);
          audit(db, { actorUserId: kimlik, action: "auth.register_google", targetType: "user", targetId: kimlik });
          return kimlik;
        });
        if (googleBag.hazir && k.sub) googleBag.bagla(id, k); // kişi hesabı az önce bu Google hesabıyla kendisi açtı
        ctx.kampanya?.yeniKayit();
        google.kayitSil(req.cookies.bv_google_kayit);
        reply.clearCookie("bv_google_kayit", cerezAyari(0));
        const csrfToken = oturumAc(req, reply, id);
        return reply.code(201).send({ user: disKullanici(st.kullanici.get(k.email)), csrfToken, returnTo: k.donus });
      },
    );
  }

  /* ---------- Parola sıfırlama ---------- */
  app.post("/password-reset/request", { config: sinir, schema: govde({ email: S(320) }, ["email"]) }, async (req, reply) => {
    const email = normalizeEmail(req.body.email);
    throwIfProblems({ email: emailProblem(email) });
    const geriVer = dogrulama.hazirla(email, "sifirlama");
    const { kod, ozet } = await dogrulama.kodUret();
    const u = st.kullanici.get(email);
    if (u && u.status === "active") {
      transaction(db, () => {
        audit(db, { action: "auth.password_reset_requested", targetType: "user", targetId: u.id });
        dogrulama.kaydet(u.id, ozet, "sifirlama");
      });
      await dogrulama.gonder(email, kodIletisi("sifirlama", { kod, dakika }), { userId: u.id, geriVer });
    } else {
      await dogrulama.bekle();
    }
    return reply.code(202).send(kodYaniti("Bu adresle bir hesap varsa parola sıfırlama kodunu gönderdik."));
  });

  app.post(
    "/password-reset/confirm",
    { config: sinir, schema: govde({ email: S(320), code: S(20), password: S(1024) }, ["email", "code", "password"]) },
    async (req) => {
      const email = normalizeEmail(req.body.email);
      throwIfProblems({ password: passwordProblem(req.body.password, email) }); // zayıf parola deneme hakkı harcamaz
      const u = st.kullanici.get(email);
      const kullan = await dogrulama.denetle(u && u.status === "active" ? u.id : null, req.body.code.replace(/\s/g, ""), "sifirlama");
      const ozet = await hashPassword(req.body.password);

      transaction(db, () => {
        const simdi = nowIso();
        kullan();
        st.parolaYaz.run(ozet, simdi, u.id);
        st.dogrula.run(simdi, simdi, u.id); // kodu alabildiyse e-posta adresi onundur
        sessions.revokeAll(u.id);
        audit(db, { actorUserId: u.id, action: "auth.password_reset", targetType: "user", targetId: u.id });
      });
      girisSiniri.clear(sha256Hex(email));
      dogrulama.bildir(email, parolaDegisti());
      return { message: "Parolan değiştirildi. Yeni parolanla giriş yapabilirsin." };
    },
  );
}
