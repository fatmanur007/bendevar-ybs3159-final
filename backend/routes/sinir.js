/* =====================================================================
   Kiralama sınırı yönetimi (backend/routes/sinir.js) · 2026-12-24
   ---------------------------------------------------------------------
   GET  /api/admin/limits                    kurallar ve üç inceleme kuyruğu (admin, ops)
   POST /api/admin/limits/policy             yeni kural sürümü (yalnız admin)
   POST /api/admin/limits/identities/:id     kimlik sonucu (admin, ops)
   POST /api/admin/limits/values/:id         eşya değeri kararı (admin, ops)
   POST /api/admin/limits/reviews/:id        tek talep için istisna kararı (yalnız admin)

   Kimse kendi kimliğini, ilanını ya da tarafı olduğu talebi karara bağlayamaz.
   Aynı kararın tekrarı ikinci kayıt yazmaz (replay); ters karar 409 döner.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { gorselSrc } from "../lib/gorsel.js";
import { metinTemizle } from "../lib/iletisim.js";
import { kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { bildir, durumKaydet, yanitSonu, zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { AppError, audit, notFound, nowIso, validationError } from "../lib/util.js";
import { requireRoles } from "../security.js";

const PERSONEL = requireRoles("admin", "ops");
const YONETICI = requireRoles("admin");
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, required: ["id"] };
const TAM = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const EN_COK = 1_000_000_000;
const LISTE = 50;

export async function sinirRoutes(app, { ctx }) {
  const { db } = ctx;
  const sinir = kiralamaSiniri(db);
  const st = {
    gecmis: db.prepare(`SELECT p.*, f.display_name AS kisi FROM rental_limit_policies p LEFT JOIN profiles f ON f.user_id = p.created_by ORDER BY p.version DESC LIMIT 10`),
    politikaEkle: db.prepare(`INSERT INTO rental_limit_policies (version, enabled, limit1_kurus, points2, returns2, limit2_kurus, points3, returns3, limit3_kurus, note, created_by, created_at)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    sayilar: db.prepare(`SELECT
        (SELECT count(*) FROM listings l WHERE l.status = 'published' AND l.deleted_at IS NULL) AS yayinda,
        (SELECT count(*) FROM listings l LEFT JOIN listing_values v ON v.listing_id = l.id AND v.status = 'approved'
          WHERE l.status = 'published' AND l.deleted_at IS NULL AND v.listing_id IS NULL) AS degersiz,
        (SELECT count(*) FROM user_identity_checks WHERE status = 'requested') AS kimlik,
        (SELECT count(*) FROM listing_values v JOIN listings l ON l.id = v.listing_id AND l.deleted_at IS NULL WHERE v.status = 'pending') AS deger,
        (SELECT count(*) FROM rental_limits x JOIN rentals r ON r.id = x.rental_id AND r.status = 'pending' WHERE x.review_status = 'pending') AS inceleme`),
    kimlikler: db.prepare(`SELECT c.user_id, c.updated_at, p.display_name FROM user_identity_checks c LEFT JOIN profiles p ON p.user_id = c.user_id
                            WHERE c.status = 'requested' ORDER BY c.updated_at, c.user_id LIMIT ${LISTE}`),
    degerler: db.prepare(`SELECT v.listing_id, v.value_kurus, v.updated_at, l.title, l.brand, l.model, l.condition, l.daily_price_kurus, l.owner_id, p.display_name,
          (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak
        FROM listing_values v JOIN listings l ON l.id = v.listing_id AND l.deleted_at IS NULL LEFT JOIN profiles p ON p.user_id = l.owner_id
       WHERE v.status = 'pending' ORDER BY (l.status = 'published') DESC, v.updated_at, v.listing_id LIMIT ${LISTE}`),
    incelemeler: db.prepare(`SELECT r.*, x.value_kurus AS deger, x.policy_version, l.title, pk.display_name AS kiraci, ps.display_name AS sahip
        FROM rental_limits x JOIN rentals r ON r.id = x.rental_id JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles pk ON pk.user_id = r.renter_id LEFT JOIN profiles ps ON ps.user_id = r.owner_id
       WHERE x.review_status = 'pending' AND r.status = 'pending' ORDER BY r.response_due_at, r.id LIMIT ${LISTE}`),
    kimlik: db.prepare("SELECT * FROM user_identity_checks WHERE user_id = ?"),
    kimlikYaz: db.prepare("UPDATE user_identity_checks SET status = ?, note = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE user_id = ?"),
    deger: db.prepare("SELECT v.*, l.owner_id, l.title FROM listing_values v JOIN listings l ON l.id = v.listing_id AND l.deleted_at IS NULL WHERE v.listing_id = ?"),
    degerYaz: db.prepare("UPDATE listing_values SET status = ?, note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE listing_id = ?"),
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    sureYaz: db.prepare("UPDATE rentals SET response_due_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'"),
    reddet: db.prepare("UPDATE rentals SET status = 'rejected', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'"),
    bildirimEkle: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)"),
  };

  const notAl = (v, zorunlu) => {
    const n = metinTemizle(v ?? "").trim();
    if (n.length > 500 || (zorunlu && n.length < 10)) throw new AppError(400, "VALIDATION", "Gerekçeyi 10–500 karakterle yaz.", { note: "10–500 karakter." });
    return n || null;
  };
  const kendisi = () => new AppError(403, "OWN_RECORD", "Kendi kaydın için karar veremezsin; başka bir yetkili incelemeli.");
  const kararli = () => new AppError(409, "ALREADY_DECIDED", "Bu kayıt için daha önce farklı bir karar verildi. Sayfayı yenile.");

  function ozet(roller) {
    zamanAsimlariniIsle(db);
    const s = st.sayilar.get();
    return {
      policy: sinir.politika(),
      history: st.gecmis.all().map((p) => ({
        version: p.version, enabled: p.enabled === 1, note: p.note, by: p.kisi, createdAt: p.created_at,
        limits: [p.limit1_kurus, p.limit2_kurus, p.limit3_kurus], points: [0, p.points2, p.points3], returns: [0, p.returns2, p.returns3],
      })),
      counts: { published: s.yayinda, publishedWithoutValue: s.degersiz, identities: s.kimlik, values: s.deger, reviews: s.inceleme },
      canDecideReviews: roller.includes("admin"),
      identities: st.kimlikler.all().map((k) => {
        const d = sinir.kisiDurumu(k.user_id);
        return { userId: k.user_id, name: k.display_name, points: d.points, returns: d.returns, requestedAt: k.updated_at };
      }),
      values: st.degerler.all().map((v) => ({
        listingId: v.listing_id, title: v.title, brand: v.brand, model: v.model, condition: v.condition, valueKurus: v.value_kurus,
        dailyPriceKurus: v.daily_price_kurus, owner: v.display_name, updatedAt: v.updated_at, image: v.kapak ? gorselSrc(v.kapak, { kucuk: true }) : null,
      })),
      reviews: st.incelemeler.all().map((r) => {
        const d = sinir.kisiDurumu(r.renter_id, { haric: r.id });
        return {
          rentalId: r.id, listingId: r.listing_id, title: r.title, renter: r.kiraci, owner: r.sahip, start: r.start_date, end: r.end_date,
          valueKurus: r.deger, totalKurus: r.total_kurus, depositKurus: r.deposit_kurus, points: d.points, returns: d.returns, identity: d.identity,
          activeCount: d.activeCount, activeTotalKurus: d.activeTotalKurus, responseDueAt: r.response_due_at,
        };
      }),
    };
  }

  app.get("/admin/limits", { preHandler: PERSONEL }, async (req, reply) => {
    reply.header("cache-control", "private, no-store");
    return ozet(req.user.roles);
  });

  app.post(
    "/admin/limits/policy",
    {
      preHandler: YONETICI,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["baseVersion", "enabled", "limit1Kurus", "points2", "returns2", "limit2Kurus", "points3", "returns3", "limit3Kurus", "note"],
          properties: {
            baseVersion: TAM(1, 1e9), enabled: { type: "boolean" }, note: { type: "string", maxLength: 1000 },
            limit1Kurus: TAM(100, EN_COK), limit2Kurus: TAM(100, EN_COK), limit3Kurus: TAM(100, EN_COK),
            points2: TAM(1, 100000), points3: TAM(1, 100000), returns2: TAM(1, 10000), returns3: TAM(1, 10000),
          },
        },
      },
    },
    async (req) => {
      const b = req.body;
      const f = {};
      if (b.limit2Kurus <= b.limit1Kurus) f.limit2Kurus = "İkinci sınır birinciden büyük olmalı.";
      if (b.limit3Kurus <= b.limit2Kurus) f.limit3Kurus = "Üçüncü sınır ikinciden büyük olmalı.";
      if (b.points3 <= b.points2) f.points3 = "Üçüncü seviyenin puanı ikinciden büyük olmalı.";
      if (b.returns3 <= b.returns2) f.returns3 = "Üçüncü seviyenin iade sayısı ikinciden büyük olmalı.";
      if (Object.keys(f).length) throw validationError(f);
      const not = notAl(b.note, true);
      transaction(db, () => {
        const p = sinir.politika();
        if (p.version !== b.baseVersion) throw new AppError(409, "VERSION_CONFLICT", "Kurallar bu arada değişti. Sayfayı yenileyip yeniden dene.");
        const simdi = nowIso();
        st.politikaEkle.run(p.version + 1, b.enabled ? 1 : 0, b.limit1Kurus, b.points2, b.returns2, b.limit2Kurus, b.points3, b.returns3, b.limit3Kurus, not, req.user.id, simdi);
        sinir.bekleyenleriEsitle();
        audit(db, { actorUserId: req.user.id, action: "limits.policy_changed", targetType: "limit_policy", targetId: p.version + 1, metadata: { from: p.version, enabled: b.enabled } });
      });
      return ozet(req.user.roles);
    },
  );

  const karar = (yol, yetki, islem, secenekler, ek, fn) =>
    app.post(`/admin/limits/${yol}/:id`, {
      preHandler: yetki,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["action", ...Object.keys(ek)],
                properties: { action: { type: "string", enum: secenekler }, note: { type: "string", maxLength: 1000 }, ...ek } },
      },
    }, async (req) => {
      const olumsuz = req.body.action !== secenekler[0];
      const not = notAl(req.body.note, olumsuz || islem === "review");
      zamanAsimlariniIsle(db);
      const yazildi = transaction(db, () => fn(Number(req.params.id), { ...req.body, not, olumsuz }, req.user.id, nowIso()));
      return { ...ozet(req.user.roles), replay: !yazildi };
    });

  /* ---------- Kimlik: yalnız sonuç. Belge, numara ya da görüntü istenmez ve saklanmaz. ---------- */
  karar("identities", PERSONEL, "identity", ["verify", "reject"], {}, (id, b, ben, simdi) => {
    const k = st.kimlik.get(id);
    if (!k) throw notFound("Başvuru bulunamadı.");
    if (id === ben) throw kendisi();
    const yeni = b.olumsuz ? "rejected" : "verified";
    if (k.status === yeni) return false;
    if (k.status === "rejected") throw kararli();
    st.kimlikYaz.run(yeni, b.not, ben, simdi, simdi, id);
    st.bildirimEkle.run(id, `identity.${yeni}`, JSON.stringify({ reason: b.olumsuz ? b.not : null }), `identity:${yeni}:${simdi}`, simdi);
    audit(db, { actorUserId: ben, action: `identity.${yeni}`, targetType: "user", targetId: id });
    return true;
  });

  /* ---------- Eşya değeri: ekranda görülen değer onaylanır; bu arada değiştiyse karar yazılmaz. ---------- */
  karar("values", PERSONEL, "value", ["approve", "return"], { expectedValueKurus: TAM(100, EN_COK) }, (id, b, ben, simdi) => {
    const v = st.deger.get(id);
    if (!v) throw notFound("Eşya değeri bulunamadı.");
    if (v.owner_id === ben) throw kendisi();
    if (v.value_kurus !== b.expectedValueKurus) throw new AppError(409, "VALUE_CHANGED", "İlan sahibi değeri değiştirdi. Sayfayı yenileyip yeni değeri incele.");
    const yeni = b.olumsuz ? "returned" : "approved";
    if (v.status === yeni) return false;
    if (v.status !== "pending") throw kararli();
    st.degerYaz.run(yeni, b.not, ben, simdi, simdi, id);
    if (!b.olumsuz) sinir.bekleyenleriEsitle(id);
    st.bildirimEkle.run(v.owner_id, `listing.value_${yeni}`, JSON.stringify({ listingId: id, title: v.title, reason: b.olumsuz ? b.not : null }), `listing:${id}:value:${simdi}`, simdi);
    audit(db, { actorUserId: ben, action: `listing.value_${yeni}`, targetType: "listing", targetId: id, metadata: { valueKurus: v.value_kurus } });
    return true;
  });

  /* ---------- Tek talebe özel istisna ---------- */
  karar("reviews", YONETICI, "review", ["approve", "reject"], {}, (id, b, ben, simdi) => {
    const r = st.kiralama.get(id);
    const x = r && sinir.kayit(id);
    if (!x || x.review_status === "none") throw notFound("İncelenecek talep bulunamadı.");
    if ([r.renter_id, r.owner_id].includes(ben)) throw kendisi();
    const yeni = b.olumsuz ? "rejected" : "approved";
    if (x.review_status === yeni) return false;
    if (x.review_status !== "pending") throw kararli();
    if (r.status !== "pending") throw new AppError(409, "INVALID_STATE", "Bu talep artık yanıt beklemiyor.");
    if (!sinir.incelemeKarari(r, { onay: !b.olumsuz, not: b.not, yetkili: ben, simdi })) throw kararli();
    if (b.olumsuz) {
      const neden = "BendeVar incelemesi olumsuz sonuçlandı.";
      st.reddet.run(neden, simdi, id);
      durumKaydet(db, r, "rejected", { aktor: ben, tur: "admin", neden, simdi });
      bildir(db, r.renter_id, "rental.rejected", r, { simdi });
      bildir(db, r.owner_id, "rental.review_rejected", r, { simdi });
    } else {
      st.sureYaz.run(yanitSonu(Date.parse(simdi), r.start_date), simdi, id); // inceleme süresi sahibin yanıt süresinden yemez
      bildir(db, r.renter_id, "rental.review_approved", r, { simdi, anahtar: `review-renter:${simdi}` });
      bildir(db, r.owner_id, "rental.review_approved", r, { simdi, anahtar: `review-owner:${simdi}` });
    }
    audit(db, { actorUserId: ben, action: `rental.limit_review_${yeni}`, targetType: "rental", targetId: id, metadata: { valueKurus: x.value_kurus, policy: x.policy_version } });
    return true;
  });
}
