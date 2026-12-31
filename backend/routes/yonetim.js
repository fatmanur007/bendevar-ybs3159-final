/* =====================================================================
   Yönetim alanı uçları (backend/routes/yonetim.js) · P11
   ---------------------------------------------------------------------
   Rol matrisi (yetki her istekte sunucuda, user_roles'tan okunur):
                                    admin   ops   marketing
     İş kuyruğu sayıları              ✓      ✓       —
     Kullanıcı ayrıntısı              ✓      ✓       —
     Askıya alma / kaldırma           ✓      ✓*      —      (* personel hesabını yalnız admin)
     Ekip notu                        ✓      ✓       —
     İlan kararı                      ✓      ✓       —
     Kiralama ve finans kayıtları     ✓      ✓       —      (salt okunur)
     Uyuşmazlık listesi               ✓      ✓       —
     Uyuşmazlık kararı (para)         ✓      —       —
     Kampanya oluştur/düzenle/arşiv   —      —       ✓      (admin okur)
     Analitik (toplu, kişisiz)        ✓      —       ✓
     Denetim kaydı                    ✓      —       —      (backend/routes/admin.js)
   Hiçbir uç fiziksel silme yapmaz. Kişisel veri en aza indirilir: e-posta yalnız
   kullanıcı ayrıntısında (admin/ops), adres, telefon, IBAN, kart hiç dönmez.
   Pazarlama yalnız toplu sayı görür; kişi listesi almaz.
   ===================================================================== */

import path from "node:path";
import { transaction } from "../../database/database.js";
import { DEMO_DOSYA_ADI, DEMO_KAPSAM, DEMO_KOMISYON_YUZDE, demoAc, demoOlgular, veriKalitesi } from "../../database/analitik-demo.js";
import { analitikHesapla, ayrintiListesi, gercekOlgular, trGun } from "../lib/analitik.js";
import { RFM_SEGMENTLER } from "../lib/crm-metrik.js";
import { gorselSrc } from "../lib/gorsel.js";
import { metinTemizle } from "../lib/iletisim.js";
import { DURUM_ADLARI, ODEME_ADLARI, asamaDis, bildir, durumKaydet, odemeEtiketi } from "../lib/kiralama-akis.js";
import { DURUM_ADLARI as ILAN_DURUMLARI, DUZELTME_KODU, KURAL_SURUMU, durumAdi, duzeltmeSql, olayAdi } from "../lib/moderasyon.js";
import { DEPOZITO_ADLARI, HAKEDIS_ADLARI, KESINTI_ADLARI } from "../lib/odeme.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../lib/tarih.js";
import { AppError, araKalibi, audit, notFound, nowIso } from "../lib/util.js";
import { requireRoles } from "../security.js";

const SAYFA = 20;
const KIMLIK_DESENI = "^[1-9][0-9]{0,15}$";
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: KIMLIK_DESENI } }, required: ["id"] };
const sayfaSemasi = { type: "string", pattern: "^[1-9][0-9]{0,5}$" };
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const metin = (en, ek = {}) => ({ type: "string", maxLength: en, ...ek });

const PERSONEL = requireRoles("admin", "ops");
const OPERASYON = requireRoles("ops"); // ilan onayı ve kararı
const YONETICI = requireRoles("admin");
const ANALITIK = requireRoles("admin", "marketing");
const KAMPANYA_OKU = requireRoles("admin", "marketing");
const KAMPANYA_YAZ = requireRoles("marketing");

const ILAN_EYLEMLERI = Object.freeze({
  approve: { from: ["pending_review"], to: "published", ad: "Onaylandı", bildirim: "listing.approved", gerekce: false },
  reject: { from: ["pending_review"], to: "rejected", ad: "Reddedildi", bildirim: "listing.rejected", gerekce: true },
  request_changes: { from: ["pending_review"], to: "rejected", ad: "Düzeltme istendi", bildirim: "listing.changes_requested", gerekce: true, kod: DUZELTME_KODU },
  suspend: { from: ["published", "paused", "pending_review"], to: "suspended", ad: "Askıya alındı", bildirim: "listing.suspended", gerekce: true },
  reinstate: { from: ["suspended"], to: "published", ad: "Yeniden yayında", bildirim: "listing.reinstated", gerekce: true },
});

// ?1: durum ya da "changes_requested"; düzeltme bekleyen ilan "Reddedildi" süzgecine girmez
const ILAN_SUZ = `(?1 IS NULL OR (?1 = '${DUZELTME_KODU}' AND ${duzeltmeSql("l")}) OR (l.status = ?1 AND NOT ${duzeltmeSql("l")}))`;

export const SEGMENTLER = Object.freeze({
  all: "Bütün etkin müşteriler",
  active_renters: "Son 90 günde kiralayanlar",
  new_renters: "İlk kiralaması son 30 günde olanlar",
  at_risk: "90+ gündür kiralamayanlar (pasifleşme riski)",
  owners: "Yayında ilanı olan eşya sahipleri",
  never_rented: "Hiç kiralamamış hesaplar",
});
const KANAL_IZNI = { email: "marketing_email", sms: "marketing_sms", in_app: "none" };
const KAMPANYA_DURUMLARI = { draft: "Taslak", active: "Etkin", ended: "Bitti", archived: "Arşivlendi" };
const KANAL_ADLARI = { email: "E-posta", sms: "SMS", in_app: "Uygulama içi" };
const HASSAS_ANAHTAR = /e-?mail|eposta|phone|telefon|iban|token|password|parola|address|adres|card|kart/i;

/** Denetim ve yanıt metadata'sından kişisel/hassas olabilecek anahtarları atar (savunma derinliği). */
export function hassasAyikla(obj) {
  if (!obj || typeof obj !== "object") return obj;
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !HASSAS_ANAHTAR.test(k)));
}

const gerekceAl = (v, { en = 10, alan = "reason" } = {}) => {
  const t = metinTemizle(v ?? "").replace(/\s+/g, " ").trim();
  if (t.length < en) throw new AppError(400, "VALIDATION", `Gerekçe en az ${en} karakter olmalı.`, { [alan]: `En az ${en} karakter.` });
  return t;
};

export async function yonetimRoutes(app, { ctx }) {
  const { db, config } = ctx;

  const st = {
    kullanici: db.prepare(`SELECT u.id, u.email, u.status, u.email_verified_at, u.is_demo, u.created_at, u.last_login_at,
                                  p.display_name, p.district, p.neighborhood
                             FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`),
    roller: db.prepare("SELECT role FROM user_roles WHERE user_id = ? ORDER BY role"),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    askiGecmisi: db.prepare(`SELECT e.action, e.reason, e.created_at, p.display_name AS actor
                               FROM user_moderation_events e LEFT JOIN profiles p ON p.user_id = e.actor_id
                              WHERE e.user_id = ? ORDER BY e.id DESC LIMIT 20`),
    askiEkle: db.prepare("INSERT INTO user_moderation_events (user_id, action, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?)"),
    durumYaz: db.prepare("UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND status = ?"),
    oturumlariSil: db.prepare("DELETE FROM sessions WHERE user_id = ?"),
    notlar: db.prepare(`SELECT n.id, n.body, n.created_at, p.display_name AS author
                          FROM staff_notes n LEFT JOIN profiles p ON p.user_id = n.author_id
                         WHERE n.target_type = ? AND n.target_id = ? ORDER BY n.id DESC LIMIT 50`),
    notEkle: db.prepare("INSERT INTO staff_notes (target_type, target_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)"),
    ilanSayilari: db.prepare("SELECT status, count(*) AS n FROM listings WHERE owner_id = ? AND deleted_at IS NULL GROUP BY status"),
    kiralamaSayilari: db.prepare(`SELECT CASE WHEN renter_id = ?1 THEN 'renter' ELSE 'owner' END AS rol, status, count(*) AS n
                                    FROM rentals WHERE renter_id = ?1 OR owner_id = ?1 GROUP BY 1, 2`),
    sonKiralamalar: db.prepare(`SELECT r.id, r.status, r.start_date, r.end_date, r.renter_id, l.title FROM rentals r JOIN listings l ON l.id = r.listing_id
                                 WHERE r.renter_id = ?1 OR r.owner_id = ?1 ORDER BY r.id DESC LIMIT 10`),
    kullaniciTalepleri: db.prepare("SELECT count(*) AS n FROM support_tickets WHERE user_id = ? AND status NOT IN ('resolved', 'closed')"),
    hakkindaSikayet: db.prepare("SELECT count(*) AS n FROM reports WHERE reported_user_id = ? AND status IN ('open', 'reviewing')"),
    sonIzinler: db.prepare(`SELECT c.purpose, c.granted, c.created_at FROM consents c
                             WHERE c.user_id = ? AND c.id = (SELECT max(c2.id) FROM consents c2 WHERE c2.user_id = c.user_id AND c2.purpose = c.purpose)
                             ORDER BY c.purpose`),
    bekleyenTalepler: db.prepare(`SELECT * FROM rentals WHERE (owner_id = ?1 OR renter_id = ?1) AND status IN ('pending', 'approved')`),
    talepKapat: db.prepare(`UPDATE rentals SET status = ?, cancelled_by = CASE WHEN ? = 'cancelled' THEN 'system' ELSE cancelled_by END,
                              status_reason = ?, updated_at = ? WHERE id = ? AND status = ?`),
    // İlanlar
    ilanlar: db.prepare(`
      SELECT l.id, l.title, l.status, l.status_reason, l.daily_price_kurus, l.is_demo, l.updated_at, l.created_at, l.submitted_at, l.owner_id, ${duzeltmeSql("l")} AS duzeltme,
             l.public_neighborhood, l.public_district,
             (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
             p.display_name AS owner_name, u.status AS owner_status, coalesce(pc.name, c.name) AS category,
             (SELECT rule_codes FROM listing_status_events e WHERE e.listing_id = l.id AND e.rule_codes IS NOT NULL AND e.actor_kind = 'system' ORDER BY e.id DESC LIMIT 1) AS rule_codes,
             (SELECT count(*) FROM listing_reports lr WHERE lr.listing_id = l.id AND lr.status IN ('open', 'reviewing')) AS open_reports
        FROM listings l JOIN users u ON u.id = l.owner_id LEFT JOIN profiles p ON p.user_id = l.owner_id
        JOIN categories c ON c.id = l.category_id LEFT JOIN categories pc ON pc.id = c.parent_id
       WHERE l.deleted_at IS NULL AND ${ILAN_SUZ} AND (?2 IS NULL OR tr_ara(l.title) LIKE ?2 ESCAPE '\\' OR l.id = ?3)
       ORDER BY CASE l.status WHEN 'pending_review' THEN 0 ELSE 1 END, coalesce(l.submitted_at, l.updated_at) DESC, l.id DESC
       LIMIT ?4 OFFSET ?5`),
    ilanSay: db.prepare(`SELECT count(*) AS n FROM listings l WHERE l.deleted_at IS NULL AND ${ILAN_SUZ}
                          AND (?2 IS NULL OR tr_ara(l.title) LIKE ?2 ESCAPE '\\' OR l.id = ?3)`),
    ilanDurumSay: db.prepare(`SELECT status, ${duzeltmeSql("l")} AS duzeltme, count(*) AS n FROM listings l WHERE l.deleted_at IS NULL GROUP BY 1, 2`),
    ilan: db.prepare(`SELECT l.*, ${duzeltmeSql("l")} AS duzeltme, u.email AS owner_email, u.created_at AS owner_since,
                             (SELECT count(*) FROM listings x WHERE x.owner_id = l.owner_id AND x.status = 'published' AND x.deleted_at IS NULL) AS owner_published,
                             (SELECT v.value_kurus FROM listing_values v WHERE v.listing_id = l.id) AS item_value,
                             p.display_name AS owner_name, u.status AS owner_status, coalesce(pc.name, c.name) AS category
                        FROM listings l JOIN users u ON u.id = l.owner_id LEFT JOIN profiles p ON p.user_id = l.owner_id
                        JOIN categories c ON c.id = l.category_id LEFT JOIN categories pc ON pc.id = c.parent_id
                       WHERE l.id = ? AND l.deleted_at IS NULL`),
    ilanGecmisi: db.prepare(`SELECT e.from_status, e.to_status, e.actor_kind, e.reason, e.rule_codes, e.created_at, p.display_name AS actor
                               FROM listing_status_events e LEFT JOIN profiles p ON p.user_id = e.actor_user_id
                              WHERE e.listing_id = ? ORDER BY e.id DESC LIMIT 30`),
    ilanBildirimleri: db.prepare(`SELECT id, reason, details, status, created_at FROM listing_reports WHERE listing_id = ? ORDER BY id DESC LIMIT 20`),
    ilanGorselleri: db.prepare("SELECT path, alt_text FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id LIMIT 6"),
    ilanDurumYaz: db.prepare(`UPDATE listings SET status = ?, status_reason = ?, updated_at = ?,
                                published_at = CASE WHEN ? = 'published' THEN coalesce(published_at, ?) ELSE published_at END
                              WHERE id = ? AND status = ?`),
    ilanOlay: db.prepare(`INSERT INTO listing_status_events (listing_id, from_status, to_status, actor_kind, actor_user_id, reason, rule_codes, rules_version, created_at)
                          VALUES (?, ?, ?, 'staff', ?, ?, ?, NULL, ?)`),
    bildirimEkle: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)"),
    // Kiralamalar
    kiralamalar: db.prepare(`
      SELECT r.id, r.status, r.payment_status, r.payment_waived, r.dispute_status, r.start_date, r.end_date, r.total_kurus, r.created_at,
             l.title, pr.display_name AS renter_name, po.display_name AS owner_name
        FROM rentals r JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles pr ON pr.user_id = r.renter_id LEFT JOIN profiles po ON po.user_id = r.owner_id
       WHERE (?1 IS NULL OR r.status = ?1) AND (?2 IS NULL OR r.payment_status = ?2) AND (?3 IS NULL OR r.dispute_status = ?3)
         AND (?4 IS NULL OR r.id = ?4 OR tr_ara(l.title) LIKE ?5 ESCAPE '\\')
       ORDER BY r.id DESC LIMIT ?6 OFFSET ?7`),
    kiralamaSay: db.prepare(`SELECT count(*) AS n FROM rentals r JOIN listings l ON l.id = r.listing_id
       WHERE (?1 IS NULL OR r.status = ?1) AND (?2 IS NULL OR r.payment_status = ?2) AND (?3 IS NULL OR r.dispute_status = ?3)
         AND (?4 IS NULL OR r.id = ?4 OR tr_ara(l.title) LIKE ?5 ESCAPE '\\')`),
    kiralama: db.prepare(`SELECT r.*, l.title, pr.display_name AS renter_name, po.display_name AS owner_name
                            FROM rentals r JOIN listings l ON l.id = r.listing_id
                            LEFT JOIN profiles pr ON pr.user_id = r.renter_id LEFT JOIN profiles po ON po.user_id = r.owner_id WHERE r.id = ?`),
    durumGecmisi: db.prepare(`SELECT axis, from_status, to_status, actor_kind, reason, created_at FROM rental_status_events WHERE rental_id = ? ORDER BY id`),
    kiralamaOlaylari: db.prepare(`SELECT kind, actor_kind, created_at FROM rental_events WHERE rental_id = ? ORDER BY id`),
    kanitSayisi: db.prepare("SELECT count(*) AS n FROM rental_evidence WHERE rental_id = ?"),
    hasarlar: db.prepare(`SELECT id, reporter_role, stage, description, status, resolution_note, created_at FROM damage_reports WHERE rental_id = ? ORDER BY id`),
    kesinti: db.prepare("SELECT * FROM deposit_claims WHERE rental_id = ?"),
    depozito: db.prepare("SELECT * FROM deposits WHERE rental_id = ?"),
    odemeler: db.prepare(`SELECT id, purpose, status, accepted, is_test, charge_kurus, preauth_kurus, commission_kurus, owner_share_kurus,
                                 failure_code, paid_at, created_at FROM payments WHERE rental_id = ? ORDER BY id`),
    iadeler: db.prepare(`SELECT f.id, f.amount_kurus, f.commission_reversal_kurus, f.reason, f.status, f.completed_at, f.created_at
                           FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ? ORDER BY f.id`),
    hakEdis: db.prepare("SELECT id, status, rent_share_kurus, deposit_capture_kurus, amount_kurus, available_at, released_at, paid_at FROM payouts WHERE rental_id = ?"),
    defter: db.prepare("SELECT kind, amount_kurus, created_at FROM ledger_entries WHERE rental_id = ? ORDER BY id"),
    karar: db.prepare(`SELECT d.captured_kurus, d.note, d.created_at, p.display_name AS decided_by FROM dispute_decisions d
                         LEFT JOIN profiles p ON p.user_id = d.decided_by WHERE d.rental_id = ?`),
    kiralamaTalepleri: db.prepare("SELECT id, subject, status, created_at FROM support_tickets WHERE rental_id = ? ORDER BY id DESC"),
    // Uyuşmazlık
    uyusmazliklar: db.prepare(`
      SELECT r.id, r.start_date, r.end_date, r.return_actual_at, r.updated_at, l.title,
             pr.display_name AS renter_name, po.display_name AS owner_name,
             (SELECT count(*) FROM damage_reports d WHERE d.rental_id = r.id AND d.status = 'open') AS open_reports,
             (SELECT min(created_at) FROM damage_reports d WHERE d.rental_id = r.id AND d.status = 'open') AS opened_at,
             c.status AS claim_status, c.amount_kurus AS claim_kurus, c.respond_due_at,
             dp.status AS deposit_status, dp.amount_kurus AS deposit_kurus
        FROM rentals r JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles pr ON pr.user_id = r.renter_id LEFT JOIN profiles po ON po.user_id = r.owner_id
        LEFT JOIN deposit_claims c ON c.rental_id = r.id LEFT JOIN deposits dp ON dp.rental_id = r.id
       WHERE r.dispute_status = 'open' ORDER BY opened_at, r.id`),
    // Finans
    finansOdemeler: db.prepare(`SELECT p.id, p.rental_id, p.purpose, p.status, p.accepted, p.is_test, p.charge_kurus, p.commission_kurus, p.paid_at, p.created_at
                                  FROM payments p WHERE (?1 IS NULL OR p.status = ?1) ORDER BY p.id DESC LIMIT ?2 OFFSET ?3`),
    finansOdemeSay: db.prepare("SELECT count(*) AS n FROM payments WHERE (?1 IS NULL OR status = ?1)"),
    finansIadeler: db.prepare(`SELECT f.id, p.rental_id, f.amount_kurus, f.commission_reversal_kurus, f.reason, f.status, f.attempts, f.completed_at, f.created_at
                                 FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE (?1 IS NULL OR f.status = ?1) ORDER BY f.id DESC LIMIT ?2 OFFSET ?3`),
    finansIadeSay: db.prepare("SELECT count(*) AS n FROM refunds WHERE (?1 IS NULL OR status = ?1)"),
    finansHakEdis: db.prepare(`SELECT h.id, h.rental_id, h.status, h.rent_share_kurus, h.deposit_capture_kurus, h.amount_kurus, h.available_at, h.released_at, h.paid_at,
                                      p.display_name AS owner_name
                                 FROM payouts h LEFT JOIN profiles p ON p.user_id = h.owner_id WHERE (?1 IS NULL OR h.status = ?1) ORDER BY h.id DESC LIMIT ?2 OFFSET ?3`),
    finansHakEdisSay: db.prepare("SELECT count(*) AS n FROM payouts WHERE (?1 IS NULL OR status = ?1)"),
    // Kuyruk sayıları
    kuyruk: db.prepare(`SELECT
        (SELECT count(*) FROM listings WHERE status = 'pending_review' AND deleted_at IS NULL) AS listings,
        (SELECT count(*) FROM listing_reports WHERE status IN ('open', 'reviewing')) AS listing_reports,
        (SELECT count(*) FROM reports WHERE status IN ('open', 'reviewing')) AS reports,
        (SELECT count(*) FROM rentals WHERE dispute_status = 'open') AS disputes,
        (SELECT count(*) FROM support_tickets WHERE status IN ('open', 'in_progress')) AS tickets,
        (SELECT count(*) FROM contact_messages WHERE status <> 'resolved') AS contact,
        (SELECT count(*) FROM refunds WHERE status = 'failed') AS failed_refunds`),
    // Kampanyalar
    kampanyalar: db.prepare(`SELECT c.*, p.display_name AS creator FROM campaigns c LEFT JOIN profiles p ON p.user_id = c.created_by
                              WHERE (?1 IS NULL AND c.status <> 'archived' OR c.status = ?1) ORDER BY c.start_date DESC, c.id DESC`),
    kampanya: db.prepare("SELECT * FROM campaigns WHERE id = ?"),
    kampanyaEkle: db.prepare(`INSERT INTO campaigns (name, channel, consent_purpose, segment, start_date, end_date, budget_kurus, status, note, created_by, updated_by, created_at, updated_at, rfm_segment, audience_source)
                              VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)`),
    // Analitik kapsamı (gerçek kayıtlar): ilk hesabın açıldığı gün
    ilkGun: db.prepare("SELECT min(created_at) AS t FROM users"),
  };

  const adi = (id) => (id ? (st.ad.get(id)?.display_name ?? `Kullanıcı #${id}`) : "Sistem");
  const sayfaAl = (q) => Number(q.page ?? 1);
  const desenAl = (q) => araKalibi(q);
  const sayfali = (liste, toplam, sayfa) => ({ ...liste, page: sayfa, pageSize: SAYFA, total: toplam, pageCount: Math.max(1, Math.ceil(toplam / SAYFA)) });

  /* =========================== İş kuyruğu =========================== */
  app.get("/admin/summary", { preHandler: PERSONEL }, async () => {
    const k = st.kuyruk.get();
    return {
      queues: {
        listingsPendingReview: k.listings,
        listingReports: k.listing_reports,
        reports: k.reports,
        openDisputes: k.disputes,
        openTickets: k.tickets,
        openContactMessages: k.contact,
        failedRefunds: k.failed_refunds,
      },
    };
  });

  /* =========================== Kullanıcılar =========================== */
  function kullaniciDis(id, ben) {
    const u = st.kullanici.get(id);
    if (!u || u.status === "deleted") throw notFound("Kullanıcı bulunamadı.");
    const roller = st.roller.all(id).map((r) => r.role);
    const ilanlar = Object.fromEntries(st.ilanSayilari.all(id).map((r) => [r.status, r.n]));
    const kiralama = { renter: {}, owner: {} };
    for (const r of st.kiralamaSayilari.all(id)) kiralama[r.rol][r.status] = r.n;
    const tip = (Object.keys(kiralama.renter).length ? 1 : 0) + (Object.keys(kiralama.owner).length || Object.keys(ilanlar).length ? 2 : 0);
    return {
      user: {
        id: u.id,
        displayName: u.display_name,
        email: u.email, // yalnız admin/ops ayrıntısında
        status: u.status,
        emailVerified: Boolean(u.email_verified_at),
        isDemo: Boolean(u.is_demo),
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at,
        area: u.district ? [u.neighborhood, u.district].filter(Boolean).join(", ") : null, // herkese açık semt; adres değil
        roles: roller,
        customerType: ["none", "renter", "owner", "both"][tip],
      },
      listings: ilanlar,
      rentals: kiralama,
      recentRentals: st.sonKiralamalar.all(id).map((r) => ({
        id: r.id, title: r.title, role: r.renter_id === id ? "renter" : "owner", status: r.status, statusLabel: DURUM_ADLARI[r.status], start: r.start_date, end: r.end_date,
      })),
      openTickets: st.kullaniciTalepleri.get(id).n,
      openReportsAgainst: st.hakkindaSikayet.get(id).n,
      consents: st.sonIzinler.all(id).map((c) => ({ purpose: c.purpose, granted: Boolean(c.granted), updatedAt: c.created_at })),
      moderation: st.askiGecmisi.all(id).map((e) => ({ action: e.action, reason: e.reason, actor: e.actor, createdAt: e.created_at })),
      notes: st.notlar.all("user", id).map(notDis),
      can: {
        suspend: u.status === "active" && id !== ben.id && (!roller.length || ben.roles.includes("admin")),
        reinstate: u.status === "suspended" && id !== ben.id && (!roller.length || ben.roles.includes("admin")),
      },
    };
  }
  const notDis = (n) => ({ id: n.id, body: n.body, author: n.author, createdAt: n.created_at });

  app.get("/admin/users/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => kullaniciDis(Number(req.params.id), req.user));

  const gerekceGovdesi = { body: { type: "object", additionalProperties: false, required: ["reason"], properties: { reason: metin(500) } } };

  app.post("/admin/users/:id/suspend", { preHandler: PERSONEL, schema: { params: KIMLIK, ...gerekceGovdesi } }, async (req) => {
    const id = Number(req.params.id);
    const neden = gerekceAl(req.body.reason);
    const sonuc = transaction(db, () => {
      const u = st.kullanici.get(id);
      if (!u || u.status === "deleted") throw notFound("Kullanıcı bulunamadı.");
      if (id === req.user.id) throw new AppError(403, "SELF_MODERATION", "Kendi hesabını askıya alamazsın.");
      if (st.roller.all(id).length && !req.user.roles.includes("admin")) {
        throw new AppError(403, "STAFF_TARGET", "Personel hesabını yalnız yönetici askıya alabilir.");
      }
      if (u.status === "suspended") return { replay: true, kapanan: 0 };
      const simdi = nowIso();
      st.durumYaz.run("suspended", simdi, id, "active");
      st.askiEkle.run(id, "suspend", neden, req.user.id, simdi);
      st.oturumlariSil.run(id);
      // Bekleyen ve ödeme bekleyen talepler kapanır; kesinleşmiş ve süren kiralamalar sürer.
      let kapanan = 0;
      for (const r of st.bekleyenTalepler.all(id)) {
        const sahipAskida = r.owner_id === id;
        const yeni = r.status === "pending" && sahipAskida ? "rejected" : "cancelled";
        const gerekce = sahipAskida ? "İlan sahibinin hesabı askıya alındı." : "Kiracının hesabı askıya alındı.";
        if (!st.talepKapat.run(yeni, yeni, gerekce, simdi, r.id, r.status).changes) continue;
        durumKaydet(db, r, yeni, { aktor: req.user.id, tur: req.user.roles.includes("admin") ? "admin" : "ops", neden: gerekce, simdi });
        if (r.status === "approved") ctx.odeme.iptalOdemesi(r, { rol: "system", simdi });
        const karsi = sahipAskida ? r.renter_id : r.owner_id;
        bildir(db, karsi, sahipAskida ? "rental.rejected" : "rental.cancelled_by_renter", r, { simdi, anahtar: yeni === "rejected" ? "rejected" : "cancelled" });
        kapanan += 1;
      }
      audit(db, { actorUserId: req.user.id, action: "user.suspended", targetType: "user", targetId: id, metadata: { closedRequests: kapanan } });
      return { replay: false, kapanan };
    });
    await ctx.odeme.isleriCalistir();
    return { ...kullaniciDis(id, req.user), closedRequests: sonuc.kapanan, replay: sonuc.replay };
  });

  app.post("/admin/users/:id/reinstate", { preHandler: PERSONEL, schema: { params: KIMLIK, ...gerekceGovdesi } }, async (req) => {
    const id = Number(req.params.id);
    const neden = gerekceAl(req.body.reason);
    transaction(db, () => {
      const u = st.kullanici.get(id);
      if (!u || u.status === "deleted") throw notFound("Kullanıcı bulunamadı.");
      if (id === req.user.id) throw new AppError(403, "SELF_MODERATION", "Kendi hesabının askısını kaldıramazsın.");
      if (st.roller.all(id).length && !req.user.roles.includes("admin")) {
        throw new AppError(403, "STAFF_TARGET", "Personel hesabında yalnız yönetici işlem yapabilir.");
      }
      if (u.status === "active") return;
      const simdi = nowIso();
      st.durumYaz.run("active", simdi, id, "suspended");
      st.askiEkle.run(id, "reinstate", neden, req.user.id, simdi);
      audit(db, { actorUserId: req.user.id, action: "user.reinstated", targetType: "user", targetId: id });
    });
    return kullaniciDis(id, req.user);
  });

  /* =========================== Ekip notu =========================== */
  app.post(
    "/admin/notes",
    {
      preHandler: PERSONEL,
      schema: {
        body: {
          type: "object", additionalProperties: false, required: ["targetType", "targetId", "body"],
          properties: { targetType: { type: "string", enum: ["user", "listing", "rental"] }, targetId: { type: "integer", minimum: 1 }, body: metin(1000) },
        },
      },
    },
    async (req, reply) => {
      const { targetType, targetId } = req.body;
      const govde = metinTemizle(req.body.body).trim();
      if (govde.length < 3) throw new AppError(400, "VALIDATION", "Not en az 3 karakter olmalı.", { body: "En az 3 karakter." });
      const var_ = { user: st.kullanici, listing: st.ilan, rental: st.kiralama }[targetType].get(targetId);
      if (!var_) throw notFound("Kayıt bulunamadı.");
      st.notEkle.run(targetType, targetId, req.user.id, govde, nowIso());
      audit(db, { actorUserId: req.user.id, action: "staff_note.added", targetType, targetId });
      return reply.code(201).send({ notes: st.notlar.all(targetType, targetId).map(notDis) });
    },
  );

  /* =========================== İlanlar =========================== */
  app.get(
    "/admin/listings",
    {
      preHandler: PERSONEL,
      schema: { querystring: { type: "object", properties: { page: sayfaSemasi, status: { type: "string", enum: [...Object.keys(ILAN_DURUMLARI), DUZELTME_KODU] }, q: metin(100) } } },
    },
    async (req) => {
      const sayfa = sayfaAl(req.query);
      const q = req.query.q?.trim() || null;
      const durum = req.query.status ?? null;
      const no = q && /^\d+$/.test(q) ? Number(q) : null;
      const arg = [durum, desenAl(q), no];
      return sayfali({
        listings: st.ilanlar.all(...arg, SAYFA, (sayfa - 1) * SAYFA).map((l) => ({
          id: l.id, title: l.title, status: l.status, statusLabel: durumAdi(l.status, l.duzeltme), needsChanges: l.duzeltme === 1, statusReason: l.status_reason,
          cover: l.kapak ? gorselSrc(l.kapak, { kucuk: true }) : null, area: [l.public_neighborhood, l.public_district].filter(Boolean).join(", "),
          dailyPriceKurus: l.daily_price_kurus, isDemo: Boolean(l.is_demo), category: l.category,
          owner: { id: l.owner_id, name: l.owner_name, suspended: l.owner_status === "suspended" },
          ruleCodes: l.rule_codes ? JSON.parse(l.rule_codes) : [], openReports: l.open_reports,
          submittedAt: l.submitted_at, createdAt: l.created_at, updatedAt: l.updated_at,
        })),
        counts: st.ilanDurumSay.all().reduce((o, r) => { const k = r.duzeltme ? DUZELTME_KODU : r.status; o[k] = (o[k] ?? 0) + r.n; return o; }, {}),
      }, st.ilanSay.get(...arg).n, sayfa);
    },
  );

  function ilanDis(id, bakan, karar = true) {
    const l = st.ilan.get(id);
    if (!l) throw notFound("İlan bulunamadı.");
    return {
      listing: {
        id: l.id, title: l.title, description: l.description, brand: l.brand, model: l.model, rules: l.rules, condition: l.condition,
        status: l.status, statusLabel: durumAdi(l.status, l.duzeltme), needsChanges: l.duzeltme === 1, statusReason: l.status_reason, category: l.category,
        dailyPriceKurus: l.daily_price_kurus, depositKurus: l.deposit_kurus, isDemo: Boolean(l.is_demo),
        area: [l.public_neighborhood, l.public_district].filter(Boolean).join(", "), // herkese açık yaklaşık semt
        owner: { id: l.owner_id, name: l.owner_name, email: l.owner_email, since: l.owner_since, publishedListings: l.owner_published, suspended: l.owner_status === "suspended" },
        minDays: l.min_days, maxDays: l.max_days, pickup: l.delivery_pickup === 1, delivery: l.delivery_by_owner === 1, deliveryRadiusKm: l.delivery_radius_km, itemValueKurus: l.item_value,
        submittedAt: l.submitted_at, createdAt: l.created_at, publishedAt: l.published_at, updatedAt: l.updated_at,
      },
      images: st.ilanGorselleri.all(id).map((g) => ({ src: gorselSrc(g.path, { kucuk: true }), full: gorselSrc(g.path), alt: g.alt_text })),
      history: st.ilanGecmisi.all(id).map((e) => ({
        from: e.from_status, to: e.to_status, toLabel: olayAdi(e), actorKind: e.actor_kind, staffName: e.actor_kind === "staff" ? e.actor : null, // kararı veren yetkili yalnız ekip ekranında
        actor: e.actor_kind === "staff" ? "BendeVar ekibi" : e.actor,
        reason: e.reason, ruleCodes: e.rule_codes ? JSON.parse(e.rule_codes) : [], createdAt: e.created_at,
      })),
      reports: st.ilanBildirimleri.all(id).map((r) => ({ id: r.id, reason: r.reason, details: r.details, status: r.status, createdAt: r.created_at })),
      notes: st.notlar.all("listing", id).map(notDis),
      ownListing: l.owner_id === bakan,
      actions: Object.entries(ILAN_EYLEMLERI).filter(([, e]) => karar && l.owner_id !== bakan && e.from.includes(l.status)).map(([k, e]) => ({ action: k, label: e.ad, reasonRequired: e.gerekce })),
      rulesVersion: KURAL_SURUMU,
    };
  }

  app.get("/admin/listings/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => ilanDis(Number(req.params.id), req.user.id, req.user.roles.includes("ops")));

  app.post(
    "/admin/listings/:id/decision",
    {
      preHandler: OPERASYON,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["action"], properties: { action: { type: "string", enum: Object.keys(ILAN_EYLEMLERI) }, reason: metin(500) } },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const e = ILAN_EYLEMLERI[req.body.action];
      const neden = e.gerekce ? gerekceAl(req.body.reason) : metinTemizle(req.body.reason ?? "").trim() || null;
      transaction(db, () => {
        const l = st.ilan.get(id);
        if (!l) throw notFound("İlan bulunamadı.");
        if (l.owner_id === req.user.id) throw new AppError(403, "OWN_RECORD", "Kendi ilanın için karar veremezsin; başka bir yetkili incelemeli.");
        if (l.status === e.to && Boolean(l.duzeltme) === Boolean(e.kod) && req.body.action !== "reinstate") return;
        if (!e.from.includes(l.status)) throw new AppError(409, "INVALID_TRANSITION", `“${durumAdi(l.status, l.duzeltme)}” durumundaki ilana bu karar verilemez.`);
        if (e.to === "published" && l.owner_status !== "active") throw new AppError(409, "OWNER_SUSPENDED", "İlan sahibinin hesabı askıda; ilan yayına alınamaz.");
        const simdi = nowIso();
        // Sahibe gösterilen gerekçe yalnız ret ve askıda tutulur; onayda temizlenir.
        st.ilanDurumYaz.run(e.to, ["rejected", "suspended"].includes(e.to) ? neden : null, simdi, e.to, simdi, id, l.status);
        st.ilanOlay.run(id, l.status, e.to, req.user.id, neden, e.kod ? JSON.stringify([e.kod]) : null, simdi);
        st.bildirimEkle.run(l.owner_id, e.bildirim, JSON.stringify({ listingId: id, title: l.title, reason: neden }), `listing:${id}:${req.body.action}:${simdi}`, simdi);
        audit(db, { actorUserId: req.user.id, action: `listing.${req.body.action === "approve" ? "approved" : req.body.action === "reject" ? "rejected" : req.body.action === "suspend" ? "suspended" : e.kod ?? "reinstated"}`,
          targetType: "listing", targetId: id, metadata: { from: l.status, to: e.to } });
      });
      return ilanDis(id, req.user.id);
    },
  );

  /* =========================== Kiralamalar =========================== */
  app.get(
    "/admin/rentals",
    {
      preHandler: PERSONEL,
      schema: {
        querystring: {
          type: "object",
          properties: {
            page: sayfaSemasi, q: metin(100),
            status: { type: "string", enum: Object.keys(DURUM_ADLARI) },
            payment: { type: "string", enum: Object.keys(ODEME_ADLARI) },
            dispute: { type: "string", enum: ["none", "open", "resolved"] },
          },
        },
      },
    },
    async (req) => {
      const sayfa = sayfaAl(req.query);
      const q = req.query.q?.trim() || null;
      const arg = [req.query.status ?? null, req.query.payment ?? null, req.query.dispute ?? null, q ? (/^\d+$/.test(q) ? Number(q) : -1) : null, desenAl(q)];
      return sayfali({
        rentals: st.kiralamalar.all(...arg, SAYFA, (sayfa - 1) * SAYFA).map((r) => ({
          id: r.id, title: r.title, renter: r.renter_name, owner: r.owner_name, start: r.start_date, end: r.end_date,
          status: r.status, statusLabel: DURUM_ADLARI[r.status], paymentStatus: r.payment_status, paymentLabel: odemeEtiketi(r),
          dispute: r.dispute_status, totalKurus: r.total_kurus, createdAt: r.created_at,
        })),
      }, st.kiralamaSay.get(...arg).n, sayfa);
    },
  );

  function kiralamaDis(id) {
    const r = st.kiralama.get(id);
    if (!r) throw notFound("Kiralama bulunamadı.");
    const k = st.kesinti.get(id);
    const d = st.depozito.get(id);
    const karar = st.karar.get(id);
    const ust = k && !["accepted", "proposed"].includes(k.status) && d?.status === "held" ? Math.min(k.amount_kurus, d.amount_kurus) : 0;
    return {
      rental: {
        id: r.id, listing: { id: r.listing_id, title: r.title },
        renter: { id: r.renter_id, name: r.renter_name }, owner: { id: r.owner_id, name: r.owner_name },
        start: r.start_date, end: r.end_date, days: r.days,
        status: r.status, statusLabel: DURUM_ADLARI[r.status], ...asamaDis(r), paymentStatus: r.payment_status, paymentLabel: odemeEtiketi(r),
        requestSource: r.request_source, paymentWaived: Boolean(r.payment_waived), dispute: r.dispute_status, statusReason: r.status_reason, cancelledBy: r.cancelled_by,
        price: {
          dailyKurus: r.daily_price_kurus, subtotalKurus: r.subtotal_kurus, discountKurus: r.discount_kurus, serviceFeeKurus: r.service_fee_kurus,
          commissionRateBp: r.commission_rate_bp, commissionKurus: r.commission_kurus, ownerEarningKurus: r.owner_earning_kurus,
          depositKurus: r.deposit_kurus, totalKurus: r.total_kurus,
        },
        times: { createdAt: r.created_at, confirmedAt: r.confirmed_at, pickupActualAt: r.pickup_actual_at, returnActualAt: r.return_actual_at, lateFlaggedAt: r.late_flagged_at },
      },
      history: st.durumGecmisi.all(id).map((e) => ({ axis: e.axis, from: e.from_status, to: e.to_status, actorKind: e.actor_kind, reason: e.reason, createdAt: e.created_at })),
      events: st.kiralamaOlaylari.all(id).map((e) => ({ kind: e.kind, actorKind: e.actor_kind, createdAt: e.created_at })),
      evidenceByStage: Object.fromEntries(db.prepare("SELECT stage, count(*) AS n FROM rental_evidence WHERE rental_id = ? GROUP BY stage").all(id).map((x) => [x.stage, x.n])),
      evidenceCount: st.kanitSayisi.get(id).n, // fotoğraflar yalnız taraflara açık; burada sayısı
      damageReports: st.hasarlar.all(id).map((h) => ({ id: h.id, reporterRole: h.reporter_role, stage: h.stage, description: h.description, status: h.status, resolutionNote: h.resolution_note, createdAt: h.created_at })),
      claim: k ? { status: k.status, statusLabel: KESINTI_ADLARI[k.status], amountKurus: k.amount_kurus, note: k.note, respondDueAt: k.respond_due_at, respondedAt: k.responded_at } : null,
      deposit: d ? { status: d.status, statusLabel: DEPOZITO_ADLARI[d.status], amountKurus: d.amount_kurus, capturedKurus: d.captured_kurus, mode: d.mode, settledAt: d.settled_at } : null,
      payments: st.odemeler.all(id).map((p) => ({
        id: p.id, purpose: p.purpose, status: p.status, accepted: Boolean(p.accepted), isTest: Boolean(p.is_test), chargeKurus: p.charge_kurus,
        preauthKurus: p.preauth_kurus, commissionKurus: p.commission_kurus, ownerShareKurus: p.owner_share_kurus, failureCode: p.failure_code, paidAt: p.paid_at, createdAt: p.created_at,
      })),
      refunds: st.iadeler.all(id).map((f) => ({ id: f.id, amountKurus: f.amount_kurus, commissionReversalKurus: f.commission_reversal_kurus, reason: f.reason, status: f.status, completedAt: f.completed_at, createdAt: f.created_at })),
      payout: (() => { const h = st.hakEdis.get(id); return h ? { status: h.status, statusLabel: HAKEDIS_ADLARI[h.status], rentShareKurus: h.rent_share_kurus, depositCaptureKurus: h.deposit_capture_kurus, amountKurus: h.amount_kurus, availableAt: h.available_at, releasedAt: h.released_at, paidAt: h.paid_at } : null; })(),
      ledger: st.defter.all(id).map((x) => ({ kind: x.kind, amountKurus: x.amount_kurus, createdAt: x.created_at })),
      decision: karar ? { capturedKurus: karar.captured_kurus, note: karar.note, decidedBy: karar.decided_by, createdAt: karar.created_at } : null,
      decisionLimitKurus: r.dispute_status === "open" && !(k && k.status === "proposed") ? ust : null,
      tickets: st.kiralamaTalepleri.all(id).map((t) => ({ id: t.id, subject: t.subject, status: t.status, createdAt: t.created_at })),
      notes: st.notlar.all("rental", id).map(notDis),
      paymentsAreTest: true,
    };
  }

  ctx.kiralamaDis = kiralamaDis; // uyuşmazlık ön incelemesi (crm-rol.js) aynı kaydı okur
  app.get("/admin/rentals/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => kiralamaDis(Number(req.params.id)));

  /* =========================== Uyuşmazlıklar =========================== */
  app.get("/admin/disputes", { preHandler: PERSONEL }, async () => ({
    disputes: st.uyusmazliklar.all().map((u) => ({
      rentalId: u.id, title: u.title, renter: u.renter_name, owner: u.owner_name, start: u.start_date, end: u.end_date, returnedAt: u.return_actual_at,
      openReports: u.open_reports, openedAt: u.opened_at,
      claim: u.claim_status ? { status: u.claim_status, statusLabel: KESINTI_ADLARI[u.claim_status], amountKurus: u.claim_kurus, respondDueAt: u.respond_due_at } : null,
      deposit: u.deposit_status ? { status: u.deposit_status, statusLabel: DEPOZITO_ADLARI[u.deposit_status], amountKurus: u.deposit_kurus } : null,
      readyForDecision: u.claim_status !== "proposed",
    })),
  }));

  app.post(
    "/admin/disputes/:id/decision",
    {
      preHandler: YONETICI,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["capturedKurus", "note"], properties: { capturedKurus: { type: "integer", minimum: 0, maximum: 100000000 }, note: metin(1000) } },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const not = gerekceAl(req.body.note, { en: 20, alan: "note" });
      ctx.odeme.uyusmazlikKarari(id, req.user.id, { capturedKurus: req.body.capturedKurus, note: not });
      await ctx.odeme.isleriCalistir();
      return kiralamaDis(id);
    },
  );

  /* =========================== Finans kayıtları (salt okunur, TEST) =========================== */
  app.get(
    "/admin/finance",
    {
      preHandler: YONETICI,
      schema: { querystring: { type: "object", properties: { page: sayfaSemasi, view: { type: "string", enum: ["payments", "refunds", "payouts"] }, status: metin(30, { pattern: "^[a-z_]*$" }) } } },
    },
    async (req) => {
      const sayfa = sayfaAl(req.query);
      const gorunum = req.query.view ?? "payments";
      const durum = req.query.status || null;
      const ofset = (sayfa - 1) * SAYFA;
      if (gorunum === "refunds") {
        return sayfali({ view: gorunum, isTest: true, rows: st.finansIadeler.all(durum, SAYFA, ofset).map((f) => ({
          id: f.id, rentalId: f.rental_id, amountKurus: f.amount_kurus, commissionReversalKurus: f.commission_reversal_kurus, reason: f.reason, status: f.status, attempts: f.attempts, completedAt: f.completed_at, createdAt: f.created_at,
        })) }, st.finansIadeSay.get(durum).n, sayfa);
      }
      if (gorunum === "payouts") {
        return sayfali({ view: gorunum, isTest: true, rows: st.finansHakEdis.all(durum, SAYFA, ofset).map((h) => ({
          id: h.id, rentalId: h.rental_id, owner: h.owner_name, status: h.status, statusLabel: HAKEDIS_ADLARI[h.status], rentShareKurus: h.rent_share_kurus,
          depositCaptureKurus: h.deposit_capture_kurus, amountKurus: h.amount_kurus, availableAt: h.available_at, releasedAt: h.released_at, paidAt: h.paid_at,
        })) }, st.finansHakEdisSay.get(durum).n, sayfa);
      }
      return sayfali({ view: "payments", isTest: true, rows: st.finansOdemeler.all(durum, SAYFA, ofset).map((p) => ({
        id: p.id, rentalId: p.rental_id, purpose: p.purpose, status: p.status, accepted: Boolean(p.accepted), isTest: Boolean(p.is_test),
        chargeKurus: p.charge_kurus, commissionKurus: p.commission_kurus, paidAt: p.paid_at, createdAt: p.created_at,
      })) }, st.finansOdemeSay.get(durum).n, sayfa);
    },
  );

  /* =========================== Kampanyalar (pazarlama) =========================== */
  // Hedef kitle yalnız SAYI olarak döner; kişi listesi pazarlamaya verilmez.
  function kitleSayilari(segment, kanal) {
    const bugun = bugunTR();
    const g90 = `${gunEkle(bugun, -90)}T00:00:00`;
    const g30 = `${gunEkle(bugun, -30)}T00:00:00`;
    const GECERLI = `r.status = 'completed' AND r.payment_waived = 0 AND r.payment_status IN ('paid', 'partially_refunded')`;
    const SEGMENT_SQL = {
      all: "1",
      active_renters: `EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = u.id AND ${GECERLI} AND r.return_actual_at >= :g90)`,
      new_renters: `(SELECT min(r.return_actual_at) FROM rentals r WHERE r.renter_id = u.id AND ${GECERLI}) >= :g30`,
      at_risk: `EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = u.id AND ${GECERLI})
                AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = u.id AND ${GECERLI} AND r.return_actual_at >= :g90)`,
      owners: "EXISTS (SELECT 1 FROM listings l WHERE l.owner_id = u.id AND l.status = 'published' AND l.deleted_at IS NULL)",
      never_rented: `NOT EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = u.id AND ${GECERLI})`,
    }[segment];
    const amac = KANAL_IZNI[kanal];
    const izin = amac === "none" ? "1" : `(SELECT c.granted FROM consents c WHERE c.user_id = u.id AND c.purpose = :amac ORDER BY c.id DESC LIMIT 1) = 1`;
    const taban = `FROM users u WHERE u.status = 'active' AND NOT EXISTS (SELECT 1 FROM user_roles ro WHERE ro.user_id = u.id) AND ${SEGMENT_SQL}`;
    const p = { g90, g30, amac };
    const kullan = (sql) => Object.fromEntries(Object.entries(p).filter(([k]) => sql.includes(`:${k}`)));
    const segSql = `SELECT count(*) AS n ${taban}`;
    const izSql = `SELECT count(*) AS n ${taban} AND ${izin}`;
    const kapali = ctx.temasKapali(); // çözülmemiş sorunu olan üye pazarlama kitlesine girmez
    const izinli = db.prepare(izSql.replace("count(*) AS n", "u.id")).all(kullan(izSql));
    const reachable = izinli.filter((x) => !kapali.has(x.id)).length;
    return { segmentSize: db.prepare(segSql).get(kullan(segSql)).n, reachable, suppressed: izinli.length - reachable };
  }

  // P16: RFM hedefi ya da sentetik kitle seçiliyse CRM katmanı sayar; web + temel segment P11'deki SQL ile kalır.
  const kitle = (segment, kanal, rfm = null, kaynakAdi = "web") => {
    if (kaynakAdi === "synthetic" && !ctx.crm.sentetikVar()) return null;
    return rfm || kaynakAdi !== "web" ? ctx.crmKitle({ source: kaynakAdi, segment, rfmSegment: rfm, channel: kanal }) : kitleSayilari(segment, kanal);
  };

  const kampanyaDis = (c, sayilar = true, kitleKaynagi = c.audience_source, yeni = ctx.kampanya?.yeniKayitHedefi(c.id) ?? null) => ({
    id: c.id, name: c.name, channel: c.channel, channelLabel: KANAL_ADLARI[c.channel], consentPurpose: c.consent_purpose,
    segment: c.segment, segmentLabel: SEGMENTLER[c.segment], start: c.start_date, end: c.end_date, budgetKurus: c.budget_kurus,
    status: c.status, statusLabel: KAMPANYA_DURUMLARI[c.status], note: c.note, createdBy: c.creator ?? null,
    archivedAt: c.archived_at, createdAt: c.created_at, updatedAt: c.updated_at,
    rfmSegment: c.rfm_segment, rfmSegmentLabel: RFM_SEGMENTLER.find((s) => s.code === c.rfm_segment)?.label ?? yeni?.label ?? null, audienceSource: c.audience_source,
    audience: sayilar && c.status !== "archived" ? yeni?.audience ?? kitle(c.segment, c.channel, c.rfm_segment, kitleKaynagi) : null,
    offer: ctx.kampanya?.teklifMi(c.id) ?? false, // kuponlu kampanya: durumunu onay akışı belirler
    sending: "none", // gönderim sağlayıcısı yok
  });

  const RFM_ALANI = { type: "string", enum: RFM_SEGMENTLER.map((s) => s.code) };
  const KAYNAK_ALANI = { type: "string", enum: ["web", "synthetic"] };

  app.get(
    "/admin/campaigns",
    { preHandler: KAMPANYA_OKU, schema: { querystring: { type: "object", properties: { status: { type: "string", enum: Object.keys(KAMPANYA_DURUMLARI) }, audienceSource: { type: "string", enum: ["all"] } } } } },
    async (req) => ({
      // audienceSource=all: CRM ekranı kitleyi bütün müşterilerden sayar (site + ders kayıtları)
      campaigns: st.kampanyalar.all(req.query.status ?? null).map((c) => kampanyaDis(c, true, req.query.audienceSource)),
      segments: Object.entries(SEGMENTLER).map(([code, label]) => ({ code, label })),
      canEdit: req.user.roles.includes("marketing"),
      sendingAvailable: false,
    }),
  );

  app.get(
    "/admin/campaigns/audience",
    {
      preHandler: KAMPANYA_OKU,
      schema: { querystring: { type: "object", required: ["segment", "channel"], properties: { segment: { type: "string", enum: Object.keys(SEGMENTLER) }, channel: { type: "string", enum: Object.keys(KANAL_IZNI) }, rfmSegment: RFM_ALANI, audienceSource: { type: "string", enum: [...KAYNAK_ALANI.enum, "all"] } } } },
    },
    async (req) => ({ audience: kitle(req.query.segment, req.query.channel, req.query.rfmSegment ?? null, req.query.audienceSource ?? "web") }),
  );

  const kampanyaAlanlari = {
    rfmSegment: { anyOf: [RFM_ALANI, { type: "null" }] }, audienceSource: KAYNAK_ALANI,
    name: metin(120), channel: { type: "string", enum: Object.keys(KANAL_IZNI) }, segment: { type: "string", enum: Object.keys(SEGMENTLER) },
    start: GUN, end: GUN, budgetKurus: { type: "integer", minimum: 0, maximum: 100000000 }, note: metin(500),
  };
  function kampanyaDogrula(b) {
    const sorun = {};
    const ad = metinTemizle(b.name ?? "").replace(/\s+/g, " ").trim();
    if (ad.length < 3) sorun.name = "En az 3 karakter.";
    if (!gecerliTarih(b.start)) sorun.start = "Geçerli bir tarih seç.";
    if (!gecerliTarih(b.end)) sorun.end = "Geçerli bir tarih seç.";
    if (!sorun.start && !sorun.end && b.end < b.start) sorun.end = "Bitiş başlangıçtan önce olamaz.";
    if (!sorun.start && !sorun.end && gunFarki(b.start, b.end) > 366) sorun.end = "Kampanya en çok bir yıl sürebilir.";
    if (Object.keys(sorun).length) throw new AppError(400, "VALIDATION", "Kampanya bilgilerini kontrol et.", sorun);
    return { ad, not: b.note ? metinTemizle(b.note).trim() || null : null };
  }

  app.post(
    "/admin/campaigns",
    { preHandler: KAMPANYA_YAZ, schema: { body: { type: "object", additionalProperties: false, required: ["name", "channel", "segment", "start", "end"], properties: kampanyaAlanlari } } },
    async (req, reply) => {
      const b = req.body;
      const { ad, not } = kampanyaDogrula(b);
      const simdi = nowIso();
      const id = Number(st.kampanyaEkle.run(ad, b.channel, KANAL_IZNI[b.channel], b.segment, b.start, b.end, b.budgetKurus ?? 0, not, req.user.id, req.user.id, simdi, simdi, b.rfmSegment ?? null, b.audienceSource ?? "web").lastInsertRowid);
      audit(db, { actorUserId: req.user.id, action: "campaign.created", targetType: "campaign", targetId: id, metadata: { channel: b.channel, segment: b.segment } });
      return reply.code(201).send({ campaign: kampanyaDis(st.kampanya.get(id)) });
    },
  );

  app.patch(
    "/admin/campaigns/:id",
    {
      preHandler: KAMPANYA_YAZ,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, minProperties: 1, properties: { ...kampanyaAlanlari, status: { type: "string", enum: ["draft", "active", "ended", "archived"] } } },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      transaction(db, () => {
        const c = st.kampanya.get(id);
        if (!c) throw notFound("Kampanya bulunamadı.");
        if (ctx.kampanya?.teklifMi(id)) throw new AppError(409, "OFFER_CAMPAIGN", "Kuponlu kampanya yalnız kampanya merkezinden, onay akışıyla değiştirilir.");
        if (c.status === "archived") throw new AppError(409, "CAMPAIGN_ARCHIVED", "Arşivlenen kampanya değiştirilemez.");
        const b = { name: c.name, channel: c.channel, segment: c.segment, start: c.start_date, end: c.end_date, budgetKurus: c.budget_kurus, note: c.note, status: c.status, rfmSegment: c.rfm_segment, audienceSource: c.audience_source, ...req.body };
        const { ad, not } = kampanyaDogrula(b);
        const GECIS = { draft: ["active", "archived"], active: ["ended", "archived"], ended: ["archived"] };
        if (b.status !== c.status && !GECIS[c.status].includes(b.status)) {
          throw new AppError(409, "INVALID_TRANSITION", `“${KAMPANYA_DURUMLARI[c.status]}” kampanya “${KAMPANYA_DURUMLARI[b.status]}” yapılamaz.`);
        }
        if (c.status !== "draft" && ["channel", "segment", "start", "rfmSegment", "audienceSource"].some((k) => k in req.body && req.body[k] !== { channel: c.channel, segment: c.segment, start: c.start_date, rfmSegment: c.rfm_segment, audienceSource: c.audience_source }[k])) {
          throw new AppError(409, "CAMPAIGN_LOCKED", "Etkin ya da biten kampanyanın kanalı, hedef kitlesi ve başlangıcı değiştirilemez.");
        }
        const simdi = nowIso();
        db.prepare(`UPDATE campaigns SET name = ?, channel = ?, consent_purpose = ?, segment = ?, start_date = ?, end_date = ?, budget_kurus = ?, note = ?,
                      status = ?, archived_at = ?, updated_by = ?, updated_at = ?, rfm_segment = ?, audience_source = ? WHERE id = ?`)
          .run(ad, b.channel, KANAL_IZNI[b.channel], b.segment, b.start, b.end, b.budgetKurus, not, b.status, b.status === "archived" ? simdi : null, req.user.id, simdi, b.rfmSegment, b.audienceSource, id);
        audit(db, { actorUserId: req.user.id, action: b.status === "archived" && c.status !== "archived" ? "campaign.archived" : "campaign.updated", targetType: "campaign", targetId: id,
          metadata: { from: c.status, to: b.status } });
      });
      return { campaign: kampanyaDis(st.kampanya.get(id)) };
    },
  );

  /* =========================== Analitik =========================== */
  const demoIzinli = config.nodeEnv !== "production";
  const demoDosyasi = path.join(path.dirname(config.databasePath), DEMO_DOSYA_ADI);
  let demoOnbellek = null;
  function demoVeri() {
    if (!demoIzinli) throw new AppError(404, "DEMO_DISABLED", "Sentetik analitik veri seti bu ortamda kapalı.");
    if (!demoOnbellek) {
      const ddb = demoAc(demoDosyasi);
      try {
        demoOnbellek = { olgular: demoOlgular(ddb), kalite: veriKalitesi(ddb) };
      } finally {
        ddb.close();
      }
    }
    return demoOnbellek;
  }
  function kaynak(q) {
    if (q.source === "demo") {
      return { veri: demoVeri().olgular, kapsam: { ...DEMO_KAPSAM }, varsayilan: { bas: "2026-10-01", bit: DEMO_KAPSAM.bit }, etiket: "demo" };
    }
    const bugun = bugunTR();
    const ilk = st.ilkGun.get().t;
    return { veri: gercekOlgular(db), kapsam: { bas: ilk ? trGun(ilk) : bugun, bit: bugun }, varsayilan: { bas: gunEkle(bugun, -29), bit: bugun }, etiket: "real" };
  }
  function donemAl(q, k) {
    const bas = q.start ?? k.varsayilan.bas;
    const bit = q.end ?? k.varsayilan.bit;
    const sorun = {};
    if (!gecerliTarih(bas)) sorun.start = "Geçerli bir tarih seç.";
    if (!gecerliTarih(bit)) sorun.end = "Geçerli bir tarih seç.";
    if (!Object.keys(sorun).length) {
      if (bit < bas) sorun.end = "Bitiş başlangıçtan önce olamaz.";
      else if (gunFarki(bas, bit) > 366) sorun.end = "Dönem en çok 367 gün olabilir.";
    }
    if (Object.keys(sorun).length) throw new AppError(400, "VALIDATION", "Dönemi kontrol et.", sorun);
    return { bas, bit, kanal: q.channel ?? "all" };
  }
  const analitikSorgu = {
    type: "object",
    properties: { source: { type: "string", enum: ["real", "demo"] }, start: GUN, end: GUN, channel: { type: "string", enum: ["all", "web", "app", "referral"] } },
  };

  app.get("/admin/analytics", { preHandler: ANALITIK, schema: { querystring: analitikSorgu } }, async (req) => {
    const k = kaynak(req.query);
    const d = donemAl(req.query, k);
    const sonuc = analitikHesapla(k.veri, d, k.kapsam);
    return {
      source: k.etiket,
      sourceLabel: k.etiket === "demo" ? `Sentetik demo veri seti (Ders 11 kuralları, seed 20261207, komisyon %${DEMO_KOMISYON_YUZDE})` : "Gerçek kayıtlar (yerel veri tabanı)",
      synthetic: k.etiket === "demo",
      scope: { start: k.kapsam.bas, end: k.kapsam.bit },
      channels: k.etiket === "demo" ? ["all", "web", "app", "referral"] : ["all", "web"],
      commissionNote: k.etiket === "demo" ? `Ders 11 kuralı: satır başına %${DEMO_KOMISYON_YUZDE}, kuruşa yuvarlanır.` : "BendeVar 2.0: kiralamadaki komisyon (her kiralamanın kendi oranıyla), başarılı iadelerdeki komisyon geri alımı düşülür.",
      ...sonuc,
      kpis: req.user.roles.includes("admin") ? sonuc.kpis : sonuc.kpis.filter((x) => !["netRevenue", "openTickets", "avgResolutionHours"].includes(x.code)), // komisyon geliri ve destek ölçüsü yalnız yöneticiye
    };
  });

  app.get(
    "/admin/analytics/rentals",
    {
      preHandler: ANALITIK,
      schema: { querystring: { ...analitikSorgu, properties: { ...analitikSorgu.properties, page: sayfaSemasi, month: { type: "string", pattern: "^\\d{4}-\\d{2}$" }, category: metin(60), listing: { type: "string", pattern: KIMLIK_DESENI } } } },
    },
    async (req) => {
      const k = kaynak(req.query);
      const d = donemAl(req.query, k);
      const sayfa = sayfaAl(req.query);
      const liste = ayrintiListesi(k.veri, { ...d, ay: req.query.month ?? null, kategori: req.query.category ?? null, ilan: req.query.listing ? Number(req.query.listing) : null });
      return sayfali({
        source: k.etiket,
        synthetic: k.etiket === "demo",
        rentals: liste.slice((sayfa - 1) * SAYFA, sayfa * SAYFA).map((x) => ({
          id: x.id, completedAt: x.completedAt, channel: x.channel, netKurus: x.netKurus, commissionKurus: x.commissionKurus,
          items: x.kalemler.map((i) => ({ listingId: i.listingId, title: i.listingTitle, category: i.category, netKurus: i.netKurus, commissionKurus: i.commissionKurus })),
          // Kişi kimliği dönmez (analitik görünüm kişisiz)
        })),
        totals: { count: liste.length, netKurus: liste.reduce((t, x) => t + x.netKurus, 0), commissionKurus: liste.reduce((t, x) => t + x.commissionKurus, 0) },
      }, liste.length, sayfa);
    },
  );

  app.get("/admin/analytics/quality", { preHandler: ANALITIK }, async () => {
    const { kalite } = demoVeri();
    return { synthetic: true, meta: { seed: kalite.meta.seed, scopeStart: kalite.meta.scope_start, scopeEnd: kalite.meta.scope_end, contentSha256: kalite.meta.content_sha256 }, tests: kalite.tests };
  });
}
