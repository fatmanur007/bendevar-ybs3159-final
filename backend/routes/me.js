/* =====================================================================
   Hesap uçları (backend/routes/me.js) · P04
   ---------------------------------------------------------------------
   Bütün uçlar oturum ister; durum değiştirenler X-CSRF-Token da ister.
   Özel adres sorgularının HER biri "user_id = oturumdaki kullanıcı"
   koşulunu taşır: başkasının kaydı yokmuş gibi 404 döner (IDOR koruması).
   ===================================================================== */

import { kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { sadakatHesapla } from "../lib/sadakat.js";
import { transaction } from "../../database/database.js";
import { hashPassword, passwordProblem, verifyPassword } from "../lib/password.js";
import { hesapHaberi } from "../lib/eposta-sablon.js";
import { DURUM_ADLARI as ILAN_ADLARI, DUZENLENEBILIR } from "../lib/moderasyon.js";
import { AppError, audit, notFound, nowIso, throwIfProblems } from "../lib/util.js";
import { requireUser } from "../security.js";
import multipart from "@fastify/multipart";
import { MAKS_BAYT, gorselDosyalariniSil, gorselSrc, yolAnahtari } from "../lib/gorsel.js";
import { fotografAl, fotografGonder } from "./iletisim.js";
import { uyelikSql } from "../lib/iletisim.js";
import { DURUM_ADLARI as KIRALAMA_ADLARI, asamaDis, eylemler, odemeEtiketi, zamanAsimlariniIsle } from "../lib/kiralama-akis.js";

const ADRES_SINIRI = 10;
const S = (maxLength) => ({ type: "string", maxLength });
const SN = (maxLength) => ({ type: ["string", "null"], maxLength });
const KIMLIK = { params: { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } } };

const ADRES_ALANLARI = {
  label: { kolon: "label", min: 1, max: 40, zorunlu: true, ad: "Adres adı" },
  line1: { kolon: "line1", min: 3, max: 200, zorunlu: true, ad: "Adres satırı" },
  line2: { kolon: "line2", min: 0, max: 200, zorunlu: false, ad: "Adres satırı 2" },
  neighborhood: { kolon: "neighborhood", min: 2, max: 80, zorunlu: true, ad: "Mahalle" },
  district: { kolon: "district", min: 2, max: 80, zorunlu: true, ad: "İlçe" },
  city: { kolon: "city", min: 2, max: 80, zorunlu: true, ad: "İl" },
  postalCode: { kolon: "postal_code", zorunlu: false, ad: "Posta kodu" },
  latitude: { kolon: "latitude", zorunlu: false },
  longitude: { kolon: "longitude", zorunlu: false },
};

const PROFIL_ALANLARI = {
  displayName: { kolon: "display_name", min: 2, max: 60, bosOlabilir: false, ad: "Ad" },
  bio: { kolon: "bio", min: 0, max: 500, bosOlabilir: true, ad: "Hakkında" },
  city: { kolon: "city", min: 2, max: 60, bosOlabilir: true, ad: "İl" },
  district: { kolon: "district", min: 2, max: 60, bosOlabilir: true, ad: "İlçe" },
  neighborhood: { kolon: "neighborhood", min: 2, max: 60, bosOlabilir: true, ad: "Mahalle" },
};

const temiz = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v);

const disAdres = (a) => ({
  id: a.id,
  label: a.label,
  line1: a.line1,
  line2: a.line2,
  neighborhood: a.neighborhood,
  district: a.district,
  city: a.city,
  postalCode: a.postal_code,
  latitude: a.latitude,
  longitude: a.longitude,
  createdAt: a.created_at,
  updatedAt: a.updated_at,
});

const disProfil = (p) => ({
  displayName: p.display_name,
  bio: p.bio,
  city: p.city,
  district: p.district,
  neighborhood: p.neighborhood,
  avatar: yolAnahtari(p.avatar_path) ? `/api/me/avatar?v=${yolAnahtari(p.avatar_path).slice(0, 8)}` : null,
});

/* Sadakat puanı: ortak hesap backend/lib/sadakat.js'te (kart, ilan, profil ve hesap sayfası aynı sonucu kullanır). */
export { sadakatHesapla };

/** Birleştirilmiş adres değerlerini (camelCase) denetler; alan → mesaj döner. */
function adresSorunlari(a) {
  const sorun = {};
  for (const [alan, k] of Object.entries(ADRES_ALANLARI)) {
    if (k.min === undefined) continue;
    const v = a[alan];
    if (v === null || v === undefined || v === "") {
      if (k.zorunlu) sorun[alan] = `${k.ad} alanını doldur.`;
    } else if (v.length < k.min || v.length > k.max) {
      sorun[alan] = `${k.ad} ${k.min}–${k.max} karakter olmalı.`;
    }
  }
  if (a.postalCode != null && a.postalCode !== "" && !/^\d{5}$/.test(a.postalCode)) sorun.postalCode = "Posta kodu 5 rakam olmalı.";
  const enlemVar = a.latitude != null;
  const boylamVar = a.longitude != null;
  if (enlemVar !== boylamVar) sorun[enlemVar ? "longitude" : "latitude"] = "Enlem ve boylam birlikte verilmeli.";
  if (enlemVar && !(a.latitude >= -90 && a.latitude <= 90)) sorun.latitude = "Enlem -90 ile 90 arasında olmalı.";
  if (boylamVar && !(a.longitude >= -180 && a.longitude <= 180)) sorun.longitude = "Boylam -180 ile 180 arasında olmalı.";
  return sorun;
}

const adresSemasi = (zorunlu) => ({
  body: {
    type: "object",
    additionalProperties: false,
    required: zorunlu ? ["label", "line1", "neighborhood", "district", "city"] : [],
    properties: {
      label: S(200),
      line1: S(400),
      line2: SN(400),
      neighborhood: S(200),
      district: S(200),
      city: S(200),
      postalCode: SN(20),
      latitude: { type: ["number", "null"] },
      longitude: { type: ["number", "null"] },
    },
  },
});

export async function meRoutes(app, { ctx }) {
  const { db, sessions, dogrulama } = ctx;
  const uploadDir = ctx.config.uploadDir;
  const sinir = kiralamaSiniri(db);
  app.addHook("preHandler", requireUser);
  await app.register(multipart, { limits: { fileSize: MAKS_BAYT, files: 1, fields: 0, parts: 1, headerPairs: 50 }, throwFileSizeLimit: true });

  const st = {
    profil: db.prepare("SELECT display_name, bio, city, district, neighborhood, avatar_path FROM profiles WHERE user_id = ?"),
    kimlikBasvur: db.prepare(`INSERT INTO user_identity_checks (user_id, status, updated_at) VALUES (?, 'requested', ?)
      ON CONFLICT (user_id) DO UPDATE SET status = 'requested', note = NULL, decided_by = NULL, decided_at = NULL, updated_at = excluded.updated_at
      WHERE status = 'rejected'`),
    avatarYaz: db.prepare("UPDATE profiles SET avatar_path = ?, updated_at = ? WHERE user_id = ?"),
    ozet: db.prepare(`SELECT
        (SELECT count(*) FROM rentals WHERE renter_id = ?1 AND status = 'completed') AS kiralanan,
        (SELECT count(*) FROM rentals WHERE owner_id = ?1 AND status = 'completed') AS verilen,
        (SELECT count(*) FROM reviews WHERE author_id = ?1 AND deleted_at IS NULL) AS yazilan,
        (SELECT count(*) FROM reviews WHERE subject_user_id = ?1 AND deleted_at IS NULL AND hidden_at IS NULL) AS alinan,
        (SELECT round(avg(rating), 1) FROM reviews WHERE subject_user_id = ?1 AND deleted_at IS NULL AND hidden_at IS NULL) AS ortalama,
        (SELECT count(*) FROM listings WHERE owner_id = ?1 AND status = 'published' AND deleted_at IS NULL) AS ilan,
        (SELECT email_verified_at FROM users WHERE id = ?1) AS dogrulandi,
        (SELECT ${uyelikSql("u")} FROM users u WHERE u.id = ?1) AS uyelik`),
    puanGecmisi: db.prepare(`
      SELECT 'rental' AS tur, CASE WHEN r.renter_id = ?1 THEN 'renter' ELSE 'owner' END AS rol, l.title,
             coalesce(r.return_actual_at, r.updated_at) AS an, r.id AS kiralama
        FROM rentals r JOIN listings l ON l.id = r.listing_id WHERE ?1 IN (r.renter_id, r.owner_id) AND r.status = 'completed'
      UNION ALL
      SELECT 'review', CASE WHEN rv.direction = 'renter_to_owner' THEN 'renter' ELSE 'owner' END, l.title, rv.created_at, r.id
        FROM reviews rv JOIN rentals r ON r.id = rv.rental_id JOIN listings l ON l.id = r.listing_id
       WHERE rv.author_id = ?1 AND rv.deleted_at IS NULL
       ORDER BY an DESC LIMIT 20`),
    kullanici: db.prepare(`SELECT u.id, u.email, u.password_hash, ${uyelikSql("u")} AS created_at FROM users u WHERE u.id = ?`),
    parolaYaz: db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?"),
    adresler: db.prepare("SELECT * FROM private_addresses WHERE user_id = ? AND deleted_at IS NULL ORDER BY id"),
    adres: db.prepare("SELECT * FROM private_addresses WHERE id = ? AND user_id = ? AND deleted_at IS NULL"),
    adresSay: db.prepare("SELECT count(*) AS n FROM private_addresses WHERE user_id = ? AND deleted_at IS NULL"),
    adresEkle: db.prepare(`INSERT INTO private_addresses (user_id, label, line1, line2, neighborhood, district, city,
                             postal_code, latitude, longitude, is_demo, created_at, updated_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`),
    // A02 · Süren bir kiralamanın teslim adresi silinirse kiracı adresi göremez (rentals.js › adresAsamasi)
    adresSuren: db.prepare(`SELECT count(*) AS n FROM rentals r JOIN listings l ON l.id = r.listing_id
                             WHERE l.pickup_address_id = ? AND l.delivery_pickup = 1 AND r.owner_id = ? AND r.status IN ('approved', 'confirmed', 'in_progress')`),
    adresTalep: db.prepare(`SELECT count(*) AS n FROM rentals r JOIN listings l ON l.id = r.listing_id
                             WHERE l.pickup_address_id = ? AND l.delivery_pickup = 1 AND r.owner_id = ? AND r.status = 'pending'`),
    // Yayında olan ya da sahibi adres seçmeden yeniden yayına dönebilen ilanlar: adresleri silinemez
    adresIlan: db.prepare(`SELECT l.id, l.title, l.status, l.pickup_address_id AS adres FROM listings l
                             JOIN private_addresses a ON a.id = l.pickup_address_id AND a.user_id = l.owner_id AND a.deleted_at IS NULL
                            WHERE l.owner_id = ? AND l.delivery_pickup = 1 AND l.deleted_at IS NULL
                              AND l.status IN ('published', 'pending_review', 'paused', 'suspended')
                            ORDER BY l.id`),
    adresSil: db.prepare(
      "UPDATE private_addresses SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    ),
  };

  /* ---------- Hesap ve profil ---------- */
  app.get("/", async (req) => {
    const u = st.kullanici.get(req.user.id);
    return { user: { ...req.user, createdAt: u.created_at }, profile: disProfil(st.profil.get(req.user.id)) };
  });

  /* ---------- Profil fotoğrafı ve hesap özeti (2026-12-22) ---------- */
  app.get("/summary", async (req) => {
    const o = st.ozet.get(req.user.id);
    const seviyeler = sinir.seviyeler();
    const sadakat = sadakatHesapla({ kiralama: o.kiralanan + o.verilen, degerlendirme: o.yazilan }, seviyeler);
    return {
      memberSince: o.uyelik, emailVerified: Boolean(o.dogrulandi),
      completedAsRenter: o.kiralanan, completedAsOwner: o.verilen, publishedListings: o.ilan,
      reviewsWritten: o.yazilan, reviewsReceived: o.alinan, averageRating: o.ortalama,
      limits: sinir.ekran(req.user.id)?.ozet ?? null, // özellik kapalıysa null
      loyalty: {
        ...sadakat,
        levels: seviyeler.map((s) => ({ name: s.ad, from: s.alt })),
        // Puanın kaynağı: puan ayrıca saklanmaz, bu kayıtlardan hesaplanır (son 20)
        history: st.puanGecmisi.all(req.user.id).map((g) => ({
          type: g.tur, role: g.rol, listingTitle: g.title, at: g.an, rentalId: g.kiralama,
          points: g.tur === "rental" ? sadakat.rules.completedRental : sadakat.rules.review,
        })),
      },
    };
  });

  /* Kimlik doğrulama başvurusu: yalnız durum yazılır, belge istenmez ve saklanmaz. Kararı ekip verir. */
  app.post("/identity-request", { config: { rateLimit: { max: 10, timeWindow: 60 * 1000 } } }, async (req) => {
    const simdi = nowIso();
    return transaction(db, () => {
      if (!sinir.politika().enabled) throw notFound("Bu işlem şu an açık değil.");
      if (st.kimlikBasvur.run(req.user.id, simdi).changes) {
        audit(db, { actorUserId: req.user.id, action: "identity.requested", targetType: "user", targetId: req.user.id });
      }
      return { identity: sinir.kisiDurumu(req.user.id).identity };
    });
  });

  app.get("/avatar", async (req, reply) => {
    const a = yolAnahtari(st.profil.get(req.user.id)?.avatar_path);
    if (!a) throw notFound("Profil fotoğrafı yok.");
    return fotografGonder(reply, uploadDir, a, req.query?.boyut === "kucuk");
  });

  app.post("/avatar", async (req) => {
    const { yol } = await fotografAl(req, uploadDir);
    const eski = st.profil.get(req.user.id)?.avatar_path;
    st.avatarYaz.run(yol, nowIso(), req.user.id);
    if (eski) gorselDosyalariniSil(uploadDir, eski);
    audit(db, { actorUserId: req.user.id, action: "profile.avatar_updated", targetType: "user", targetId: req.user.id });
    return { profile: disProfil(st.profil.get(req.user.id)) };
  });

  app.delete("/avatar", async (req, reply) => {
    const eski = st.profil.get(req.user.id)?.avatar_path;
    if (eski) {
      st.avatarYaz.run(null, nowIso(), req.user.id);
      gorselDosyalariniSil(uploadDir, eski);
    }
    return reply.code(204).send();
  });

  app.patch(
    "/profile",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: { displayName: S(200), bio: SN(2000), city: SN(200), district: SN(200), neighborhood: SN(200) },
        },
      },
    },
    async (req) => {
      const sorun = {};
      const kolonlar = [];
      const degerler = [];
      for (const [alan, k] of Object.entries(PROFIL_ALANLARI)) {
        if (!(alan in req.body)) continue;
        let v = alan === "bio" && typeof req.body.bio === "string" ? req.body.bio.trim() : temiz(req.body[alan]);
        if (v === "") v = null;
        if (v === null && !k.bosOlabilir) sorun[alan] = `${k.ad} boş bırakılamaz.`;
        else if (v !== null && (v.length < k.min || v.length > k.max)) sorun[alan] = `${k.ad} ${k.min}–${k.max} karakter olmalı.`;
        kolonlar.push(`${k.kolon} = ?`);
        degerler.push(v);
      }
      throwIfProblems(sorun);
      if (kolonlar.length) {
        // Kolon adları yalnız PROFIL_ALANLARI'ndan gelir; kullanıcı girdisi SQL'e değer olarak bağlanır.
        db.prepare(`UPDATE profiles SET ${kolonlar.join(", ")}, updated_at = ? WHERE user_id = ?`).run(...degerler, nowIso(), req.user.id);
        audit(db, { actorUserId: req.user.id, action: "profile.update", targetType: "user", targetId: req.user.id });
      }
      return { profile: disProfil(st.profil.get(req.user.id)) };
    },
  );

  app.post(
    "/password",
    {
      config: { rateLimit: { max: ctx.config.rateLimit.authMax, timeWindow: ctx.config.rateLimit.authWindowMs } },
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["currentPassword", "newPassword"],
          properties: { currentPassword: S(1024), newPassword: S(1024) },
        },
      },
    },
    async (req) => {
      const u = st.kullanici.get(req.user.id);
      const { ok } = await verifyPassword(req.body.currentPassword, u.password_hash);
      if (!ok) throwIfProblems({ currentPassword: "Mevcut parola hatalı." });
      throwIfProblems({ newPassword: passwordProblem(req.body.newPassword, u.email) });
      const ozet = await hashPassword(req.body.newPassword);
      transaction(db, () => {
        st.parolaYaz.run(ozet, nowIso(), u.id);
        sessions.revokeAll(u.id, req.session.id); // bu oturum kalır, diğerleri kapanır
        audit(db, { actorUserId: u.id, action: "auth.password_changed", targetType: "user", targetId: u.id });
      });
      dogrulama.bildir(u.email, hesapHaberi({ konu: "parolan değiştirildi", metin: "Hesabının parolası az önce değiştirildi ve diğer cihazlardaki oturumların kapatıldı." }));
      return { message: "Parolan değiştirildi. Diğer cihazlardaki oturumların kapatıldı." };
    },
  );

  /* ---------- Özel adresler ---------- */
  app.get("/addresses", async (req) => ({
    addresses: st.adresler.all(req.user.id).map(disAdres),
    // Adresi silmeden önce başka adres seçilmesi gereken ilanlar (yalnız kişinin kendi ilanları)
    usedByListings: st.adresIlan.all(req.user.id).map((l) => ({
      addressId: l.adres, id: l.id, title: l.title, statusLabel: ILAN_ADLARI[l.status], canEdit: DUZENLENEBILIR.has(l.status),
    })),
  }));

  app.post("/addresses", { schema: adresSemasi(true) }, async (req, reply) => {
    const a = Object.fromEntries(Object.entries(req.body).map(([k, v]) => [k, temiz(v)]));
    throwIfProblems(adresSorunlari(a));
    const yeni = transaction(db, () => {
      if (st.adresSay.get(req.user.id).n >= ADRES_SINIRI) {
        throw new AppError(409, "LIMIT_REACHED", `En fazla ${ADRES_SINIRI} adres kaydedebilirsin.`);
      }
      const simdi = nowIso();
      const id = Number(
        st.adresEkle.run(
          req.user.id,
          a.label,
          a.line1,
          a.line2 || null,
          a.neighborhood,
          a.district,
          a.city,
          a.postalCode || null,
          a.latitude ?? null,
          a.longitude ?? null,
          simdi,
          simdi,
        ).lastInsertRowid,
      );
      audit(db, { actorUserId: req.user.id, action: "address.create", targetType: "private_address", targetId: id });
      return st.adres.get(id, req.user.id);
    });
    return reply.code(201).send({ address: disAdres(yeni) });
  });

  app.get("/addresses/:id", { schema: KIMLIK }, async (req) => {
    const a = st.adres.get(Number(req.params.id), req.user.id);
    if (!a) throw notFound("Adres bulunamadı.");
    return { address: disAdres(a) };
  });

  app.patch("/addresses/:id", { schema: { ...KIMLIK, ...adresSemasi(false) } }, async (req) => {
    const id = Number(req.params.id);
    const guncel = transaction(db, () => {
      const eski = st.adres.get(id, req.user.id);
      if (!eski) throw notFound("Adres bulunamadı.");
      const birlesik = { ...disAdres(eski) };
      for (const [k, v] of Object.entries(req.body)) birlesik[k] = temiz(v);
      throwIfProblems(adresSorunlari(birlesik));
      const yerDegisti = Object.keys(req.body).some((k) => k !== "label" && (birlesik[k] || null) !== (disAdres(eski)[k] || null));
      if (yerDegisti && st.adresSuren.get(id, req.user.id).n) {
        throw new AppError(409, "ADDRESS_IN_USE", "Bu adres süren bir kiralamanın teslim adresi. Kiralama bitene kadar yalnızca adını değiştirebilirsin.");
      }
      const kolonlar = Object.keys(req.body).map((k) => `${ADRES_ALANLARI[k].kolon} = ?`);
      if (kolonlar.length) {
        const degerler = Object.keys(req.body).map((k) => (birlesik[k] === "" ? null : birlesik[k]));
        db.prepare(
          `UPDATE private_addresses SET ${kolonlar.join(", ")}, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
        ).run(...degerler, nowIso(), id, req.user.id);
        audit(db, { actorUserId: req.user.id, action: "address.update", targetType: "private_address", targetId: id });
      }
      return st.adres.get(id, req.user.id);
    });
    return { address: disAdres(guncel) };
  });

  app.delete("/addresses/:id", { schema: KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    // Denetim ve silme tek yazma işleminde: arada ilan yayınlanamaz, talep açılamaz ya da onaylanamaz (BEGIN IMMEDIATE)
    transaction(db, () => {
      if (!st.adres.get(id, req.user.id)) throw notFound("Adres bulunamadı.");
      if (st.adresSuren.get(id, req.user.id).n) {
        throw new AppError(409, "ADDRESS_IN_USE", "Bu adres süren bir kiralamanın teslim adresi. Kiralama bitince silebilirsin.");
      }
      const ilan = st.adresIlan.all(req.user.id).filter((l) => l.adres === id).length;
      if (ilan) throw new AppError(409, "ADDRESS_IN_LISTINGS", `Bu adres ${ilan} ilanında teslim adresi. Silmeden önce o ilanlarda başka bir adres seç.`);
      if (st.adresTalep.get(id, req.user.id).n) {
        throw new AppError(409, "ADDRESS_IN_USE", "Bu adresin ilanında yanıt bekleyen bir kiralama talebi var. Talep sonuçlanınca silebilirsin.");
      }
      const simdi = nowIso();
      st.adresSil.run(simdi, simdi, id, req.user.id);
      audit(db, { actorUserId: req.user.id, action: "address.delete", targetType: "private_address", targetId: id });
    });
    return reply.code(204).send();
  });

  /* ---------- Favoriler (P05) ----------
     Yalnız yayındaki ilan favoriye eklenir. Ekleme ve silme tekrarlanabilir (idempotent).
     Liste yalnız kimlik döner; kartlar /api/listings?ids=… ile çizilir. */
  const fav = {
    liste: db.prepare(`SELECT f.listing_id FROM favorites f
                         JOIN listings l ON l.id = f.listing_id
                        WHERE f.user_id = ? AND l.status = 'published' AND l.deleted_at IS NULL
                        ORDER BY f.created_at DESC, f.listing_id DESC`),
    yayinda: db.prepare("SELECT 1 AS ok FROM listings WHERE id = ? AND status = 'published' AND deleted_at IS NULL"),
    ekle: db.prepare("INSERT OR IGNORE INTO favorites (user_id, listing_id, created_at) VALUES (?, ?, ?)"),
    sil: db.prepare("DELETE FROM favorites WHERE user_id = ? AND listing_id = ?"),
  };
  const favoriKimlikleri = (kullanici) => fav.liste.all(kullanici).map((r) => r.listing_id);

  app.get("/favorites", async (req) => ({ listingIds: favoriKimlikleri(req.user.id) }));

  app.put("/favorites/:id", { schema: KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!fav.yayinda.get(id)) throw notFound("İlan bulunamadı.");
    fav.ekle.run(req.user.id, id, nowIso());
    return reply.code(204).send();
  });

  app.delete("/favorites/:id", { schema: KIMLIK }, async (req, reply) => {
    fav.sil.run(req.user.id, Number(req.params.id));
    return reply.code(204).send();
  });

  // Girişten önce bu tarayıcıda tutulan (geçici) favorileri hesaba taşır.
  app.post(
    "/favorites/merge",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["listingIds"],
          properties: { listingIds: { type: "array", maxItems: 50, items: { type: "integer", minimum: 1, maximum: 1e15 } } },
        },
      },
    },
    async (req) => {
      const simdi = nowIso();
      let eklenen = 0;
      transaction(db, () => {
        for (const id of new Set(req.body.listingIds)) {
          if (fav.yayinda.get(id)) eklenen += fav.ekle.run(req.user.id, id, simdi).changes;
        }
      });
      return { added: eklenen, listingIds: favoriKimlikleri(req.user.id) };
    },
  );

  /* ---------- Ayarlar (P07) ----------
     Satır yoksa varsayılanlar döner; ilk değişiklikte satır oluşur. Pazarlama izni
     consents tablosunda tutulur: her değişiklik yeni bir satır (geçmiş korunur). */
  const ayar = {
    oku: db.prepare("SELECT * FROM user_settings WHERE user_id = ?"),
    yaz: db.prepare(`INSERT INTO user_settings (user_id, default_mode, notify_rental_email, notify_message_email, notify_reminder_email, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON CONFLICT (user_id) DO UPDATE SET default_mode = excluded.default_mode,
                       notify_rental_email = excluded.notify_rental_email, notify_message_email = excluded.notify_message_email,
                       notify_reminder_email = excluded.notify_reminder_email, updated_at = excluded.updated_at`),
    izin: db.prepare("SELECT granted FROM consents WHERE user_id = ? AND purpose = 'marketing_email' ORDER BY id DESC LIMIT 1"),
    izinYaz: db.prepare(`INSERT INTO consents (user_id, purpose, granted, document_version, source, created_at)
                         VALUES (?, 'marketing_email', ?, NULL, 'settings', ?)`),
  };
  const ayarDis = (kullanici) => {
    const a = ayar.oku.get(kullanici);
    return {
      defaultMode: a?.default_mode ?? "renter",
      notifyRentalEmail: (a?.notify_rental_email ?? 1) === 1,
      notifyMessageEmail: (a?.notify_message_email ?? 1) === 1,
      notifyReminderEmail: (a?.notify_reminder_email ?? 1) === 1,
      marketingEmail: (ayar.izin.get(kullanici)?.granted ?? 0) === 1,
      emailDelivery: dogrulama.teslim === "email" ? "email" : "dev_mailbox", // Gmail bağlı değilse ayar ekranı bunu söyler
    };
  };

  app.get("/settings", async (req) => ({ settings: ayarDis(req.user.id) }));

  app.patch(
    "/settings",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            defaultMode: { type: "string", enum: ["renter", "owner"] },
            notifyRentalEmail: { type: "boolean" },
            notifyMessageEmail: { type: "boolean" },
            notifyReminderEmail: { type: "boolean" },
            marketingEmail: { type: "boolean" },
          },
        },
      },
    },
    async (req) => {
      const b = req.body ?? {};
      transaction(db, () => {
        const simdi = nowIso();
        const m = ayarDis(req.user.id);
        const ikili = (v) => (v ? 1 : 0);
        ayar.yaz.run(
          req.user.id,
          b.defaultMode ?? m.defaultMode,
          ikili(b.notifyRentalEmail ?? m.notifyRentalEmail),
          ikili(b.notifyMessageEmail ?? m.notifyMessageEmail),
          ikili(b.notifyReminderEmail ?? m.notifyReminderEmail),
          simdi,
        );
        if (typeof b.marketingEmail === "boolean" && b.marketingEmail !== m.marketingEmail) {
          ayar.izinYaz.run(req.user.id, ikili(b.marketingEmail), simdi);
          audit(db, { actorUserId: req.user.id, action: "consent.marketing_email", targetType: "user", targetId: req.user.id, metadata: { granted: b.marketingEmail } });
        }
        const alanlar = Object.keys(b).filter((k) => k !== "marketingEmail");
        if (alanlar.length) audit(db, { actorUserId: req.user.id, action: "settings.update", targetType: "user", targetId: req.user.id, metadata: { fields: alanlar } });
      });
      return { settings: ayarDis(req.user.id) };
    },
  );

  /* ---------- Kiralamalarım (kiracı bağlamı, P07) ---------- */
  const kiralamalarim = db.prepare(`
    SELECT r.*, l.title, l.status AS listing_status, l.public_district, l.public_neighborhood,
           (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
           (SELECT i.alt_text FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak_alt
      FROM rentals r JOIN listings l ON l.id = r.listing_id
     WHERE r.renter_id = ?
     ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'confirmed' THEN 2 WHEN 'in_progress' THEN 3 ELSE 4 END,
              r.start_date DESC, r.id DESC
     LIMIT 200`);

  app.get("/rentals", async (req) => {
    zamanAsimlariniIsle(db);
    await ctx.odeme.isleriCalistir();
    return { rentals: kiralamalarim.all(req.user.id).map((r) => ({
      id: r.id,
      listing: {
        id: r.listing_id,
        title: r.title,
        // Yalnız yayındaki ilanın sayfası açılır; görsel de yalnız o zaman herkese açık
        available: r.listing_status === "published",
        areaLabel: r.public_neighborhood ? `${r.public_neighborhood}, ${r.public_district}` : r.public_district,
        image: r.kapak && (r.listing_status === "published" || !gorselSrc(r.kapak).startsWith("/api/")) ? { src: gorselSrc(r.kapak, { kucuk: true }), alt: r.kapak_alt } : null,
      },
      start: r.start_date,
      end: r.end_date,
      days: r.days,
      status: r.status,
      statusLabel: KIRALAMA_ADLARI[r.status],
      ...asamaDis(r),
      statusReason: r.status_reason,
      paymentStatus: r.payment_status,
      paymentLabel: odemeEtiketi(r),
      paymentWaived: r.payment_waived === 1,
      disputeStatus: r.dispute_status,
      responseDueAt: r.status === "pending" ? r.response_due_at : null,
      holdExpiresAt: r.status === "approved" ? r.hold_expires_at : null,
      late: Boolean(r.late_flagged_at),
      returnOwnerConfirmed: Boolean(r.return_owner_at),
      cancelledBy: r.cancelled_by,
      totalKurus: r.total_kurus,
      depositKurus: r.deposit_kurus,
      canWithdraw: r.status === "pending" && r.response_due_at > nowIso(),
      actions: ctx.odeme.eylemleriDuzenle(r, "renter", eylemler(r, "renter", { odeme: ctx.odeme.etkin }), ctx.odeme.ozet(r, "renter")),
      createdAt: r.created_at,
    })) };
  });

  /* ---------- Bildirimler (uygulama içi, P07) ----------
     Kayıtlar P06'dan beri oluşuyor (ör. yeni kiralama talebi). Metin istemcide türüne göre yazılır. */
  /* Taraf, kayıttan hesaplanır: kişinin kendi ilanı ya da ilanına gelen kiralama "owner", kalanı "renter"
     (kendi kiraladıkları ve destek, kimlik gibi genel bildirimler). Eski bildirimler de doğru yere düşer. */
  const TARAF = `CASE WHEN n.type LIKE 'listing.%' OR EXISTS (SELECT 1 FROM rentals r
      WHERE r.id = json_extract(n.payload_json, '$.rentalId') AND r.owner_id = n.user_id) THEN 'owner' ELSE 'renter' END`;
  const bil = {
    liste: db.prepare(`SELECT * FROM (SELECT n.id, n.type, n.payload_json, n.read_at, n.created_at, ${TARAF} AS taraf FROM notifications n
                        WHERE n.user_id = ?1) WHERE ?2 IS NULL OR taraf = ?2 ORDER BY id DESC LIMIT 50`),
    okunmamis: db.prepare(`SELECT ${TARAF} AS taraf, count(*) AS n FROM notifications n WHERE n.user_id = ? AND n.read_at IS NULL GROUP BY 1`),
    oku: db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ? AND read_at IS NULL"),
    hepsiniOku: db.prepare(`UPDATE notifications AS n SET read_at = ?1 WHERE n.user_id = ?2 AND n.read_at IS NULL AND (?3 IS NULL OR ${TARAF} = ?3)`),
    ilanBasligi: db.prepare("SELECT title, owner_id FROM listings WHERE id = ?"),
  };
  const ROL = { type: "string", enum: ["owner", "renter"] };
  const okunmamisSay = (kisi) => {
    const s = { owner: 0, renter: 0 };
    for (const x of bil.okunmamis.all(kisi)) s[x.taraf] = x.n;
    return { unread: s.owner + s.renter, unreadByRole: s };
  };
  app.get("/notifications", { schema: { querystring: { type: "object", additionalProperties: false, properties: { role: ROL } } } }, async (req) => ({
    ...okunmamisSay(req.user.id),
    notifications: bil.liste.all(req.user.id, req.query.role ?? null).map((n) => {
      const veri = JSON.parse(n.payload_json);
      const ilan = veri.listingId ? bil.ilanBasligi.get(veri.listingId) : null;
      return {
        id: n.id,
        type: n.type,
        role: n.taraf,
        // Yalnız kullanıcının kendi ilanı ya da talep ettiği ilanın başlığı eklenir
        listingTitle: ilan?.title ?? null,
        data: {
          rentalId: veri.rentalId ?? null, listingId: veri.listingId ?? null, start: veri.start ?? null, end: veri.end ?? null,
          // P10: mesaj, destek ve değerlendirme bildirimleri
          conversationId: veri.conversationId ?? null, ticketId: veri.ticketId ?? null, reviewId: veri.reviewId ?? null,
          // Karar bildirimleri: ilan adı, gerekçe, parça ve tutar (kişinin kendi kaydı)
          title: veri.title ?? null, reason: veri.reason ?? null, item: veri.item ?? null, until: veri.until ?? null, amountKurus: veri.amountKurus ?? null, capturedKurus: veri.capturedKurus ?? null,
        },
        read: n.read_at !== null,
        createdAt: n.created_at,
      };
    }),
  }));
  /* ---------- Kampanyalarım ve Kuponlarım (0047) ---------- */
  app.get("/coupons", async (req) => ctx.kampanya?.hesabim(req.user.id) ?? { coupons: [], upcoming: [], suggestions: [] });
  // Karşılama kartı gösterildi: aynı kupon için bir daha çıkmaz
  app.post("/coupons/:id/greeted", { schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[0-9]{1,15}$" } } } } },
    async (req) => ({ ok: ctx.kampanya?.karsilandi(req.user.id, Number(req.params.id)) ?? false }));

  app.post(
    "/notifications/read",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: { ids: { type: "array", maxItems: 50, items: { type: "integer", minimum: 1, maximum: 1e15 } }, role: ROL },
        },
      },
    },
    async (req) => {
      const simdi = nowIso();
      transaction(db, () => {
        if (Array.isArray(req.body?.ids)) for (const id of req.body.ids) bil.oku.run(simdi, req.user.id, id);
        else bil.hepsiniOku.run(simdi, req.user.id, req.body?.role ?? null);
      });
      return okunmamisSay(req.user.id);
    },
  );
}
