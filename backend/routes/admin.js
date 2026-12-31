/* =====================================================================
   Personel uçları (backend/routes/admin.js) · P04
   ---------------------------------------------------------------------
   Yetki her istekte sunucuda, veri tabanındaki user_roles'tan okunur.
     admin      kullanıcı listesi, yetki verme/alma, denetim kaydı
     ops        kullanıcı listesi (salt okunur)
     marketing  yalnız izin özeti (toplu sayılar)
   Yönetici kendi yetkisini değiştiremez (API + veri tabanı CHECK).
   ===================================================================== */

import { AppError, araKalibi, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";
import { hassasAyikla } from "./yonetim.js";

const SAYFA = 20;
const ROLLER = ["admin", "ops", "marketing"];
const sayfaSemasi = { type: "string", pattern: "^[1-9][0-9]{0,5}$" };

export async function adminRoutes(app, { ctx }) {
  const { db } = ctx;

  const st = {
    kullanicilar: db.prepare(`
      SELECT u.id, u.email, p.display_name, u.status, u.email_verified_at, u.is_demo, u.created_at,
             (SELECT group_concat(role, ',') FROM (SELECT role FROM user_roles r WHERE r.user_id = u.id ORDER BY role)) AS roles
        FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE (?1 IS NULL OR tr_ara(u.email) LIKE ?1 ESCAPE '\\' OR tr_ara(p.display_name) LIKE ?1 ESCAPE '\\')
         AND (?4 IS NULL OR u.status = ?4)
         AND (?5 IS NULL OR (?5 = 'staff' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id))
                         OR (?5 = 'customer' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)))
       ORDER BY u.id LIMIT ?2 OFFSET ?3`),
    kullaniciSay: db.prepare(`
      SELECT count(*) AS n FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE (?1 IS NULL OR tr_ara(u.email) LIKE ?1 ESCAPE '\\' OR tr_ara(p.display_name) LIKE ?1 ESCAPE '\\')
         AND (?2 IS NULL OR u.status = ?2)
         AND (?3 IS NULL OR (?3 = 'staff' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id))
                         OR (?3 = 'customer' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)))`),
    etkinKullanici: db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'"),
    roller: db.prepare("SELECT role FROM user_roles WHERE user_id = ? ORDER BY role"),
    rolVer: db.prepare("INSERT OR IGNORE INTO user_roles (user_id, role, granted_by, granted_at) VALUES (?, ?, ?, ?)"),
    rolAl: db.prepare("DELETE FROM user_roles WHERE user_id = ? AND role = ?"),
    denetim: db.prepare(`SELECT e.id, e.actor_user_id, e.action, e.target_type, e.target_id, e.metadata_json, e.created_at, p.display_name AS actor_name
                           FROM audit_events e LEFT JOIN profiles p ON p.user_id = e.actor_user_id
                          WHERE (?1 IS NULL OR tr_ara(e.action) LIKE ?1 ESCAPE '\\') AND (?2 IS NULL OR e.target_type = ?2)
                            AND (?3 IS NULL OR e.target_id = ?3) AND (?4 IS NULL OR e.actor_user_id = ?4)
                          ORDER BY e.id DESC LIMIT ?5 OFFSET ?6`),
    denetimSay: db.prepare(`SELECT count(*) AS n FROM audit_events e
                             WHERE (?1 IS NULL OR tr_ara(e.action) LIKE ?1 ESCAPE '\\') AND (?2 IS NULL OR e.target_type = ?2)
                               AND (?3 IS NULL OR e.target_id = ?3) AND (?4 IS NULL OR e.actor_user_id = ?4)`),
    denetimTurleri: db.prepare("SELECT DISTINCT target_type FROM audit_events WHERE target_type IS NOT NULL ORDER BY 1"),
    izinOzeti: db.prepare(`
      WITH son AS (
        SELECT c.user_id, c.purpose, c.granted FROM consents c
         WHERE c.id = (SELECT max(c2.id) FROM consents c2 WHERE c2.user_id = c.user_id AND c2.purpose = c.purpose)
      )
      SELECT son.purpose, son.granted, count(*) AS users
        FROM son JOIN users u ON u.id = son.user_id AND u.status = 'active'
       GROUP BY son.purpose, son.granted ORDER BY son.purpose, son.granted`),
  };

  const rolleri = (id) => st.roller.all(id).map((r) => r.role);

  app.get(
    "/admin/users",
    {
      preHandler: requireRoles("admin", "ops"),
      schema: {
        querystring: {
          type: "object",
          properties: {
            page: sayfaSemasi, q: { type: "string", maxLength: 100 },
            status: { type: "string", enum: ["active", "suspended"] }, kind: { type: "string", enum: ["staff", "customer"] },
          },
        },
      },
    },
    async (req) => {
      const sayfa = Number(req.query.page ?? 1);
      const q = req.query.q?.trim();
      const desen = araKalibi(q);
      const durum = req.query.status ?? null;
      const tur = req.query.kind ?? null;
      const toplam = st.kullaniciSay.get(desen, durum, tur).n;
      return {
        users: st.kullanicilar.all(desen, SAYFA, (sayfa - 1) * SAYFA, durum, tur).map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.display_name,
          status: u.status,
          emailVerified: Boolean(u.email_verified_at),
          roles: u.roles ? u.roles.split(",") : [],
          isDemo: Boolean(u.is_demo),
          createdAt: u.created_at,
        })),
        page: sayfa,
        pageSize: SAYFA,
        total: toplam,
        pageCount: Math.max(1, Math.ceil(toplam / SAYFA)),
      };
    },
  );

  const rolParams = {
    params: {
      type: "object",
      properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" }, role: { type: "string", enum: ROLLER } },
    },
  };

  function hedef(req) {
    const id = Number(req.params.id);
    if (id === req.user.id) throw new AppError(403, "SELF_ROLE_CHANGE", "Kendi yetkini değiştiremezsin.");
    if (!st.etkinKullanici.get(id)) throw notFound("Kullanıcı bulunamadı.");
    return id;
  }

  app.put("/admin/users/:id/roles/:role", { preHandler: requireRoles("admin"), schema: rolParams }, async (req) => {
    const id = hedef(req);
    if (st.rolVer.run(id, req.params.role, req.user.id, nowIso()).changes === 1) {
      audit(db, { actorUserId: req.user.id, action: "role.grant", targetType: "user", targetId: id, metadata: { role: req.params.role } });
    }
    return { roles: rolleri(id) };
  });

  app.delete("/admin/users/:id/roles/:role", { preHandler: requireRoles("admin"), schema: rolParams }, async (req) => {
    const id = hedef(req);
    if (st.rolAl.run(id, req.params.role).changes === 1) {
      audit(db, { actorUserId: req.user.id, action: "role.revoke", targetType: "user", targetId: id, metadata: { role: req.params.role } });
    }
    return { roles: rolleri(id) };
  });

  app.get(
    "/admin/audit-events",
    {
      preHandler: requireRoles("admin"),
      schema: {
        querystring: {
          type: "object",
          properties: {
            page: sayfaSemasi,
            action: { type: "string", maxLength: 64, pattern: "^[a-z_.]*$" },
            targetType: { type: "string", maxLength: 40, pattern: "^[a-z_]*$" },
            targetId: { type: "string", pattern: "^[1-9][0-9]{0,15}$" },
            actor: { type: "string", pattern: "^[1-9][0-9]{0,15}$" },
          },
        },
      },
    },
    async (req) => {
      const sayfa = Number(req.query.page ?? 1);
      const q = req.query;
      // action önekle aranır: "user." → user.suspended, user.reinstated …
      const arg = [q.action ? `${q.action.replace(/[\\%_]/g, (c) => "\\" + c)}%` : null, q.targetType || null, q.targetId ? Number(q.targetId) : null, q.actor ? Number(q.actor) : null];
      const toplam = st.denetimSay.get(...arg).n;
      return {
        events: st.denetim.all(...arg, SAYFA, (sayfa - 1) * SAYFA).map((e) => ({
          id: e.id,
          actorUserId: e.actor_user_id,
          actor: e.actor_user_id ? (e.actor_name ?? `Kullanıcı #${e.actor_user_id}`) : "Sistem",
          action: e.action,
          targetType: e.target_type,
          targetId: e.target_id,
          // Denetim kaydına kişisel veri yazılmaz; yine de çıkışta hassas olabilecek anahtarlar atılır.
          metadata: e.metadata_json ? hassasAyikla(JSON.parse(e.metadata_json)) : null,
          createdAt: e.created_at,
        })),
        targetTypes: st.denetimTurleri.all().map((r) => r.target_type),
        page: sayfa,
        pageSize: SAYFA,
        total: toplam,
        pageCount: Math.max(1, Math.ceil(toplam / SAYFA)),
      };
    },
  );

  app.get("/marketing/consents/summary", { preHandler: requireRoles("marketing", "admin") }, async () => ({
    summary: st.izinOzeti.all().map((r) => ({ purpose: r.purpose, granted: Boolean(r.granted), users: r.users })),
  }));
}
