/* =====================================================================
   CRM 3.0 uçları (backend/routes/crm.js) · P16
   ---------------------------------------------------------------------
   Yetki her istekte SUNUCUDA denetlenir; arayüzün menü gizlemesi güvenlik değildir.
                                          admin   ops   marketing
     Genel bakış göstergeleri (toplu)       ✓      ✓       ✓
     Operasyon listeleri                    ✓      ✓       —
     Müşteriler, Customer 360, not          ✓      ✓       —
     Kiralama ve ilan listeleri             ✓      ✓       —
     Finans, komisyon, hak ediş, mutabakat  ✓      —       —     (alan süzgeci: lib/crm-yetki.js › alanSuz)
     Bekleyen/onaylı kiralamayı iptal       ✓      ✓       —
     Ödemesi alınmış kiralamayı iptal       ✓      —       —     (iade, var olan ödeme akışından)
     Analitik, RFM, kohort (toplu)          ✓      —       ✓
     Kampanya performansı                   ✓      —       ✓
     Simülasyon çalıştırma                  —      —       ✓
     Veri kalitesi ve sistem                ✓      —       —
   Var olan /api/admin/* uçları (ilan kararı, uyuşmazlık, destek, iletişim, kampanya, denetim) aynen kullanılır.
   Müşterinin parolası, giriş e-postası ve doğrulama durumu buradan DEĞİŞTİRİLEMEZ.
   ===================================================================== */

import { ESYA_DURUM, esyalar, grup, kategoriUyar, kiradakiIlanlar } from "../lib/crm-esya.js";
import { transaction, isConstraintError } from "../../database/database.js";
import {
  ATIF_GUN, RFM_DONEM_GUN, RFM_ESIK, RFM_SEGMENTLER, donemOlculeri, kampanyaPerformansi, kampanyaSimulasyonu, kirilim, kohortHesapla, oncekiDonem, rfmHesapla, rfmOzeti, zamanSerisi,
  talepDurumDagilimi, tutarDagilimi, RFM_PENCERELER, DONUS_GUN, PASIF_KURAL, TAMAMLAYICI, gelistirmeOlculeri, pasiflesmeSinyali, segmentKarsilastirmasi,
} from "../lib/crm-metrik.js";
import { DEPOZITO_ADLARI, HATA_ADLARI } from "../lib/odeme.js";
import { crmKalite, sentetikDenetim, veriProfili } from "../lib/crm-kalite.js";
import { veriSetleri } from "../../database/crm-sentetik.js";
import { AKTIF_GUN, DERS_NO, YONTEM_ADLARI, hesapDurumu, dersBasligi, dersMi, kiraAsamasi, trGunu } from "../lib/crm-veri.js";
import { gorselSrc, yolAnahtari } from "../lib/gorsel.js";
import { fotografGonder } from "./iletisim.js";
import { slaOzeti } from "../lib/crm-sla.js";
import { metinTemizle } from "../lib/iletisim.js";
import { ASAMA_ADLARI, DURUM_ADLARI, ODEME_ADLARI, asama, bildir, durumKaydet, ekipGecisleri, takipVar } from "../lib/kiralama-akis.js";
import { konuAdi, konuUyar } from "../lib/basvuru.js";
import { TALEP_ASAMALARI, asamaDis, mesajAsamasi, talepAsamasi } from "../lib/destek-durum.js";
import { DUZELTME_ADI, DUZELTME_KODU, duzeltmeSql } from "../lib/moderasyon.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../lib/tarih.js";
import { AppError, audit, emailProblem, normalizeEmail, notFound, nowIso, throwIfProblems } from "../lib/util.js";
import { requireRoles } from "../security.js";
import { YETENEK_ROLLERI, calismaAlanlari, moduller, paneller, rolVar, yetenekler } from "../lib/crm-yetki.js";

const SAYFA = 20;
const EKIP = requireRoles("admin", "ops", "marketing");
const PERSONEL = requireRoles("admin", "ops");
const ANALITIK = requireRoles("admin", "marketing");
const PAZARLAMA = requireRoles("marketing");
const YONETICI = requireRoles("admin");

const metin = (en, ek = {}) => ({ type: "string", maxLength: en, ...ek });
const secim = (...d) => ({ type: "string", enum: d });
const GUN = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const sayfaSemasi = { type: "string", pattern: "^[1-9][0-9]{0,5}$" };
const KIMLIK = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } } };
// "12": müşteri no · "u12": web kullanıcı no (kiralama ve destek ekranlarından bağlantı)
const MUSTERI = { type: "object", required: ["id"], properties: { id: { type: "string", pattern: "^u?[1-9][0-9]{0,15}$" } } };
const KAYNAK = secim("web", "synthetic", "all");
const KANALLAR = secim("all", "web", "app", "referral");
const sorgu = (properties) => ({ querystring: { type: "object", additionalProperties: false, properties } });
/** Destek kartlarının topladığı aşamalar (crm-gosterge.js › support). */
const ASAMA_KUMESI = { waiting: ["new", "awaiting_reply"], processing: ["reviewing", "waiting_user"] };
const DONEM = { source: KAYNAK, start: GUN, end: GUN, channel: KANALLAR };

const sade = (v) => String(v ?? "").toLocaleLowerCase("tr").trim();
const sayfala = (ad, liste, sayfaMetni, cevir = (x) => x) => {
  const sayfa = Number(sayfaMetni ?? 1);
  return { [ad]: liste.slice((sayfa - 1) * SAYFA, sayfa * SAYFA).map(cevir), page: sayfa, pageSize: SAYFA, total: liste.length, pageCount: Math.max(1, Math.ceil(liste.length / SAYFA)) };
};
/** Boş değerler sıralama yönünden bağımsız olarak sonda kalır. */
const sirala = (liste, al, yon) => {
  const c = yon === "asc" ? 1 : -1;
  return [...liste].sort((a, b) => {
    const x = al(a);
    const y = al(b);
    if (x === null || x === undefined) return y === null || y === undefined ? a.id - b.id : 1;
    if (y === null || y === undefined) return -1;
    return (typeof x === "string" ? x.localeCompare(y, "tr") : x - y) * c || b.id - a.id;
  });
};

export async function crmRoutes(app, { ctx }) {
  const { db, config, crm } = ctx;

  const st = {
    kisi: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    musteri: db.prepare("SELECT * FROM crm_customers WHERE id = ?"),
    hesapAcilis: db.prepare("SELECT created_at FROM users WHERE id = ?"),
    musteriEkle: db.prepare(`INSERT INTO crm_customers (source, display_name, email, city, district, customer_kind, created_by, created_at, updated_at) VALUES ('crm', ?, ?, ?, ?, ?, ?, ?, ?)`),
    musteriYaz: db.prepare(`UPDATE crm_customers SET display_name = ?, email = ?, city = ?, district = ?, customer_kind = ?, status = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?`),
    turYaz: db.prepare("UPDATE crm_customers SET customer_kind = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?"),
    profilYaz: db.prepare("UPDATE profiles SET display_name = ?, city = ?, district = ?, updated_at = ? WHERE user_id = ?"),
    epostaHesap: db.prepare("SELECT k.id FROM users u JOIN crm_customers k ON k.user_id = u.id WHERE u.email = ?"),
    epostaCrm: db.prepare("SELECT id FROM crm_customers WHERE email = ?"),
    crmNotlar: db.prepare("SELECT n.id, n.body, n.created_at, p.display_name AS author FROM crm_customer_notes n LEFT JOIN profiles p ON p.user_id = n.author_id WHERE n.customer_id = ?"),
    webNotlar: db.prepare("SELECT n.id, n.body, n.created_at, p.display_name AS author FROM staff_notes n LEFT JOIN profiles p ON p.user_id = n.author_id WHERE n.target_type = 'user' AND n.target_id = ?"),
    crmNotEkle: db.prepare("INSERT INTO crm_customer_notes (customer_id, author_id, body, created_at) VALUES (?, ?, ?, ?)"),
    arsivEkle: db.prepare("INSERT INTO crm_customer_archive_events (customer_id, action, reason, actor_user_id, created_at) VALUES (?, ?, ?, ?, ?)"),
    arsivGecmisi: db.prepare(`SELECT e.action, e.reason, e.created_at, p.display_name AS actor FROM crm_customer_archive_events e
                               LEFT JOIN profiles p ON p.user_id = e.actor_user_id WHERE e.customer_id = ? ORDER BY e.id DESC`),
    webNotEkle: db.prepare("INSERT INTO staff_notes (target_type, target_id, author_id, body, created_at) VALUES ('user', ?, ?, ?, ?)"),
    webIzinler: db.prepare(`SELECT c.purpose, c.granted, c.source, c.created_at FROM consents c WHERE c.user_id = ? ORDER BY c.id`),
    synIzinler: db.prepare("SELECT id, customer_id, channel, granted, created_at FROM crm_syn_consents WHERE customer_id = ? ORDER BY created_at, id"),
    webIlanlar: db.prepare(`SELECT l.id, coalesce(l.title, 'Başlıksız taslak') AS title, l.status, ${duzeltmeSql("l")} AS duzeltme, l.daily_price_kurus, l.created_at, coalesce(pc.name, c.name) AS category, l.owner_id, l.brand, l.model, l.title IS NULL AS basliksiz
                              FROM listings l LEFT JOIN categories c ON c.id = l.category_id LEFT JOIN categories pc ON pc.id = c.parent_id WHERE l.deleted_at IS NULL ORDER BY l.id DESC`),
    synIlanlar: db.prepare("SELECT * FROM crm_syn_listings WHERE dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1) ORDER BY id"),
    iletisim: db.prepare("SELECT * FROM contact_messages WHERE email = ? ORDER BY id DESC"),
    ilanOlaylari: db.prepare(`SELECT e.listing_id, e.to_status, e.created_at, l.title FROM listing_status_events e JOIN listings l ON l.id = e.listing_id WHERE l.owner_id = ? AND l.deleted_at IS NULL`),
    kiraOlaylari: db.prepare(`SELECT e.rental_id, e.to_status, e.created_at, r.renter_id, l.title FROM rental_status_events e JOIN rentals r ON r.id = e.rental_id JOIN listings l ON l.id = r.listing_id
                               WHERE e.axis = 'rental' AND (r.renter_id = ?1 OR r.owner_id = ?1)`),
    moderasyon: db.prepare("SELECT action, created_at FROM user_moderation_events WHERE user_id = ?"),
    synEtkilesim: db.prepare("SELECT * FROM crm_syn_interactions WHERE customer_id = ?"),
    synKampanyaOlay: db.prepare(`SELECT e.*, c.name FROM crm_syn_campaign_events e JOIN crm_syn_campaigns c ON c.id = e.campaign_id WHERE e.customer_id = ? ORDER BY e.occurred_at DESC, e.id DESC`),
    synKampanyalar: db.prepare("SELECT * FROM crm_syn_campaigns WHERE dataset_id = ? ORDER BY start_date"),
    synOlaylar: db.prepare("SELECT e.* FROM crm_syn_campaign_events e JOIN crm_syn_campaigns c ON c.id = e.campaign_id WHERE c.dataset_id = ? ORDER BY e.id"),
    synTumIzinler: db.prepare("SELECT id, customer_id, channel, granted, created_at FROM crm_syn_consents WHERE dataset_id = ?"),
    webSonIzin: db.prepare("SELECT c.granted FROM consents c WHERE c.user_id = ? AND c.purpose = ? ORDER BY c.id DESC LIMIT 1"),
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    // Kiralama ayrıntısı: ödeme, depozito, para iadesi ve iptal anı kendi tablolarından okunur
    odemeler: db.prepare("SELECT purpose, provider, status, accepted, is_test, failure_code, paid_at FROM payments WHERE rental_id = ? ORDER BY id DESC"),
    kiraDepozito: db.prepare("SELECT status, amount_kurus, captured_kurus FROM deposits WHERE rental_id = ?"),
    iadeler: db.prepare("SELECT f.amount_kurus, f.status, f.completed_at FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ? ORDER BY f.id"),
    kapanis: db.prepare("SELECT actor_kind, created_at FROM rental_status_events WHERE rental_id = ? AND axis = 'rental' AND to_status IN ('cancelled', 'rejected', 'expired') ORDER BY id DESC LIMIT 1"),
    // Sitedeki kiralamanın kişi, görsel ve tutar bilgisi: hesaplarla ve ilanla canlı bağlıdır
    siteKirasi: db.prepare(`SELECT r.id, r.days, r.total_kurus, r.deposit_kurus, r.status_reason, r.updated_at, ${takipVar(db) ? "coalesce(r.renter_full_name, pr.display_name)" : "pr.display_name"} AS renter_name, ur.email AS renter_email,
             po.display_name AS owner_name, uo.email AS owner_email,
             (SELECT i.path FROM listing_images i WHERE i.listing_id = r.listing_id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS image
        FROM rentals r JOIN users ur ON ur.id = r.renter_id JOIN users uo ON uo.id = r.owner_id
        LEFT JOIN profiles pr ON pr.user_id = r.renter_id LEFT JOIN profiles po ON po.user_id = r.owner_id`),
    incele: takipVar(db) && db.prepare("UPDATE rentals SET review_started_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'"),
    iadeBekle: takipVar(db) && db.prepare("UPDATE rentals SET return_requested_at = ?, updated_at = ? WHERE id = ? AND status = 'in_progress'"),
    iptal: db.prepare("UPDATE rentals SET status = 'cancelled', cancelled_by = 'system', status_reason = ?, updated_at = ? WHERE id = ? AND status = ?"),
    planli: db.prepare("SELECT id, pickup_planned_at, return_planned_at, late_flagged_at, hold_expires_at, response_due_at FROM rentals"),
    doluluk: db.prepare(`SELECT 'rental' AS kind, status, start_date, end_date FROM rentals WHERE listing_id = ?1 AND status IN ('pending', 'approved', 'confirmed', 'in_progress') AND end_date >= ?2
                         UNION ALL SELECT 'block', reason, start_date, end_date FROM availability_blocks WHERE listing_id = ?1 AND end_date >= ?2 ORDER BY start_date`),
    bugunKapali: db.prepare("SELECT listing_id, reason FROM availability_blocks WHERE start_date <= ?1 AND end_date > ?1"),
    doluSimdi: db.prepare(`SELECT listing_id FROM rentals WHERE status = 'in_progress' OR (status = 'confirmed' AND start_date <= ?1 AND end_date > ?1) -- geciken eşya da kiradadır
                           UNION SELECT listing_id FROM availability_blocks WHERE start_date <= ?1 AND end_date > ?1`),
    gecmis: db.prepare("SELECT from_status, to_status, note, is_backfill, created_at FROM service_status_events WHERE (?1 IS NOT NULL AND ticket_id = ?1) OR (?2 IS NOT NULL AND contact_id = ?2) ORDER BY id"),
    iletisimOzet: db.prepare(`SELECT count(*) AS total, sum(status = 'new') AS yeni, sum(status = 'in_progress') AS incelenen, sum(status = 'resolved') AS cozulen, sum(read_at IS NULL) AS okunmamis,
                                     avg(CASE WHEN resolved_at IS NOT NULL THEN (julianday(resolved_at) - julianday(created_at)) * 24 END) AS cozum_saat FROM contact_messages`),
    bekleyenMesaj: db.prepare("SELECT id, reference_code, name, topic, status, read_at, is_synthetic, created_at FROM contact_messages WHERE status <> 'resolved' ORDER BY created_at LIMIT 5"),
    bekleyenMesajSay: db.prepare("SELECT count(*) AS n FROM contact_messages WHERE status <> 'resolved'"),
    sikayetSay: db.prepare("SELECT (SELECT count(*) FROM reports WHERE status IN ('open','reviewing')) + (SELECT count(*) FROM listing_reports WHERE status IN ('open','reviewing')) AS n"),
    ilanBekleyen: db.prepare("SELECT count(*) AS n FROM listings WHERE status = 'pending_review' AND deleted_at IS NULL"),
    depozito: db.prepare(`SELECT status, count(*) AS n, sum(amount_kurus) AS tutar, sum(captured_kurus) AS kesilen FROM deposits GROUP BY status ORDER BY status`),
    hakEdis: db.prepare(`SELECT status, count(*) AS n, sum(amount_kurus) AS tutar, sum(deposit_capture_kurus) AS depozitodan FROM payouts GROUP BY status ORDER BY status`),
    // Örnek üyelerin ödeme sistemi dışında yüklenmiş geçmişi: ödeme kaydı hiç yoktur, defterle karşılaştırılamaz
    odemesizOrnek: db.prepare(`SELECT r.id FROM rentals r JOIN listings l ON l.id = r.listing_id AND l.is_demo = 1 JOIN users a ON a.id = r.renter_id AND a.is_demo = 1 JOIN users b ON b.id = r.owner_id AND b.is_demo = 1
       WHERE NOT EXISTS (SELECT 1 FROM payments p WHERE p.rental_id = r.id)`),
    defter: db.prepare("SELECT rental_id, kind, sum(amount_kurus) AS t FROM ledger_entries GROUP BY rental_id, kind"),
    kampanya: db.prepare("SELECT * FROM campaigns WHERE id = ?"),
    simEkle: db.prepare("INSERT INTO crm_campaign_simulations (campaign_id, dataset_id, result_json, created_by, created_at) VALUES (?, ?, ?, ?, ?)"),
    simler: db.prepare("SELECT s.id, s.result_json, s.created_at, p.display_name AS author FROM crm_campaign_simulations s LEFT JOIN profiles p ON p.user_id = s.created_by WHERE s.campaign_id = ? ORDER BY s.id DESC LIMIT 5"),
    ekip: db.prepare(`SELECT u.id, p.display_name AS name, u.status, u.last_login_at, (SELECT group_concat(role) FROM (SELECT role FROM user_roles r WHERE r.user_id = u.id ORDER BY role)) AS roles
                        FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id) AND u.status <> 'deleted' ORDER BY u.id`),
  };

  /* =========================== Ortak =========================== */

  function donemAl(q, k) {
    const bit = q.end ?? k.kapsam.bit;
    const bas = q.start ?? [gunEkle(bit, -89), k.kapsam.bas].sort().at(-1);
    const sorun = {};
    if (!gecerliTarih(bas)) sorun.start = "Geçerli bir tarih seç.";
    if (!gecerliTarih(bit)) sorun.end = "Geçerli bir tarih seç.";
    if (!Object.keys(sorun).length) {
      if (bit < bas) sorun.end = "Bitiş başlangıçtan önce olamaz.";
      else if (gunFarki(bas, bit) > 730) sorun.end = "Dönem en çok iki yıl olabilir.";
    }
    if (Object.keys(sorun).length) throw new AppError(400, "VALIDATION", "Dönemi kontrol et.", sorun);
    return { bas, bit, kanal: q.channel ?? "all" };
  }
  const kapsamDis = (k) => ({
    source: k.ad, scope: { start: k.kapsam.bas, end: k.kapsam.bit },
    dataset: k.dataset ? { code: k.dataset.code, label: k.dataset.label, seed: k.dataset.seed, contentSha256: k.dataset.content_sha256, loadedAt: k.dataset.loaded_at, live: config.syntheticLive } : null,
  });
  const olcuDis = (ad, simdi, once) => {
    const v = simdi[ad];
    const p = once ? once[ad] : null;
    return { value: v, previous: p, changePct: v !== null && p ? Math.round(((v - p) / Math.abs(p)) * 1000) / 10 : null };
  };
  const olculer = (k, d, adlar) => {
    const simdi = donemOlculeri(k.veri, d);
    const o = oncekiDonem(d, k.kapsam);
    const once = o ? donemOlculeri(k.veri, { ...o, kanal: d.kanal }) : null;
    return { period: { start: d.bas, end: d.bit, channel: d.kanal }, previousPeriod: o ? { start: o.bas, end: o.bit } : null, metrics: Object.fromEntries(adlar.map((a) => [a, olcuDis(a, simdi, once)])) };
  };
  const adHaritasi = () => new Map(crm.musteriler().map((m) => [m.id, m]));
  const kisiDis = (m) => (m ? { id: m.id, name: m.name } : null);

  app.get("/crm/session", { preHandler: EKIP }, async (req) => {
    const r = req.user.roles;
    const syn = crm.sentetikVar();
    return {
      user: { id: req.user.id, name: st.kisi.get(req.user.id)?.display_name ?? "Ekip üyesi", roles: r },
      // P18-F2: modül ve işlem kuralları tek kaynaktan (lib/crm-yetki.js); rol ve erişim matrisi de oradan okur
      modules: moduller(r),
      can: yetenekler(r),
      workspaces: calismaAlanlari(r),
      panels: paneller(r),
      sources: { web: kapsamDis(crm.kaynakAl("web")), synthetic: syn ? kapsamDis(crm.kaynakAl("synthetic")) : null, all: kapsamDis(crm.kaynakAl("all")) },
      segments: [...RFM_SEGMENTLER.map((s) => ({ code: s.code, label: s.label })), { code: "none", label: "Hiç kiralamadı" }],
    };
  });

  // Değişiklik damgası ve canlı akış: routes/crm-canli.js

  /* =========================== Genel bakış =========================== */

  app.get("/crm/dashboard", { preHandler: EKIP, schema: sorgu(DONEM) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const d = donemAl(req.query, k);
    return {
      ...kapsamDis(k),
      // Yönetici paneli (P18-B): 10 gösterge, hepsi aynı dönem ve kanal süzgeciyle; önceki eş uzunluktaki dönemle karşılaştırılır
      ...olculer(k, d, ["netVolumeKurus", "commissionKurus", "validRentals", "activeRenters", "newRenters", "activeOwners", "avgRentalKurus", "repeatRate", "openTickets", "avgResolutionHours"]),
      series: zamanSerisi(k.veri, d),
      distributions: { rentalAmount: tutarDagilimi(k.veri, d), ticketStatus: talepDurumDagilimi(k.veri, d) },
    };
  });

  // Şu anki iş listeleri, seçili kaynaktan. Kaynaklar karışmaz; sentetikte mesaj, ilan incelemesi, şikâyet ve uyuşmazlık yoktur (null).
  app.get("/crm/operations", { preHandler: PERSONEL, schema: sorgu({ source: KAYNAK }) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const syn = k.ad === "synthetic";
    const hepsi = k.ad === "all";
    const ad = adHaritasi();
    const bugun = bugunTR();
    const hafta = gunEkle(bugun, 7);
    const plan = new Map(st.planli.all().map((p) => [p.id, p]));
    const dis = (r) => ({
      id: r.id, reference: r.reference, title: r.title, renter: kisiDis(ad.get(r.renterId)), owner: kisiDis(ad.get(r.ownerId)), status: r.status, statusLabel: DURUM_ADLARI[r.status],
      start: r.start, end: r.end, createdAt: r.createdAt, pickupPlannedAt: plan.get(r.id)?.pickup_planned_at ?? null, returnPlannedAt: plan.get(r.id)?.return_planned_at ?? null,
    });
    const R = k.veri.rentals;
    const liste = (f, s) => {
      const l = R.filter(f).sort(s);
      return { total: l.length, rows: l.slice(0, 5).map(dis) };
    };
    const acik = k.veri.tickets.filter((t) => !["resolved", "closed"].includes(t.status));
    const onem = { urgent: 0, high: 1, normal: 2, low: 3 };
    const simdi = nowIso();
    const m = crm.musteriler().filter((x) => hepsi || (x.source === "synthetic") === syn);
    const hareket = [
      ...m.map((x) => ({ at: x.createdAt, kind: "customer", id: x.id, text: `${x.name} ${x.source === "crm" ? "CRM'e eklendi" : "hesap açtı"}` })),
      ...(syn || hepsi ? R.filter((r) => syn || r.source === "synthetic").flatMap((r) => [{ at: r.createdAt, t: "yeni talep" }, ...(r.completedAt ? [{ at: r.completedAt, t: DURUM_ADLARI.completed }] : [])].map((e) => ({ at: e.at, kind: "rental", id: r.id, text: `${r.title}: ${e.t}` }))) : []),
      ...(syn ? []
        : db.prepare(`SELECT e.rental_id, e.to_status, e.created_at, l.title FROM rental_status_events e JOIN rentals r ON r.id = e.rental_id JOIN listings l ON l.id = r.listing_id
                      WHERE e.axis = 'rental' ORDER BY e.id DESC LIMIT 12`).all().map((e) => ({ at: e.created_at, kind: "rental", id: e.rental_id, text: `${e.title}: ${DURUM_ADLARI[e.to_status]}` }))),
    ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 8);
    return {
      source: k.ad,
      today: bugun,
      requests: { today: R.filter((r) => trGunu(r.createdAt) === bugun).length, week: R.filter((r) => trGunu(r.createdAt) > gunEkle(bugun, -7)).length, waiting: R.filter((r) => r.status === "pending").length },
      pickups: liste((r) => r.status === "confirmed" && r.start >= bugun && r.start <= hafta, (a, b) => a.start.localeCompare(b.start)),
      returns: liste((r) => r.status === "in_progress" && r.end >= bugun && r.end <= hafta, (a, b) => a.end.localeCompare(b.end)),
      overdue: liste((r) => r.status === "in_progress" && r.end < bugun, (a, b) => a.end.localeCompare(b.end)),
      // P18-D4: bugünün teslim ve iadeleri; açık uyuşmazlık yalnız web kiralamasında vardır (sentetikte null, uydurulmaz)
      todayPickups: liste((r) => r.status === "confirmed" && r.start === bugun, (a, b) => (plan.get(a.id)?.pickup_planned_at ?? "~").localeCompare(plan.get(b.id)?.pickup_planned_at ?? "~")),
      todayReturns: liste((r) => r.status === "in_progress" && r.end === bugun, (a, b) => (plan.get(a.id)?.return_planned_at ?? "~").localeCompare(plan.get(b.id)?.return_planned_at ?? "~")),
      disputes: syn ? null : liste((r) => r.dispute === "open", (a, b) => a.createdAt.localeCompare(b.createdAt)),
      contact: syn ? null : { total: st.bekleyenMesajSay.get().n, rows: st.bekleyenMesaj.all().map((x) => ({ id: x.id, reference: x.reference_code, name: x.name, topic: x.topic, status: x.status, unread: !x.read_at, testRecord: x.is_synthetic === 1, createdAt: x.created_at })) },
      tickets: {
        total: acik.length,
        rows: acik.sort((a, b) => onem[a.priority] - onem[b.priority] || a.createdAt.localeCompare(b.createdAt)).slice(0, 5)
          .map((t) => ({ id: t.id, subject: t.subject, priority: t.priority, status: t.status, createdAt: t.createdAt, sla: slaDurumu(t, simdi) })),
      },
      queues: syn ? null : { listingsPendingReview: st.ilanBekleyen.get().n, reports: st.sikayetSay.get().n, disputes: R.filter((r) => r.dispute === "open").length },
      activity: hareket,
    };
  });

  /* =========================== Müşteriler =========================== */

  /** Üyenin sitedeki profil fotoğrafı (aynı profiles.avatar_path); yoksa null ve arayüz baş harfleri gösterir. */
  const avatarAdresi = (m) => { const a = yolAnahtari(m.avatarPath); return a ? `/api/crm/customers/${m.id}/avatar?v=${a.slice(0, 8)}` : null; };
  ctx.crmAvatar = avatarAdresi;
  const musteriDis = (m) => ({
    id: m.id, code: m.code, name: m.name, avatar: avatarAdresi(m), source: m.source, hasAccount: m.userId !== null, testRecord: m.testRecord, kind: m.kind, status: m.status, city: m.city, district: m.district,
    createdAt: m.createdAt, rentals: m.validRentals, netSpendKurus: m.netSpendKurus, ownerEarningKurus: m.ownerEarningKurus, lastRentalDay: m.lastRentalDay, listingCount: m.listingCount, segment: m.segment,
    firstRentalDay: m.firstRentalDay, rentalIntervalDays: m.rentalIntervalDays,
    // P18-C: yaşam durumu ve roller (RFM'den ayrı), arşiv (hesap durumundan ayrı)
    lifecycle: m.lifecycle, activeRenter: m.activeRenter, activeOwner: m.activeOwner, isNew: m.isNew, rentedOut: m.validRentedOut, lastOwnerDay: m.lastOwnerDay,
    archived: m.archived, archivedAt: m.archivedAt,
    // Site hesabı: kalıcı bağ crm_customers.user_id. Site telefon istemez ve saklamaz (KVKK metni § 2), bu yüzden alan boştur.
    userId: m.userId, email: m.email, phone: null, signupMethod: m.signupMethod, signupLabel: YONTEM_ADLARI[m.signupMethod] ?? null, ...hesapDurumu(m),
    rentalTotal: m.rentalTotal, lastActivityAt: m.lastActivityAt,
    activity: { rented: m.rentedCount, rentedOut: m.rentedOutCount, listings: m.listingCount, tickets: m.ticketCount, total: m.rentedCount + m.rentedOutCount + m.listingCount + m.ticketCount },
  });
  const SIRALAMA = { name: (m) => m.name, created: (m) => m.createdAt, spend: (m) => m.netSpendKurus, rentals: (m) => m.validRentals, last: (m) => m.lastRentalDay, activity: (m) => m.lastActivityAt, earning: (m) => m.ownerEarningKurus };
  /** Göremediği tutara göre sıralatmak da tutarı ele verir. */
  const siralamaDenetle = (req) => {
    if (["spend", "earning", "net", "commission"].includes(req.query.sort) && !rolVar(req.user.roles, YETENEK_ROLLERI.finance.roles)) throw new AppError(403, "FORBIDDEN", "Gelir ve harcamaya göre sıralama yalnız yöneticiye açık.");
  };
  const YASAM = ["active", "new", "passive", "not_completed", "no_activity"];
  const MUSTERI_SUZGEC = {
    q: metin(100), source: secim("web", "crm", "synthetic"), scope: secim("live"), status: secim("active", "suspended", "inactive"), kind: secim("renter", "owner", "both", "unknown"),
    lifecycle: secim(...YASAM), activity: secim("renter", "owner"), archived: secim("only", "all"), account: secim("active", "passive"), signup: secim("google", "email"), hasAccount: secim("yes", "no"),
    createdFrom: GUN, createdTo: GUN, r: { type: "string", pattern: "^[1-5]$" }, f: { type: "string", pattern: "^[1-5]$" }, sort: secim(...Object.keys(SIRALAMA)), dir: secim("asc", "desc"),
  };
  const SEGMENT_KODLARI = secim(...RFM_SEGMENTLER.map((s) => s.code), "none");

  app.get(
    "/crm/customers",
    {
      preHandler: PERSONEL,
      schema: sorgu({ page: sayfaSemasi, segment: SEGMENT_KODLARI, ...MUSTERI_SUZGEC }),
    },
    async (req) => {
      siralamaDenetle(req);
      const { liste, yon } = musteriSuz(req.query);
      return { ...sayfala("customers", liste, req.query.page, musteriDis), archivedHidden: req.query.archived ? 0 : yon.gizli };
    },
  );

  /** Liste ve CSV aynı süzgeci kullanır. Arşivdekiler varsayılan olarak gizlidir (archived=only|all ile görünür). */
  function musteriSuz(q) {
    const ara = sade(q.q);
    let gizli = 0;
    const liste = crm.musteriler().filter((m) => {
      const uyar = (!q.source || m.source === q.source) && (!q.scope || m.source !== "synthetic") && (!q.status || m.status === q.status) && (!q.kind || m.kind === q.kind) && (!q.segment || m.segment === q.segment)
        && (!q.lifecycle || m.lifecycle === q.lifecycle) && (!q.activity || (q.activity === "renter" ? m.activeRenter : m.activeOwner))
        && (!q.account || hesapDurumu(m).accountState === q.account) && (!q.signup || m.signupMethod === q.signup) && (!q.hasAccount || (m.userId !== null) === (q.hasAccount === "yes"))
        && (!q.createdFrom || trGunu(m.createdAt) >= q.createdFrom) && (!q.createdTo || trGunu(m.createdAt) <= q.createdTo)
        && (!q.r || m.rfm?.r === Number(q.r)) && (!q.f || m.rfm?.f === Number(q.f))
        && (!ara || [m.name, m.email, m.code, m.externalRef, m.district].some((x) => x && sade(x).includes(ara)));
      if (!uyar) return false;
      if (q.archived === "only") return m.archived;
      if (q.archived === "all") return true;
      if (m.archived) gizli += 1;
      return !m.archived;
    });
    const sira = q.dir ?? (q.sort === "name" ? "asc" : "desc");
    return { liste: sirala(liste, SIRALAMA[q.sort ?? "created"], sira), yon: { gizli } };
  }

  /* CSV: yalnız yönetici ve operasyon. E-posta sütunu yalnız yöneticiye (toplu kişisel veri en az yetkiyle).
     Süzgeç ve sıralama listeyle aynı; sayfalama yok. Hücre başındaki = + - @ işaretleri etkisizleştirilir (formül enjeksiyonu). */
  const YASAM_AD = { active: "Aktif", new: "Yeni müşteri", passive: "Pasif müşteri", not_completed: "İşlemi tamamlanmadı", no_activity: "Hiç işlem yok" };
  const TUR_AD = { renter: "Kiracı", owner: "Eşya sahibi", both: "Kiracı ve eşya sahibi", unknown: "Rolü belli değil" };
  const KAYIT_AD = { active: "Etkin", suspended: "Askıda", inactive: "Kapalı" };
  const csvHucre = (v) => {
    let x = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(x)) x = "'" + x;
    return /[";\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const kurusTl = (k) => (k / 100).toFixed(2).replace(".", ",");
  app.get("/crm/customers/export.csv", { preHandler: PERSONEL, schema: sorgu({ segment: SEGMENT_KODLARI, ...MUSTERI_SUZGEC }) }, async (req, reply) => {
    const yonetici = rolVar(req.user.roles, YETENEK_ROLLERI.exportEmails.roles);
    const finans = rolVar(req.user.roles, YETENEK_ROLLERI.finance.roles);
    siralamaDenetle(req);
    const { liste } = musteriSuz(req.query);
    const segAd = new Map([...RFM_SEGMENTLER.map((x) => [x.code, x.label]), ["none", "Hiç kiralamadı"]]);
    const kolon = [
      ["Kod", (m) => m.code], ["Ad", (m) => m.name], ...(yonetici ? [["E-posta", (m) => m.email]] : []), ["Kayıt yeri", (m) => ({ web: "Web", crm: "CRM", synthetic: "Sentetik" })[m.source]],
      ["Rol", (m) => TUR_AD[m.kind]], ["Yaşam durumu", (m) => YASAM_AD[m.lifecycle]], ["Aktif kiracı", (m) => (m.activeRenter ? "Evet" : "Hayır")], ["Aktif eşya sahibi", (m) => (m.activeOwner ? "Evet" : "Hayır")],
      ["Hesap/kayıt durumu", (m) => KAYIT_AD[m.status] ?? m.status], ["Arşivde", (m) => (m.archived ? "Evet" : "Hayır")], ["RFM segmenti", (m) => segAd.get(m.segment)],
      ["Geçerli kiralama (kiracı)", (m) => m.validRentals], ...(finans ? [["Net harcama (TL)", (m) => kurusTl(m.netSpendKurus)]] : []), ["İlk kiralama", (m) => m.firstRentalDay], ["Son kiralama", (m) => m.lastRentalDay], ["Ortalama kiralama aralığı (gün)", (m) => (m.rentalIntervalDays === null ? "" : String(m.rentalIntervalDays).replace(".", ","))],
      ["İlan", (m) => m.listingCount], ["Kiraya verilen (geçerli)", (m) => m.validRentedOut], ...(finans ? [["Eşya sahibi kazancı (TL)", (m) => kurusTl(m.ownerEarningKurus)]] : []), ["Son kiraya verme", (m) => m.lastOwnerDay],
      ["İl", (m) => m.city], ["İlçe", (m) => m.district], ["Kayıt günü", (m) => trGunu(m.createdAt)],
    ];
    const satirlar = [kolon.map(([a]) => a), ...liste.map((m) => kolon.map(([, f]) => f(m)))].map((r) => r.map(csvHucre).join(";"));
    // Denetim kaydı: kim, kaç satır, hangi süzgeç adları (değerler kişisel veri içerebilir: yazılmaz)
    audit(db, { actorUserId: req.user.id, action: "customer.exported", targetType: "crm_customer", targetId: null, metadata: { rows: liste.length, filters: Object.keys(req.query).sort(), email: yonetici } });
    const ad = `bendevar-musteriler-${req.query.source ?? (req.query.scope ? "web" : "tumu")}-${bugunTR()}.csv`;
    return reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", `attachment; filename="${ad}"`).header("cache-control", "no-store")
      .send("\uFEFF" + satirlar.join("\r\n") + "\r\n");
  });

  function musteriBul(ham) {
    const m = crm.musteriler().find((x) => (ham.startsWith("u") ? x.userId === Number(ham.slice(1)) : x.id === Number(ham)));
    if (!m) throw notFound("Müşteri bulunamadı.");
    return m;
  }
  const IZIN_ADI = { marketing_email: "E-posta ile pazarlama", marketing_sms: "SMS ile pazarlama", privacy_notice: "Aydınlatma metni", terms: "Kullanım koşulları", email: "E-posta ile pazarlama", sms: "SMS ile pazarlama", in_app: "Uygulama içi duyuru" };
  function izinler(m) {
    const ham = m.source === "synthetic"
      ? st.synIzinler.all(m.id).map((z) => ({ purpose: z.channel, granted: z.granted === 1, at: z.created_at }))
      : m.userId ? st.webIzinler.all(m.userId).map((z) => ({ purpose: z.purpose, granted: z.granted === 1, at: z.created_at })) : [];
    const son = new Map();
    for (const z of ham) son.set(z.purpose, z);
    return { history: ham, current: [...son.values()].map((z) => ({ ...z, label: IZIN_ADI[z.purpose] })) };
  }
  const notlar = (m) =>
    [...(m.userId ? st.webNotlar.all(m.userId) : []), ...st.crmNotlar.all(m.id)]
      .map((n) => ({ body: n.body, author: n.author, createdAt: n.created_at })).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const duzenlemeSurumu = (m) => (m.userId ? `${m.version}:${m.profileUpdatedAt}` : `${m.version}`);

  function musteriAyrinti(m) {
    return {
      customer: {
        ...musteriDis(m), emailVerified: m.userId ? m.emailVerified : null, externalRef: m.externalRef, acquisitionChannel: m.acquisitionChannel,
        lastLoginAt: m.lastLoginAt, rentedCount: m.rentedCount, rentedOutCount: m.rentedOutCount, rfm: m.rfm, editable: m.source !== "synthetic",
        // Web hesabında ad ve semt profilden gelir; giriş e-postası CRM'den değiştirilemez
        editableFields: m.source === "synthetic" ? [] : m.userId ? ["displayName", "city", "district", "kind"] : ["displayName", "email", "city", "district", "kind", "status"],
        declaredKind: st.musteri.get(m.id).customer_kind, editToken: duzenlemeSurumu(m),
      },
      registration: kayitGecmisi(m),
      consents: izinler(m).current,
      notes: notlar(m),
      // P18-C: arşiv ve iki rolün ayrı özeti (aynı kişi tek profilde)
      archive: { archived: m.archived, archivedAt: m.archivedAt, reason: m.archiveReason, history: st.arsivGecmisi.all(m.id).map((x) => ({ action: x.action, reason: x.reason, at: x.created_at, actor: x.actor })) },
      roles: rolOzeti(m),
    };
  }
  /** Kayıt geçmişi: hesabın açılışı, doğrulama, izinler, askı ve arşiv. Hareketler listesi de bunları içerir. */
  function kayitGecmisi(m) {
    const o = [{ at: m.createdAt, kind: "account", text: m.source === "crm" ? "CRM'e eklendi" : "Hesap açıldı" + (m.signupMethod ? ` (${YONTEM_ADLARI[m.signupMethod]} ile)` : "") }];
    if (m.source === "crm" && m.userId) o.push({ at: st.hesapAcilis.get(m.userId).created_at, kind: "account", text: `Site hesabı açıldı ve bu kayda bağlandı${m.signupMethod ? ` (${YONTEM_ADLARI[m.signupMethod]} ile)` : ""}` });
    if (m.emailVerifiedAt) o.push({ at: m.emailVerifiedAt, kind: "account", text: "E-posta doğrulandı" });
    if (m.userId) for (const e of st.moderasyon.all(m.userId)) o.push({ at: e.created_at, kind: "account", text: e.action === "suspend" ? "Hesap askıya alındı" : "Askı kaldırıldı" });
    for (const z of izinler(m).history) o.push({ at: z.at, kind: "consent", text: z.purpose === "privacy_notice" || z.purpose === "terms" ? `${IZIN_ADI[z.purpose]}: ${z.granted ? "okundu" : "kayıt yok"}` : `${IZIN_ADI[z.purpose]}: ${z.granted ? "izin verdi" : "izni yok / geri aldı"}` });
    for (const x of st.arsivGecmisi.all(m.id)) o.push({ at: x.created_at, kind: "account", text: `${x.action === "archive" ? "CRM arşivine alındı" : "Arşivden çıkarıldı"}: ${x.reason}` });
    return o.map((x) => ({ ...x, ref: null })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }
  function rolOzeti(m) {
    const R = kaynagi(m).veri.rentals;
    const kira = R.filter((r) => r.renterId === m.id);
    const ver = R.filter((r) => r.ownerId === m.id);
    const say = (l, f) => l.filter(f).length;
    const yan = (l) => ({
      requests: l.length, valid: say(l, (r) => r.valid), cancelled: say(l, (r) => r.status === "cancelled"), rejected: say(l, (r) => r.status === "rejected"),
      expired: say(l, (r) => r.status === "expired"), ongoing: say(l, (r) => ["pending", "approved", "confirmed", "in_progress"].includes(r.status)),
    });
    return {
      referenceDay: m.referenceDay, activeWindowDays: AKTIF_GUN,
      renter: { ...yan(kira), netSpendKurus: m.netSpendKurus, firstValidDay: m.firstRentalDay, lastValidDay: m.lastRentalDay, intervalDays: m.rentalIntervalDays, active: m.activeRenter },
      owner: { ...yan(ver), listings: m.listingCount, ownerEarningKurus: m.ownerEarningKurus, commissionKurus: m.ownerCommissionKurus, lastValidDay: m.lastOwnerDay, active: m.activeOwner },
    };
  }

  /* Arşiv: CRM listesinden kaldırır, hiçbir kaydı silmez; hesabı askıya almaz (askı: Hesap işlemleri). */
  const ARSIV_GOVDE = { type: "object", additionalProperties: false, required: ["reason"], properties: { reason: metin(300) } };
  for (const [uc, eylem, ad] of [["archive", "archive", "customer.archived"], ["unarchive", "unarchive", "customer.unarchived"]]) {
    app.post(`/crm/customers/:id/${uc}`, { preHandler: PERSONEL, schema: { params: MUSTERI, body: ARSIV_GOVDE } }, async (req) => {
      const neden = tekSatir(req.body.reason);
      if (neden.length < 5 || neden.length > 300) throw new AppError(400, "VALIDATION", "Gerekçe 5–300 karakter olmalı.", { reason: "5–300 karakter." });
      const id = transaction(db, () => {
        const m = musteriBul(req.params.id);
        if (m.archived === (eylem === "archive")) throw new AppError(409, "ARCHIVE_STATE", eylem === "archive" ? "Bu müşteri zaten arşivde." : "Bu müşteri arşivde değil.");
        st.arsivEkle.run(m.id, eylem, neden, req.user.id, nowIso());
        audit(db, { actorUserId: req.user.id, action: ad, targetType: "crm_customer", targetId: m.id }); // gerekçe metni denetim kaydına yazılmaz
        return m.id;
      });
      return musteriAyrinti(musteriBul(String(id)));
    });
  }
  app.get("/crm/customers/:id", { preHandler: PERSONEL, schema: { params: MUSTERI } }, async (req) => musteriAyrinti(musteriBul(req.params.id)));
  app.get("/crm/customers/:id/avatar", { preHandler: PERSONEL, schema: { params: MUSTERI } }, async (req, reply) => {
    const a = yolAnahtari(musteriBul(req.params.id).avatarPath);
    if (!a) throw notFound("Profil fotoğrafı yok.");
    return fotografGonder(reply, ctx.config.uploadDir, a, true, "private, max-age=300"); // adres sürümlüdür (?v=)
  });

  const tekSatir = (v) => metinTemizle(v ?? "").replace(/\s+/g, " ").trim();
  const alanlar = { displayName: metin(200), email: { type: ["string", "null"], maxLength: 300 }, city: { type: ["string", "null"], maxLength: 100 }, district: { type: ["string", "null"], maxLength: 100 }, kind: secim("renter", "owner", "both", "unknown") };
  function alanDogrula(b) {
    const d = { ad: tekSatir(b.displayName), eposta: normalizeEmail(b.email ?? "") || null, il: tekSatir(b.city) || null, ilce: tekSatir(b.district) || null };
    const uzun = (v) => v && (v.length < 2 || v.length > 60);
    throwIfProblems({
      displayName: d.ad.length < 2 || d.ad.length > 60 ? "Ad 2–60 karakter olmalı." : "",
      email: d.eposta ? emailProblem(d.eposta) : "", city: uzun(d.il) ? "2–60 karakter olmalı." : "", district: uzun(d.ilce) ? "2–60 karakter olmalı." : "",
    });
    return d;
  }
  function epostaBos(eposta, haric = null) {
    if (!eposta) return;
    const var_ = st.epostaHesap.get(eposta) ?? st.epostaCrm.get(eposta);
    if (var_ && var_.id !== haric) throw new AppError(409, "CUSTOMER_EXISTS", "Bu e-postayla kayıtlı bir müşteri zaten var; ikinci kayıt açılmadı.", { email: "Bu e-posta başka bir müşteride kayıtlı." });
  }

  app.post("/crm/customers", { preHandler: PERSONEL, schema: { body: { type: "object", additionalProperties: false, required: ["displayName"], properties: { ...alanlar, note: metin(1000) } } } }, async (req, reply) => {
    const d = alanDogrula(req.body);
    const not = metinTemizle(req.body.note ?? "").trim();
    if (not && not.length < 3) throw new AppError(400, "VALIDATION", "Not en az 3 karakter olmalı.", { note: "En az 3 karakter." });
    const id = transaction(db, () => {
      epostaBos(d.eposta);
      const simdi = nowIso();
      const yeni = Number(st.musteriEkle.run(d.ad, d.eposta, d.il, d.ilce, req.body.kind ?? "unknown", req.user.id, simdi, simdi).lastInsertRowid);
      if (not) st.crmNotEkle.run(yeni, req.user.id, not, simdi);
      audit(db, { actorUserId: req.user.id, action: "customer.created", targetType: "crm_customer", targetId: yeni });
      return yeni;
    });
    return reply.code(201).send(musteriAyrinti(musteriBul(String(id))));
  });

  app.patch(
    "/crm/customers/:id",
    { preHandler: PERSONEL, schema: { params: MUSTERI, body: { type: "object", additionalProperties: false, required: ["editToken"], minProperties: 2, properties: { ...alanlar, status: secim("active", "inactive"), editToken: metin(80) } } } },
    async (req) => {
      const b = req.body;
      const id = transaction(db, () => {
        const m = musteriBul(req.params.id);
        if (m.source === "synthetic") throw new AppError(409, "SYNTHETIC_READONLY", "Sentetik ders kaydı değiştirilemez.");
        if (b.editToken !== duzenlemeSurumu(m)) throw new AppError(409, "STALE", "Bu müşteri sen açtıktan sonra değişti. Pencereyi kapatıp yeniden aç.");
        if (m.userId && (b.email !== undefined || b.status !== undefined)) {
          throw new AppError(409, "ACCOUNT_FIELD", "Web hesabının giriş e-postası ve durumu buradan değiştirilemez. Hesap durumu için askıya alma işlemini kullan.");
        }
        const tur = st.musteri.get(m.id).customer_kind;
        const onceki = { displayName: m.name, email: m.userId ? null : m.email, city: m.city, district: m.district, kind: tur, status: m.status };
        const d = alanDogrula({ ...onceki, ...b });
        const simdi = nowIso();
        const yeni = { displayName: d.ad, email: d.eposta, city: d.il, district: d.ilce, kind: b.kind ?? tur, status: b.status ?? m.status };
        const degisen = Object.keys(yeni).filter((a) => yeni[a] !== onceki[a]);
        if (!degisen.length) return m.id;
        if (m.userId) {
          if (st.profilYaz.run(d.ad, d.il, d.ilce, simdi, m.userId).changes !== 1) throw new AppError(409, "NO_PROFILE", "Bu hesabın profili yok.");
          if (degisen.includes("kind")) st.turYaz.run(yeni.kind, simdi, m.id, m.version);
        } else {
          epostaBos(d.eposta, m.id);
          st.musteriYaz.run(d.ad, d.eposta, d.il, d.ilce, yeni.kind, yeni.status, simdi, m.id, m.version);
        }
        audit(db, { actorUserId: req.user.id, action: "customer.updated", targetType: "crm_customer", targetId: m.id, metadata: { fields: degisen } }); // değerler değil, yalnız alan adları
        return m.id;
      });
      return musteriAyrinti(musteriBul(String(id)));
    },
  );

  app.post("/crm/customers/:id/notes", { preHandler: PERSONEL, schema: { params: MUSTERI, body: { type: "object", additionalProperties: false, required: ["body"], properties: { body: metin(2000) } } } }, async (req, reply) => {
    const m = musteriBul(req.params.id);
    const govde = metinTemizle(req.body.body).trim();
    if (govde.length < 3 || govde.length > 1000) throw new AppError(400, "VALIDATION", "Not 3–1000 karakter olmalı.", { body: "3–1000 karakter." });
    if (m.userId) st.webNotEkle.run(m.userId, req.user.id, govde, nowIso());
    else st.crmNotEkle.run(m.id, req.user.id, govde, nowIso());
    audit(db, { actorUserId: req.user.id, action: "staff_note.added", targetType: "crm_customer", targetId: m.id });
    return reply.code(201).send({ notes: notlar(m) });
  });

  const kaynagi = () => crm.kaynakAl("all"); // müşteri numarası iki kaynakta da tektir; kayıtlar ona göre süzülür
  const siteKiralari = () => new Map(st.siteKirasi.all().map((r) => [r.id, r]));
  const kiraDis = (ad, site = siteKiralari()) => (r) => {
    const s = dersMi(r.id) ? null : site.get(r.id);
    const kisi = (no, isim, eposta) => (s ? { id: ad.has(no) ? no : null, name: isim ?? "Adsız hesap", email: eposta } : ad.get(no) ? { ...kisiDis(ad.get(no)), email: null } : null);
    return ({
    id: r.id, ...kiraAsamasi(r), image: s?.image ? gorselSrc(s.image, { kucuk: true }).replace(/^(?!\/|https?:)/, "/") : null, // CRM /crm/ altında: kök adres gerekir
    days: s?.days ?? null, totalKurus: s?.total_kurus ?? r.gross - r.discount, depositKurus: s?.deposit_kurus ?? null, statusReason: s?.status_reason ?? null, source: r.renterId && ad.get(r.renterId)?.source === "synthetic" ? "synthetic" : "web", reference: r.reference, title: r.title, itemCount: r.items.length,
    renter: kisi(r.renterId, s?.renter_name, s?.renter_email), owner: kisi(r.ownerId, s?.owner_name, s?.owner_email), channel: r.channel, requestSource: r.requestSource, status: r.status, statusLabel: DURUM_ADLARI[r.status],
    paymentStatus: r.paymentStatus, paymentLabel: ODEME_ADLARI[r.paymentStatus] ?? null, dispute: r.dispute, start: r.start, end: r.end, createdAt: r.createdAt, completedAt: r.completedAt,
    grossKurus: r.gross, netKurus: r.net, commissionKurus: r.commission, valid: r.valid,
    });
  };

  app.get("/crm/customers/:id/rentals", { preHandler: PERSONEL, schema: { params: MUSTERI, ...sorgu({ page: sayfaSemasi, role: secim("renter", "owner") }) } }, async (req) => {
    const m = musteriBul(req.params.id);
    const rol = req.query.role;
    const ad = adHaritasi();
    const liste = kaynagi(m).veri.rentals.filter((r) => (rol !== "owner" && r.renterId === m.id) || (rol !== "renter" && r.ownerId === m.id));
    return sayfala("rentals", sirala(liste, (r) => r.createdAt, "desc"), req.query.page, (r) => ({ ...kiraDis(ad)(r), role: r.renterId === m.id ? "renter" : "owner" }));
  });

  app.get("/crm/customers/:id/listings", { preHandler: PERSONEL, schema: { params: MUSTERI, ...sorgu({ page: sayfaSemasi }) } }, async (req) => {
    const m = musteriBul(req.params.id);
    return sayfala("listings", ilanlar("all").filter((l) => l.owner?.id === m.id), req.query.page);
  });

  app.get("/crm/customers/:id/support", { preHandler: PERSONEL, schema: { params: MUSTERI, ...sorgu({ page: sayfaSemasi }) } }, async (req) => {
    const m = musteriBul(req.params.id);
    const talep = kaynagi(m).veri.tickets.filter((t) => t.customerId === m.id)
      .map((t) => ({ id: t.id, kind: "ticket", source: m.source === "synthetic" ? "synthetic" : "web", reference: t.reference, subject: t.subject, status: t.status, ...asamaDis(talepAsamasi(t)), priority: t.priority, createdAt: t.createdAt, resolvedAt: t.resolvedAt, slaTargets: slaOzeti(t, kaynakAni(kaynagi(m))) }));
    // Form gönderenin kimliği doğrulanmaz: yalnız aynı e-posta adresi yazılmıştır
    const mesaj = m.email ? st.iletisim.all(m.email).map((x) => ({ id: x.id, kind: "contact", reference: x.reference_code, subject: x.subject ?? "İletişim formu", status: x.status, ...asamaDis(mesajAsamasi(x)), priority: x.priority ?? null, createdAt: x.created_at, resolvedAt: x.resolved_at, unverifiedSender: true })) : [];
    return sayfala("records", sirala([...talep, ...mesaj], (x) => x.createdAt, "desc"), req.query.page);
  });

  app.get("/crm/customers/:id/campaigns", { preHandler: PERSONEL, schema: { params: MUSTERI } }, async (req) => {
    const m = musteriBul(req.params.id);
    if (m.source !== "synthetic") return { events: [], coupons: m.userId ? ctx.kampanya?.musteriKuponlari(m.userId) ?? [] : [], note: "Kampanya iletisi gönderilmedi." };
    const atif = performans().attribution;
    return {
      events: st.synKampanyaOlay.all(m.id).map((e) => ({
        campaign: e.name, kind: e.kind, at: e.occurred_at, rentalId: e.rental_id && e.rental_id + DERS_NO, accepted: e.kind === "conversion" ? atif.get(e.rental_id)?.campaignId === e.campaign_id : null,
      })),
    };
  });

  app.get("/crm/customers/:id/timeline", { preHandler: PERSONEL, schema: { params: MUSTERI, ...sorgu({ page: sayfaSemasi }) } }, async (req) => {
    const m = musteriBul(req.params.id);
    const o = kayitGecmisi(m);
    const ekle = (at, kind, text, ref = null) => at && o.push({ at, kind, text, ref });
    const syn = m.source === "synthetic";
    const { rentals, tickets } = kaynagi(m).veri;
    if (syn) {
      for (const r of rentals.filter((x) => x.renterId === m.id || x.ownerId === m.id)) {
        const rol = r.renterId === m.id ? "Kiraladı" : "Kiraya verdi";
        const ref = { type: "rental", id: r.id, source: "synthetic" };
        ekle(r.createdAt, "rental", `${rol}: ${r.title}`, ref);
        ekle(r.completedAt, "rental", `${r.paymentStatus === "refunded" ? "Tam iade edildi" : "Tamamlandı"}: ${r.title}`, ref);
      }
      for (const e of st.synEtkilesim.all(m.id)) ekle(e.created_at, "contact", { inquiry: "Soru sordu", help: "Yardım istedi", feedback: "Geri bildirim verdi" }[e.kind]);
      for (const e of st.synKampanyaOlay.all(m.id)) if (e.kind !== "conversion") ekle(e.occurred_at, "campaign", `${e.kind === "sent" ? "Kampanya iletisi" : "Kampanyaya tıkladı"}: ${e.name}`);
    } else if (m.userId) {
      for (const e of st.kiraOlaylari.all(m.userId)) ekle(e.created_at, "rental", `${e.renter_id === m.userId ? "Kiracı" : "Eşya sahibi"} · ${e.title}: ${DURUM_ADLARI[e.to_status]}`, { type: "rental", id: e.rental_id, source: "web" });
      const ILAN = { draft: "taslak", pending_review: "incelemeye gönderildi", published: "yayında", rejected: "reddedildi", paused: "duraklatıldı", suspended: "askıya alındı", archived: "arşivlendi", removed: "kaldırıldı" };
      for (const e of st.ilanOlaylari.all(m.userId)) ekle(e.created_at, "listing", `İlan ${ILAN[e.to_status] ?? e.to_status}: ${e.title ?? "başlıksız"}`, { type: "listing", id: e.listing_id, source: "web" });
    }
    for (const t of tickets.filter((x) => x.customerId === m.id)) {
      const ref = syn ? null : { type: "ticket", id: t.id };
      ekle(t.createdAt, "support", `Destek talebi açtı: ${t.subject}`, ref);
      if (syn) ekle(t.resolvedAt, "support", `Talep çözüldü: ${t.subject}`);
      else for (const g of st.gecmis.all(t.id, null)) ekle(g.created_at, "support", `Talep ${{ resolved: "çözüldü", closed: "kapandı", open: "yeniden açıldı", in_progress: "inceleniyor", waiting_user: "yanıtlandı" }[g.to_status]}: ${t.subject}`, ref);
    }
    if (m.email) for (const x of st.iletisim.all(m.email)) ekle(x.created_at, "contact", `İletişim formu: ${x.reference_code}`, { type: "contact", id: x.id });
    for (const n of notlar(m)) ekle(n.createdAt, "note", `Ekip notu: ${n.body}`);
    return sayfala("events", o.map((x, i) => ({ ...x, i })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.i - a.i)).map(({ i, ...x }) => x), req.query.page);
  });

  /* =========================== Kiralamalar =========================== */

  const KIRA_SIRALA = { created: (r) => r.createdAt, start: (r) => r.start, end: (r) => r.end, net: (r) => r.net };
  app.get(
    "/crm/rentals",
    {
      preHandler: EKIP, // pazarlama kişi bilgisi olmadan okur
      schema: sorgu({
        page: sayfaSemasi, source: KAYNAK, q: metin(100), status: secim(...Object.keys(DURUM_ADLARI)), stage: secim(...Object.keys(ASAMA_ADLARI)), payment: secim(...Object.keys(ODEME_ADLARI)), channel: secim("web", "app", "referral"), dispute: secim("open", "resolved"),
        focus: secim("overdue", "pickups", "returns", "assistant"), dateField: secim("created", "start", "end", "completed"), from: GUN, to: GUN, category: metin(60), sort: secim(...Object.keys(KIRA_SIRALA)), dir: secim("asc", "desc"), valid: secim("1"),
      }),
    },
    async (req) => {
      siralamaDenetle(req);
      const q = req.query;
      const k = crm.kaynakAl(q.source ?? "web");
      const ad = adHaritasi();
      const kisili = rolVar(req.user.roles, ["admin", "ops"]);
      const satir = kiraDis(ad);
      const kisisiz = (r) => { const { renter, owner, statusReason, ...x } = satir(r); return { ...x, renter: null, owner: null, statusReason: null }; };
      const tarih = { created: (r) => trGunu(r.createdAt), start: (r) => r.start, end: (r) => r.end, completed: (r) => r.day }[q.dateField ?? "created"];
      const uyar = kiraSuzgeci(q, k, kisili, ad);
      const liste = k.veri.rentals.filter((r) => uyar(r) && (!q.channel || r.channel === q.channel) && (!q.category || r.items.some((i) => kategoriUyar(i.category, q.category)))
        && (!q.from || (tarih(r) && tarih(r) >= q.from)) && (!q.to || (tarih(r) && tarih(r) <= q.to)));
      return { source: k.ad, categories: kategoriAdlari(k.veri.rentals.flatMap((r) => r.items)), totals: { netKurus: liste.filter((r) => r.valid).reduce((t, r) => t + r.net, 0), valid: liste.filter((r) => r.valid).length }, ...sayfala("rentals", sirala(liste, KIRA_SIRALA[q.sort ?? "created"], q.dir ?? "desc"), q.page, kisili ? satir : kisisiz) };
    },
  );

  /** Tarih, kategori ve kanal dışındaki kiralama süzgeci. Liste ve göstergeler (crm-canli.js) aynı kuralı kullanır. */
  function kiraSuzgeci(q, k, kisili, ad = adHaritasi()) {
    const site = siteKiralari();
    const kisiler = (r) => { const s = dersMi(r.id) || k.ad === "synthetic" ? null : site.get(r.id); return s ? [s.renter_name, s.renter_email, s.owner_name, s.owner_email] : [ad.get(r.renterId)?.name, ad.get(r.ownerId)?.name]; };
    const ara = sade(q.q);
    const bugun = bugunTR();
    const odak = {
      overdue: (r) => r.status === "in_progress" && r.end < bugun,
      pickups: (r) => r.status === "confirmed" && r.start >= bugun && r.start <= gunEkle(bugun, 7),
      returns: (r) => r.status === "in_progress" && r.end >= bugun && r.end <= gunEkle(bugun, 7),
      assistant: (r) => (r.requestSource ?? "web") !== "web",
    }[q.focus];
    return (r) => (!q.status || r.status === q.status) && (!q.stage || kiraAsamasi(r, bugun).stage === q.stage) && (!q.payment || r.paymentStatus === q.payment) && (!q.dispute || r.dispute === q.dispute) && (!odak || odak(r)) && (!q.valid || r.valid)
      && (!ara || sade(r.reference).replace("#", "") === ara.replace("#", "") || [r.title, ...(kisili ? kisiler(r) : [])].some((x) => sade(x).includes(ara)));
  }
  ctx.crmSuzgec = {
    rentals: kiraSuzgeci,
    customers: (q) => new Set(musteriSuz({ ...q, archived: q.archived ?? "all" }).liste.map((m) => m.id)),
    tickets: (q, k, benId) => talepSuzgeci(q, k, benId).uyar,
    items: (q, kisili) => esyaSuzgeci(q, kisili), listings: (q, kisili) => ilanSuzgeci(q, kisili),
  };

  app.get("/crm/rentals/synthetic/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => {
    const no = Number(req.params.id);
    const r = crm.kaynakAl(dersMi(no) ? "all" : "synthetic").veri.rentals.find((x) => x.id === no);
    if (!r) throw notFound("Kiralama bulunamadı.");
    const ad = adHaritasi();
    return {
      rental: { ...kiraDis(ad)(r), discountKurus: r.discount, refundKurus: r.refund, ownerEarningKurus: r.net - r.commission },
      items: r.items.map((i) => ({ listingId: i.listingId, title: i.title, category: i.category, grossKurus: i.gross, discountKurus: i.discount, refundKurus: i.refund, netKurus: i.net, commissionKurus: i.commission })),
    };
  });

  /* Ekip iptali. Teslim/iade onayı, ödeme ve depozito adımları taraflara ve ödeme akışına aittir; burada atlanamaz.
     Ödemesi alınmış kiralamada iade kararını var olan ödeme servisi (iptalOdemesi, rol "system": tam iade) verir. */
  app.post("/crm/rentals/:id/cancel", { preHandler: PERSONEL, schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, required: ["reason", "expectedStatus"], properties: { reason: metin(600), expectedStatus: secim("pending", "approved", "confirmed") } } } }, async (req) => {
    const sonuc = transaction(db, () => ekipIptali(Number(req.params.id), req.body.reason, req.body.expectedStatus, req.user));
    await ctx.odeme.isleriCalistir();
    return sonuc;
  });
  /** İptal çekirdeği; çağıran taraf işlemi açar. */
  function ekipIptali(id, gerekce, beklenen, kullanici) {
    const neden = tekSatir(gerekce);
    if (neden.length < 10 || neden.length > 250) throw new AppError(400, "VALIDATION", "Gerekçe 10–250 karakter olmalı.", { reason: "10–250 karakter. İki taraf da bu metni görür." });
    const r = st.kiralama.get(id);
    if (!r) throw notFound("Kiralama bulunamadı.");
    if (!["pending", "approved", "confirmed"].includes(r.status) || r.handover_owner_at || r.handover_renter_at) throw new AppError(409, "INVALID_TRANSITION", `“${DURUM_ADLARI[r.status]}” durumundaki ya da teslimi başlamış kiralama ekip tarafından iptal edilemez.`);
    if (r.status !== beklenen) throw new AppError(409, "STALE", "Kiralamanın durumu bu sırada değişti. Ayrıntıyı yeniden aç.");
    if (r.status === "confirmed" && !rolVar(kullanici.roles, YETENEK_ROLLERI.cancelPaid.roles)) throw new AppError(403, "ADMIN_REQUIRED", "Ödemesi alınmış kiralamayı yalnız yönetici iptal edebilir.");
    const simdi = nowIso();
    const metni = `BendeVar ekibi iptal etti: ${neden}`;
    st.iptal.run(metni, simdi, id, r.status);
    durumKaydet(db, r, "cancelled", { aktor: kullanici.id, tur: kullanici.roles.includes("admin") ? "admin" : "ops", neden: metni, simdi });
    for (const kisi of [r.renter_id, r.owner_id]) bildir(db, kisi, "rental.cancelled_by_staff", r, { simdi, anahtar: "cancelled" });
    const iade = ctx.odeme.iptalOdemesi(r, { rol: "system", simdi });
    audit(db, { actorUserId: kullanici.id, action: "rental.cancelled_by_staff", targetType: "rental", targetId: id, metadata: { from: r.status, refundKurus: iade.refundKurus } });
    return { status: "cancelled", refundKurus: iade.refundKurus };
  }

  /* Kiralamanın aşaması (7 aşama: kiralama-akis.js › ASAMA_ADLARI). Site ile aynı satır değişir; kullanıcı kendi ekranında aynı aşamayı görür. */
  const gecisler = (r, kullanici) => ekipGecisleri(r, { yonetici: kullanici.roles.includes("admin"), taraf: [r.renter_id, r.owner_id].includes(kullanici.id), depozito: ctx.kiralamaEkip.depozito(r.id) });
  /** Teslimat ve iade ayrı bir durum sütunu değildir; iki tarafın onay anlarından okunur. */
  function teslimatDurumu(r) {
    if (r.pickup_actual_at) return { label: "Teslim edildi", at: r.pickup_actual_at };
    if (["cancelled", "rejected", "expired"].includes(r.status)) return { label: "Teslim edilmeden kapandı", at: null };
    if (r.handover_owner_at || r.handover_renter_at) return { label: r.handover_owner_at ? "Sahip teslim etti, kiracının onayı bekleniyor" : "Kiracı teslim aldı, sahibin onayı bekleniyor", at: r.handover_owner_at ?? r.handover_renter_at };
    return { label: r.status === "confirmed" ? "Teslim bekliyor" : "Ödemeden sonra teslim edilecek", at: null };
  }
  function iadeDurumu(r) {
    if (r.return_actual_at) return { label: "İade edildi", at: r.return_actual_at };
    if (r.status !== "in_progress") return { label: ["cancelled", "rejected", "expired"].includes(r.status) ? "İade gerekmiyor" : "Henüz teslim edilmedi", at: null };
    if (r.return_owner_at || r.return_renter_at) return { label: "Bir taraf onayladı, diğer onay bekleniyor", at: r.return_owner_at ?? r.return_renter_at };
    if (r.end_date < bugunTR()) return { label: "Gecikti", at: null };
    return r.return_requested_at ? { label: "İade bekleniyor", at: r.return_requested_at } : { label: "Eşya kiracıda", at: null };
  }
  /** Sipariş, ödeme, teslimat ve iptal alanları (yalnız site kiralaması). Kart bilgisi ve sağlayıcı kimliği gönderilmez. */
  function siparisAyrintisi(r, kira) {
    const odemeler = st.odemeler.all(r.id).filter((p) => p.purpose === "rental");
    const kabul = odemeler.find((p) => p.accepted);
    const hata = kabul ? null : odemeler.find((p) => p.status === "failed");
    const dep = st.kiraDepozito.get(r.id);
    const iadeler = st.iadeler.all(r.id);
    const kapanis = ["cancelled", "rejected", "expired"].includes(r.status) ? st.kapanis.get(r.id) : null;
    return {
      category: kira.items[0]?.category ?? null, quantity: kira.items.length, days: r.days,
      subtotalKurus: r.subtotal_kurus, discountKurus: r.discount_kurus, feeKurus: r.service_fee_kurus, totalKurus: r.total_kurus,
      deposit: { amountKurus: r.deposit_kurus, statusLabel: r.deposit_kurus ? DEPOZITO_ADLARI[dep?.status ?? "not_held"] : null, capturedKurus: dep?.captured_kurus ?? 0 },
      payment: {
        method: r.payment_waived ? "Ödeme alınmadı" : kabul ? (kabul.is_test ? "Kart (TEST ödeme)" : "Kart") : null, paidAt: kabul?.paid_at ?? null, attempts: odemeler.length,
        lastFailure: hata ? HATA_ADLARI[hata.failure_code] ?? HATA_ADLARI.DECLINED : null,
      },
      refund: iadeler.length ? { amountKurus: iadeler.reduce((t, f) => t + f.amount_kurus, 0), status: iadeler.some((f) => f.status === "failed") ? "failed" : iadeler.every((f) => f.status === "succeeded") ? "succeeded" : "pending", at: iadeler.at(-1).completed_at } : null,
      delivery: teslimatDurumu(r), return: iadeDurumu(r),
      closed: kapanis ? { by: r.status === "cancelled" ? r.cancelled_by : kapanis.actor_kind, at: kapanis.created_at, reason: r.status_reason, late: r.cancel_late === 1 } : null,
    };
  }
  function kiraAyrinti(no, kullanici) {
    const r = crm.kaynakAl(dersMi(no) ? "all" : "web").veri.rentals.find((x) => x.id === no);
    if (!r) throw notFound("Kiralama bulunamadı.");
    return { rental: kiraDis(adHaritasi())(r), readOnly: dersMi(no), detail: dersMi(no) ? null : siparisAyrintisi(st.kiralama.get(no), r), transitions: dersMi(no) ? [] : gecisler(st.kiralama.get(no), kullanici) };
  }
  app.get("/crm/rentals/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => {
    await ctx.kiralamaEkip.hazirla();
    return kiraAyrinti(Number(req.params.id), req.user);
  });

  const SAAT = { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" };
  app.post(
    "/crm/rentals/:id/status",
    {
      preHandler: PERSONEL,
      schema: {
        params: KIMLIK,
        body: {
          type: "object", additionalProperties: false, required: ["to", "expectedStage"],
          properties: { to: secim(...Object.keys(ASAMA_ADLARI)), expectedStage: secim(...Object.keys(ASAMA_ADLARI)), reason: metin(600), pickupTime: SAAT, returnTime: SAAT },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const { to, expectedStage } = req.body;
      if (dersMi(id)) throw new AppError(409, "READ_ONLY", "Bu kayıt sunucuda değiştirilemez.");
      await ctx.kiralamaEkip.hazirla(); // süresi dolan talep ve ödeme sonucu önce işlensin
      const aktor = { aktor: req.user.id, tur: req.user.roles.includes("admin") ? "admin" : "ops" };
      transaction(db, () => {
        const r = st.kiralama.get(id);
        if (!r) throw notFound("Kiralama bulunamadı.");
        const once = asama(r);
        if (once === to) return; // çift tıklama: ikinci istek bir şey değiştirmez
        if (once !== expectedStage) throw new AppError(409, "STALE", `Kiralamanın durumu bu sırada “${ASAMA_ADLARI[once]}” oldu. Kaydı yeniden aç.`);
        const g = gecisler(r, req.user).find((x) => x.to === to);
        if (!g.allowed) throw new AppError(409, "INVALID_TRANSITION", g.why);
        if (to === "cancelled") return void ekipIptali(id, req.body.reason, r.status, req.user);
        if (!st.incele && (["new", "awaiting", "returning"].includes(to) || (to === "active" && r.status === "in_progress"))) {
          throw new AppError(503, "MIGRATION_REQUIRED", "Bu durum için veritabanı güncellemesi gerekiyor (npm run db:migrate).");
        }
        const simdi = nowIso();
        if (to === "approved") ctx.kiralamaEkip.onayla(r, { ...aktor, alis: req.body.pickupTime ?? "10:00", iade: req.body.returnTime ?? "18:00" });
        else if (to === "completed") ctx.kiralamaEkip.iade(r, aktor);
        else if (to === "active" && r.status === "confirmed") ctx.kiralamaEkip.teslim(r, aktor);
        else if (to === "new" || to === "awaiting") st.incele.run(to === "awaiting" ? simdi : null, simdi, id);
        else st.iadeBekle.run(to === "returning" ? simdi : null, simdi, id); // returning ya da ekibin işaretini geri alması
        if (to === "awaiting") bildir(db, r.renter_id, "rental.in_review", r, { simdi });
        if (to === "returning") for (const kisi of [r.renter_id, r.owner_id]) bildir(db, kisi, "rental.return_requested", r, { simdi });
        audit(db, { actorUserId: req.user.id, action: "rental.stage_changed", targetType: "rental", targetId: id, metadata: { from: once, to } });
      });
      await ctx.odeme.isleriCalistir();
      return kiraAyrinti(id, req.user);
    },
  );

  /* =========================== Eşya ve ilanlar =========================== */

  const ILAN_DURUM = { draft: "Taslak", pending_review: "Onay Bekliyor", published: "Yayında", rejected: "Reddedildi", paused: "Duraklatıldı", suspended: "Askıda", archived: "Arşivde", removed: "Kaldırıldı" };
  function ilanlar(kaynakAdi) {
    if (kaynakAdi === "all") {
      if (!crm.sentetikVar()) return ilanlar("web");
      // Örnek ilanın takvimi yoktur; bugün dolu mu, kendi kiralamalarından okunur
      const gun = bugunTR();
      const dolu = new Set(crm.kaynakAl("synthetic").veri.rentals.filter((r) => r.status === "in_progress" || (r.status === "confirmed" && r.start <= gun && r.end >= gun)).flatMap((r) => r.items.map((i) => i.listingId)));
      return [...ilanlar("web"), ...ilanlar("synthetic").map((l) => ({ ...l, id: l.id + DERS_NO, availability: l.status !== "published" ? null : dolu.has(l.id) ? "busy" : "free" }))];
    }
    const k = crm.kaynakAl(kaynakAdi);
    const sayac = new Map();
    for (const r of k.veri.rentals) if (r.valid) for (const i of r.items) {
      const o = sayac.get(i.listingId) ?? { rentals: 0, netKurus: 0 };
      o.rentals += 1;
      o.netKurus += i.net;
      sayac.set(i.listingId, o);
    }
    const ad = adHaritasi();
    const ek = (id) => ({ rentals: sayac.get(id)?.rentals ?? 0, netKurus: sayac.get(id)?.netKurus ?? 0 });
    if (kaynakAdi === "synthetic") {
      return st.synIlanlar.all().map((l) => ({
        id: l.id, source: "synthetic", reference: l.external_ref, title: dersBasligi(l.title), category: l.category, owner: kisiDis(ad.get(l.owner_customer_id)), status: l.is_active ? "published" : "paused",
        statusLabel: l.is_active ? "Yayında" : "Duraklatıldı", dailyPriceKurus: l.daily_price_kurus, createdAt: l.created_at, availability: null, ...ek(l.id),
      }));
    }
    const kullanicidan = new Map([...ad.values()].filter((m) => m.userId).map((m) => [m.userId, m]));
    // Bugün kirada, bakımda ya da sahibinin kapattığı ilan "müsait" değildir (takvimdeki engeller dahil)
    const dolu = new Set([...st.doluSimdi.all(bugunTR()), ...st.bugunKapali.all(bugunTR())].map((x) => x.listing_id));
    return st.webIlanlar.all().map((l) => ({
      id: l.id, source: "web", reference: `#${l.id}`, title: l.title, category: l.category, owner: kisiDis(kullanicidan.get(l.owner_id)), status: l.status, statusLabel: l.duzeltme ? DUZELTME_ADI : ILAN_DURUM[l.status], needsChanges: l.duzeltme === 1,
      brand: l.brand, model: l.model, untitled: l.basliksiz === 1, dailyPriceKurus: l.daily_price_kurus, createdAt: l.created_at, availability: l.status !== "published" ? null : dolu.has(l.id) ? "busy" : "free", ...ek(l.id),
    }));
  }
  ctx.crmIlanlar = ilanlar; // CRM panosu (crm-pano.js) aynı ilan listesini okur
  /** Eşya listesi (lib/crm-esya.js): göstergeler, eşya ekranı ve pano aynı listeyi kullanır. */
  ctx.crmEsyalar = (kaynakAdi, liste = ilanlar(kaynakAdi)) => {
    const kapaliBugun = kaynakAdi === "synthetic" ? [] : st.bugunKapali.all(bugunTR());
    const no = (neden) => new Set(kapaliBugun.filter((b) => b.reason === neden).map((b) => b.listing_id));
    return esyalar(liste, { kirada: kiradakiIlanlar(crm.kaynakAl(kaynakAdi).veri.rentals, bugunTR()), bakim: no("maintenance"), kapali: no("owner_block") });
  };
  const kategoriAdlari = (l) => [...new Set(l.map((x) => grup(x.category)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
  const gunde = (x, q) => (!q.from || trGunu(x.createdAt) >= q.from) && (!q.to || trGunu(x.createdAt) <= q.to);
  // Pazarlama ilan ve eşyayı sahibinin kimliği olmadan görür
  const kisili = (req) => rolVar(req.user.roles, ["admin", "ops"]);
  const sahipsiz = ({ owner, ...x }) => ({ ...x, owner: null });
  // Tarih ve kategori dışındaki süzgeç; liste ve göstergeler ortak kullanır
  function esyaSuzgeci(q, kisi) {
    const ara = sade(q.q);
    return (x) => (!q.state || (q.state === "active" ? x.active : x.state === q.state)) && (!q.listed || x.listings.length > 1)
      && (!ara || sade(x.title).includes(ara) || (kisi && sade(x.owner?.name).includes(ara)) || x.listings.some((l) => sade(l.reference).replace("#", "") === ara.replace("#", "")));
  }
  function ilanSuzgeci(q, kisi) {
    const ara = sade(q.q);
    return (l) => (q.status ? (l.needsChanges ? DUZELTME_KODU : l.status) === q.status : l.status !== "removed") && (!q.availability || l.availability === q.availability)
      && (!ara || sade(l.reference).replace("#", "") === ara.replace("#", "") || sade(l.title).includes(ara) || (kisi && sade(l.owner?.name).includes(ara)));
  }
  const ESYA_SIRALA = { created: (l) => l.createdAt, rentals: (l) => l.rentals, net: (l) => l.netKurus, title: (l) => l.title, listings: (l) => l.listings.length };
  app.get(
    "/crm/items",
    { preHandler: EKIP, schema: sorgu({ page: sayfaSemasi, source: KAYNAK, q: metin(100), state: secim("active", ...Object.keys(ESYA_DURUM)), listed: secim("multi"), category: metin(60), from: GUN, to: GUN, sort: secim(...Object.keys(ESYA_SIRALA)), dir: secim("asc", "desc") }) },
    async (req) => {
      const q = req.query;
      const hepsi = ctx.crmEsyalar(q.source ?? "all");
      const uyar = esyaSuzgeci(q, kisili(req));
      const liste = hepsi.filter((x) => uyar(x) && kategoriUyar(x.category, q.category) && gunde(x, q));
      return { source: q.source ?? "all", categories: kategoriAdlari(hepsi), listingTotal: liste.reduce((t, x) => t + x.listings.length, 0), ...sayfala("items", sirala(liste, ESYA_SIRALA[q.sort ?? "created"], q.dir ?? "desc"), q.page, kisili(req) ? undefined : sahipsiz) };
    },
  );
  ctx.crmKapsamDis = kapsamDis;
  ctx.crmPerformans = () => performans();
  ctx.crmOlcu = { donemAl, kapsamDis, olculer, mutabakat, slaDurumu, kisiler: adHaritasi, kisiDis }; // çalışma alanı özetleri aynı hesabı kullanır
  const ILAN_SIRALA = { created: (l) => l.createdAt, price: (l) => l.dailyPriceKurus, rentals: (l) => l.rentals, net: (l) => l.netKurus, title: (l) => l.title };
  app.get(
    "/crm/listings",
    { preHandler: EKIP, schema: sorgu({ page: sayfaSemasi, source: KAYNAK, q: metin(100), status: secim(...Object.keys(ILAN_DURUM), DUZELTME_KODU), category: metin(60), from: GUN, to: GUN, availability: secim("free", "busy"), sort: secim(...Object.keys(ILAN_SIRALA)), dir: secim("asc", "desc") }) },
    async (req) => {
      const q = req.query;
      const hepsi = ilanlar(q.source ?? "web");
      const uyar = ilanSuzgeci(q, kisili(req));
      const liste = hepsi.filter((l) => uyar(l) && kategoriUyar(l.category, q.category) && gunde(l, q));
      return { source: q.source ?? "web", categories: kategoriAdlari(hepsi), ...sayfala("listings", sirala(liste, ILAN_SIRALA[q.sort ?? "created"], q.dir ?? "desc"), q.page, kisili(req) ? undefined : sahipsiz) };
    },
  );
  app.get("/crm/listings/synthetic/:id", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => {
    const no = Number(req.params.id);
    const l = ilanlar(dersMi(no) ? "all" : "synthetic").find((x) => x.id === no);
    if (!l) throw notFound("İlan bulunamadı.");
    return { listing: l };
  });
  app.get("/crm/listings/:id/availability", { preHandler: PERSONEL, schema: { params: KIMLIK } }, async (req) => ({
    today: bugunTR(),
    ranges: st.doluluk.all(Number(req.params.id), bugunTR()).map((x) => ({ kind: x.kind, label: x.kind === "rental" ? DURUM_ADLARI[x.status] : x.status === "maintenance" ? "Bakım" : "Sahibi kapattı", start: x.start_date, end: x.end_date })),
  }));

  /* =========================== Finans =========================== */

  app.get("/crm/finance", { preHandler: YONETICI, schema: sorgu(DONEM) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const d = donemAl(req.query, k);
    return {
      ...kapsamDis(k),
      ...olculer(k, d, ["grossKurus", "discountKurus", "refundKurus", "netVolumeKurus", "commissionKurus", "ownerEarningKurus", "validRentals"]),
      series: zamanSerisi(k.veri, d),
      // Depozito ve hak ediş ŞU ANKİ durumdur, dönem filtresinden bağımsızdır; sentetik veride bu kayıtlar yoktur
      deposits: k.ad !== "synthetic" ? st.depozito.all().map((x) => ({ status: x.status, count: x.n, amountKurus: x.tutar, capturedKurus: x.kesilen })) : null,
      payouts: k.ad !== "synthetic" ? st.hakEdis.all().map((x) => ({ status: x.status, count: x.n, amountKurus: x.tutar, fromDepositKurus: x.depozitodan })) : null,
      reconciliation: k.ad !== "synthetic" ? mutabakat(k.ad === "web" ? k : crm.kaynakAl("web")) : null,
      refunds: iadeDonemleri(k, d),
      coupons: k.ad !== "synthetic" ? ctx.kampanya?.maliyet({ bas: d.bas, bit: d.bit }) ?? null : null,
    };
  });

  /**
   * İadenin iki tarihi (docs/kpi-tanimlari.md §İade dönemi). Kural: iade, kiralamanın TAMAMLANDIĞI dönemin netinden düşer.
   * Bu tablo yalnız bilgi verir; tutarlar nete bir daha düşülmez. Ay kapandıktan sonra yapılan iade o ayın netini
   * geriye dönük değiştirir: restates = true.
   */
  function iadeDonemleri(k, d) {
    const ay = (gun) => gun.slice(0, 7);
    const icinde = (gun) => Boolean(gun) && gun >= d.bas && gun <= d.bit;
    const iadeli = k.veri.rentals.filter((r) => r.refund > 0 && r.completedAt && (d.kanal === "all" || r.channel === d.kanal));
    const satir = (r) => {
      const iadeGunu = r.refundedAt ? trGunu(r.refundedAt) : null;
      return {
        rentalId: r.id, reference: r.reference, title: r.title, kind: r.net === 0 ? "full" : "partial", amountKurus: r.refund,
        completedDay: r.day, refundedAt: r.refundedAt, refundDay: iadeGunu, refundMonth: iadeGunu ? ay(iadeGunu) : null,
        deductedInPeriod: r.valid && icinde(r.day), restates: Boolean(iadeGunu) && ay(iadeGunu) > ay(r.day),
      };
    };
    const satirlar = iadeli.map(satir);
    const topla = (l) => ({ count: l.length, amountKurus: l.reduce((t, x) => t + x.amountKurus, 0) });
    const dusulen = satirlar.filter((x) => x.deductedInPeriod);
    const gerceklesen = satirlar.filter((x) => icinde(x.refundDay));
    return {
      rule: "completion_period",
      deductedInPeriod: topla(dusulen),
      fullRefundsCompletedInPeriod: topla(satirlar.filter((x) => x.kind === "full" && icinde(x.completedDay))),
      occurredInPeriod: { ...topla(gerceklesen), fromEarlierPeriods: topla(gerceklesen.filter((x) => x.completedDay < d.bas)) },
      afterPeriodClose: topla(dusulen.filter((x) => x.refundDay && x.refundDay > d.bit)),
      rows: [...new Map([...dusulen, ...gerceklesen].map((x) => [x.rentalId, x])).values()].sort((a, b) => (b.refundedAt ?? "").localeCompare(a.refundedAt ?? "")).slice(0, 50),
    };
  }

  /** CRM ölçüleri ile ödeme defterinin (ledger_entries) karşılaştırması. Defter değiştirilemez kayıttır. */
  function mutabakat(k) {
    const d = new Map();
    for (const x of st.defter.all()) d.set(x.rental_id, { ...(d.get(x.rental_id) ?? {}), [x.kind]: x.t });
    const g = (id, t) => d.get(id)?.[t] ?? 0;
    const farklar = [];
    const kupon = ctx.kampanya?.defterler() ?? new Map(); // bütçenin karşıladığı kısım kampanya defterinde
    const ornek = new Set(st.odemesizOrnek.all().map((x) => x.id));
    let ornekSayisi = 0;
    const grup = { valid: { rentals: 0, netKurus: 0, commissionKurus: 0 }, notCompleted: { rentals: 0, netKurus: 0, commissionKurus: 0 }, cancelled: { rentals: 0, netKurus: 0, commissionKurus: 0 } };
    for (const r of k.veri.rentals) {
      if (!d.has(r.id)) {
        if (r.valid && ornek.has(r.id)) ornekSayisi += 1;
        else if (r.valid) farklar.push({ rentalId: r.id, problem: "Geçerli kiralamanın defter kaydı yok" });
        continue;
      }
      const net = g(r.id, "rent_charged") - g(r.id, "refund") + (kupon.get(r.id)?.net ?? 0);
      const kom = g(r.id, "commission") - g(r.id, "commission_reversal") + (kupon.get(r.id)?.commission ?? 0);
      const x = grup[r.valid ? "valid" : r.status === "cancelled" ? "cancelled" : "notCompleted"];
      x.rentals += 1;
      x.netKurus += net;
      x.commissionKurus += kom;
      if (r.valid && (net !== r.net || kom !== r.commission)) farklar.push({ rentalId: r.id, problem: "Net tutar ya da komisyon defterle uyuşmuyor", ledgerNetKurus: net, crmNetKurus: r.net });
    }
    return { matched: farklar.length === 0, groups: grup, samplesWithoutPayment: ornekSayisi, differenceTotal: farklar.length, differences: farklar.slice(0, 20) }; // liste kısa tutulur, sayı tamdır
  }

  /* =========================== Müşteri hizmetleri =========================== */

  /** Kaynağın "şimdi"si: sentetik veri kapsamının sonunda durur (donmuş veri, gerçek saatle "gecikmiş" görünmez). */
  const kaynakAni = (k) => {
    const n = nowIso();
    if (k.ad !== "synthetic") return n;
    const son = new Date(Date.parse(`${gunEkle(k.kapsam.bit, 1)}T00:00:00+03:00`) - 1).toISOString();
    return son < n ? son : n;
  };

  function slaDurumu(t, simdi = nowIso()) {
    if (!t.firstResponseDueAt) return "unmeasured";
    if (t.firstResponseAt) return t.firstResponseAt <= t.firstResponseDueAt ? "met" : "missed";
    if (["resolved", "closed"].includes(t.status)) return "unmeasured"; // yanıtsız kapandı: ilk yanıt yok
    return t.firstResponseDueAt < simdi ? "overdue" : "waiting";
  }

  app.get("/crm/service", { preHandler: PERSONEL, schema: sorgu(DONEM) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const d = donemAl(req.query, k);
    const t = k.veri.tickets.filter((x) => d.kanal === "all" || x.channel === d.kanal);
    const donemde = t.filter((x) => trGunu(x.createdAt) >= d.bas && trGunu(x.createdAt) <= d.bit);
    const sla = { met: 0, missed: 0, overdue: 0, waiting: 0, unmeasured: 0 };
    const an = kaynakAni(k);
    for (const x of donemde) sla[slaDurumu(x, an)] += 1;
    const olculen = sla.met + sla.missed + sla.overdue;
    const i = st.iletisimOzet.get();
    return {
      ...kapsamDis(k),
      ...olculer(k, d, ["openTickets", "avgFirstResponseHours", "avgResolutionHours"]),
      created: donemde.length, reopened: donemde.filter((x) => x.reopened > 0).length,
      sla: { ...sla, rate: olculen ? Math.round((sla.met * 1000) / olculen) / 10 : null },
      firstResponseMeasured: k.ad !== "synthetic" || k.veri.tickets.some((x) => x.firstResponseAt),
      contact: k.ad !== "synthetic" ? { total: i.total, new: i.yeni ?? 0, inProgress: i.incelenen ?? 0, resolved: i.cozulen ?? 0, unread: i.okunmamis ?? 0, avgResolutionHours: i.cozum_saat === null ? null : Math.round(i.cozum_saat * 10) / 10 } : null,
    };
  });

  const TALEP_DURUM = ["open", "in_progress", "waiting_user", "resolved", "closed"];
  app.get(
    "/crm/service/tickets",
    { preHandler: PERSONEL, schema: sorgu({ page: sayfaSemasi, source: KAYNAK, q: metin(100), status: secim("unresolved", ...TALEP_DURUM), stage: secim("waiting", "processing", ...Object.keys(TALEP_ASAMALARI)), category: metin(60), priority: secim("urgent", "high", "normal", "low"), assigned: secim("me", "none"), sla: secim("met", "missed", "overdue", "waiting", "unmeasured"), resolution: secim("within", "approaching", "breached", "completed", "unmeasured"), from: GUN, to: GUN, sort: secim("priority", "created"), dir: secim("asc", "desc") }) },
    async (req) => {
      const q = req.query;
      const k = crm.kaynakAl(q.source ?? "web");
      const ad = adHaritasi();
      const onem = { urgent: 4, high: 3, normal: 2, low: 1 };
      const s = talepSuzgeci(q, k, req.user.id, ad);
      const liste = k.veri.tickets.filter((t) => s.uyar(t) && (!q.category || konuUyar(t.category, q.category)) && (!q.from || trGunu(t.createdAt) >= q.from) && (!q.to || trGunu(t.createdAt) <= q.to)).map(s.ekle);
      const sirali = q.sort === "created" ? sirala(liste, (t) => t.createdAt, q.dir ?? "desc") : sirala(sirala(liste, (t) => t.createdAt, "asc"), (t) => onem[t.priority], q.dir ?? "desc");
      return {
        source: k.ad, categoryNames: [...new Set(k.veri.tickets.map((t) => konuAdi(t.category)))].sort((a, b) => a.localeCompare(b, "tr")),
        ...sayfala("tickets", sirali, q.page, (t) => ({
          id: t.id, source: t.source ?? k.ad, reference: t.reference, subject: t.subject, category: t.category, customer: kisiDis(ad.get(t.customerId)), contactName: t.contactName ?? null, email: ad.get(t.customerId)?.email ?? null, priority: t.priority, status: t.status, ...asamaDis(talepAsamasi(t)), assignee: t.assignee, createdAt: t.createdAt,
          firstResponseAt: t.firstResponseAt, firstResponseDueAt: t.firstResponseDueAt, resolvedAt: t.resolvedAt, reopened: t.reopened, sla: t.sla,
          slaTargets: t.slaTargets, // P18-D6: ilk yanıt ve çözüm hedefi ayrı
        })),
      };
    },
  );
  /** Tarih ve konu dışındaki talep süzgeci; liste ve göstergeler ortak kullanır. */
  function talepSuzgeci(q, k, benId, ad = adHaritasi()) {
    const ara = sade(q.q);
    const simdi = kaynakAni(k);
    const ekle = (t) => ({ ...t, sla: slaDurumu(t, simdi), slaTargets: slaOzeti(t, simdi) });
    const uyar = (t) => (!q.stage || (ASAMA_KUMESI[q.stage] ?? [q.stage]).includes(talepAsamasi(t))) && (!q.status || (q.status === "unresolved" ? !["resolved", "closed"].includes(t.status) : t.status === q.status)) && (!q.priority || t.priority === q.priority)
      && (!q.assigned || (q.assigned === "me" ? t.assigneeId === benId : t.assigneeId === null)) && (!q.sla || slaDurumu(t, simdi) === q.sla) && (!q.resolution || slaOzeti(t, simdi).resolution.state === q.resolution)
      && (!ara || sade(t.subject).includes(ara) || sade(t.reference).replace("#", "") === ara.replace("#", "") || sade(ad.get(t.customerId)?.name).includes(ara) || sade(ad.get(t.customerId)?.email).includes(ara));
    return { uyar, ekle };
  }
  app.get("/crm/service/history", { preHandler: PERSONEL, schema: sorgu({ ticket: KIMLIK.properties.id, contact: KIMLIK.properties.id }) }, async (req) => ({
    events: st.gecmis.all(req.query.ticket ? Number(req.query.ticket) : null, req.query.contact ? Number(req.query.contact) : null)
      .map((e) => ({ from: e.from_status, to: e.to_status, note: e.note, backfilled: e.is_backfill === 1, at: e.created_at })),
  }));

  /* =========================== Analitik =========================== */

  app.get("/crm/analytics", { preHandler: ANALITIK, schema: sorgu(DONEM) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const d = donemAl(req.query, k);
    return {
      ...kapsamDis(k),
      ...olculer(k, d, ["avgRentalKurus", "repeatRate", "repeatRenters", "activeRenters", "avgResolutionHours", "avgFirstResponseHours"]),
      breakdown: kirilim(k.veri, d), series: zamanSerisi(k.veri, d),
    };
  });

  const refAl = (k, referans) => {
    const ref = referans ?? k.kapsam.bit;
    if (!gecerliTarih(ref) || ref < k.kapsam.bas || ref > k.kapsam.bit) throw new AppError(400, "VALIDATION", "Referans tarihi veri kapsamı içinde olmalı.", { asOf: `${k.kapsam.bas} – ${k.kapsam.bit}` });
    return ref;
  };
  const rfmAl = (k, referans, pencere = RFM_DONEM_GUN) => {
    const ref = refAl(k, referans);
    const musteri = crm.musteriler().filter((m) => (k.ad === "all" || (k.ad === "synthetic") === (m.source === "synthetic")) && trGunu(m.createdAt) <= ref);
    return { ref, ozet: rfmOzeti(rfmHesapla(k.veri.rentals, ref, pencere), musteri.length) };
  };
  // P18-E2: gözlem penceresi 90 / 180 / 365 gün (varsayılan 365). Pencere F ve M'yi değiştirir, R'yi değiştirmez.
  app.get("/crm/rfm", { preHandler: ANALITIK, schema: sorgu({ source: KAYNAK, asOf: GUN, window: secim(...RFM_PENCERELER.map(String)) }) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const pencere = Number(req.query.window ?? RFM_DONEM_GUN);
    const { ref, ozet } = rfmAl(k, req.query.asOf, pencere);
    return { ...kapsamDis(k), asOf: ref, windowDays: pencere, windowOptions: RFM_PENCERELER, defaultWindowDays: RFM_DONEM_GUN, thresholds: RFM_ESIK, ...ozet };
  });
  app.get("/crm/cohorts", { preHandler: ANALITIK, schema: sorgu({ source: KAYNAK }) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    return { ...kapsamDis(k), ...kohortHesapla(k.veri.rentals, k.kapsam) };
  });

  /* ---------- P18-E: segment karşılaştırması, pasifleşme sinyali, geliştirme ölçüleri ---------- */

  // E3: yalnız sentetik (web müşterisine kampanya gönderilmiyor). Maliyet isteğe bağlı, saklanmaz; kişi başı teklif maliyeti, kuruş.
  app.get("/crm/analytics/segments", { preHandler: ANALITIK, schema: sorgu({ campaign: KIMLIK.properties.id, offerCostKurus: { type: "string", pattern: "^(0|[1-9][0-9]{0,8})$" } }) }, async (req) => {
    const k = crm.kaynakAl("synthetic");
    const p = performans();
    const kampanyalar = p.campaigns.filter((c) => c.start >= k.kapsam.bas && c.start <= k.kapsam.bit).map((c) => ({ id: c.id, name: c.name, channel: c.channel, start: c.start, end: c.end }));
    if (!kampanyalar.length) return { ...kapsamDis(k), campaigns: [], comparison: null, returnDays: DONUS_GUN };
    const secilen = req.query.campaign ? kampanyalar.find((c) => c.id === Number(req.query.campaign)) : [...kampanyalar].filter((c) => gunEkle(c.start, DONUS_GUN - 1) <= k.kapsam.bit).at(-1) ?? kampanyalar.at(-1);
    if (!secilen) throw new AppError(404, "NOT_FOUND", "Kampanya bulunamadı.");
    const comparison = segmentKarsilastirmasi({
      rentals: k.veri.rentals, campaign: secilen, events: st.synOlaylar.all(k.dataset.id).map((e) => ({ id: e.id, campaignId: e.campaign_id, customerId: e.customer_id, kind: e.kind, at: e.occurred_at })),
      consents: st.synTumIzinler.all(k.dataset.id).map((z) => ({ id: z.id, customerId: z.customer_id, channel: z.channel, granted: z.granted === 1, createdAt: z.created_at })),
      kapsamBit: k.kapsam.bit, teklifMaliyetiKurus: req.query.offerCostKurus === undefined ? null : Number(req.query.offerCostKurus),
    });
    return { ...kapsamDis(k), campaigns: kampanyalar, campaign: secilen, returnDays: DONUS_GUN, comparison };
  });

  // E4: toplu sayılar herkese (analitik rolü); kişi listesi yalnız yöneticiye (pazarlama kişi listesi görmez)
  app.get("/crm/analytics/churn", { preHandler: ANALITIK, schema: sorgu({ source: KAYNAK, asOf: GUN }) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const ref = refAl(k, req.query.asOf);
    const p = pasiflesmeSinyali(k.veri.rentals, ref);
    const rfm = rfmHesapla(k.veri.rentals, ref);
    const segmentler = RFM_SEGMENTLER.map((s) => {
      const l = p.customers.filter((c) => rfm.get(c.customerId)?.segment === s.code);
      return { code: s.code, label: s.label, customers: l.length, late: l.filter((c) => c.state === "late").length, signal: l.filter((c) => c.state === "signal").length };
    });
    const yonetici = rolVar(req.user.roles, YETENEK_ROLLERI.churnPersons.roles);
    const ad = yonetici ? adHaritasi() : null;
    const liste = yonetici
      ? p.customers.filter((c) => c.state === "signal" || c.state === "late").sort((a, b) => b.ratio - a.ratio || a.customerId - b.customerId).slice(0, 50)
          .map((c) => ({ ...c, customer: kisiDis(ad.get(c.customerId)), segment: rfm.get(c.customerId)?.segment ?? null }))
      : null;
    return { ...kapsamDis(k), asOf: ref, rule: PASIF_KURAL, categories: p.categories, summary: p.summary, segments: segmentler, customers: liste, customersHidden: !yonetici };
  });

  // E5: dönem süzgeciyle aynı kurallar
  app.get("/crm/analytics/growth", { preHandler: ANALITIK, schema: sorgu(DONEM) }, async (req) => {
    const k = crm.kaynakAl(req.query.source ?? "web");
    const d = donemAl(req.query, k);
    return { ...kapsamDis(k), period: { start: d.bas, end: d.bit, channel: d.kanal }, complementRules: TAMAMLAYICI, ...gelistirmeOlculeri(k.veri, d, k.ad) };
  });

  /* =========================== Pazarlama =========================== */

  function performans() {
    const k = crm.kaynakAl("synthetic");
    return kampanyaPerformansi({
      campaigns: st.synKampanyalar.all(k.dataset.id).map((c) => ({ id: c.id, name: c.name, channel: c.channel, start: c.start_date, end: c.end_date, plannedBudgetKurus: c.budget_kurus, status: c.status })),
      events: st.synOlaylar.all(k.dataset.id).map((e) => ({ id: e.id, campaignId: e.campaign_id, customerId: e.customer_id, kind: e.kind, at: e.occurred_at, rentalId: e.rental_id })),
      consents: st.synTumIzinler.all(k.dataset.id).map((z) => ({ id: z.id, customerId: z.customer_id, channel: z.channel, granted: z.granted === 1, createdAt: z.created_at })),
      rentals: k.veri.rentals,
    });
  }
  app.get("/crm/campaigns/performance", { preHandler: ANALITIK }, async () => ({
    ...kapsamDis(crm.kaynakAl("synthetic")), attributionWindowDays: ATIF_GUN, campaigns: performans().campaigns,
    roi: null, roiReason: "Gerçek harcama kaydı yok; planlanan bütçe harcama sayılmaz. Bu yüzden ROI hesaplanmaz.",
  }));

  /** Açık uyuşmazlığın iki tarafı, yanıt bekleyen kesinti teklifi ve çözülmemiş hasar talebi olan üyeler (kullanıcı no). */
  const temasSorgusu = db.prepare(`
    SELECT renter_id AS id FROM rentals WHERE dispute_status = 'open' UNION SELECT owner_id FROM rentals WHERE dispute_status = 'open'
    UNION SELECT r.renter_id FROM deposit_claims c JOIN rentals r ON r.id = c.rental_id WHERE c.status = 'proposed'
    UNION SELECT r.owner_id FROM deposit_claims c JOIN rentals r ON r.id = c.rental_id WHERE c.status = 'proposed'
    UNION SELECT user_id FROM support_tickets WHERE category = 'damage' AND status NOT IN ('resolved', 'closed') AND user_id IS NOT NULL`);
  ctx.temasKapali = () => new Set(temasSorgusu.all().map((x) => x.id));

  /** Hedef kitle: yalnız SAYI. Kişi listesi pazarlamaya verilmez. Kayıtlı izin yoksa izin yok sayılır. */
  ctx.crmKitle = ({ source, segment, rfmSegment, channel }) => {
    if (source === "all") { // her kaynağın izin kaydı ayrı tabloda; sayılar toplanır
      const l = ["web", ...(crm.sentetikVar() ? ["synthetic"] : [])].map((s) => ctx.crmKitle({ source: s, segment, rfmSegment, channel }));
      const t = (a) => l.reduce((n, x) => n + x[a], 0);
      return { segmentSize: t("segmentSize"), reachable: t("reachable"), suppressed: t("suppressed") };
    }
    const k = crm.kaynakAl(source);
    const ref = k.kapsam.bit;
    const ilk = new Map();
    for (const r of k.veri.rentals) if (r.valid && (!ilk.has(r.renterId) || r.day < ilk.get(r.renterId))) ilk.set(r.renterId, r.day);
    const kosul = {
      all: () => true, active_renters: (m) => m.lastRentalDay >= gunEkle(ref, -90), new_renters: (m) => ilk.get(m.id) >= gunEkle(ref, -30), at_risk: (m) => m.lastRentalDay && m.lastRentalDay < gunEkle(ref, -90),
      owners: (m) => ["owner", "both"].includes(m.kind) && m.listingCount > 0, never_rented: (m) => !m.lastRentalDay,
    }[segment];
    const kitle = crm.musteriler().filter((m) => (source === "synthetic" ? m.source === "synthetic" : m.userId !== null) && m.status === "active" && kosul(m) && (!rfmSegment || m.segment === rfmSegment));
    const izinli = source === "synthetic"
      ? (() => { const s = new Map(); for (const z of st.synTumIzinler.all(k.dataset.id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))) if (z.channel === channel) s.set(z.customer_id, z.granted === 1); return (m) => s.get(m.id) === true; })()
      : (m) => channel === "in_app" || st.webSonIzin.get(m.userId, `marketing_${channel}`)?.granted === 1;
    // Çözülmemiş uyuşmazlığı ya da hasar talebi olan müşteriye pazarlama teması önerilmez (yalnız sayı döner)
    const kapali = source === "web" ? ctx.temasKapali() : null;
    const uygun = kitle.filter(izinli);
    const reachable = kapali ? uygun.filter((m) => !kapali.has(m.userId)).length : uygun.length;
    return { segmentSize: kitle.length, reachable, suppressed: uygun.length - reachable };
  };

  const simDis = (s) => ({ id: s.id, createdAt: s.created_at, author: s.author, ...JSON.parse(s.result_json) });
  app.get("/crm/campaigns/:id/simulations", { preHandler: ANALITIK, schema: { params: KIMLIK } }, async (req) => ({ simulations: st.simler.all(Number(req.params.id)).map(simDis) }));
  app.post("/crm/campaigns/:id/simulations", { preHandler: PAZARLAMA, schema: { params: KIMLIK } }, async (req, reply) => {
    const c = st.kampanya.get(Number(req.params.id));
    if (!c) throw notFound("Kampanya bulunamadı.");
    if (c.status === "archived") throw new AppError(409, "CAMPAIGN_ARCHIVED", "Arşivlenen kampanya için simülasyon çalıştırılamaz.");
    const k = crm.kaynakAl("synthetic");
    const kitle = ctx.crmKitle({ source: "all", segment: c.segment, rfmSegment: c.rfm_segment, channel: c.channel });
    const d = donemOlculeri(k.veri, { bas: k.kapsam.bas, bit: k.kapsam.bit });
    const sonuc = kampanyaSimulasyonu({ audience: kitle.segmentSize - kitle.suppressed, permitted: kitle.reachable, channel: c.channel, performance: performans().campaigns, avgRentalKurus: d.avgRentalKurus, commissionBp: k.dataset.commission_bp });
    st.simEkle.run(c.id, k.dataset.id, JSON.stringify({ synthetic: true, channel: c.channel, ...sonuc, suppressed: kitle.suppressed, plannedBudgetKurus: c.budget_kurus, roi: null }), req.user.id, nowIso());
    audit(db, { actorUserId: req.user.id, action: "campaign.simulated", targetType: "campaign", targetId: c.id });
    return reply.code(201).send({ simulations: st.simler.all(c.id).map(simDis) });
  });

  /* =========================== Sistem =========================== */

  app.get("/crm/system", { preHandler: YONETICI }, async () => {
    const syn = crm.sentetikVar();
    return {
      commission: { currentBp: config.commissionRateBp, history: db.prepare("SELECT commission_rate_bp AS bp, count(*) AS n, min(created_at) AS ilk, max(created_at) AS son FROM rentals GROUP BY 1 ORDER BY ilk").all().map((x) => ({ bp: x.bp, rentals: x.n, firstAt: x.ilk, lastAt: x.son })) },
      customersBySource: db.prepare("SELECT source, count(*) AS n FROM crm_customers WHERE source <> 'synthetic' OR dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1) GROUP BY source ORDER BY source").all().map((x) => ({ source: x.source, count: x.n })),
      dataset: syn ? kapsamDis(crm.kaynakAl("synthetic")) : null,
      quality: crmKalite(db, crm, syn),
      // Bütün sentetik sürümler: eski sürüm silinmez, yalnız referans olan göstergelere girer
      datasets: config.nodeEnv === "production" ? [] : veriSetleri(db).map((d) => {
        const q = sentetikDenetim(db, d.id);
        return {
          id: d.id, code: d.code, label: d.label, isReference: d.is_reference === 1, seed: d.seed, contentSha256: d.content_sha256, loadedAt: d.loaded_at,
          scope: { start: d.scope_start, end: d.scope_end }, profile: veriProfili(db, d.id),
          checks: { pass: q.filter((x) => x.status === "pass").length, fail: q.filter((x) => x.status === "fail").length, notRun: q.filter((x) => x.status === "not_run").length },
        };
      }),
      staff: st.ekip.all().map((u) => ({ id: u.id, name: u.name, status: u.status, roles: u.roles.split(","), lastLoginAt: u.last_login_at })),
    };
  });
}
