/* =====================================================================
   İletişim formu ve CRM mesaj kutusu (backend/routes/basvuru.js) · P14
   ---------------------------------------------------------------------
   Herkes:
     GET   /api/contact/form             form belirteci (imzalı, 2 saat) ve aydınlatma sürümü
     POST  /api/contact                  mesajı kaydeder; başvuru numarası döner
   Personel (admin, ops):
     GET   /api/admin/contact            liste (süzgeç, sayfa). E-posta ve mesaj metni listede dönmez.
     GET   /api/admin/contact/:id        ayrıntı (okundu YAPMAZ; GET durum değiştirmez)
     PATCH /api/admin/contact/:id        okundu, sorumlu, durum
     POST  /api/admin/contact/:id/notification/retry   başarısız destek bildirimini yeniden sıraya koyar (P15)
   Spam: IP sınırı, gizli tuzak alan, imzalı süreli belirteç, bağlantı sınırı. Dış hizmet yok.
   Günlüğe ve denetim kaydına ad, e-posta ya da mesaj metni yazılmaz.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { destekVar } from "../lib/destek-durum.js";
import { AYDINLATMA_SURUMU, KONULAR, basvuruKodu, formBelirteci, sentetikMi } from "../lib/basvuru.js";
import { metinTemizle } from "../lib/iletisim.js";
import { AppError, araKalibi, audit, emailProblem, normalizeEmail, notFound, nowIso, throwIfProblems } from "../lib/util.js";
import { requireRoles } from "../security.js";

const SAYFA = 20;
const EN_COK_BAGLANTI = 3;
const DURUM_ADI = { new: "Yeni", in_progress: "İnceleniyor", resolved: "Çözüldü" };
const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } };
const uzunluk = (m) => [...m].length; // SQLite length() gibi kod noktası sayar

export async function basvuruRoutes(app, { ctx }) {
  const { db, config, epostaKuyrugu: kuyruk } = ctx;
  const belirtec = formBelirteci();
  const yeniAlanlar = destekVar(db); // 0045: konu, kiralama no, öncelik ve CRM durum işareti

  const SUZGEC = `
       WHERE (?1 IS NULL OR tr_ara(m.reference_code) LIKE ?1 ESCAPE '\\' OR tr_ara(m.name) LIKE ?1 ESCAPE '\\' OR tr_ara(m.email) LIKE ?1 ESCAPE '\\')
         AND (?2 IS NULL OR m.status = ?2 OR (?2 = 'open' AND m.status <> 'resolved'))
         AND (?3 IS NULL OR (?3 = 'unread') = (m.read_at IS NULL))
         AND (?4 IS NULL OR m.topic = ?4)
         AND (?5 IS NULL OR m.is_synthetic = ?5)
         AND (?6 IS NULL OR (?6 = 0 AND m.assigned_to IS NULL) OR m.assigned_to = ?6)`;
  const st = {
    ozetle: db.prepare("SELECT * FROM contact_messages WHERE submission_hash = ?"),
    kodVar: db.prepare("SELECT 1 FROM contact_messages WHERE reference_code = ?"),
    ekle: db.prepare(`INSERT INTO contact_messages (reference_code, submission_hash, topic, name, email, body, is_synthetic,
                        privacy_notice_version, privacy_notice_ack_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    liste: db.prepare(`SELECT m.* FROM contact_messages m ${SUZGEC} ORDER BY m.id DESC LIMIT ?7 OFFSET ?8`),
    say: db.prepare(`SELECT count(*) AS n FROM contact_messages m ${SUZGEC}`),
    okunmamis: db.prepare("SELECT count(*) AS n FROM contact_messages WHERE read_at IS NULL"),
    bul: db.prepare("SELECT * FROM contact_messages WHERE id = ?"),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    eposta: db.prepare("SELECT status, sent_at, last_error, attempts, next_attempt_at, provider_message_id FROM contact_email_jobs WHERE message_id = ? AND kind = 'support_notification'"),
    personel: db.prepare(`SELECT u.id, p.display_name AS name FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                           WHERE u.status = 'active' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops')
                           ORDER BY u.id`),
    gecmis: db.prepare(`SELECT e.action, e.metadata_json, e.created_at, p.display_name AS actor FROM audit_events e
                          LEFT JOIN profiles p ON p.user_id = e.actor_user_id
                         WHERE e.target_type = 'contact_message' AND e.target_id = ? ORDER BY e.id`),
    okundu: db.prepare("UPDATE contact_messages SET read_at = ?, read_by = ?, updated_at = ? WHERE id = ?"),
    ata: db.prepare("UPDATE contact_messages SET assigned_to = ?, version = version + 1, updated_at = ? WHERE id = ?"),
    durum: db.prepare(`UPDATE contact_messages SET status = ?, resolved_at = ?, resolved_by = ?, resolution_note = coalesce(?, resolution_note),
                         version = version + 1${yeniAlanlar ? ", stage_mark = NULL" : ""}, updated_at = ? WHERE id = ?`),
    formYaz: yeniAlanlar && db.prepare("UPDATE contact_messages SET subject = ?, rental_number = ?, priority = ? WHERE id = ?"),
  };

  /* =========================== Herkese açık =========================== */
  app.get(
    "/contact/form",
    { config: { rateLimit: { max: 60, timeWindow: 60 * 1000 } } },
    async () => ({ token: belirtec.uret(), noticeVersion: AYDINLATMA_SURUMU }),
  );

  const alindi = (m) => ({
    reference: m.reference_code,
    createdAt: m.created_at,
    synthetic: m.is_synthetic === 1,
    email: "not_sent", // ziyaretçiye ileti gönderilmez; destek bildirimi ayrı kuyruktadır
  });

  app.post(
    "/contact",
    {
      config: { rateLimit: { max: config.rateLimit.contactMax, timeWindow: 10 * 60 * 1000 } },
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["topic", "name", "email", "message", "privacyNoticeRead", "formToken"],
          properties: {
            topic: { type: "string", maxLength: 40 },
            name: { type: "string", maxLength: 300 },
            email: { type: "string", maxLength: 320 },
            message: { type: "string", maxLength: 4000 },
            subject: { type: "string", maxLength: 300 },
            rentalNumber: { type: "integer", minimum: 1, maximum: 1e15 }, // gönderenin yazdığı no; doğrulanmaz, yalnız ekibe gösterilir
            privacyNoticeRead: { type: "boolean" },
            noticeVersion: { type: "string", maxLength: 40 },
            formToken: { type: "string", maxLength: 200 },
            extra: { type: "string", maxLength: 500 }, // tuzak: insan görmez, dolu gelirse reddedilir
          },
        },
      },
    },
    async (req, reply) => {
      const g = req.body;
      const ad = metinTemizle(g.name).replace(/\n/g, " ");
      const eposta = normalizeEmail(metinTemizle(g.email));
      const mesaj = metinTemizle(g.message);
      const konu = g.subject === undefined ? null : metinTemizle(g.subject).replace(/\s+/g, " ");
      const baglanti = (mesaj.match(/https?:\/\/|\bwww\./gi) ?? []).length;
      throwIfProblems({
        topic: Object.hasOwn(KONULAR, g.topic) ? "" : "Bir konu seç.",
        name: uzunluk(ad) < 2 || uzunluk(ad) > 80 ? "Ad 2–80 karakter olmalı." : "",
        email: emailProblem(eposta) || (eposta.length > 120 ? "E-posta adresi en çok 120 karakter olabilir." : ""),
        subject: konu !== null && (uzunluk(konu) < 5 || uzunluk(konu) > 120) ? "Konu 5–120 karakter olmalı." : "",
        message:
          uzunluk(mesaj) < 20 || uzunluk(mesaj) > 1000 ? "Mesaj 20–1000 karakter olmalı."
          : baglanti > EN_COK_BAGLANTI ? `Mesajda en çok ${EN_COK_BAGLANTI} bağlantı olabilir.` : "",
        privacyNoticeRead: g.privacyNoticeRead ? "" : "Devam edebilmek için lütfen KVKK Aydınlatma Metni'ni okuyup onaylayın.",
      });
      if (g.extra) {
        req.log.info("iletişim formu: tuzak alan dolu, istek reddedildi");
        throw new AppError(400, "SPAM_SUSPECTED", "Mesaj kaydedilmedi: istek otomatik gönderime benziyor. Sayfayı yenileyip yeniden dene.");
      }

      const ozet = belirtec.ozet(g.formToken);
      return transaction(db, () => {
        // Aynı form ikinci kez gelirse (çift tıklama, kopan bağlantı) yeni kayıt açılmaz.
        const eski = st.ozetle.get(ozet);
        if (eski) {
          const ayni = eski.topic === g.topic && eski.name === ad && eski.email === eposta && eski.body === mesaj && (eski.subject ?? null) === konu;
          if (!ayni) throw new AppError(409, "FORM_USED", "Bu form daha önce gönderildi. Yeni mesaj için formu yenile.");
          return reply.code(200).send(alindi(eski));
        }
        const d = belirtec.denetle(g.formToken);
        if (d === "erken") throw new AppError(400, "TOO_FAST", "Form çok hızlı gönderildi. Birkaç saniye sonra yeniden dene.");
        if (d !== "ok") throw new AppError(400, "FORM_EXPIRED", "Formun süresi doldu. Yeniden gönder; yazdıkların duruyor.");
        if (g.noticeVersion !== AYDINLATMA_SURUMU) {
          throw new AppError(409, "NOTICE_CHANGED", "Aydınlatma metni güncellendi. Sayfayı yenileyip yeniden oku.");
        }
        let kod = basvuruKodu();
        while (st.kodVar.get(kod)) kod = basvuruKodu();
        const simdi = nowIso();
        const sentetik = sentetikMi(eposta);
        const id = Number(st.ekle.run(kod, ozet, g.topic, ad, eposta, mesaj, sentetik ? 1 : 0, AYDINLATMA_SURUMU, simdi, simdi, simdi).lastInsertRowid);
        if (yeniAlanlar) st.formYaz.run(konu, g.rentalNumber ?? null, g.rentalNumber && (g.topic === "odeme" || g.topic === "hasar") ? "high" : "normal", id);
        kuyruk.ekle(id, { simdi }); // gönderim sonra ve ayrı: e-posta hatası kaydı etkilemez
        audit(db, { action: "contact.received", targetType: "contact_message", targetId: id, metadata: { topic: g.topic, synthetic: sentetik } });
        return reply.code(201).send(alindi(st.bul.get(id)));
      });
    },
  );

  /* =========================== Personel =========================== */
  const personel = requireRoles("admin", "ops"); // okuma
  const operasyon = requireRoles("ops");         // değişiklik
  const kisi = (id) => (id ? { id, name: st.ad.get(id)?.display_name ?? null } : null);

  // CRM üç durum gösterir. 'sent' = sağlayıcı kabul etti. P15'ten önceki kayıtların bildirimi yoktur (null).
  const BILDIRIM = { pending: "pending", sending: "pending", sent: "sent", failed: "failed", skipped: "failed" };
  const bildirim = (id) => {
    const e = st.eposta.get(id);
    return e ? { ...e, status: BILDIRIM[e.status] } : null;
  };

  const satir = (m) => ({
    id: m.id,
    reference: m.reference_code,
    topic: m.topic,
    topicLabel: KONULAR[m.topic],
    name: m.name,
    synthetic: m.is_synthetic === 1,
    status: m.status,
    statusLabel: DURUM_ADI[m.status],
    read: Boolean(m.read_at),
    assignedTo: kisi(m.assigned_to),
    emailStatus: bildirim(m.id)?.status ?? null,
    createdAt: m.created_at,
  });

  const ayrinti = (id) => {
    const m = st.bul.get(id);
    if (!m) throw notFound("Mesaj bulunamadı.");
    const e = bildirim(id);
    return {
      message: {
        ...satir(m),
        email: m.email,
        body: m.body,
        subject: m.subject ?? null,
        rentalNumber: m.rental_number ?? null,
        version: m.version,
        readAt: m.read_at,
        readBy: kisi(m.read_by),
        resolvedAt: m.resolved_at,
        resolvedBy: kisi(m.resolved_by),
        resolutionNote: m.resolution_note,
        noticeVersion: m.privacy_notice_version,
        noticeReadAt: m.privacy_notice_ack_at,
        notification: e && {
          status: e.status,
          sentAt: e.sent_at,
          lastError: e.last_error,
          attempts: e.attempts,
          nextAttemptAt: e.status === "pending" && e.attempts ? e.next_attempt_at : null,
          providerConnected: kuyruk.bagli,
        },
      },
      history: st.gecmis.all(id).map((h) => ({ action: h.action, actor: h.actor, createdAt: h.created_at, detail: h.metadata_json ? JSON.parse(h.metadata_json) : null })),
      staff: st.personel.all().map((p) => ({ id: p.id, name: p.name })),
    };
  };

  app.get(
    "/admin/contact",
    {
      preHandler: personel,
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            q: { type: "string", maxLength: 100 },
            status: { type: "string", enum: ["open", "new", "in_progress", "resolved"] },
            read: { type: "string", enum: ["unread", "read"] },
            topic: { type: "string", enum: Object.keys(KONULAR) },
            kind: { type: "string", enum: ["real", "synthetic"] },
            assigned: { type: "string", enum: ["me", "none"] },
            page: { type: "string", pattern: "^[1-9][0-9]{0,5}$" },
          },
        },
      },
    },
    async (req) => {
      const q = req.query;
      const sayfa = Number(q.page ?? 1);
      const ara = (q.q ?? "").trim();
      const arg = [
        araKalibi(ara),
        q.status ?? null,
        q.read ?? null,
        q.topic ?? null,
        q.kind ? (q.kind === "synthetic" ? 1 : 0) : null,
        q.assigned ? (q.assigned === "me" ? req.user.id : 0) : null,
      ];
      const toplam = st.say.get(...arg).n;
      return {
        messages: st.liste.all(...arg, SAYFA, (sayfa - 1) * SAYFA).map(satir),
        page: sayfa,
        pageCount: Math.max(1, Math.ceil(toplam / SAYFA)),
        total: toplam,
        unread: st.okunmamis.get().n,
        emailConnected: kuyruk.bagli,
      };
    },
  );

  app.get("/admin/contact/:id", { preHandler: personel, schema: { params: KIMLIK } }, async (req) => ayrinti(Number(req.params.id)));

  app.patch(
    "/admin/contact/:id",
    {
      preHandler: operasyon,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            read: { type: "boolean" },
            assignedTo: { type: ["integer", "null"], minimum: 1, maximum: 1e15 },
            status: { type: "string", enum: ["in_progress", "resolved"] },
            resolutionNote: { type: "string", maxLength: 4000 },
            version: { type: "integer", minimum: 1 }, // sorumlu ve durum değişikliğinde zorunlu
          },
        },
      },
    },
    async (req) =>
      transaction(db, () => {
        const id = Number(req.params.id);
        const g = req.body;
        const m = st.bul.get(id);
        if (!m) throw notFound("Mesaj bulunamadı.");
        if (g.read === undefined && g.assignedTo === undefined && g.status === undefined) {
          throw new AppError(400, "VALIDATION", "Değiştirilecek bir alan ver.");
        }
        if ((g.assignedTo !== undefined || g.status !== undefined) && g.version !== m.version) {
          throw new AppError(409, "STALE", "Bu mesajı başka biri güncelledi. Pencereyi kapatıp yeniden aç.");
        }
        if (g.status !== undefined && m.stage_mark === "closed") throw new AppError(409, "TICKET_CLOSED", "Kapatılmış mesajın durumu değiştirilemez.");
        const simdi = nowIso();
        const yaz = (action, metadata) => audit(db, { actorUserId: req.user.id, action, targetType: "contact_message", targetId: id, metadata });

        if (g.read !== undefined && g.read !== Boolean(m.read_at)) {
          st.okundu.run(g.read ? simdi : null, g.read ? req.user.id : null, simdi, id);
          yaz(g.read ? "contact.read" : "contact.unread");
        }
        if (g.assignedTo !== undefined && g.assignedTo !== m.assigned_to) {
          if (g.assignedTo !== null && !st.personel.all().some((p) => p.id === g.assignedTo)) {
            throw new AppError(400, "VALIDATION", "Sorumlu yalnız etkin bir operasyon hesabı olabilir.", { assignedTo: "Listeden bir çalışan seç." });
          }
          st.ata.run(g.assignedTo, simdi, id);
          yaz("contact.assigned", { assignedTo: g.assignedTo, name: kisi(g.assignedTo)?.name ?? null });
        }
        if (g.status !== undefined && g.status !== m.status) {
          const cozum = g.status === "resolved";
          const not = cozum ? metinTemizle(g.resolutionNote) : null;
          if (cozum && (uzunluk(not) < 5 || uzunluk(not) > 1000)) {
            throw new AppError(400, "VALIDATION", "Çözüm notu 5–1000 karakter olmalı.", { resolutionNote: "Çözüm notu 5–1000 karakter olmalı." });
          }
          st.durum.run(g.status, cozum ? simdi : null, cozum ? req.user.id : null, not, simdi, id);
          yaz("contact.status_changed", { from: m.status, to: g.status });
        }
        return ayrinti(id);
      }),
  );

  app.post(
    "/admin/contact/:id/notification/retry",
    {
      preHandler: operasyon,
      schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, properties: { acceptDuplicate: { type: "boolean" } } } },
    },
    async (req) =>
      transaction(db, () => {
        const id = Number(req.params.id);
        if (!st.bul.get(id)) throw notFound("Mesaj bulunamadı.");
        const onceki = bildirim(id);
        if (onceki?.status !== "failed") throw new AppError(409, "NOT_FAILED", "Yalnız başarısız bildirim yeniden denenebilir.");
        if (onceki.last_error === "UNCERTAIN" && !req.body.acceptDuplicate) {
          throw new AppError(409, "MAY_DUPLICATE", "İleti daha önce ulaşmış olabilir. Önce destek kutusunda başvuru numarasını ara.");
        }
        kuyruk.yenidenDene(id);
        audit(db, { actorUserId: req.user.id, action: "contact.email_retried", targetType: "contact_message", targetId: id, metadata: { previousError: onceki.last_error } });
        return ayrinti(id);
      }),
  );
}
