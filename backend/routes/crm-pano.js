/* =====================================================================
   CRM panosu (crm-pano.js) — /crm/ ana ekranının veri ucu ve ekibin ortak iş listesi
   ---------------------------------------------------------------------
   /crm/desk   Panonun grafikleri ve filtreleri tek seferde okur. Pano "all" ister: site ve ders kayıtları tek listede,
               ders numaraları kaydırılmış olarak (crm-veri.js DERS_NO). E-posta, telefon ve adres gönderilmez.
   /crm/work   Ekibin iş listesi (0043). Birleşik listede açılan iş "web" satırıdır ve iki kaynağın kiralamasına da
               bağlanabilir; eskiden "synthetic" açılmış işler aynı listede görünür. Kimseye bildirim gitmez.
   Müşteri, not, talep ve kampanya kayıtları bu dosyada YAZILMAZ: pano var olan /crm ve /admin uçlarını kullanır.
   ===================================================================== */

import { isConstraintError } from "../../database/database.js";
import { ATIF_GUN, kohortHesapla } from "../lib/crm-metrik.js";
import { KATEGORI_GRUBU } from "../lib/crm-esya.js";
import { COZUM_HEDEF_SAAT, slaOzeti } from "../lib/crm-sla.js";
import { TALEP_ASAMALARI, asamaDis, mesajAsamasi, talepAsamasi } from "../lib/destek-durum.js";
import { DERS_NO, dersMi, kiraAsamasi, trGunu } from "../lib/crm-veri.js";
import { rolVar } from "../lib/crm-yetki.js";
import { metinTemizle } from "../lib/iletisim.js";
import { gecerliTarih } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";
import { kaynakAni } from "./crm-operasyon.js";

const PERSONEL = requireRoles("admin", "ops");
const KAYNAK = { type: "string", enum: ["web", "synthetic", "all"] };
const GUN = { anyOf: [{ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, { type: "null" }] };
const sorgu = { type: "object", additionalProperties: false, properties: { source: { ...KAYNAK, default: "web" } } };
const deskSorgu = { ...sorgu, properties: { ...sorgu.properties, parts: { type: "string", pattern: "^(people|rentals|tickets|listings|messages|campaigns|cohort)(,(people|rentals|tickets|listings|messages|campaigns|cohort)){0,6}$" } } };
const gun = (iso) => (iso ? trGunu(iso) : null);
// Günün kaçıncı dakikası (Türkiye saati): aynı gündeki kiralamalar listede saate göre dizilir
const dakika = (iso) => (iso ? Math.floor((Date.parse(iso) + 3 * 3600000) / 60000) % 1440 : null);
const saat = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 3600000 : null);

export async function crmPanoRoutes(app, { ctx }) {
  const { db, crm } = ctx;
  const st = {
    talepGecmisi: db.prepare("SELECT ticket_id, to_status, created_at FROM service_status_events WHERE ticket_id IS NOT NULL ORDER BY id"),
    mesajlar: db.prepare("SELECT * FROM contact_messages WHERE status <> 'resolved' ORDER BY created_at LIMIT 200"),
    atanabilir: db.prepare("SELECT 1 FROM users u WHERE u.id = ? AND u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'ops'))"),
  };
  // 0043 tablosu yoksa site yine açılır; yalnız iş listesi uçları hata verir
  let hazir = null;
  const is_ = () => (hazir ??= {
    isler: db.prepare(`SELECT w.*, p.display_name AS assignee, c.display_name AS author FROM crm_work_items w
                         LEFT JOIN profiles p ON p.user_id = w.assignee_id LEFT JOIN profiles c ON c.user_id = w.created_by
                        WHERE w.source = ? ORDER BY w.done_at IS NOT NULL, w.id DESC LIMIT 300`),
    is: db.prepare("SELECT * FROM crm_work_items WHERE id = ?"),
    ekle: db.prepare(`INSERT INTO crm_work_items (source, item_key, title, detail, rental_ids, assignee_id, due_date, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    yaz: db.prepare("UPDATE crm_work_items SET title = ?, detail = ?, rental_ids = ?, assignee_id = ?, due_date = ?, done_at = ?, updated_at = ? WHERE id = ?"),
  });

  app.get("/crm/desk", { preHandler: requireRoles("admin"), schema: { querystring: deskSorgu } }, async (req) => {
    const parca = req.query.parts ? new Set(req.query.parts.split(",")) : null; // canlı yenilemede yalnız değişen listeler istenir
    const al = (ad, f) => (!parca || parca.has(ad) ? { [ad]: f() } : {});
    let k = crm.kaynakAl(req.query.source);
    const web = k.ad !== "synthetic";
    if (k.ad === "web") { // kapsam en eski kayda kadar uzanır; hesaplardan önceki kiralamalar da dönem seçiminde görünür
      const ilk = [k.kapsam.bas, ...k.veri.rentals.map((r) => gun(r.createdAt)), ...k.veri.tickets.map((t) => gun(t.createdAt))].filter(Boolean).sort()[0];
      k = { ...k, kapsam: { ...k.kapsam, bas: ilk } };
    }
    const simdi = kaynakAni(k);
    const analitik = rolVar(req.user.roles, ["admin", "marketing"]);
    const gecmis = new Map();
    if (web) for (const e of st.talepGecmisi.all()) {
      if (!gecmis.has(e.ticket_id)) gecmis.set(e.ticket_id, []);
      gecmis.get(e.ticket_id).push([trGunu(e.created_at), e.to_status]);
    }
    return {
      ...ctx.crmKapsamDis(k),
      today: k.kapsam.bit, now: simdi, window: ATIF_GUN, resolutionTargets: COZUM_HEDEF_SAAT, categoryGroups: KATEGORI_GRUBU,
      ...al("people", () => crm.musteriler().filter((m) => k.ad === "all" || (m.source === "synthetic") !== web).map((m) => ({
        id: m.id, code: m.code, kind: m.kind, created: gun(m.createdAt), city: m.city, segment: m.segment, archived: m.archived,
        last: m.lastRentalDay, first: m.firstRentalDay, count: m.validRentals, lifecycle: m.lifecycle, name: m.name, avatar: ctx.crmAvatar(m),
        verified: web && m.userId ? m.emailVerified : null, // e-postası doğrulanmış mı; adresin kendisi gönderilmez
      }))),
      ...al("rentals", () => k.veri.rentals.map((r) => ({
        id: r.id, ref: r.reference, title: r.title, renter: r.renterId, owner: r.ownerId, channel: r.channel, created: gun(r.createdAt), day: r.day, min: [dakika(r.createdAt), dakika(r.completedAt)], status: r.status, stage: kiraAsamasi(r).stage, valid: r.valid,
        start: r.start, end: r.end, gross: r.gross, net: r.net, fee: r.commission, discount: r.discount, refund: r.refund,
        items: r.items.map((i) => [i.listingId, i.category, i.net, i.commission, i.gross, i.discount, i.refund]), cancelledBy: r.cancelledBy, dispute: r.dispute,
      }))),
      ...al("tickets", () => k.veri.tickets.map((t) => {
        const cozum = slaOzeti(t, simdi).resolution;
        return {
          id: t.id, ref: t.reference, rental: t.rentalId, user: t.customerId, category: t.category, priority: t.priority, status: t.status, ...asamaDis(talepAsamasi(t)), subject: t.subject,
          created: gun(t.createdAt), resolved: gun(t.resolvedAt), answered: gun(t.firstResponseAt), hours: saat(t.createdAt, t.resolvedAt), reply: saat(t.createdAt, t.firstResponseAt),
          agent: t.assignee, agentId: t.assigneeId, reopened: t.reopened ?? 0, state: cozum.state, met: cozum.met, history: gecmis.get(t.id) ?? [], time: t.createdAt,
        };
      })),
      ...al("listings", () => ctx.crmIlanlar(k.ad).filter((l) => l.status !== "removed").map((l) => ({ id: l.id, ref: l.reference, title: l.title, owner: l.owner?.id ?? null, category: l.category, status: l.needsChanges ? "changes_requested" : l.status, available: l.availability, created: gun(l.createdAt) }))),
      // Çözülmeyen iletişim formu iletileri; içerik ve e-posta gönderilmez
      ...al("messages", () => (web ? st.mesajlar.all().map((x) => ({ id: x.id, ref: x.reference_code, name: x.name, topic: x.topic, status: x.status, stageLabel: TALEP_ASAMALARI[mesajAsamasi(x)], unread: !x.read_at, test: x.is_synthetic === 1, at: x.created_at })) : [])),
      // Kampanya sonuçları ve kohort analitik yetkisi ister. Web'de kampanya gönderimi olmadığından sonuç da yoktur.
      ...al("campaigns", () => (analitik && k.ad !== "web" && crm.sentetikVar() ? ctx.crmPerformans().campaigns : [])),
      ...al("cohort", () => (analitik ? kohortHesapla(k.veri.rentals, k.kapsam) : null)),
    };
  });

  /* ---------- Ortak iş listesi ---------- */

  const isDis = (birlesik) => (w) => ({
    id: w.id, key: w.item_key, title: w.title, desc: w.detail, ids: JSON.parse(w.rental_ids).map((x) => (birlesik && w.source === "synthetic" ? x + DERS_NO : x)), who: w.assignee, assigneeId: w.assignee_id, due: w.due_date,
    done: w.done_at !== null, doneAt: w.done_at, author: w.author, createdAt: w.created_at,
  });
  const liste = (kaynak) => ({
    items: (kaynak === "all" ? ["web", "synthetic"] : [kaynak]).flatMap((s) => is_().isler.all(s))
      .sort((a, b) => (a.done_at !== null) - (b.done_at !== null) || b.id - a.id).map(isDis(kaynak === "all")),
  });
  const alanlar = {
    title: { type: "string", maxLength: 400 }, desc: { type: ["string", "null"], maxLength: 1000 }, due: GUN,
    assigneeId: { type: ["integer", "null"], minimum: 1, maximum: 1e15 }, ids: { type: "array", maxItems: 500, items: { type: "integer", minimum: 1, maximum: 1e15 } },
  };
  function denetle(b, kaynak) {
    const baslik = metinTemizle(b.title ?? "").replace(/\s+/g, " ").trim();
    const aciklama = metinTemizle(b.desc ?? "").trim() || null;
    const hata = {};
    if (baslik.length < 2 || baslik.length > 200) hata.title = "İş adı 2–200 karakter olmalı.";
    if (aciklama && aciklama.length > 400) hata.desc = "Açıklama en çok 400 karakter olabilir.";
    if (b.due && !gecerliTarih(b.due)) hata.due = "Geçerli bir tarih seç.";
    if (b.assigneeId && !st.atanabilir.get(b.assigneeId)) hata.assigneeId = "Yetkili çalışan seç.";
    const ids = [...new Set((b.ids ?? []).map((x) => (kaynak === "synthetic" && dersMi(x) ? x - DERS_NO : x)))];
    if (ids.length) {
      const var_ = new Set(crm.kaynakAl(kaynak === "synthetic" || !ids.some(dersMi) ? kaynak : "all").veri.rentals.map((r) => r.id));
      if (ids.some((x) => !var_.has(x))) hata.ids = "Bağlı kiralama bulunamadı.";
    }
    if (Object.keys(hata).length) throw new AppError(400, "VALIDATION", Object.values(hata)[0], hata);
    return { baslik, aciklama, ids: JSON.stringify(ids), due: b.due ?? null, kisi: b.assigneeId ?? null };
  }

  app.get("/crm/work", { preHandler: PERSONEL, schema: { querystring: sorgu } }, async (req) => liste(req.query.source));

  app.post(
    "/crm/work",
    { preHandler: PERSONEL, schema: { body: { type: "object", additionalProperties: false, required: ["source", "title"], properties: { source: KAYNAK, key: { type: "string", minLength: 1, maxLength: 80 }, ...alanlar } } } },
    async (req, reply) => {
      const b = req.body;
      const d = denetle(b, b.source);
      const simdi = nowIso();
      if (b.source === "all" && b.key && liste("all").items.some((x) => x.key === b.key)) throw new AppError(409, "WORK_EXISTS", "Bu öneri için zaten bir iş açılmış. Listeyi yenile.");
      try {
        const id = Number(is_().ekle.run(b.source === "all" ? "web" : b.source, b.key ?? null, d.baslik, d.aciklama, d.ids, d.kisi, d.due, req.user.id, simdi, simdi).lastInsertRowid);
        audit(db, { actorUserId: req.user.id, action: "crm.work_created", targetType: "crm_work_item", targetId: id, metadata: d.kisi ? { assignedTo: d.kisi } : undefined });
      } catch (h) {
        if (isConstraintError(h)) throw new AppError(409, "WORK_EXISTS", "Bu öneri için zaten bir iş açılmış. Listeyi yenile.");
        throw h;
      }
      return reply.code(201).send(liste(b.source));
    },
  );

  app.patch(
    "/crm/work/:id",
    { preHandler: PERSONEL, schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } }, querystring: { ...sorgu, properties: { source: KAYNAK } }, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { done: { type: "boolean" }, ...alanlar } } } },
    async (req) => {
      const w = is_().is.get(Number(req.params.id));
      if (!w) throw notFound("İş bulunamadı.");
      const b = req.body;
      const d = denetle({ title: w.title, desc: w.detail, due: w.due_date, assigneeId: "assigneeId" in b ? b.assigneeId : null, ids: JSON.parse(w.rental_ids), ...b }, w.source);
      const simdi = nowIso();
      const bitti = b.done === undefined ? w.done_at : b.done ? w.done_at ?? simdi : null;
      is_().yaz.run(d.baslik, d.aciklama, d.ids, "assigneeId" in b ? d.kisi : w.assignee_id, d.due, bitti, simdi, w.id);
      audit(db, { actorUserId: req.user.id, action: "crm.work_updated", targetType: "crm_work_item", targetId: w.id, metadata: { fields: Object.keys(b), ...("assigneeId" in b && d.kisi !== w.assignee_id ? { assignedTo: d.kisi } : {}) } });
      return liste(req.query.source ?? w.source);
    },
  );
}
