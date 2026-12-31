/* =====================================================================
   Kampanya merkezi uçları (backend/routes/kampanya.js) · 0047
   ---------------------------------------------------------------------
     pazarlama   oluşturur, düzenler, çoğaltır, onaya gönderir, geri çeker, arşivler
     yönetici    onaylar (bütçe ve kullanım sınırıyla), gerekçeyle reddeder, duraklatır, sürdürür, sınırı değiştirir, erken bitirir
     operasyon   yalnız kiralamadaki kupon indirimini ve kupon kullanım sorununu görür
   Kural ve hesap lib/kampanya.js içindedir. Kitle ve sonuçlar yalnız sayı döner; kişi listesi verilmez.
   ===================================================================== */

import { AVANTAJLAR, ASAMALAR, TEMALAR, YENI_KAYIT } from "../lib/kampanya.js";
import { RFM_SEGMENTLER } from "../lib/crm-metrik.js";
import { AppError, notFound } from "../lib/util.js";
import { requireRoles } from "../security.js";

const ANALITIK = requireRoles("admin", "marketing");
const PAZARLAMA = requireRoles("marketing");
const YONETICI = requireRoles("admin");
const PERSONEL = requireRoles("admin", "ops");

const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[0-9]{1,15}$" } } };
const metin = (en, cok) => ({ type: "string", minLength: en, maxLength: cok });
const tam = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const SEGMENT = { type: "string", enum: [YENI_KAYIT.code, ...RFM_SEGMENTLER.map((s) => s.code)] };
const SEHIR = { anyOf: [metin(0, 60), { type: "null" }] };
const ALANLAR = {
  name: metin(1, 120), goal: metin(1, 200), theme: { type: "string", enum: Object.keys(TEMALAR) }, headline: metin(1, 80), message: metin(1, 400),
  perk: { type: "string", enum: Object.keys(AVANTAJLAR) }, rfmSegment: SEGMENT, city: SEHIR, minRentals: tam(0, 100),
  couponKurus: tam(0, 1000000), minSpendKurus: tam(0, 10000000), validityDays: tam(0, 180), maxUses: tam(0, 100000), budgetKurus: tam(0, 100000000), start: GUN, end: GUN,
};
const govde = (required, properties) => ({ type: "object", additionalProperties: false, required, properties });
const GEREKCE = govde(["note"], { note: metin(10, 500) });
const SINIR = { budgetKurus: tam(0, 100000000), maxUses: tam(0, 100000) };

export async function kampanyaRoutes(app, { ctx }) {
  const k = ctx.kampanya;
  app.addHook("preHandler", async () => {
    if (!k) throw new AppError(503, "MIGRATION_REQUIRED", "Kampanya merkezi için veritabanı güncellemesi gerekiyor (npm run db:migrate).");
  });
  const yol = "/crm/campaigns/offers";
  const no = (req) => Number(req.params.id);
  const sonra = (req) => k.ayrinti(no(req));

  app.get(yol, { preHandler: ANALITIK }, async (req) => ({
    campaigns: k.liste(),
    options: {
      stages: Object.entries(ASAMALAR).map(([code, label]) => ({ code, label })), themes: Object.entries(TEMALAR).map(([code, label]) => ({ code, label })),
      perks: Object.entries(AVANTAJLAR).map(([code, v]) => ({ code, label: v.label, customer: v.customer })), segments: [YENI_KAYIT, ...RFM_SEGMENTLER].map((s) => ({ code: s.code, label: s.label, goal: s.goal })),
    },
    canEdit: req.user.roles.includes("marketing"), canApprove: req.user.roles.includes("admin"),
    delivery: { inApp: true, email: false, sms: false }, // e-posta yalnız önizlenir, gönderilmez
  }));
  app.get(`${yol}/audience`, {
    preHandler: ANALITIK,
    schema: { querystring: { type: "object", required: ["rfmSegment"], properties: { rfmSegment: SEGMENT, city: metin(0, 60), minRentals: { type: "string", pattern: "^\\d{1,3}$" }, start: GUN } } },
  }, async (req) => ({ audience: k.kitleSayisi({ rfmSegment: req.query.rfmSegment, city: req.query.city?.trim() || null, minRentals: Number(req.query.minRentals ?? 0), start: req.query.start ?? null }) }));
  app.get(`${yol}/:id`, { preHandler: ANALITIK, schema: { params: KIMLIK } }, async (req) => sonra(req));

  /* ---------- Pazarlama ---------- */
  app.post(yol, { preHandler: PAZARLAMA, schema: { body: govde(Object.keys(ALANLAR).filter((a) => a !== "city"), ALANLAR) } },
    async (req, reply) => reply.code(201).send(k.ayrinti(k.olustur(req.body, req.user.id))));
  app.patch(`${yol}/:id`, { preHandler: PAZARLAMA, schema: { params: KIMLIK, body: { ...govde(["version"], { ...ALANLAR, version: tam(1, 1e9) }), minProperties: 2 } } },
    async (req) => { k.duzenle(no(req), req.body, req.user.id); return sonra(req); });
  app.post(`${yol}/:id/duplicate`, { preHandler: PAZARLAMA, schema: { params: KIMLIK } }, async (req, reply) => reply.code(201).send(k.ayrinti(k.cogalt(no(req), req.user.id))));
  app.post(`${yol}/:id/submit`, { preHandler: PAZARLAMA, schema: { params: KIMLIK } }, async (req) => { k.gonder(no(req), req.user.id); return sonra(req); });
  app.post(`${yol}/:id/withdraw`, { preHandler: PAZARLAMA, schema: { params: KIMLIK } }, async (req) => { k.geriCek(no(req), req.user.id); return sonra(req); });
  app.post(`${yol}/:id/archive`, { preHandler: PAZARLAMA, schema: { params: KIMLIK } }, async (req) => { k.arsivle(no(req), req.user.id); return sonra(req); });

  /* ---------- Yönetici ---------- */
  app.post(`${yol}/:id/approve`, { preHandler: YONETICI, schema: { params: KIMLIK, body: govde(["budgetKurus", "maxUses"], { ...SINIR, note: metin(0, 500) }) } },
    async (req) => { const s = k.onayla(no(req), { ...req.body, note: req.body.note?.trim() || null }, req.user.id); return { ...sonra(req), assigned: s.assigned }; });
  app.post(`${yol}/:id/reject`, { preHandler: YONETICI, schema: { params: KIMLIK, body: GEREKCE } }, async (req) => { k.reddet(no(req), req.body.note.trim(), req.user.id); return sonra(req); });
  app.post(`${yol}/:id/pause`, { preHandler: YONETICI, schema: { params: KIMLIK, body: GEREKCE } }, async (req) => { k.duraklat(no(req), req.body.note.trim(), req.user.id); return sonra(req); });
  app.post(`${yol}/:id/resume`, { preHandler: YONETICI, schema: { params: KIMLIK } }, async (req) => { k.surdur(no(req), req.user.id); return sonra(req); });
  app.post(`${yol}/:id/limits`, { preHandler: YONETICI, schema: { params: KIMLIK, body: govde(["budgetKurus", "maxUses", "note"], { ...SINIR, note: metin(10, 500) }) } },
    async (req) => { k.sinirla(no(req), req.body, req.user.id); return sonra(req); });
  app.post(`${yol}/:id/complete`, { preHandler: YONETICI, schema: { params: KIMLIK, body: GEREKCE } }, async (req) => { k.bitir(no(req), req.body.note.trim(), req.user.id); return sonra(req); });

  /* ---------- Operasyon ---------- */
  app.get("/crm/coupons", { preHandler: ANALITIK, schema: { querystring: { type: "object", required: ["q"], properties: { q: metin(1, 100) } } } }, async (req) => {
    const q = req.query.q.trim();
    if (q.length < 2 && !/^\d$/.test(q)) throw new AppError(400, "VALIDATION", "En az 2 karakter yaz.", { q: "En az 2 karakter." });
    return { coupons: k.kuponAra(q, req.user.roles.includes("admin")) };
  });
  app.get("/crm/rentals/:id/coupon", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => {
    if (!ctx.db.prepare("SELECT 1 FROM rentals WHERE id = ?").get(no(req))) throw notFound("Kiralama bulunamadı.");
    return { coupon: k.kiradaki(no(req)) };
  });
}
