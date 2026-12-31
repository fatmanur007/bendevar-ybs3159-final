/* =====================================================================
   CRM Destek kutusu (backend/routes/destek-kutusu.js)
   ---------------------------------------------------------------------
   Siteden gelen bütün destek kayıtları tek listede: hesabı olan kullanıcının destek talebi (support_tickets) ve
   hesabı olmayan kişinin iletişim formu (contact_messages). Yalnız personel (admin, ops).
     GET   /api/crm/support/inbox                      liste (arama, durum, öncelik, tür, sayfa)
     GET   /api/crm/support/inbox/:kind/:id            ayrıntı, konuşma, geçilebilecek durumlar, çalışanlar
     PATCH /api/crm/support/inbox/:kind/:id            { stage?, priority?, assigneeId? }
     POST  /api/crm/support/inbox/:kind/:id/replies    { body, stage? }
   kind: "talep" | "mesaj". Destek talebinin kuralları routes/destek.js'tedir; burada yinelenmez.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { KONULAR, TALEP_KONULARI } from "../lib/basvuru.js";
import { TALEP_ASAMALARI, asamaDis, asamaGecisleri, destekVar, mesajAsamasi, talepAsamasi } from "../lib/destek-durum.js";
import { trGunu } from "../lib/crm-veri.js";
import { metinTemizle } from "../lib/iletisim.js";
import { AppError, audit, notFound, nowIso, trAra } from "../lib/util.js";
import { requireRoles } from "../security.js";

const SAYFA = 20;
const ONCELIKLER = ["low", "normal", "high", "urgent"];
const ASAMALAR = Object.keys(TALEP_ASAMALARI);
const YANIT_ASAMALARI = { reviewing: "in_progress", waiting_user: "waiting_user", resolved: "resolved" };
const SIRA = { new: 0, awaiting_reply: 1, reviewing: 2, waiting_user: 3, resolved: 4, closed: 5 };
const KAYIT = {
  type: "object", required: ["kind", "id"],
  properties: { kind: { type: "string", maxLength: 10 }, id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, // bilinmeyen tür 404
};
const govde = (properties, ek = {}) => ({ type: "object", additionalProperties: false, properties, ...ek });

export async function destekKutusuRoutes(app, { ctx }) {
  const { db } = ctx;
  if (!destekVar(db)) return; // 0045 uygulanmamış: ekran eski listeyi gösterir
  const personel = requireRoles("admin", "ops"); // okuma
  const operasyon = requireRoles("ops");         // değişiklik ve yanıt
  const st = {
    talepler: db.prepare(`SELECT t.*, p.display_name AS ad, u.email, ap.display_name AS sorumlu,
                                 (SELECT m.body FROM support_ticket_messages m WHERE m.ticket_id = t.id AND m.body IS NOT NULL ORDER BY m.id LIMIT 1) AS aciklama
                            FROM support_tickets t LEFT JOIN profiles p ON p.user_id = t.user_id LEFT JOIN users u ON u.id = t.user_id
                            LEFT JOIN profiles ap ON ap.user_id = t.assigned_to`),
    mesajlar: db.prepare("SELECT m.*, ap.display_name AS sorumlu FROM contact_messages m LEFT JOIN profiles ap ON ap.user_id = m.assigned_to"),
    mesaj: db.prepare("SELECT m.*, ap.display_name AS sorumlu FROM contact_messages m LEFT JOIN profiles ap ON ap.user_id = m.assigned_to WHERE m.id = ?"),
    yanitlar: db.prepare(`SELECT r.*, p.display_name, j.status AS posta, j.last_error FROM contact_replies r LEFT JOIN profiles p ON p.user_id = r.author_id
                            LEFT JOIN support_reply_emails j ON j.contact_reply_id = r.id WHERE r.message_id = ? ORDER BY r.id`),
    yanitEkle: db.prepare("INSERT INTO contact_replies (message_id, author_id, body, created_at) VALUES (?, ?, ?, ?)"),
    mesajDurum: db.prepare(`UPDATE contact_messages SET status = ?, stage_mark = ?, resolved_at = ?, resolved_by = ?, resolution_note = coalesce(resolution_note, ?),
                              version = version + 1, updated_at = ? WHERE id = ?`),
    mesajOncelik: db.prepare("UPDATE contact_messages SET priority = ?, version = version + 1, updated_at = ? WHERE id = ?"),
    mesajAta: db.prepare("UPDATE contact_messages SET assigned_to = ?, version = version + 1, updated_at = ? WHERE id = ?"),
    okundu: db.prepare("UPDATE contact_messages SET read_at = ?, read_by = ?, updated_at = ? WHERE id = ? AND read_at IS NULL"),
    ekip: db.prepare(`SELECT u.id, p.display_name AS name FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                       WHERE u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops') ORDER BY p.display_name, u.id`),
    notlar: db.prepare("SELECT n.id, n.body, n.created_at, p.display_name AS author FROM crm_ticket_notes n LEFT JOIN profiles p ON p.user_id = n.author_id WHERE n.ticket_id = ? ORDER BY n.id DESC"),
  };

  const talepSatiri = (t) => ({
    key: `talep-${t.id}`, kind: "talep", id: t.id, number: `#${t.id}`, name: t.contact_name ?? t.ad ?? "Silinmiş hesap", email: t.email, category: TALEP_KONULARI[t.category],
    subject: t.subject, description: t.aciklama, rentalId: t.rental_id, priority: t.priority, assignee: t.assigned_to ? { id: t.assigned_to, name: t.sorumlu } : null,
    createdAt: t.created_at, updatedAt: t.updated_at, ...asamaDis(talepAsamasi(t)),
  });
  const ornekSatirlari = () => {
    if (!ctx.crm?.sentetikVar()) return [];
    const { veri } = ctx.crm.kaynakAl("all");
    const ad = new Map(ctx.crm.musteriler().map((m) => [m.id, m.name]));
    return veri.tickets.filter((t) => t.source === "synthetic").map((t) => ({
      key: `ornek-${t.id}`, kind: "ornek", id: t.id, number: t.reference, name: ad.get(t.customerId) ?? "—", email: null, category: t.category, subject: t.subject, description: null, rentalId: t.rentalId,
      priority: t.priority, assignee: null, createdAt: t.createdAt, updatedAt: t.createdAt, ...asamaDis(talepAsamasi(t)),
    }));
  };
  // Eski iletişim mesajlarında ayrı konu alanı yoktu; metnin başı gösterilir
  const mesajSatiri = (m) => ({
    key: `mesaj-${m.id}`, kind: "mesaj", id: m.id, number: m.reference_code, name: m.name, email: m.email, category: KONULAR[m.topic],
    subject: m.subject ?? (m.body.length > 70 ? `${m.body.slice(0, 70).trimEnd()}…` : m.body).replace(/\s+/g, " "), description: m.body, rentalId: m.rental_number, priority: m.priority,
    assignee: m.assigned_to ? { id: m.assigned_to, name: m.sorumlu } : null, createdAt: m.created_at, updatedAt: m.updated_at, ...asamaDis(mesajAsamasi(m)),
  });

  app.get(
    "/crm/support/inbox",
    {
      preHandler: personel,
      schema: { querystring: govde({
        q: { type: "string", maxLength: 100 }, stage: { type: "string", enum: ["open", ...ASAMALAR] }, priority: { type: "string", enum: ONCELIKLER },
        kind: { type: "string", enum: ["talep", "mesaj", "ornek"] }, all: { type: "string", enum: ["1"] }, page: { type: "string", pattern: "^[1-9][0-9]{0,5}$" }, from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      }) },
    },
    async (req) => {
      const q = req.query;
      const ara = trAra((q.q ?? "").trim());
      const ornekler = q.all || q.kind === "ornek" ? ornekSatirlari() : []; // örnek kayıtlar yalnız istenince, salt okunur
      const hepsi = [...st.talepler.all().map(talepSatiri), ...st.mesajlar.all().map(mesajSatiri), ...ornekler];
      const counts = Object.fromEntries(ASAMALAR.map((a) => [a, 0]));
      const uyan = hepsi.filter((x) => (!q.kind || x.kind === q.kind) && (!q.priority || x.priority === q.priority) && (!q.from || trGunu(x.createdAt) >= q.from) && (!q.to || trGunu(x.createdAt) <= q.to)
        && (!ara || [x.number, x.name, x.email, x.subject, x.category].some((v) => trAra(v).includes(ara))));
      for (const x of uyan) counts[x.stage] += 1;
      const liste = uyan.filter((x) => !q.stage || (q.stage === "open" ? !["resolved", "closed"].includes(x.stage) : x.stage === q.stage))
        .sort((a, b) => (SIRA[a.stage] > 3) - (SIRA[b.stage] > 3) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id)); // açık kayıtlar üstte, yeniden eskiye
      const sayfa = Number(q.page ?? 1);
      return {
        items: liste.slice((sayfa - 1) * SAYFA, sayfa * SAYFA), page: sayfa, pageCount: Math.max(1, Math.ceil(liste.length / SAYFA)), total: liste.length, counts,
        stages: ASAMALAR.map((a) => ({ value: a, label: TALEP_ASAMALARI[a] })), emailConnected: ctx.yanitPostasi.bagli,
      };
    },
  );

  const turAl = (req) => {
    if (req.params.kind !== "talep" && req.params.kind !== "mesaj") throw notFound("Kayıt bulunamadı.");
    return req.params.kind;
  };
  const mesajAl = (id) => {
    const m = st.mesaj.get(id);
    if (!m) throw notFound("Mesaj bulunamadı.");
    return m;
  };
  const ortak = () => ({ staff: st.ekip.all(), emailConnected: ctx.yanitPostasi.bagli });

  function ayrinti(req, kind, id) {
    if (kind === "talep") {
      const { ticket: t, messages } = ctx.destekTalebi.ayrinti(req, id);
      return {
        item: {
          key: `talep-${t.id}`, kind, id: t.id, number: `#${t.id}`, name: t.contactName ?? t.user.name, accountName: t.user.name, email: t.user.email, category: t.categoryLabel, subject: t.subject,
          rental: t.rental, priority: t.priority, assignee: t.assignedTo, createdAt: t.createdAt, updatedAt: t.updatedAt, stage: t.stage, stageLabel: t.stageLabel,
          canReply: t.status !== "closed", transitions: t.transitions,
        },
        messages: messages.map((m) => ({ id: m.id, staff: m.staff, author: m.staff ? m.author : t.contactName ?? t.user.name, body: m.body, image: m.image, createdAt: m.createdAt, email: m.email })),
        notes: st.notlar.all(id).map((n) => ({ id: n.id, body: n.body, author: n.author, createdAt: n.created_at })),
        ...ortak(),
      };
    }
    const m = mesajAl(id);
    const s = mesajSatiri(m);
    return {
      item: { ...s, accountName: null, rental: m.rental_number ? { id: m.rental_number, title: null, unverified: true } : null, canReply: s.stage !== "closed", transitions: asamaGecisleri(s.stage, { yanitlandi: true }), synthetic: m.is_synthetic === 1 },
      messages: [
        { id: 0, staff: false, author: m.name, body: m.body, image: null, createdAt: m.created_at, email: null },
        ...st.yanitlar.all(id).map((r) => ({ id: r.id, staff: true, author: `${r.display_name ?? "Personel"} (destek)`, body: r.body, image: null, createdAt: r.created_at, email: r.posta ? { status: r.posta, reason: r.last_error } : null })),
      ],
      notes: [], ...ortak(),
    };
  }

  /** İletişim mesajının aşaması. Çözülünce kısa çözüm notu zorunlu olduğundan notu yoksa sistem notu yazılır. */
  function mesajAsamaYaz(req, m, asama, simdi) {
    const cozuldu = asama === "resolved" || asama === "closed";
    const isaret = ["awaiting_reply", "waiting_user", "closed"].includes(asama) ? asama : null;
    st.mesajDurum.run(cozuldu ? "resolved" : "in_progress", isaret, cozuldu ? m.resolved_at ?? simdi : null, cozuldu ? m.resolved_by ?? req.user.id : null,
      cozuldu ? `CRM Destek bölümünde "${TALEP_ASAMALARI[asama]}" yapıldı.` : null, simdi, m.id);
    audit(db, { actorUserId: req.user.id, action: "contact.status_changed", targetType: "contact_message", targetId: m.id, metadata: { from: mesajAsamasi(m), to: asama } });
  }

  app.get("/crm/support/inbox/:kind/:id", { preHandler: personel, schema: { params: KAYIT } }, async (req) => ayrinti(req, turAl(req), Number(req.params.id)));

  app.patch(
    "/crm/support/inbox/:kind/:id",
    {
      preHandler: operasyon,
      schema: { params: KAYIT, body: govde({
        stage: { type: "string", enum: ASAMALAR }, priority: { type: "string", enum: ONCELIKLER }, assigneeId: { type: ["integer", "null"], minimum: 1, maximum: 1e15 },
      }, { minProperties: 1 }) },
    },
    async (req) => {
      const kind = turAl(req);
      const id = Number(req.params.id);
      const { stage, priority, assigneeId } = req.body;
      if (assigneeId && !st.ekip.all().some((p) => p.id === assigneeId)) throw new AppError(400, "VALIDATION", "Sorumlu yalnız etkin bir operasyon çalışanı olabilir.", { assigneeId: "Listeden bir çalışan seç." });
      const simdi = nowIso();
      const toName = assigneeId ? st.ekip.all().find((p) => p.id === assigneeId).name : null;
      if (kind === "talep") {
        const once = ctx.destekTalebi.ayrinti(req, id).ticket; // yoksa 404
        const degisen = { ...(stage && stage !== once.stage ? { stage } : {}), ...(priority && priority !== once.priority ? { priority } : {}) };
        if (once.status === "closed" && (priority || assigneeId !== undefined)) throw new AppError(409, "TICKET_CLOSED", "Kapatılmış talep değiştirilemez.");
        if (assigneeId !== undefined && assigneeId !== (once.assignedTo?.id ?? null)) degisen.assignee = { id: assigneeId, name: toName };
        if (Object.keys(degisen).length) ctx.destekTalebi.guncelle(req, id, degisen);
        return ayrinti(req, kind, id);
      }
      return transaction(db, () => {
      const m = mesajAl(id);
      const eskiAsama = mesajAsamasi(m);
      if (eskiAsama === "closed") throw new AppError(409, "TICKET_CLOSED", "Kapatılmış mesaj değiştirilemez.");
      st.okundu.run(simdi, req.user.id, simdi, id);
      if (stage && stage !== eskiAsama) {
        if (!asamaGecisleri(eskiAsama, { yanitlandi: true }).some((g) => g.to === stage)) {
          throw new AppError(409, "INVALID_TRANSITION", `Mesaj "${TALEP_ASAMALARI[eskiAsama]}" durumundan "${TALEP_ASAMALARI[stage]}" durumuna geçemez.`);
        }
        mesajAsamaYaz(req, m, stage, simdi);
      }
      if (priority && priority !== m.priority) {
        st.mesajOncelik.run(priority, simdi, id);
        audit(db, { actorUserId: req.user.id, action: "contact.priority_changed", targetType: "contact_message", targetId: id, metadata: { from: m.priority, to: priority } });
      }
      if (assigneeId !== undefined && assigneeId !== (m.assigned_to ?? null)) {
        st.mesajAta.run(assigneeId, simdi, id);
        audit(db, { actorUserId: req.user.id, action: "contact.assigned", targetType: "contact_message", targetId: id, metadata: { assignedTo: assigneeId, name: toName } });
      }
      return ayrinti(req, kind, id);
      });
    },
  );

  app.post(
    "/crm/support/inbox/:kind/:id/replies",
    {
      preHandler: operasyon,
      config: { rateLimit: { max: 60, timeWindow: 60 * 1000, keyGenerator: (req) => `crm-yanit:${req.user?.id ?? req.ip}` } },
      schema: { params: KAYIT, body: govde({ body: { type: "string", maxLength: 8000 }, stage: { type: "string", enum: Object.keys(YANIT_ASAMALARI) } }, { required: ["body"] }) },
    },
    async (req, reply) => {
      const kind = turAl(req);
      const id = Number(req.params.id);
      const stage = req.body.stage ?? "waiting_user";
      if (kind === "talep") {
        ctx.destekTalebi.yanitla(req, id, { body: req.body.body, status: YANIT_ASAMALARI[stage] });
        return reply.code(201).send(ayrinti(req, kind, id));
      }
      const metni = metinTemizle(req.body.body);
      if (metni.length < 1 || metni.length > 4000) throw new AppError(400, "VALIDATION", "Yanıt 1–4000 karakter olmalı.", { body: "1–4000 karakter." });
      return transaction(db, () => {
        const m = mesajAl(id);
        if (mesajAsamasi(m) === "closed") throw new AppError(409, "TICKET_CLOSED", "Kapatılmış mesaja yanıt yazılamaz.");
        const simdi = nowIso();
        st.okundu.run(simdi, req.user.id, simdi, id);
        const yid = Number(st.yanitEkle.run(id, req.user.id, metni, simdi).lastInsertRowid);
        ctx.yanitPostasi.ekle({ iletisimYaniti: yid }, simdi);
        audit(db, { actorUserId: req.user.id, action: "contact.replied", targetType: "contact_message", targetId: id });
        if (mesajAsamasi(m) !== stage) mesajAsamaYaz(req, m, stage, simdi);
        return reply.code(201).send(ayrinti(req, kind, id));
      });
    },
  );
}
