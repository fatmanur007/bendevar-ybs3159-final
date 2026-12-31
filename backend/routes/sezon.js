/* =====================================================================
   Mevsim kampanyaları (backend/routes/sezon.js) · 2026-12-25
   ---------------------------------------------------------------------
   GET   /api/sezon                 beş kampanya: dönem, durum, uygun ilan sayısı
   GET   /api/sezon/:slug           eşya grupları ve yayındaki ilanlar
   GET   /api/admin/seasons         yönetim listesi (admin, marketing)
   PATCH /api/admin/seasons/:slug   dönem ve açık/kapalı (marketing)
   Kapatılan kampanya sitede hiç görünmez. Kampanya indirim yapmaz, fiyat değiştirmez.
   ===================================================================== */

import { kuralaUyar, seckiServisi } from "../lib/secki.js";
import { SEZONLAR, sezonDurumu } from "../lib/sezon.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../lib/tarih.js";
import { audit, notFound, nowIso, validationError } from "../lib/util.js";
import { requireRoles } from "../security.js";

const SINIR = { rateLimit: { max: 120, timeWindow: "1 minute" } };
const SIRA = { active: 0, upcoming: 1, ended: 2, off: 3 };
const SLUG = { type: "object", properties: { slug: { type: "string", enum: Object.keys(SEZONLAR) } }, required: ["slug"] };
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };

export async function sezonRoutes(app, { ctx }) {
  const { db } = ctx;
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'seasonal_campaigns'").get()) return; // 0041 uygulanmadıysa uçlar açılmaz, site çalışmayı sürdürür
  const secki = seckiServisi(db);
  const hepsi = db.prepare("SELECT * FROM seasonal_campaigns ORDER BY start_date, slug");
  const biri = db.prepare("SELECT * FROM seasonal_campaigns WHERE slug = ?");

  /** Süren kampanyada bugün, yaklaşanda ilk gün esas alınır; geçmişte tarih sorulmaz. */
  function gruplar(r, bugun, kisi) {
    const durum = sezonDurumu(r, bugun);
    const gun = durum === "active" ? bugun : durum === "upcoming" && gunFarki(bugun, r.start_date) <= 365 ? r.start_date : null;
    const ilanlar = secki.kiralanabilir({ kisi });
    const yazilan = new Set(); // bir ilan kampanyada tek kez görünür
    return { gun, groups: SEZONLAR[r.slug].groups.map((x) => ({ name: x.name, items: ilanlar
      .filter((l) => !yazilan.has(l.id) && x.kurallar.some((kural) => kuralaUyar(kural, l)))
      .map((l) => { yazilan.add(l.id); return { ...secki.dis(l), status: gun ? secki.durum(l, gun, gunEkle(gun, l.min_days), l.min_days) : null }; })
      .sort((a, b) => (b.status?.ok ?? 0) - (a.status?.ok ?? 0) || a.dailyPriceKurus - b.dailyPriceKurus || a.id - b.id) })) };
  }
  const dis = (r, bugun) => { const s = SEZONLAR[r.slug]; return { slug: r.slug, title: s.title, season: s.season, line: s.line, image: s.image, start: r.start_date, end: r.end_date, status: sezonDurumu(r, bugun) }; };
  const sirala = (a, b) => SIRA[a.status] - SIRA[b.status] || a.start.localeCompare(b.start);

  app.get("/sezon", { config: SINIR }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const bugun = bugunTR();
    return { today: bugun, campaigns: hepsi.all().filter((r) => r.is_active).map((r) => ({ ...dis(r, bugun), count: gruplar(r, bugun, req.user?.id ?? null).groups.reduce((n, x) => n + x.items.length, 0) })).sort(sirala) };
  });

  app.get("/sezon/:slug", { config: SINIR, schema: { params: SLUG } }, async (req, reply) => {
    reply.header("cache-control", "no-store");
    const r = biri.get(req.params.slug);
    if (!r?.is_active) throw notFound("Bu kampanya yayında değil.");
    const bugun = bugunTR();
    const { gun, groups } = gruplar(r, bugun, req.user?.id ?? null);
    return { campaign: dis(r, bugun), availabilityDay: gun, groups };
  });

  const yonetim = (req) => {
    const bugun = bugunTR();
    return { canEdit: req.user.roles.includes("marketing"), seasons: hepsi.all().map((r) => ({ ...dis(r, bugun), active: Boolean(r.is_active), updatedAt: r.updated_at, groups: gruplar(r, bugun, null).groups.map((x) => ({ name: x.name, count: x.items.length })) })) };
  };
  app.get("/admin/seasons", { preHandler: requireRoles("admin", "marketing") }, async (req) => yonetim(req));

  app.patch("/admin/seasons/:slug", {
    preHandler: requireRoles("marketing"),
    schema: { params: SLUG, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { start: GUN, end: GUN, active: { type: "boolean" } } } },
  }, async (req) => {
    const r = biri.get(req.params.slug);
    if (!r) throw notFound("Kampanya bulunamadı.");
    if (!["start", "end", "active"].some((x) => x in req.body)) throw validationError({ start: "Değişecek bir alan gönder." });
    const start = req.body.start ?? r.start_date;
    const end = req.body.end ?? r.end_date;
    const f = {};
    if (!gecerliTarih(start)) f.start = "Geçerli bir tarih seç.";
    if (!gecerliTarih(end)) f.end = "Geçerli bir tarih seç.";
    else if (!f.start && end < start) f.end = "Bitiş başlangıçtan önce olamaz.";
    else if (!f.start && gunFarki(start, end) > 184) f.end = "Bir mevsim kampanyası en çok altı ay sürer.";
    if (Object.keys(f).length) throw validationError(f);
    const active = req.body.active === undefined ? r.is_active : Number(req.body.active);
    db.prepare("UPDATE seasonal_campaigns SET start_date = ?, end_date = ?, is_active = ?, updated_by = ?, updated_at = ? WHERE slug = ?").run(start, end, active, req.user.id, nowIso(), r.slug);
    audit(db, { actorUserId: req.user.id, action: "season.updated", targetType: "season", targetId: null, metadata: { slug: r.slug, start, end, active: Boolean(active) } });
    return yonetim(req);
  });
}
