/* =====================================================================
   Fotoğraf ve parça doğrulaması, ekip tarafı (backend/routes/ekipman.js) · 2026-12-25
   ---------------------------------------------------------------------
   GET  /api/admin/equipment                 karar bekleyen ilanlar (admin, ops)
   GET  /api/admin/listings/:id/equipment    parçalar, fotoğraflar, uyarılar
   POST /api/admin/listings/:id/equipment    tek parça için karar
   Karar, ekranda görülen fotoğrafa ve beyana bağlıdır; ikisinden biri değişirse geçerliliğini yitirir.
   Kimse kendi ilanı için karar veremez.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { ekipmanServisi } from "../lib/ekipman.js";
import { metinTemizle } from "../lib/iletisim.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const PERSONEL = requireRoles("admin", "ops");
const OPERASYON = requireRoles("ops");
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, required: ["id"] };

export async function ekipmanRoutes(app, { ctx }) {
  const { db } = ctx;
  const ekipman = ekipmanServisi(db);
  if (!ekipman) return; // 0042 uygulanmadıysa uçlar açılmaz
  const st = {
    ilan: db.prepare("SELECT * FROM listings WHERE id = ? AND deleted_at IS NULL"),
    bekleyen: db.prepare(`SELECT l.*, p.display_name AS sahip, min(e.updated_at) AS bekleme FROM listing_equipment e
        JOIN listing_images i ON i.id = e.image_id AND i.deleted_at IS NULL
        JOIN listings l ON l.id = e.listing_id AND l.deleted_at IS NULL AND l.status IN ('published', 'pending_review', 'paused')
        LEFT JOIN profiles p ON p.user_id = l.owner_id
       WHERE e.review_status = 'none' AND e.included = 1 GROUP BY l.id ORDER BY bekleme, l.id LIMIT 200`),
    bildir: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)"),
  };
  const ilan = (id) => { const l = st.ilan.get(id); if (!l) throw notFound("İlan bulunamadı."); return l; };
  const dis = (l, ben) => ({ listingId: l.id, title: l.title, ownListing: l.owner_id === ben, ...ekipman.durum(l), images: ekipman.fotolar(l.id), warnings: ekipman.uyarilar(l, { ekip: true }) });

  const bekleyenler = () => st.bekleyen.all().map((l) => {
        const d = ekipman.durum(l);
        return { id: l.id, title: l.title, owner: l.sahip, since: l.bekleme, waiting: d.items.filter((x) => x.status === "unverified" && x.declared && x.imageId).length, verified: d.verifiedCount, total: d.declaredCount };
  }).filter((x) => x.waiting);
  ctx.parcaBekleyen = bekleyenler; // operasyon görevleri aynı listeyi okur
  app.get("/admin/equipment", { preHandler: PERSONEL }, async (req, reply) => {
    reply.header("cache-control", "private, no-store");
    return { listings: bekleyenler() };
  });

  app.get("/admin/listings/:id/equipment", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => dis(ilan(Number(req.params.id)), req.user.id));

  app.post(
    "/admin/listings/:id/equipment",
    {
      preHandler: OPERASYON,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["key", "label", "action"],
          properties: {
            key: { type: "string", minLength: 1, maxLength: 80 }, label: { type: "string", minLength: 1, maxLength: 80 },
            imageId: { type: ["integer", "null"], minimum: 1, maximum: 1e15 }, action: { type: "string", enum: ["verified", "photo_needed", "mismatch"] },
            note: { type: "string", maxLength: 1000 },
          },
        },
      },
    },
    async (req) => {
      const { key, label, action, imageId = null } = req.body;
      const olumlu = action === "verified";
      const not = metinTemizle(req.body.note ?? "").trim();
      if (not.length > 500 || (!olumlu && not.length < 10)) throw new AppError(400, "VALIDATION", "Ne beklediğini 10–500 karakterle yaz.", { note: "10–500 karakter." });
      const l = transaction(db, () => {
        const v = ilan(Number(req.params.id));
        if (v.owner_id === req.user.id) throw new AppError(403, "OWN_RECORD", "Kendi ilanın için karar veremezsin; başka bir yetkili incelemeli.");
        const once = ekipman.durum(v);
        const kalem = once.items.find((x) => x.key === key && x.declared);
        if (!kalem || kalem.label !== label) throw new AppError(409, "ITEM_CHANGED", "İlan sahibi listeyi değiştirdi. Sayfayı yenileyip yeniden bak.");
        if (olumlu && !imageId) throw new AppError(400, "PHOTO_REQUIRED", "Fotoğraf görmeden parça doğrulanamaz. Parçanın göründüğü fotoğrafı seç.", { imageId: "Fotoğraf seç." });
        if (imageId && !ekipman.fotolar(v.id).some((f) => f.id === imageId)) throw new AppError(409, "PHOTO_CHANGED", "Bu fotoğraf ilandan kaldırılmış. Sayfayı yenile.");
        const simdi = nowIso();
        ekipman.st.kararYaz.run(v.id, key, imageId, action, imageId, label, not || null, req.user.id, simdi, simdi);
        const sonra = ekipman.durum(v);
        // Olumlu kararda her parça için değil, ilanın tamamı bitince haber verilir
        if (!olumlu) st.bildir.run(v.owner_id, "listing.equipment_note", JSON.stringify({ listingId: v.id, title: v.title, item: label, status: action, reason: not }), `listing:${v.id}:equipment:${key}:${simdi}`, simdi);
        else if (sonra.complete && !once.complete) st.bildir.run(v.owner_id, "listing.equipment_verified", JSON.stringify({ listingId: v.id, title: v.title }), `listing:${v.id}:equipment:${simdi}`, simdi);
        audit(db, { actorUserId: req.user.id, action: "listing.equipment_reviewed", targetType: "listing", targetId: v.id, metadata: { item: key, result: action, imageId } });
        return v;
      });
      return dis(l, req.user.id);
    },
  );
}
