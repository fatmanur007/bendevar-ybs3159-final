/* =====================================================================
   CRM görev listesi ve rol/erişim matrisi (backend/routes/crm-gorev.js) · P18-F
   ---------------------------------------------------------------------
     GET  /crm/tasks                         görevler: açık destek talepleri, geciken iadeler, incelenecek ilanlar
     POST /crm/tasks/:type/:id/assign        bana ata / sorumluyu değiştir / atamayı kaldır (denetim kaydına yazılır)
     GET  /crm/access                        rol ve erişim matrisi (yalnız yönetici); sunucunun gerçek kurallarından üretilir

   Görevler yalnız web sitesinin gerçek işleridir; sentetik ders verisinde görev yoktur.
   Görev kayıttan türetilir: koşul kalkınca (iade alındı, ilan karara bağlandı, talep çözüldü) listeden düşer.
   Liste müşteri adı taşımaz; müşteriye yalnız kayıt bağlantısıyla gidilir (ekran görüntüsü ve gizlilik).
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { TALEP_ASAMALARI, talepAsamasi } from "../lib/destek-durum.js";
import { slaOzeti } from "../lib/crm-sla.js";
import { MODUL_ROLLERI, ROLLER, ROL_ADLARI, YETENEK_ROLLERI, islemAdi, ucBolumu } from "../lib/crm-yetki.js";
import { bugunTR, gunFarki } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const PERSONEL = requireRoles("admin", "ops");
const OPERASYON = requireRoles("ops"); // görev dağıtımı
const YONETICI = requireRoles("admin");
const secim = (...d) => ({ type: "string", enum: d });

export const GOREV_TURLERI = Object.freeze({ ticket: "Destek talebi", overdue_return: "Geciken iade", listing_review: "İlan incelemesi", dispute_review: "Uyuşmazlık incelemesi", parts_check: "Parça kontrolü" });
/** Kişiye atanabilen türler (atama tablosunun kuralı). Ötekiler ekibin ortak kuyruğudur. */
export const ATANABILIR = Object.freeze(["ticket", "overdue_return", "listing_review"]);
const KAPALI_TALEP = ["resolved", "closed"];
const KISI = { type: ["integer", "null"], minimum: 1, maximum: 1e15 };

export async function crmGorevRoutes(app, { ctx }) {
  const { db, crm } = ctx;
  const st = {
    atamalar: db.prepare("SELECT task_type, target_id, assignee_user_id, updated_at FROM crm_task_assignments"),
    atama: db.prepare("SELECT assignee_user_id FROM crm_task_assignments WHERE task_type = ? AND target_id = ?"),
    ata: db.prepare(`INSERT INTO crm_task_assignments (task_type, target_id, assignee_user_id, assigned_by, updated_at) VALUES (?, ?, ?, ?, ?)
                     ON CONFLICT (task_type, target_id) DO UPDATE SET assignee_user_id = excluded.assignee_user_id, assigned_by = excluded.assigned_by, updated_at = excluded.updated_at`),
    talep: db.prepare("SELECT id, status, assigned_to FROM support_tickets WHERE id = ?"),
    talepAta: db.prepare("UPDATE support_tickets SET assigned_to = ?, updated_at = ? WHERE id = ?"),
    ilanlar: db.prepare(`SELECT l.id, l.title, l.status, l.owner_id, l.submitted_at, l.updated_at,
                                (SELECT count(*) FROM listing_reports x WHERE x.listing_id = l.id AND x.status IN ('open', 'reviewing')) AS reports,
                                (SELECT min(created_at) FROM listing_reports x WHERE x.listing_id = l.id AND x.status IN ('open', 'reviewing')) AS first_report_at
                           FROM listings l
                          WHERE l.deleted_at IS NULL
                            AND (l.status = 'pending_review' OR EXISTS (SELECT 1 FROM listing_reports x WHERE x.listing_id = l.id AND x.status IN ('open', 'reviewing')))`),
    ekip: db.prepare(`SELECT u.id, p.display_name AS name, (SELECT group_concat(role) FROM (SELECT role FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'ops') ORDER BY role)) AS roles
                        FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                       WHERE u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops') ORDER BY p.display_name, u.id`),
    atanabilir: db.prepare(`SELECT 1 FROM users u WHERE u.id = ? AND u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops')`),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    musteri: db.prepare("SELECT id FROM crm_customers WHERE user_id = ?"),
  };
  const adi = (id) => (id ? st.ad.get(id)?.display_name ?? `#${id}` : null);
  const kisi = (id) => (id ? { id, name: adi(id) } : null);

  /** Bütün açık görevler, şu anki sorumlularıyla. */
  function gorevler() {
    const bugun = bugunTR();
    const simdi = nowIso();
    const web = crm.kaynakAl("web").veri;
    const atanan = new Map(st.atamalar.all().map((a) => [`${a.task_type}:${a.target_id}`, a.assignee_user_id]));
    const talepler = web.tickets.filter((t) => !KAPALI_TALEP.includes(t.status)).map((t) => {
      const sla = slaOzeti(t, simdi);
      return {
        type: "ticket", id: t.id, title: t.subject, reference: t.reference, since: t.createdAt, assignee: kisi(t.assigneeId),
        detail: { priority: t.priority, status: t.status, statusLabel: TALEP_ASAMALARI[talepAsamasi(t)], resolution: sla.resolution.state }, customerId: t.customerId ?? null,
      };
    });
    const gecikenler = web.rentals.filter((r) => r.status === "in_progress" && r.end < bugun).map((r) => ({
      type: "overdue_return", id: r.id, title: r.title, reference: r.reference, since: r.end, assignee: kisi(atanan.get(`overdue_return:${r.id}`)),
      detail: { end: r.end, daysLate: gunFarki(r.end, bugun) }, customerId: r.renterId ?? null,
    }));
    const ilanlar = st.ilanlar.all().map((l) => ({
      type: "listing_review", id: l.id, title: l.title ?? "Başlıksız ilan", reference: `İlan #${l.id}`,
      since: l.status === "pending_review" ? (l.submitted_at ?? l.updated_at) : l.first_report_at, assignee: kisi(atanan.get(`listing_review:${l.id}`)),
      detail: { pendingReview: l.status === "pending_review", openReports: l.reports }, customerId: st.musteri.get(l.owner_id)?.id ?? null,
    }));
    // Ön incelemesi yapılmamış ya da yöneticinin geri gönderdiği uyuşmazlıklar; karar bekleyen dosya operasyonun işi değildir
    const uyusmazliklar = (ctx.uyusmazlikDosyalari?.() ?? []).filter((u) => ["inspection", "returned"].includes(u.state)).map((u) => ({
      type: "dispute_review", id: u.rentalId, title: u.title, reference: `#${u.rentalId}`, since: u.returned?.createdAt ?? u.openedAt, assignee: null,
      detail: { state: u.state, returnReason: u.returned?.reason ?? null }, customerId: null,
    }));
    const parcalar = (ctx.parcaBekleyen?.() ?? []).map((p) => ({
      type: "parts_check", id: p.id, title: p.title, reference: `İlan #${p.id}`, since: p.since, assignee: null, detail: { waiting: p.waiting, total: p.total }, customerId: null,
    }));
    return [...talepler, ...gecikenler, ...ilanlar, ...uyusmazliklar, ...parcalar].map((g) => ({ ...g, assignable: ATANABILIR.includes(g.type) }));
  }
  ctx.crmGorevler = gorevler; // operasyon özeti aynı listeyi sayar

  const SORUMLU = secim("me", "unassigned", "others", "shared", "all");
  app.get("/crm/tasks", { preHandler: PERSONEL, schema: { querystring: { type: "object", additionalProperties: false, properties: { assignee: SORUMLU, type: secim(...Object.keys(GOREV_TURLERI)) } } } }, async (req) => {
    const ben = req.user.id;
    const hepsi = gorevler();
    const sorumlu = req.query.assignee ?? "me";
    const uygun = (g) => (sorumlu === "me" ? g.assignee?.id === ben : sorumlu === "unassigned" ? g.assignable && !g.assignee : sorumlu === "shared" ? !g.assignable : sorumlu === "others" ? Boolean(g.assignee) && g.assignee.id !== ben : true);
    const liste = hepsi.filter((g) => uygun(g) && (!req.query.type || g.type === req.query.type))
      .sort((a, b) => (a.since ?? "~").localeCompare(b.since ?? "~") || a.id - b.id);
    return {
      tasks: liste, types: GOREV_TURLERI, assignee: sorumlu,
      counts: { mine: hepsi.filter((g) => g.assignee?.id === ben).length, unassigned: hepsi.filter((g) => g.assignable && !g.assignee).length, shared: hepsi.filter((g) => !g.assignable).length, all: hepsi.length,
        byType: Object.fromEntries(Object.keys(GOREV_TURLERI).map((t) => [t, hepsi.filter((g) => g.type === t).length])) },
      staff: st.ekip.all().map((u) => ({ id: u.id, name: u.name ?? `#${u.id}`, roles: u.roles.split(",") })),
    };
  });

  app.post(
    "/crm/tasks/:type/:id/assign",
    {
      preHandler: OPERASYON,
      schema: {
        params: { type: "object", required: ["type", "id"], properties: { type: secim(...ATANABILIR), id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } },
        body: { type: "object", additionalProperties: false, required: ["assigneeId", "expectedAssigneeId"], properties: { assigneeId: KISI, expectedAssigneeId: KISI } },
      },
    },
    async (req) => transaction(db, () => {
      const tur = req.params.type;
      const id = Number(req.params.id);
      const yeni = req.body.assigneeId;
      const g = gorevler().find((x) => x.type === tur && x.id === id);
      if (!g) {
        if (tur === "ticket" && st.talep.get(id)) throw new AppError(409, "TASK_CLOSED", "Bu talep çözüldü ya da kapandı; görev listesinde değil.");
        throw notFound("Açık bir görev bulunamadı. İade alınmış ya da ilan karara bağlanmış olabilir.");
      }
      const simdiki = g.assignee?.id ?? null;
      if (simdiki !== req.body.expectedAssigneeId) {
        throw new AppError(409, "STALE", "Görevin sorumlusu siz bakarken değişti. Listeyi yenileyip yeniden dene.", { assigneeId: simdiki ? `Şu anki sorumlu: ${adi(simdiki)}` : "Şu anda sorumlu yok" });
      }
      if (yeni !== null && !st.atanabilir.get(yeni)) throw new AppError(400, "VALIDATION", "Görev yalnız etkin operasyon çalışanına atanabilir.", { assigneeId: "Yetkili çalışan seç." });
      if (simdiki === yeni) throw new AppError(409, "NO_CHANGE", yeni ? "Görev zaten bu çalışanda." : "Görevin sorumlusu zaten yok.");
      const simdi = nowIso();
      const meta = { task: tur, from: simdiki, to: yeni, toName: adi(yeni), self: yeni === req.user.id };
      if (tur === "ticket") {
        // Talep sorumlusu P18-D'deki alanda kalır; talep geçmişi aynı denetim kaydını okur
        st.talepAta.run(yeni, simdi, id);
        audit(db, { actorUserId: req.user.id, action: "support.assigned", targetType: "support_ticket", targetId: id, metadata: { ...meta, via: "tasks" } });
      } else {
        st.ata.run(tur, id, yeni, req.user.id, simdi);
        audit(db, { actorUserId: req.user.id, action: "task.assigned", targetType: tur === "overdue_return" ? "rental" : "listing", targetId: id, metadata: meta });
      }
      return { task: gorevler().find((x) => x.type === tur && x.id === id) };
    }),
  );

  /* ---------- Rol ve erişim matrisi ----------
     Uçlar: her ucun requireRoles korumasından (security.js › yetkiKaydi); modüller ve işlemler: lib/crm-yetki.js.
     Burada elle yazılmış bir yetki tablosu yoktur. */
  app.get("/crm/access", { preHandler: YONETICI }, async () => {
    const uclar = ctx.yetkiKurallari
      .map((u) => ({ method: u.method, path: u.path, module: ucBolumu(u.path), action: islemAdi(u.method), roles: [...u.roles] }))
      .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
    const bolumler = [...MODUL_ROLLERI.map((m) => ({ code: m.code, label: m.label })), { code: "yonetim", label: "Yönetim paneli (site)" }];
    return {
      roles: ROLLER.map((r) => ({ code: r, label: ROL_ADLARI[r] })),
      modules: MODUL_ROLLERI.map((m) => ({ code: m.code, label: m.label, roles: [...m.roles] })),
      capabilities: Object.entries(YETENEK_ROLLERI).map(([code, v]) => ({ code, label: v.label, where: v.where, roles: [...v.roles] })),
      sections: bolumler.filter((b) => uclar.some((u) => u.module === b.code)),
      endpoints: uclar,
      generatedFrom: "Sunucu açılırken her ucun rol korumasından toplandı; modül ve işlem kuralları backend/lib/crm-yetki.js",
    };
  });
}
