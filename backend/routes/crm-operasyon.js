/* =====================================================================
   CRM operasyon uçları (backend/routes/crm-operasyon.js) · P18-D
   ---------------------------------------------------------------------
   Yetki her istekte SUNUCUDA denetlenir (admin, ops; pazarlama yok). Kiralama ve talep kayıtları web sitesiyle ORTAKTIR:
   ikinci bir kiralama ya da talep tablosu yoktur. Sentetik kayıtlar salt okunurdur.
     GET  /crm/calendar                       teslim ve iade takvimi (gün, hafta, ay; süzgeçler)
     GET  /crm/rentals/:id/handover           teslim ve iade türü (geçerli değer ve geçmiş)
     POST /crm/rentals/:id/handover           ekibin taraflarla kararlaştırdığı teslim ya da iade türü
     GET  /crm/service/staff                  talebin atanabileceği çalışanlar
     POST /crm/service/tickets                ekip, web hesabı olan müşteri adına talep açar
     GET  /crm/service/tickets/:id            talep ayrıntısı, hedefler, işlem geçmişi, ekip notları
     POST /crm/service/tickets/:id/assign     yetkili çalışana ata ya da atamayı kaldır
     POST /crm/service/tickets/:id/notes      ekip içi not (müşteri görmez; değiştirilemez)
     GET  /crm/service/analytics              destek analitiği ve hedef uyumu
   Gerçek e-posta, SMS ya da ödeme başlatılmaz. Ekibin açtığı talepte destek kutusuna e-posta kopyası kuyruğa girmez;
   müşteriye yalnız site içi bildirim düşer.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { TALEP_KONULARI } from "../lib/basvuru.js";
import { egilim } from "../lib/crm-gosterge.js";
import { metinTemizle } from "../lib/iletisim.js";
import { TALEP_ASAMALARI, asamaDis, talepAsamasi } from "../lib/destek-durum.js";
import { DURUM_ADLARI } from "../lib/kiralama-akis.js";
import { COZUM_HEDEF_SAAT, ILK_YANIT_HEDEF_SAAT, YAKLASIYOR_ORANI, slaOzeti, uyumOrani } from "../lib/crm-sla.js";
import { BELIRTILMEMIS, IADE_TURLERI, PASIF_DURUMLAR, TESLIM_TURLERI, cakismalar, takvimOlaylari } from "../lib/crm-takvim.js";
import { trGunu } from "../lib/crm-veri.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const PERSONEL = requireRoles("admin", "ops"); // okuma ve kiralama işlemleri
const OPERASYON = requireRoles("ops");         // destek talebi işlemleri
const metin = (en) => ({ type: "string", maxLength: en });
const secim = (...d) => ({ type: "string", enum: d });
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } };
const KAYNAK = secim("web", "synthetic", "all");
const sorgu = (properties, required) => ({ querystring: { type: "object", additionalProperties: false, properties, ...(required ? { required } : {}) } });
const govde = (properties, required = []) => ({ type: "object", additionalProperties: false, required, properties });
const EN_UZUN_ARALIK = 93; // ay görünümü 6 hafta; bir çeyrek sınır
const DUZENLENIR = ["pending", "approved", "confirmed", "in_progress"]; // teslim planı yalnız süren kiralamada değişir
const KAPALI = ["resolved", "closed"];
const ONCELIKLER = ["urgent", "high", "normal", "low"];
const TALEP_DURUM = ["open", "in_progress", "waiting_user", "resolved", "closed"];
const KATEGORILER = ["account", "listing", "rental", "payment", "damage", "safety", "other"];
const tekSatir = (v) => metinTemizle(v ?? "").replace(/\s+/g, " ").trim();
const saat1 = (ms) => Math.round((ms / 3600000) * 10) / 10;
const ortalama = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

/** Kaynağın "şimdi"si: sentetik veri kapsamının sonunda durur (crm.js kaynakAni ile aynı). */
export function kaynakAni(k, n = nowIso()) {
  if (k.ad !== "synthetic") return n;
  const son = new Date(Date.parse(`${gunEkle(k.kapsam.bit, 1)}T00:00:00+03:00`) - 1).toISOString();
  return son < n ? son : n;
}

export async function crmOperasyonRoutes(app, { ctx }) {
  const { db, crm } = ctx;

  const st = {
    plan: db.prepare("SELECT id, pickup_planned_at, return_planned_at FROM rentals"),
    kiralama: db.prepare(`SELECT r.id, r.status, r.renter_id, r.owner_id, r.listing_id, l.title, l.delivery_pickup, l.delivery_by_owner
                            FROM rentals r JOIN listings l ON l.id = r.listing_id WHERE r.id = ?`),
    // Her kiralamanın her türdeki EN SON kaydı
    teslimGecerli: db.prepare(`SELECT e.rental_id, e.kind, e.method FROM crm_rental_handover_events e
                                WHERE e.id = (SELECT max(id) FROM crm_rental_handover_events x WHERE x.rental_id = e.rental_id AND x.kind = e.kind)`),
    teslimGecmis: db.prepare(`SELECT e.id, e.kind, e.method, e.note, e.created_at, p.display_name AS actor FROM crm_rental_handover_events e
                               LEFT JOIN profiles p ON p.user_id = e.actor_user_id WHERE e.rental_id = ? ORDER BY e.id DESC`),
    teslimEkle: db.prepare("INSERT INTO crm_rental_handover_events (rental_id, kind, method, note, actor_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)"),
    ekip: db.prepare(`SELECT u.id, p.display_name AS name, (SELECT group_concat(role) FROM (SELECT role FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'ops') ORDER BY role)) AS roles
                        FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                       WHERE u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops') ORDER BY p.display_name, u.id`),
    atanabilir: db.prepare(`SELECT 1 FROM users u WHERE u.id = ? AND u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops')`),
    talep: db.prepare("SELECT * FROM support_tickets WHERE id = ?"),
    ata: db.prepare("UPDATE support_tickets SET assigned_to = ?, updated_at = ? WHERE id = ?"),
    notlar: db.prepare(`SELECT n.id, n.body, n.created_at, p.display_name AS author FROM crm_ticket_notes n LEFT JOIN profiles p ON p.user_id = n.author_id
                         WHERE n.ticket_id = ? ORDER BY n.id DESC`),
    notEkle: db.prepare("INSERT INTO crm_ticket_notes (ticket_id, author_id, body, created_at) VALUES (?, ?, ?, ?)"),
    durumGecmisi: db.prepare("SELECT from_status, to_status, is_backfill, created_at FROM service_status_events WHERE ticket_id = ? ORDER BY id"),
    denetim: db.prepare(`SELECT a.action, a.metadata_json, a.created_at, p.display_name AS actor FROM audit_events a LEFT JOIN profiles p ON p.user_id = a.actor_user_id
                          WHERE a.target_type = 'support_ticket' AND a.target_id = ? ORDER BY a.id`),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    musteri: db.prepare("SELECT id, source, user_id FROM crm_customers WHERE id = ?"),
    hesap: db.prepare("SELECT id, status FROM users WHERE id = ?"),
    talepEkle: db.prepare(`INSERT INTO support_tickets (user_id, rental_id, listing_id, category, priority, subject, first_response_due_at, created_at, updated_at)
                           VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)`),
    mesajEkle: db.prepare(`INSERT INTO support_ticket_messages (ticket_id, author_id, is_staff, body, created_at) VALUES (?, ?, 1, ?, ?)`),
    // email_state = 'skipped': ekibin açtığı talepte e-posta kopyası kuyruğa girmez (gerçek e-posta yok); bildirim yalnız sitede
    bildir: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at, email_state) VALUES (?, ?, ?, ?, ?, 'skipped')"),
    kiraTaraf: db.prepare("SELECT id FROM rentals WHERE id = ? AND ? IN (renter_id, owner_id)"),
  };

  const adHaritasi = () => new Map(crm.musteriler().map((m) => [m.id, { id: m.id, name: m.name, code: m.code, userId: m.userId }]));
  const kisi = (m) => (m ? { id: m.id, name: m.name, code: m.code } : null);
  /** Web kiralamalarının geçerli teslim/iade türü. Sentetik kiralamada kayıt yoktur. */
  const teslimHaritasi = () => {
    const h = new Map();
    for (const x of st.teslimGecerli.all()) {
      if (!h.has(x.rental_id)) h.set(x.rental_id, {});
      h.get(x.rental_id)[x.kind] = x.method;
    }
    return h;
  };

  /* =========================== Takvim (D1–D3) =========================== */

  app.get(
    "/crm/calendar",
    {
      preHandler: PERSONEL,
      schema: sorgu({
        source: KAYNAK, from: GUN, to: GUN, status: secim(...Object.keys(DURUM_ADLARI)), category: metin(60), owner: metin(100), renter: metin(100),
        delivery: secim(...Object.keys(TESLIM_TURLERI), BELIRTILMEMIS), return: secim(...Object.keys(IADE_TURLERI), BELIRTILMEMIS),
      }, ["from", "to"]),
    },
    async (req) => {
      const q = req.query;
      const sorun = {};
      if (!gecerliTarih(q.from)) sorun.from = "Geçerli bir tarih seç.";
      if (!gecerliTarih(q.to)) sorun.to = "Geçerli bir tarih seç.";
      if (!Object.keys(sorun).length && q.to < q.from) sorun.to = "Bitiş başlangıçtan önce olamaz.";
      else if (!Object.keys(sorun).length && gunFarki(q.from, q.to) > EN_UZUN_ARALIK) sorun.to = `Aralık en çok ${EN_UZUN_ARALIK} gün olabilir.`;
      if (Object.keys(sorun).length) throw new AppError(400, "VALIDATION", "Tarih aralığını kontrol et.", sorun);
      const k = crm.kaynakAl(q.source ?? "web");
      const web = k.ad !== "synthetic";
      const bugun = bugunTR();
      const ad = adHaritasi();
      const R = k.veri.rentals;
      const sonuc = takvimOlaylari(R, {
        bas: q.from, bit: q.to, bugun, ad,
        plan: web ? new Map(st.plan.all().map((p) => [p.id, p])) : new Map(),
        teslim: web ? teslimHaritasi() : new Map(),
        suzgec: { status: q.status, category: q.category, owner: q.owner, renter: q.renter, delivery: q.delivery, return: q.return },
      });
      const no = new Map(R.map((r) => [r.id, r.reference]));
      const cakisan = cakismalar(R).map((c) => ({ ...c, references: c.rentals.map((id) => no.get(id)) }));
      return {
        source: k.ad, today: bugun, range: { from: q.from, to: q.to },
        statusFilter: q.status ?? null, inactiveShown: Boolean(q.status && PASIF_DURUMLAR.includes(q.status)),
        ...sonuc,
        events: sonuc.events.map((e) => ({ ...e, renter: kisi(e.renter), owner: kisi(e.owner), statusLabel: DURUM_ADLARI[e.status] })),
        overdue: sonuc.overdue.map((x) => ({ ...x, renter: kisi(x.renter) })),
        conflicts: { count: cakisan.length, rentals: cakisan.slice(0, 20) },
        categories: [...new Set(R.flatMap((r) => r.items.map((i) => i.category)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr")),
        // Saat ve teslim türü yalnız web kayıtlarında tutulur; sentetik ders verisinde yoktur (uydurulmaz)
        hasTimes: web, hasHandover: web,
      };
    },
  );

  /* =========================== Teslim ve iade türü (D2, B kararı) =========================== */

  const teslimAyrinti = (r) => {
    const g = st.teslimGecmis.all(r.id);
    const son = (tur) => g.find((x) => x.kind === tur) ?? null;
    const dis = (x, adlar) => (x ? { method: x.method, label: adlar[x.method], note: x.note, at: x.created_at, actor: x.actor } : { method: BELIRTILMEMIS, label: "Belirtilmemiş", note: null, at: null, actor: null });
    return {
      rentalId: r.id, status: r.status, editable: DUZENLENIR.includes(r.status),
      delivery: dis(son("delivery"), TESLIM_TURLERI), return: dis(son("return"), IADE_TURLERI),
      // İlanın sunduğu seçenekler: sahibi getirmeyi sunmayan ilanda "Sahibi getirir" kaydedilemez
      listingOffers: { renterPickup: r.delivery_pickup === 1, ownerDelivery: r.delivery_by_owner === 1 },
      options: { delivery: TESLIM_TURLERI, return: IADE_TURLERI },
      history: g.map((x) => ({ kind: x.kind, method: x.method, label: (x.kind === "delivery" ? TESLIM_TURLERI : IADE_TURLERI)[x.method], note: x.note, at: x.created_at, actor: x.actor })),
    };
  };
  const webKiralama = (id) => {
    const r = st.kiralama.get(id);
    if (!r) throw notFound("Kiralama bulunamadı.");
    return r;
  };

  app.get("/crm/rentals/:id/handover", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => teslimAyrinti(webKiralama(Number(req.params.id))));

  app.post(
    "/crm/rentals/:id/handover",
    { preHandler: PERSONEL, schema: { params: KIMLIK, body: govde({ kind: secim("delivery", "return"), method: metin(30), note: metin(600) }, ["kind", "method"]) } },
    async (req) => {
      const b = req.body;
      const adlar = b.kind === "delivery" ? TESLIM_TURLERI : IADE_TURLERI;
      if (!adlar[b.method]) throw new AppError(400, "VALIDATION", "Geçerli bir tür seç.", { method: "Listeden bir tür seç." });
      const not = b.note === undefined || b.note === "" ? null : tekSatir(b.note);
      if (not !== null && (not.length < 3 || not.length > 300)) throw new AppError(400, "VALIDATION", "Not 3–300 karakter olmalı.", { note: "3–300 karakter." });
      return transaction(db, () => {
        const r = webKiralama(Number(req.params.id));
        if (!DUZENLENIR.includes(r.status)) {
          throw new AppError(409, "RENTAL_CLOSED", `“${DURUM_ADLARI[r.status]}” durumundaki kiralamada teslim ve iade türü değiştirilemez. Geçmiş kayıtlar için tahmin yürütülmez.`);
        }
        if (b.kind === "delivery" && b.method === "owner_delivery" && r.delivery_by_owner !== 1) {
          throw new AppError(409, "NOT_OFFERED", "Bu ilan “Sahibi getirir” seçeneğini sunmuyor. Önce eşya sahibinin ilan ayarını değiştirmesi gerekir.", { method: "İlan bu seçeneği sunmuyor." });
        }
        const once = teslimAyrinti(r)[b.kind];
        if (once.method === b.method && (once.note ?? null) === not) throw new AppError(409, "NO_CHANGE", "Bu tür zaten kayıtlı.");
        const simdi = nowIso();
        st.teslimEkle.run(r.id, b.kind, b.method, not, req.user.id, simdi);
        audit(db, { actorUserId: req.user.id, action: "rental.handover_planned", targetType: "rental", targetId: r.id, metadata: { kind: b.kind, from: once.method, to: b.method } });
        return teslimAyrinti(r);
      });
    },
  );

  /* =========================== Destek (D5) =========================== */

  const ekipListesi = () => st.ekip.all().map((x) => ({ id: x.id, name: x.name ?? `#${x.id}`, roles: (x.roles ?? "").split(",").filter(Boolean) }));
  app.get("/crm/service/staff", { preHandler: PERSONEL }, async () => ({ staff: ekipListesi() }));

  /** Talep (crm-veri biçimi) + yeniden açılma geçmişi + iki hedef. */
  function talepBul(kaynak, id) {
    const k = crm.kaynakAl(kaynak);
    const t = k.veri.tickets.find((x) => x.id === id);
    if (!t) throw notFound("Talep bulunamadı.");
    return { k, t };
  }
  const OLAY_ADI = {
    "support.created": "Müşteri talebi açtı", "support.created_by_staff": "Ekip, müşteri adına talebi açtı", "support.staff_replied": "Ekip yanıt yazdı",
    "support.assigned": "Sorumlu değişti", "support.note_added": "Ekip notu eklendi", "support.updated": "Talep güncellendi",
  };
  const ONCELIK_ADI = { urgent: "Acil", high: "Yüksek", normal: "Normal", low: "Düşük" };

  function islemGecmisi(t) {
    const durumlar = st.durumGecmisi.all(t.id).map((e) => ({
      at: e.created_at, kind: "status", text: (e.from_status === "resolved" && e.to_status !== "closed" ? "Yeniden açıldı: " : "Durum: ") + TALEP_ASAMALARI[talepAsamasi({ status: e.to_status, first_response_at: e.from_status })], // sonradan "open" olan talep ekipten yanıt bekler
      backfilled: e.is_backfill === 1,
    }));
    const denetim = st.denetim.all(t.id).flatMap((a) => {
      const m = a.metadata_json ? JSON.parse(a.metadata_json) : {};
      if (a.action === "support.updated") {
        // Durum değişimi yukarıda (tetikleyiciden) zaten var; burada öncelik ve üstlenme
        const l = [];
        if (m.mark) l.push(`Durum: ${TALEP_ASAMALARI[m.mark]}`);
        if (m.priority) l.push(`Öncelik: ${ONCELIK_ADI[m.priority]}`);
        if (m.assign) l.push(m.assign === "me" ? "Çalışan talebi üstlendi" : "Atama kaldırıldı");
        return l.map((x) => ({ at: a.created_at, kind: "update", text: x, actor: a.actor }));
      }
      if (a.action === "support.assigned") return [{ at: a.created_at, kind: "assign", text: m.toName ? `Sorumlu: ${m.toName}` : "Atama kaldırıldı", actor: a.actor }];
      return [{ at: a.created_at, kind: a.action.split(".")[1], text: OLAY_ADI[a.action] ?? a.action, actor: a.actor }];
    });
    return [...durumlar, ...denetim].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  function talepAyrinti(kaynak, id) {
    const { k, t } = talepBul(kaynak, id);
    const ad = adHaritasi();
    const simdi = kaynakAni(k);
    const web = (t.source ?? k.ad) === "web"; // birleşik görünümde kaydın kendi kaynağı belirler
    const gecmis = web ? islemGecmisi(t) : [
      // Sentetik talep: yalnız ders verisindeki anlar (açılış, ilk yanıt, çözüm); ara adım uydurulmaz
      { at: t.createdAt, kind: "status", text: "Talep açıldı" },
      ...(t.firstResponseAt ? [{ at: t.firstResponseAt, kind: "reply", text: "Ekip ilk yanıtı verdi" }] : []),
      ...(t.resolvedAt ? [{ at: t.resolvedAt, kind: "status", text: "Durum: Çözüldü" }] : []),
    ];
    const cozumler = gecmis.filter((e) => e.kind === "status" && e.text.endsWith("Çözüldü"));
    const r = t.rentalId ? k.veri.rentals.find((x) => x.id === t.rentalId) : null;
    return {
      source: web ? "web" : "synthetic", readOnly: !web,
      ticket: {
        id: t.id, reference: t.reference, subject: t.subject, category: t.category, priority: t.priority, status: t.status, ...asamaDis(talepAsamasi(t)), channel: t.channel,
        createdAt: t.createdAt, firstResponseAt: t.firstResponseAt, firstResponseDueAt: t.firstResponseDueAt, resolvedAt: t.resolvedAt,
        firstResolvedAt: cozumler[0]?.at ?? (t.resolvedAt && !web ? t.resolvedAt : null), reopened: t.reopened ?? 0,
        assignee: t.assigneeId ? { id: t.assigneeId, name: t.assignee } : null,
      },
      customer: kisi(ad.get(t.customerId)),
      rental: r ? { id: r.id, reference: r.reference, title: r.title, status: r.status, statusLabel: DURUM_ADLARI[r.status] } : null,
      sla: slaOzeti(t, simdi), now: simdi,
      history: gecmis,
      notes: web ? st.notlar.all(t.id).map((n) => ({ id: n.id, body: n.body, author: n.author, createdAt: n.created_at })) : [],
      staff: web ? ekipListesi() : [],
    };
  }

  app.get("/crm/service/tickets/:id", { preHandler: PERSONEL, schema: { params: KIMLIK, ...sorgu({ source: KAYNAK }) } }, async (req) => talepAyrinti(req.query.source ?? "web", Number(req.params.id)));

  const webTalep = (id) => {
    const t = st.talep.get(id);
    if (!t) throw notFound("Talep bulunamadı.");
    return t;
  };

  app.post(
    "/crm/service/tickets/:id/assign",
    { preHandler: OPERASYON, schema: { params: KIMLIK, body: govde({ assigneeId: { type: ["integer", "null"], minimum: 1, maximum: 1e15 } }, ["assigneeId"]) } },
    async (req) => transaction(db, () => {
      const t = webTalep(Number(req.params.id));
      if (t.status === "closed") throw new AppError(409, "TICKET_CLOSED", "Kapanmış talebin sorumlusu değiştirilemez.");
      const yeni = req.body.assigneeId;
      if (yeni !== null && !st.atanabilir.get(yeni)) throw new AppError(400, "VALIDATION", "Talep yalnız etkin operasyon çalışanına atanabilir.", { assigneeId: "Yetkili çalışan seç." });
      if ((t.assigned_to ?? null) === yeni) throw new AppError(409, "NO_CHANGE", yeni ? "Talep zaten bu çalışanda." : "Talebin sorumlusu zaten yok.");
      st.ata.run(yeni, nowIso(), t.id);
      audit(db, { actorUserId: req.user.id, action: "support.assigned", targetType: "support_ticket", targetId: t.id,
        metadata: { from: t.assigned_to ?? null, to: yeni, toName: yeni ? st.ad.get(yeni)?.display_name ?? `#${yeni}` : null } });
      return talepAyrinti("web", t.id);
    }),
  );

  app.post(
    "/crm/service/tickets/:id/notes",
    { preHandler: OPERASYON, schema: { params: KIMLIK, body: govde({ body: metin(2000) }, ["body"]) } },
    async (req, reply) => {
      const b = metinTemizle(req.body.body ?? "");
      if (b.length < 3 || b.length > 1000) throw new AppError(400, "VALIDATION", "Not 3–1000 karakter olmalı.", { body: "3–1000 karakter." });
      return transaction(db, () => {
        const t = webTalep(Number(req.params.id));
        st.notEkle.run(t.id, req.user.id, b, nowIso());
        audit(db, { actorUserId: req.user.id, action: "support.note_added", targetType: "support_ticket", targetId: t.id });
        return reply.code(201).send(talepAyrinti("web", t.id));
      });
    },
  );

  /* Ekip, web hesabı olan müşteri adına talep açar (telefonla gelen talep gibi). Öncelik ekipçe seçilir.
     İlk ileti ekibin kaydıdır ve müşteri sitede görür; ilk yanıt ölçüsü, ekibin bundan SONRAKİ ilk yanıtıyla dolar
     (açılış iletisi yanıt sayılmaz). Kullanıcının açık talep sınırı (5) ekibin açtığı talebe uygulanmaz. */
  app.post(
    "/crm/service/tickets",
    {
      preHandler: OPERASYON,
      schema: { body: govde({
        customerId: { type: "integer", minimum: 1, maximum: 1e15 }, rentalId: { type: "integer", minimum: 1, maximum: 1e15 }, category: secim(...KATEGORILER),
        priority: secim(...ONCELIKLER), subject: metin(300), body: metin(8000), assigneeId: { type: ["integer", "null"], minimum: 1, maximum: 1e15 },
      }, ["customerId", "category", "priority", "subject", "body"]) },
    },
    async (req, reply) => {
      const b = req.body;
      const konu = tekSatir(b.subject);
      const metni = metinTemizle(b.body);
      const sorun = {};
      if (konu.length < 5 || konu.length > 120) sorun.subject = "Konu 5–120 karakter olmalı.";
      if (metni.length < 10 || metni.length > 4000) sorun.body = "Açıklama 10–4000 karakter olmalı.";
      if (Object.keys(sorun).length) throw new AppError(400, "VALIDATION", "Formda düzeltmen gereken alanlar var.", sorun);
      return transaction(db, () => {
        const m = st.musteri.get(b.customerId);
        if (!m || m.source === "synthetic") throw new AppError(400, "VALIDATION", "Müşteri bulunamadı. Sentetik müşteriye talep açılamaz.", { customerId: "Web müşterisi seç." });
        const u = m.user_id ? st.hesap.get(m.user_id) : null;
        if (!u || u.status === "deleted") throw new AppError(409, "NO_ACCOUNT", "Bu müşterinin sitede hesabı yok. Destek talebi bir site hesabına bağlanır; CRM'de eklenen hesapsız müşteri için açılamaz.");
        if (b.rentalId && !st.kiraTaraf.get(b.rentalId, u.id)) throw new AppError(400, "VALIDATION", "Kiralama bu müşterinin taraf olduğu bir kiralama olmalı.", { rentalId: "Müşterinin kiralamasını seç." });
        if (b.assigneeId && !st.atanabilir.get(b.assigneeId)) throw new AppError(400, "VALIDATION", "Talep yalnız etkin operasyon çalışanına atanabilir.", { assigneeId: "Yetkili çalışan seç." });
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        const id = Number(st.talepEkle.run(u.id, b.rentalId ?? null, b.category, b.priority, konu, nowIso(simdiMs + ILK_YANIT_HEDEF_SAAT[b.priority] * 3600000), simdi, simdi).lastInsertRowid);
        st.mesajEkle.run(id, req.user.id, `Talebin ekibimiz tarafından kaydedildi.\n\n${metni}`, simdi);
        if (b.assigneeId) st.ata.run(b.assigneeId, simdi, id);
        st.bildir.run(u.id, "support.replied", JSON.stringify({ ticketId: id }), `support:${id}:opened_by_staff`, simdi);
        audit(db, { actorUserId: req.user.id, action: "support.created_by_staff", targetType: "support_ticket", targetId: id, metadata: { customerId: m.id, category: b.category, priority: b.priority } });
        return reply.code(201).send(talepAyrinti("web", id));
      });
    },
  );

  /* =========================== Destek analitiği (D6–D7) =========================== */

  app.get("/crm/service/analytics", { preHandler: PERSONEL, schema: sorgu({ source: KAYNAK, start: GUN, end: GUN, category: metin(60), stage: secim(...Object.keys(TALEP_ASAMALARI)), priority: secim(...ONCELIKLER) }) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const { category: konu, stage: asama, priority: oncelik } = req.query;
    const bit = req.query.end ?? k.kapsam.bit;
    const bas = req.query.start ?? [gunEkle(bit, -89), k.kapsam.bas].sort().at(-1);
    if (!gecerliTarih(bas) || !gecerliTarih(bit) || bit < bas) throw new AppError(400, "VALIDATION", "Dönemi kontrol et.", { end: "Bitiş başlangıçtan önce olamaz." });
    const simdi = kaynakAni(k);
    const icinde = (iso) => iso && trGunu(iso) >= bas && trGunu(iso) <= bit;
    const konuAdi = (t) => TALEP_KONULARI[t.category] ?? t.category ?? "Belirtilmedi";
    const konular = [...new Set(k.veri.tickets.map(konuAdi))].sort((a, b) => a.localeCompare(b, "tr"));
    const T = k.veri.tickets.filter((t) => (!konu || konuAdi(t) === konu) && (!asama || talepAsamasi(t) === asama) && (!oncelik || t.priority === oncelik));
    const acilan = T.filter((t) => icinde(t.createdAt));
    const sla = acilan.map((t) => slaOzeti(t, simdi));
    // B panelindeki tanımlarla aynı: açık = dönem sonunda çözülmemiş; çözülen ve ortalamalar = anı dönemde olanlar
    const sonMs = Date.parse(`${gunEkle(bit, 1)}T00:00:00+03:00`);
    const acik = T.filter((t) => Date.parse(t.createdAt) < sonMs && (!t.resolvedAt || Date.parse(t.resolvedAt) >= sonMs));
    const cozulen = T.filter((t) => icinde(t.resolvedAt));
    const yanitlanan = T.filter((t) => icinde(t.firstResponseAt));
    const dag = (l, al, kodlar) => kodlar.map((x) => ({ key: x, tickets: l.filter((t) => al(t) === x).length }));
    return {
      source: k.ad, period: { start: bas, end: bit }, now: simdi,
      targets: { firstResponseHours: ILK_YANIT_HEDEF_SAAT, resolutionHours: COZUM_HEDEF_SAAT, approachingShare: YAKLASIYOR_ORANI },
      openDefinition: ["open", "in_progress", "waiting_user"],
      openTickets: acik.length, created: acilan.length, resolved: cozulen.length,
      avgFirstResponseHours: yanitlanan.length ? saat1(ortalama(yanitlanan.map((t) => Date.parse(t.firstResponseAt) - Date.parse(t.createdAt)))) : null,
      avgResolutionHours: cozulen.length ? saat1(ortalama(cozulen.map((t) => Date.parse(t.resolvedAt) - Date.parse(t.createdAt)))) : null,
      firstResponseMeasured: k.ad !== "synthetic" || T.some((x) => x.firstResponseAt),
      categoryNames: konular, stages: Object.entries(TALEP_ASAMALARI).map(([value, label]) => ({ value, label })),
      byStage: dag(acilan, talepAsamasi, Object.keys(TALEP_ASAMALARI)).map((x) => ({ ...x, label: TALEP_ASAMALARI[x.key] })),
      byCategory: konular.map((x) => {
        const l = acilan.filter((t) => konuAdi(t) === x);
        const c = cozulen.filter((t) => konuAdi(t) === x);
        return { key: x, tickets: l.length, resolved: c.length, avgResolutionHours: c.length ? saat1(ortalama(c.map((t) => Date.parse(t.resolvedAt) - Date.parse(t.createdAt)))) : null };
      }).filter((x) => x.tickets || x.resolved).sort((a, b) => b.tickets - a.tickets),
      trend: egilim({ created: acilan.map((t) => trGunu(t.createdAt)), resolved: cozulen.map((t) => trGunu(t.resolvedAt)) }, { ilk: k.kapsam.bas, bas, bit }),
      byPriority: dag(acilan, (t) => t.priority, ONCELIKLER),
      byStatus: dag(acilan, (t) => t.status, TALEP_DURUM),
      compliance: { firstResponse: uyumOrani(sla.map((s) => s.firstResponse)), resolution: uyumOrani(sla.map((s) => s.resolution)) },
      reopened: acilan.filter((t) => t.reopened > 0).length,
      // Memnuniyet verisi toplanmıyor: puan ya da oran üretilmez. Çözülmüş talep memnuniyet anlamına gelmez.
      satisfaction: null,
      breachedOpen: acilan.map((t, i) => ({ t, s: sla[i] })).filter((x) => !KAPALI.includes(x.t.status) && (x.s.resolution.state === "breached" || x.s.firstResponse.state === "breached"))
        .slice(0, 20).map((x) => ({ id: x.t.id, reference: x.t.reference, subject: x.t.subject, priority: x.t.priority, status: x.t.status, createdAt: x.t.createdAt, firstResponse: x.s.firstResponse.state, resolution: x.s.resolution.state })),
    };
  });
}
