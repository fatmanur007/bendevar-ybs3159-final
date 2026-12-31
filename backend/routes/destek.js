/* =====================================================================
   Destek merkezi ve şikâyet kuyruğu (backend/routes/destek.js) · P10
   ---------------------------------------------------------------------
   Kullanıcı (giriş gerekli):
     GET  /api/support/tickets                       taleplerim
     POST /api/support/tickets                       yeni talep (öncelik sunucuda belirlenir)
     GET  /api/support/tickets/:id                   talep ve yanıt geçmişi
     POST /api/support/tickets/:id/messages          yanıt yaz (çözülmüş talebi 7 gün içinde yeniden açar)
     POST /api/support/tickets/:id/attachments       belge / kanıt fotoğrafı (multipart, tek dosya)
     GET  /api/support/tickets/:id/attachments/:a    fotoğraf (yalnız talep sahibi ve personel)
     POST /api/support/tickets/:id/close             talebi kapat
     POST /api/support/tickets/:id/reopen            çözülmüş talebi yeniden aç (7 gün)
   Personel (admin, ops):
     GET   /api/admin/support/tickets                kuyruk (durum filtresi, sayfalı)
     GET   /api/admin/support/tickets/:id            ayrıntı
     POST  /api/admin/support/tickets/:id/messages   personel yanıtı (+ durum)
     PATCH /api/admin/support/tickets/:id            durum, öncelik, üstlenme
     GET   /api/admin/reports                        kullanıcı/mesaj/değerlendirme ve ilan bildirimleri
     PATCH /api/admin/reports/:id                    sonuçlandır (+ içeriği gizle)
     PATCH /api/admin/listing-reports/:id            ilan bildirimini sonuçlandır
   Personel adı kullanıcıya gösterilmez ("BendeVar destek"). Hassas alan (e-posta, adres) dönmez.
   Yönetim alanının geri kalanı backend/routes/yonetim.js'tedir (P11); bu uçlar destek ve şikâyet kuyruğudur.
   ===================================================================== */

import multipart from "@fastify/multipart";
import { transaction } from "../../database/database.js";
import { ANAHTAR, MAKS_BAYT, gorselDosyalariniSil, yolAnahtari } from "../lib/gorsel.js";
import { TALEP_KONULARI } from "../lib/basvuru.js";
import { ASAMA_DURUMU, TALEP_ASAMALARI, asamaDis, asamaGecisleri, destekVar, talepAsamasi } from "../lib/destek-durum.js";
import { metinTemizle } from "../lib/iletisim.js";
import { DURUM_ADLARI } from "../lib/kiralama-akis.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { siniflandir, sorumluSec } from "../lib/destek-yonlendir.js";
import { requireRoles, requireUser } from "../security.js";
import { fotografAl, fotografGonder } from "./iletisim.js";

const KIMLIK_DESENI = "^[1-9][0-9]{0,15}$";
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: KIMLIK_DESENI } }, required: ["id"] };
const KATEGORILER = ["account", "listing", "rental", "payment", "damage", "safety", "other"];
const DURUMLAR = ["open", "in_progress", "waiting_user", "resolved", "closed"];
const YANIT_DURUMLARI = ["in_progress", "waiting_user", "resolved"];
const ONCELIKLER = ["low", "normal", "high", "urgent"];
// İlk yanıt hedefi (kuyruk sıralaması için; kullanıcıya söz olarak gösterilmez)
const ILK_YANIT_SAAT = { urgent: 4, high: 24, normal: 48, low: 72 };
const ACIK_TALEP_SINIRI = 5;
const EK_SINIRI = 10;               // talep başına fotoğraf
const YENIDEN_ACMA_GUN = 7;         // çözüldükten sonra yeniden açma ve otomatik kapanma
const SAYFA = 20;

const KATEGORI_ADI = TALEP_KONULARI;
const NEDEN_ADI = {
  spam: "İstenmeyen mesaj", harassment: "Taciz ya da hakaret", scam: "Dolandırıcılık şüphesi",
  off_platform_payment: "Platform dışı ödeme isteği", unsafe: "Güvensiz davranış", fake_review: "Gerçek olmayan değerlendirme", other: "Diğer",
};
const ILAN_NEDEN_ADI = {
  misleading: "Yanıltıcı", prohibited: "Yasaklı ürün", unsafe: "Güvensiz", wrong_category: "Yanlış kategori", duplicate: "Mükerrer", other: "Diğer",
};

const tekSatir = (v) => metinTemizle(v).replace(/\s+/g, " ");
const AD_SOYAD = /^\p{L}[\p{L}\p{M}'’.-]*( [\p{L}\p{M}'’.-]+)+$/u;

export async function destekRoutes(app, { ctx }) {
  const { db, config } = ctx;
  const yeniAlanlar = destekVar(db); // 0045: formdaki ad soyad, çift gönderim anahtarı, "Yanıt Bekliyor" işareti

  await app.register(multipart, {
    limits: { fileSize: MAKS_BAYT, files: 1, fields: 0, parts: 1, headerPairs: 50 },
    throwFileSizeLimit: true,
  });

  const st = {
    talep: db.prepare("SELECT * FROM support_tickets WHERE id = ?"),
    taleplerim: db.prepare(`
      SELECT t.*, (SELECT count(*) FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS mesaj_sayisi,
             (SELECT max(m.id) FROM support_ticket_messages m WHERE m.ticket_id = t.id AND m.is_staff = 1) AS son_personel
        FROM support_tickets t WHERE t.user_id = ? ORDER BY t.updated_at DESC LIMIT 100`),
    acikSay: db.prepare("SELECT count(*) AS n FROM support_tickets WHERE user_id = ? AND status NOT IN ('resolved', 'closed')"),
    ekle: db.prepare(`INSERT INTO support_tickets (user_id, rental_id, listing_id, category, priority, subject, first_response_due_at, created_at, updated_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    formYaz: yeniAlanlar && db.prepare("UPDATE support_tickets SET contact_name = ?, request_key = ? WHERE id = ?"),
    anahtarla: yeniAlanlar && db.prepare("SELECT * FROM support_tickets WHERE user_id = ? AND request_key = ?"),
    bekliyor: yeniAlanlar && db.prepare("UPDATE support_tickets SET awaiting_reply_at = ? WHERE id = ?"),
    yanitPostalari: yeniAlanlar && db.prepare("SELECT j.ticket_message_id, j.status, j.last_error FROM support_reply_emails j JOIN support_ticket_messages m ON m.id = j.ticket_message_id WHERE m.ticket_id = ?"),
    hesapEposta: db.prepare("SELECT email FROM users WHERE id = ?"),
    mesajEkle: db.prepare(`INSERT INTO support_ticket_messages (ticket_id, author_id, is_staff, body, image_path, image_width, image_height, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    mesajlar: db.prepare(`SELECT m.*, p.display_name FROM support_ticket_messages m LEFT JOIN profiles p ON p.user_id = m.author_id
                           WHERE m.ticket_id = ? ORDER BY m.id`),
    ekSay: db.prepare("SELECT count(*) AS n FROM support_ticket_messages WHERE ticket_id = ? AND image_path IS NOT NULL"),
    ekBul: db.prepare("SELECT 1 FROM support_ticket_messages WHERE ticket_id = ? AND image_path = ?"),
    durum: db.prepare(`UPDATE support_tickets SET status = ?2, resolved_at = ?3, closed_at = ?4, updated_at = ?5 WHERE id = ?1`),
    dokun: db.prepare("UPDATE support_tickets SET updated_at = ? WHERE id = ?"),
    ilkYanit: db.prepare("UPDATE support_tickets SET first_response_at = ? WHERE id = ? AND first_response_at IS NULL"),
    oncelik: db.prepare("UPDATE support_tickets SET priority = ?, updated_at = ? WHERE id = ?"),
    ustlen: db.prepare("UPDATE support_tickets SET assigned_to = ?, updated_at = ? WHERE id = ?"),
    kiralama: db.prepare(`SELECT r.id, r.status, r.renter_id, r.owner_id, r.listing_id, l.title FROM rentals r JOIN listings l ON l.id = r.listing_id
                           WHERE r.id = ?`),
    bildirim: db.prepare("SELECT status FROM support_email_jobs WHERE ticket_id = ?"),
    ilan: db.prepare("SELECT id, title, owner_id FROM listings WHERE id = ? AND deleted_at IS NULL"),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    bildir: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)"),
    kuyruk: db.prepare(`
      SELECT t.*, p.display_name, ap.display_name AS ustlenen,
             (SELECT count(*) FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS mesaj_sayisi
        FROM support_tickets t LEFT JOIN profiles p ON p.user_id = t.user_id LEFT JOIN profiles ap ON ap.user_id = t.assigned_to
       WHERE (?1 IS NULL AND t.status NOT IN ('resolved', 'closed')) OR t.status = ?1
       ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
                t.first_response_due_at, t.id
       LIMIT ?2 OFFSET ?3`),
    kuyrukSay: db.prepare(`SELECT count(*) AS n FROM support_tickets t
                            WHERE (?1 IS NULL AND t.status NOT IN ('resolved', 'closed')) OR t.status = ?1`),
    // Şikâyetler
    sikayetler: db.prepare(`
      SELECT rp.*, rpp.display_name AS bildiren, rdp.display_name AS bildirilen,
             m.body AS mesaj_metni, m.image_path IS NOT NULL AS mesaj_foto, m.hidden_at AS mesaj_gizli, m.redacted AS mesaj_gizlenmis,
             rv.rating AS yorum_puan, rv.body AS yorum_metni, rv.hidden_at AS yorum_gizli
        FROM reports rp
        LEFT JOIN profiles rpp ON rpp.user_id = rp.reporter_id
        LEFT JOIN profiles rdp ON rdp.user_id = rp.reported_user_id
        LEFT JOIN messages m ON m.id = rp.message_id
        LEFT JOIN reviews rv ON rv.id = rp.review_id
       WHERE (?1 = 'open' AND rp.status IN ('open', 'reviewing')) OR (?1 = 'closed' AND rp.status IN ('resolved', 'dismissed'))
       ORDER BY rp.id DESC LIMIT 100`),
    ilanBildirimleri: db.prepare(`
      SELECT lr.*, l.title, l.status AS ilan_durumu FROM listing_reports lr JOIN listings l ON l.id = lr.listing_id
       WHERE (?1 = 'open' AND lr.status IN ('open', 'reviewing')) OR (?1 = 'closed' AND lr.status IN ('resolved', 'dismissed'))
       ORDER BY lr.id DESC LIMIT 100`),
    sikayet: db.prepare("SELECT * FROM reports WHERE id = ?"),
    sikayetGuncelle: db.prepare(`UPDATE reports SET status = ?, resolution_note = coalesce(?, resolution_note), handled_by = ?, updated_at = ?, resolved_at = ?
                                 WHERE id = ?`),
    mesajGizle: db.prepare("UPDATE messages SET hidden_at = ?, hidden_reason = ? WHERE id = ? AND hidden_at IS NULL"),
    yorumGizle: db.prepare("UPDATE reviews SET hidden_at = ?, hidden_reason = ?, hidden_by = ?, updated_at = ? WHERE id = ? AND hidden_at IS NULL"),
    yorum: db.prepare("SELECT id, author_id, rental_id FROM reviews WHERE id = ?"),
    ilanBildirimi: db.prepare("SELECT * FROM listing_reports WHERE id = ?"),
    ilanBildirimiGuncelle: db.prepare("UPDATE listing_reports SET status = ?, updated_at = ?, resolved_at = ? WHERE id = ?"),
  };

  const bildir = (kullanici, tur, veri, anahtar, simdi) => st.bildir.run(kullanici, tur, JSON.stringify(veri), anahtar, simdi);
  const personelMi = (req) => req.user.roles.some((r) => r === "admin" || r === "ops");

  /** Talep; sahibi ya da personel değilse 404. */
  const talepAl = (id, req, { personel = false } = {}) => {
    const t = st.talep.get(id);
    if (!t) throw notFound("Talep bulunamadı.");
    if (personel ? !personelMi(req) : t.user_id !== req.user.id) throw notFound("Talep bulunamadı.");
    return t;
  };

  const yenidenAcilabilir = (t, simdiMs = Date.now()) =>
    t.status === "resolved" && simdiMs - Date.parse(t.resolved_at) < YENIDEN_ACMA_GUN * 86400000;

  const talepDis = (t, { personel = false } = {}) => {
    const k = t.rental_id ? st.kiralama.get(t.rental_id) : null;
    const ilan = t.listing_id ? st.ilan.get(t.listing_id) : null;
    return {
      id: t.id,
      category: t.category,
      categoryLabel: KATEGORI_ADI[t.category],
      status: t.status,
      statusLabel: TALEP_ASAMALARI[talepAsamasi(t)],
      ...asamaDis(talepAsamasi(t)),
      subject: t.subject,
      rental: k ? { id: k.id, title: k.title, status: k.status, statusLabel: DURUM_ADLARI[k.status] } : null,
      listing: ilan ? { id: ilan.id, title: ilan.title } : null,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
      resolvedAt: t.resolved_at,
      closedAt: t.closed_at,
      canReply: t.status !== "closed" && (t.status !== "resolved" || yenidenAcilabilir(t)),
      canClose: t.status !== "closed",
      canReopen: yenidenAcilabilir(t),
      ...(personel ? {
        priority: t.priority,
        user: { id: t.user_id, name: st.ad.get(t.user_id)?.display_name ?? "Silinmiş hesap", email: st.hesapEposta.get(t.user_id)?.email ?? null },
        contactName: t.contact_name ?? null,
        transitions: asamaGecisleri(talepAsamasi(t), { yanitlandi: Boolean(t.first_response_at) }),
        assignedTo: t.assigned_to ? { id: t.assigned_to, name: st.ad.get(t.assigned_to)?.display_name ?? null } : null,
        emailStatus: st.bildirim.get(t.id)?.status ?? null,
        firstResponseDueAt: t.first_response_due_at,
        firstResponseAt: t.first_response_at,
        overdue: !t.first_response_at && t.first_response_due_at < nowIso() && !["resolved", "closed"].includes(t.status),
      } : {}),
    };
  };

  const mesajDis = (m, t, ben, { personel = false } = {}) => ({
    id: m.id,
    mine: m.author_id === ben,
    staff: m.is_staff === 1,
    // Personel adı kullanıcıya gösterilmez
    author: m.is_staff === 1 ? (personel ? `${m.display_name ?? "Personel"} (destek)` : "BendeVar destek") : (m.author_id === ben ? "Sen" : (m.display_name ?? "Kullanıcı")),
    body: m.body,
    image: m.image_path ? {
      src: `/api/support/tickets/${t.id}/attachments/${yolAnahtari(m.image_path)}`,
      thumb: `/api/support/tickets/${t.id}/attachments/${yolAnahtari(m.image_path)}?boyut=kucuk`,
      width: m.image_width,
      height: m.image_height,
    } : null,
    createdAt: m.created_at,
  });

  const ayrinti = (t, req, personel = false) => {
    const posta = new Map(personel && yeniAlanlar ? st.yanitPostalari.all(t.id).map((j) => [j.ticket_message_id, { status: j.status, reason: j.last_error }]) : []);
    return {
      ticket: talepDis(t, { personel }),
      messages: st.mesajlar.all(t.id).map((m) => ({ ...mesajDis(m, t, req.user.id, { personel }), ...(personel ? { email: posta.get(m.id) ?? null } : {}) })),
    };
  };

  /** Durum değişimi: resolved_at ve closed_at tutarlı tutulur (tablo CHECK'i ve geçiş tetikleyicisi). */
  const durumYaz = (t, yeni, simdi) => {
    if (yeni === t.status) return;
    const cozuldu = yeni === "resolved" || yeni === "closed" ? (t.resolved_at ?? simdi) : null;
    st.durum.run(t.id, yeni, cozuldu, yeni === "closed" ? simdi : null, simdi);
    if (yeni !== "open") bekliyorYaz(t.id, null);
  };
  const bekliyorYaz = (id, an) => { if (yeniAlanlar) st.bekliyor.run(an, id); };

  /* =========================== Kullanıcı =========================== */
  app.get("/support/tickets", { preHandler: requireUser }, async (req) => ({
    tickets: st.taleplerim.all(req.user.id).map((t) => ({ ...talepDis(t), messageCount: t.mesaj_sayisi })),
    categories: KATEGORILER.map((k) => ({ value: k, label: KATEGORI_ADI[k] })),
  }));

  app.post(
    "/support/tickets",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 5, timeWindow: 60 * 60 * 1000, keyGenerator: (req) => `destek:${req.user?.id ?? req.ip}` } },
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["category", "subject", "body"],
          properties: {
            category: { type: "string", enum: KATEGORILER },
            subject: { type: "string", maxLength: 300 },
            body: { type: "string", maxLength: 8000 },
            rentalId: { type: "integer", minimum: 1, maximum: 1e15 },
            listingId: { type: "integer", minimum: 1, maximum: 1e15 },
            contactName: { type: "string", maxLength: 300 },
            requestKey: { type: "string", minLength: 16, maxLength: 80, pattern: "^[A-Za-z0-9_-]+$" }, // aynı form ikinci kez gelirse yeni talep açılmaz
          },
        },
      },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const adSoyad = req.body.contactName === undefined ? null : tekSatir(req.body.contactName);
      const konu = metinTemizle(req.body.subject).replace(/\n/g, " ");
      const govde = metinTemizle(req.body.body);
      const alanlar = {};
      if (konu.length < 5 || konu.length > 120) alanlar.subject = "Konu 5–120 karakter olmalı.";
      if (govde.length < 20 || govde.length > 4000) alanlar.body = "Açıklama 20–4000 karakter olmalı.";
      if (adSoyad !== null && (adSoyad.length > 80 || !AD_SOYAD.test(adSoyad))) alanlar.contactName = "Adını ve soyadını yaz (en çok 80 karakter).";
      if (Object.keys(alanlar).length) throw new AppError(400, "VALIDATION", "Formda düzeltmen gereken alanlar var.", alanlar);
      return transaction(db, () => {
        const onceki = yeniAlanlar && req.body.requestKey ? st.anahtarla.get(ben, req.body.requestKey) : null;
        if (onceki) return reply.code(200).send(ayrinti(onceki, req));
        if (st.acikSay.get(ben).n >= ACIK_TALEP_SINIRI) {
          throw new AppError(409, "TOO_MANY_OPEN", `En çok ${ACIK_TALEP_SINIRI} açık talebin olabilir. Yeni talep için önce birini kapat ya da yanıtını bekle.`);
        }
        let kiralama = null;
        if (req.body.rentalId) {
          const k = st.kiralama.get(req.body.rentalId);
          if (!k || (k.renter_id !== ben && k.owner_id !== ben)) throw new AppError(400, "VALIDATION", "Seçtiğin kiralama bulunamadı.", { rentalId: "Kiralama bulunamadı." });
          kiralama = k.id;
        }
        let ilan = null;
        if (req.body.listingId) {
          if (!st.ilan.get(req.body.listingId)) throw new AppError(400, "VALIDATION", "Seçtiğin ilan bulunamadı.", { listingId: "İlan bulunamadı." });
          ilan = req.body.listingId;
        }
        const sinif = siniflandir({ category: req.body.category, subject: konu, body: govde, hasRental: Boolean(kiralama) }); // öncelik ve sorumlu kullanıcıdan alınmaz
        let oncelik = sinif.priority;
        if (oncelik === "normal" && ctx.kampanya?.oncelikli(ben)) oncelik = "high"; // kampanya avantajı: öncelikli destek
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        const id = Number(st.ekle.run(ben, kiralama, ilan, sinif.category, oncelik, konu,
          nowIso(simdiMs + ILK_YANIT_SAAT[oncelik] * 3600000), simdi, simdi).lastInsertRowid);
        if (yeniAlanlar) st.formYaz.run(adSoyad, req.body.requestKey ?? null, id);
        st.mesajEkle.run(id, ben, 0, govde, null, null, null, simdi);
        ctx.epostaKuyrugu.talepEkle(id, { simdi }); // destek kutusuna kopya; gönderim sonra ve ayrı, hatası talebi etkilemez
        audit(db, { actorUserId: ben, action: "support.created", targetType: "support_ticket", targetId: id, metadata: { category: sinif.category, priority: oncelik, ...(sinif.changed ? { chosen: req.body.category } : {}) } });
        const sorumlu = sorumluSec(db, ben);
        if (sorumlu) {
          st.ustlen.run(sorumlu.id, simdi, id);
          audit(db, { actorUserId: null, action: "support.assigned", targetType: "support_ticket", targetId: id, metadata: { from: null, to: sorumlu.id, toName: sorumlu.name ?? `#${sorumlu.id}`, auto: true } });
        }
        return reply.code(201).send(ayrinti(st.talep.get(id), req));
      });
    },
  );

  app.get("/support/tickets/:id", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) =>
    ayrinti(talepAl(Number(req.params.id), req), req));

  app.post(
    "/support/tickets/:id/messages",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 20, timeWindow: 60 * 1000, keyGenerator: (req) => `destek-yanit:${req.user?.id ?? req.ip}` } },
      schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, required: ["body"], properties: { body: { type: "string", maxLength: 8000 } } } },
    },
    async (req, reply) => {
      const govde = metinTemizle(req.body.body);
      if (govde.length < 1 || govde.length > 4000) throw new AppError(400, "VALIDATION", "Yanıt 1–4000 karakter olmalı.", { body: "1–4000 karakter." });
      return transaction(db, () => {
        const t = talepAl(Number(req.params.id), req);
        kullaniciYanitiOncesi(t);
        const simdi = nowIso();
        st.mesajEkle.run(t.id, req.user.id, 0, govde, null, null, null, simdi);
        kullaniciYanitiSonrasi(t, simdi);
        return reply.code(201).send(ayrinti(st.talep.get(t.id), req));
      });
    },
  );

  /** Kapanmış talebe yazılmaz; çözülmüş talebe 7 gün içinde yazılabilir (yeniden açar). */
  function kullaniciYanitiOncesi(t) {
    if (t.status === "closed") throw new AppError(409, "TICKET_CLOSED", "Bu talep kapandı. Yeni bir talep açabilirsin.");
    if (t.status === "resolved" && !yenidenAcilabilir(t)) {
      throw new AppError(409, "TICKET_CLOSED", `Talep ${YENIDEN_ACMA_GUN} günden önce çözüldü. Yeni bir talep açabilirsin.`);
    }
  }
  function kullaniciYanitiSonrasi(t, simdi) {
    if (t.status === "waiting_user" || t.status === "resolved") {
      durumYaz(t, "open", simdi);
      bekliyorYaz(t.id, simdi); // kullanıcı yazdı: ekipten yanıt bekliyor
    } else st.dokun.run(simdi, t.id);
  }

  app.post(
    "/support/tickets/:id/attachments",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `destek-ek:${req.user?.id ?? req.ip}` } },
      schema: { params: KIMLIK },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      {
        const t = talepAl(id, req);
        kullaniciYanitiOncesi(t);
        if (st.ekSay.get(t.id).n >= EK_SINIRI) throw new AppError(409, "ATTACHMENT_LIMIT", `Bir talebe en çok ${EK_SINIRI} fotoğraf eklenebilir.`);
      }
      const foto = await fotografAl(req, config.uploadDir);
      try {
        return transaction(db, () => {
          const t = talepAl(id, req);
          kullaniciYanitiOncesi(t);
          if (st.ekSay.get(t.id).n >= EK_SINIRI) throw new AppError(409, "ATTACHMENT_LIMIT", `Bir talebe en çok ${EK_SINIRI} fotoğraf eklenebilir.`);
          const simdi = nowIso();
          st.mesajEkle.run(t.id, req.user.id, 0, null, foto.yol, foto.width, foto.height, simdi);
          kullaniciYanitiSonrasi(t, simdi);
          audit(db, { actorUserId: req.user.id, action: "support.attachment_added", targetType: "support_ticket", targetId: t.id });
          return reply.code(201).send(ayrinti(st.talep.get(t.id), req));
        });
      } catch (hata) {
        gorselDosyalariniSil(config.uploadDir, foto.yol);
        throw hata;
      }
    },
  );

  app.get(
    "/support/tickets/:id/attachments/:anahtar",
    {
      preHandler: requireUser,
      schema: {
        params: { type: "object", required: ["id", "anahtar"], properties: { id: KIMLIK.properties.id, anahtar: { type: "string", pattern: "^[a-f0-9]{32}$" } } },
        querystring: { type: "object", properties: { boyut: { type: "string", enum: ["kucuk"] } } },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const t = st.talep.get(id);
      // Talep sahibi ya da personel; başkası için talebin varlığı da söylenmez
      if (!t || (t.user_id !== req.user.id && !personelMi(req))) throw notFound("Fotoğraf bulunamadı.");
      const anahtar = req.params.anahtar;
      if (!ANAHTAR.test(anahtar) || !st.ekBul.get(t.id, `yukleme/${anahtar}.webp`)) throw notFound("Fotoğraf bulunamadı.");
      return fotografGonder(reply, config.uploadDir, anahtar, req.query?.boyut === "kucuk");
    },
  );

  app.post("/support/tickets/:id/close", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) =>
    transaction(db, () => {
      const t = talepAl(Number(req.params.id), req);
      if (t.status !== "closed") {
        durumYaz(t, "closed", nowIso());
        audit(db, { actorUserId: req.user.id, action: "support.closed_by_user", targetType: "support_ticket", targetId: t.id });
      }
      return ayrinti(st.talep.get(t.id), req);
    }));

  app.post("/support/tickets/:id/reopen", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) =>
    transaction(db, () => {
      const t = talepAl(Number(req.params.id), req);
      if (!yenidenAcilabilir(t)) throw new AppError(409, "CANNOT_REOPEN", `Yalnız son ${YENIDEN_ACMA_GUN} günde çözülmüş talepler yeniden açılabilir.`);
      const simdi = nowIso();
      durumYaz(t, "open", simdi);
      bekliyorYaz(t.id, simdi);
      audit(db, { actorUserId: req.user.id, action: "support.reopened", targetType: "support_ticket", targetId: t.id });
      return ayrinti(st.talep.get(t.id), req);
    }));

  /* =========================== Personel =========================== */
  const personel = requireRoles("admin", "ops"); // okuma: yönetici denetler
  const operasyon = requireRoles("ops");         // yanıt, durum ve karar yalnız operasyonundur

  app.get(
    "/admin/support/tickets",
    {
      preHandler: personel,
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { status: { type: "string", enum: DURUMLAR }, page: { type: "string", pattern: "^[1-9][0-9]{0,5}$" } },
        },
      },
    },
    async (req) => {
      const durum = req.query.status ?? null;
      const sayfa = Number(req.query.page ?? 1);
      const toplam = st.kuyrukSay.get(durum).n;
      return {
        tickets: st.kuyruk.all(durum, SAYFA, (sayfa - 1) * SAYFA).map((t) => ({ ...talepDis(t, { personel: true }), messageCount: t.mesaj_sayisi })),
        page: sayfa,
        pageCount: Math.max(1, Math.ceil(toplam / SAYFA)),
        total: toplam,
      };
    },
  );

  app.get("/admin/support/tickets/:id", { preHandler: personel, schema: { params: KIMLIK } }, async (req) =>
    ayrinti(talepAl(Number(req.params.id), req, { personel: true }), req, true));

  app.post(
    "/admin/support/tickets/:id/messages",
    {
      preHandler: operasyon,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["body"],
          properties: { body: { type: "string", maxLength: 8000 }, status: { type: "string", enum: YANIT_DURUMLARI } },
        },
      },
    },
    async (req, reply) => reply.code(201).send(personelYaniti(req, Number(req.params.id), req.body)),
  );

  /** Ekibin yanıtı: mesaj, durum, bildirim ve e-posta işi tek işlemde. CRM Destek kutusu da bunu kullanır. */
  function personelYaniti(req, id, { body, status }) {
      const govde = metinTemizle(body);
      if (govde.length < 1 || govde.length > 4000) throw new AppError(400, "VALIDATION", "Yanıt 1–4000 karakter olmalı.", { body: "1–4000 karakter." });
      return transaction(db, () => {
        const t = talepAl(id, req, { personel: true });
        if (t.status === "closed") throw new AppError(409, "TICKET_CLOSED", "Kapanmış talebe yanıt yazılamaz.");
        const simdi = nowIso();
        const mid = Number(st.mesajEkle.run(t.id, req.user.id, 1, govde, null, null, null, simdi).lastInsertRowid);
        st.ilkYanit.run(simdi, t.id);
        const yeni = status ?? "waiting_user";
        // Çözülmüş talebe yeni yanıt: önce yeniden açılır (geçiş kuralı resolved → open)
        if (t.status === "resolved" && yeni !== "resolved") durumYaz(t, "open", simdi);
        durumYaz(st.talep.get(t.id), yeni, simdi);
        st.dokun.run(simdi, t.id);
        if (t.user_id) {
          bildir(t.user_id, "support.replied", { ticketId: t.id }, `support:${t.id}:reply:${mid}`, simdi);
          ctx.yanitPostasi.ekle({ talepMesaji: mid }, simdi);
          if (yeni === "resolved") bildir(t.user_id, "support.resolved", { ticketId: t.id }, `support:${t.id}:resolved:${mid}`, simdi);
        }
        audit(db, { actorUserId: req.user.id, action: "support.staff_replied", targetType: "support_ticket", targetId: t.id, metadata: { status: yeni } });
        return ayrinti(st.talep.get(t.id), req, true);
      });
  }

  app.patch(
    "/admin/support/tickets/:id",
    {
      preHandler: operasyon,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            status: { type: "string", enum: DURUMLAR },
            priority: { type: "string", enum: ONCELIKLER },
            assign: { type: "string", enum: ["me", "none"] },
          },
        },
      },
    },
    async (req) => personelGuncelle(req, Number(req.params.id), req.body),
  );

  /** b: { status?, priority?, assign?, stage?, assignee? }. stage, altı durumdan biridir; assignee: { id, name } (CRM Destek kutusu). */
  function personelGuncelle(req, id, b) {
    return transaction(db, () => {
        const t = talepAl(id, req, { personel: true });
        const simdi = nowIso();
        const onceki = talepAsamasi(t);
        if (b.stage && b.stage !== onceki) {
          if (!asamaGecisleri(onceki, { yanitlandi: Boolean(t.first_response_at) }).some((g) => g.to === b.stage)) {
            throw new AppError(409, "INVALID_TRANSITION", `Talep "${TALEP_ASAMALARI[onceki]}" durumundan "${TALEP_ASAMALARI[b.stage]}" durumuna geçemez.`);
          }
          const hedef = ASAMA_DURUMU[b.stage];
          if (t.status === "resolved" && hedef === "in_progress") durumYaz(t, "open", simdi); // geçiş kuralı: çözülmüş talep önce açılır
          durumYaz(st.talep.get(t.id), hedef, simdi);
          bekliyorYaz(t.id, b.stage === "awaiting_reply" ? simdi : null);
          st.dokun.run(simdi, t.id);
          if (b.stage === "resolved" && t.user_id) bildir(t.user_id, "support.resolved", { ticketId: t.id }, `support:${t.id}:resolved:${simdi}`, simdi);
        }
        if (b.status && b.status !== t.status) {
          try {
            durumYaz(t, b.status, simdi);
          } catch {
            throw new AppError(409, "INVALID_TRANSITION", `Talep "${TALEP_ASAMALARI[onceki]}" durumundan "${TALEP_ASAMALARI[talepAsamasi({ ...t, status: b.status })]}" durumuna geçemez.`);
          }
          if (b.status === "resolved" && t.user_id) bildir(t.user_id, "support.resolved", { ticketId: t.id }, `support:${t.id}:resolved:${simdi}`, simdi);
        }
        if (b.priority) st.oncelik.run(b.priority, simdi, t.id);
        if (b.assign) st.ustlen.run(b.assign === "me" ? req.user.id : null, simdi, t.id);
        const { assignee, ...yazilan } = b;
        if (assignee && assignee.id !== (t.assigned_to ?? null)) {
          st.ustlen.run(assignee.id, simdi, t.id);
          audit(db, { actorUserId: req.user.id, action: "support.assigned", targetType: "support_ticket", targetId: t.id, metadata: { from: t.assigned_to ?? null, to: assignee.id, toName: assignee.name } });
        }
        if (Object.keys(yazilan).length) {
          // Aynı veritabanı durumunda kalan aşama değişikliği durum geçmişine düşmez; burada yazılır
          const mark = b.stage && b.stage !== onceki && ASAMA_DURUMU[b.stage] === t.status ? { mark: b.stage } : {};
          audit(db, { actorUserId: req.user.id, action: "support.updated", targetType: "support_ticket", targetId: t.id, metadata: { ...yazilan, ...mark } });
        }
        return ayrinti(st.talep.get(t.id), req, true);
    });
  }
  ctx.destekTalebi = {
    ayrinti: (req, id) => ayrinti(talepAl(id, req, { personel: true }), req, true),
    yanitla: personelYaniti, guncelle: personelGuncelle,
  };

  /* ---------- Şikâyet kuyruğu ---------- */
  app.get(
    "/admin/reports",
    {
      preHandler: personel,
      schema: { querystring: { type: "object", additionalProperties: false, properties: { view: { type: "string", enum: ["open", "closed"] } } } },
    },
    async (req) => {
      const gorunum = req.query.view ?? "open";
      return {
        reports: st.sikayetler.all(gorunum).map((r) => ({
          id: r.id,
          targetType: r.target_type,
          reason: r.reason,
          reasonLabel: NEDEN_ADI[r.reason],
          details: r.details,
          status: r.status,
          reporter: { id: r.reporter_id, name: r.bildiren ?? "Silinmiş hesap" },
          reportedUser: { id: r.reported_user_id, name: r.bildirilen ?? "Silinmiş hesap" },
          rentalId: r.rental_id,
          // Personel yalnız bildirilen içeriği görür, konuşmanın tamamını değil
          message: r.message_id ? { id: r.message_id, body: r.mesaj_metni, image: Boolean(r.mesaj_foto), hidden: Boolean(r.mesaj_gizli), redacted: r.mesaj_gizlenmis === 1 } : null,
          review: r.review_id ? { id: r.review_id, rating: r.yorum_puan, body: r.yorum_metni, hidden: Boolean(r.yorum_gizli) } : null,
          resolutionNote: r.resolution_note,
          createdAt: r.created_at,
          resolvedAt: r.resolved_at,
        })),
        listingReports: st.ilanBildirimleri.all(gorunum).map((r) => ({
          id: r.id,
          listing: { id: r.listing_id, title: r.title, status: r.ilan_durumu },
          reason: r.reason,
          reasonLabel: ILAN_NEDEN_ADI[r.reason],
          details: r.details,
          status: r.status,
          createdAt: r.created_at,
          resolvedAt: r.resolved_at,
        })),
      };
    },
  );

  app.patch(
    "/admin/reports/:id",
    {
      preHandler: operasyon,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["reviewing", "resolved", "dismissed"] },
            note: { type: "string", maxLength: 2000 },
            hideContent: { type: "boolean" },
          },
        },
      },
    },
    async (req) =>
      transaction(db, () => {
        const r = st.sikayet.get(Number(req.params.id));
        if (!r) throw notFound("Şikâyet bulunamadı.");
        if (r.status === "resolved" || r.status === "dismissed") throw new AppError(409, "ALREADY_CLOSED", "Bu şikâyet zaten sonuçlandı.");
        const not = req.body.note ? metinTemizle(req.body.note) : null;
        if (not !== null && (not.length < 3 || not.length > 1000)) throw new AppError(400, "VALIDATION", "Not 3–1000 karakter olmalı.", { note: "3–1000 karakter." });
        const simdi = nowIso();
        const kapandi = req.body.status !== "reviewing";
        if (req.body.hideContent) {
          if (req.body.status !== "resolved") throw new AppError(400, "VALIDATION", "İçerik yalnız şikâyet haklı bulunduğunda gizlenir.");
          if (!not) throw new AppError(400, "VALIDATION", "İçeriği gizlerken nedenini not olarak yaz.", { note: "Gizleme nedeni gerekli." });
          if (r.message_id) st.mesajGizle.run(simdi, not.slice(0, 300), r.message_id);
          else if (r.review_id) {
            if (st.yorumGizle.run(simdi, not.slice(0, 300), req.user.id, simdi, r.review_id).changes) {
              const y = st.yorum.get(r.review_id);
              bildir(y.author_id, "review.hidden", { rentalId: y.rental_id, reviewId: y.id }, `review:${y.id}:hidden`, simdi);
            }
          } else throw new AppError(400, "VALIDATION", "Kullanıcı şikâyetinde gizlenecek içerik yok.");
        }
        st.sikayetGuncelle.run(req.body.status, not, req.user.id, simdi, kapandi ? simdi : null, r.id);
        if (kapandi) bildir(r.reporter_id, "report.closed", { reportId: r.id }, `report:${r.id}:closed`, simdi);
        audit(db, { actorUserId: req.user.id, action: "report.updated", targetType: "report", targetId: r.id,
          metadata: { status: req.body.status, hideContent: Boolean(req.body.hideContent) } });
        return { report: { id: r.id, status: req.body.status } };
      }),
  );

  app.patch(
    "/admin/listing-reports/:id",
    {
      preHandler: operasyon,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["status"], properties: { status: { type: "string", enum: ["reviewing", "resolved", "dismissed"] } } },
      },
    },
    async (req) =>
      transaction(db, () => {
        const r = st.ilanBildirimi.get(Number(req.params.id));
        if (!r) throw notFound("Bildirim bulunamadı.");
        if (r.status === "resolved" || r.status === "dismissed") throw new AppError(409, "ALREADY_CLOSED", "Bu bildirim zaten sonuçlandı.");
        const simdi = nowIso();
        const kapandi = req.body.status !== "reviewing";
        st.ilanBildirimiGuncelle.run(req.body.status, simdi, kapandi ? simdi : null, r.id);
        if (kapandi) bildir(r.reporter_id, "report.closed", { listingId: r.listing_id, listingReportId: r.id }, `listing_report:${r.id}:closed`, simdi);
        audit(db, { actorUserId: req.user.id, action: "listing_report.updated", targetType: "listing_report", targetId: r.id, metadata: { status: req.body.status } });
        return { listingReport: { id: r.id, status: req.body.status } };
      }),
  );
}

/** Zamanlı iş: çözülmüş talepler 7 gün sonra kapanır (yeniden açma süresi biter). Tekrar güvenli. */
export function destekIsleri(db, simdiMs = Date.now()) {
  const simdi = nowIso(simdiMs);
  return db.prepare(`UPDATE support_tickets SET status = 'closed', closed_at = ?, updated_at = ?
                      WHERE status = 'resolved' AND resolved_at <= ?`)
    .run(simdi, simdi, nowIso(simdiMs - YENIDEN_ACMA_GUN * 86400000)).changes;
}
