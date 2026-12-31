/* Favori listesinin yayında olmayan bölümü (salt okunur).
   GET /api/me/favorites yalnız yayındaki ilanları döner; kişi kaydettiği ilanın neden kaybolduğunu buradan görür.
   Askıya alma gibi iç nedenler söylenmez: "paused" geçici olarak yayında değil, ötekiler kaldırıldı. */
import { requireUser } from "../security.js";

export async function favoriRoutes(app, { ctx }) {
  const kapali = ctx.db.prepare(`SELECT l.id, l.title, l.status, l.deleted_at
      FROM favorites f JOIN listings l ON l.id = f.listing_id
     WHERE f.user_id = ? AND (l.status <> 'published' OR l.deleted_at IS NOT NULL)
     ORDER BY f.created_at DESC, f.listing_id DESC LIMIT 200`);
  app.get("/me/favorites/kapali", { preHandler: requireUser }, async (req) => ({
    items: kapali.all(req.user.id).map((r) => ({ id: r.id, title: r.title, paused: r.status === "paused" && !r.deleted_at })),
  }));
}
