/* =====================================================================
   CRM veri erişimi (backend/lib/crm-veri.js) · P16
   ---------------------------------------------------------------------
   crm_v_* görünümlerinden olguları okur. Kaynaklar KARIŞTIRILMAZ:
     web        web sitesinden gelen kayıtlar (ekibin CRM'de eklediği müşteriler dahil), dönem bugüne kadar
     synthetic  ders veri seti (2026-01-01 – 2026-10-31); development ortamında devamıyla birlikte bugüne kadar
                (database/crm-canli.js)
   Sentetik veri, son değişiklik anına kadar bellekte tutulur. Web kaydı her istekte yeniden okunur.
   ===================================================================== */

import { asamaDis } from "./kiralama-akis.js";
import { referansVeriSeti } from "../../database/crm-sentetik.js";
import { sentetikIlerlet } from "../../database/crm-canli.js";
import { rfmHesapla } from "./crm-metrik.js";
import { bugunTR, gunEkle } from "./tarih.js";
import { AppError } from "./util.js";

/** ISO an → Türkiye günü. Türkiye 2016'dan beri kesintisiz UTC+3'tür. */
/** Sentetik talebin ilk yanıt hedefi (saat): sitedeki yüksek / normal / düşük öncelik hedefleri. */
export const SYN_ILK_YANIT_SAAT = Object.freeze({ high: 24, normal: 48, low: 72 });

export const trGunu = (iso) => new Date(Date.parse(iso) + 3 * 3600 * 1000).toISOString().slice(0, 10);

/** Ayrılmış alan adları (RFC 2606/6761): gerçek kişiye ait olamaz. */
export const testAdresi = (email) => /@(?:[a-z0-9-]+\.)*(?:test|example|invalid|localhost)$|@(?:[a-z0-9-]+\.)*example\.(?:com|net|org)$/i.test(email ?? "");

/**
 * Birleşik görünümde ("all") ders kayıtlarının kiralama, talep ve ilan numaraları bu kadar kaydırılır.
 * İki tablonun numaraları çakışır (web 5 ve ders 5 ayrı kayıttır); kaydırma yalnız okurken yapılır, veritabanı değişmez.
 */
export const DERS_NO = 1_000_000_000;
export const dersMi = (id) => Number(id) > DERS_NO;
// Üretici, kişileri ve ilanları ayırmak için ada numara ekler ("Elif Kaya (sentetik 12)", "Uyku tulumu · Elif 2"); CRM'de gösterilmez
export const dersAdi = (ad) => ad?.replace(/ \(sentetik \d+\)$/, "") ?? ad;
export const dersBasligi = (b) => b?.replace(/ · [^·]+$/, "") ?? b;
const kaydir = (id) => (id === null || id === undefined ? id : id + DERS_NO);
const isaretle = (veri, source) => {
  const no = source === "synthetic" ? kaydir : (id) => id;
  return {
    rentals: veri.rentals.map((r) => ({ ...r, id: no(r.id), source, items: r.items.map((i) => ({ ...i, listingId: no(i.listingId) })) })),
    tickets: veri.tickets.map((t) => ({ ...t, id: no(t.id), rentalId: no(t.rentalId), source })),
  };
};

/** 0046 uygulanmış mı? Uygulanmadan da sunucu açılır; kayıt yöntemi boş görünür. */
export const kayitYontemiVar = (db) => db.prepare("SELECT count(*) AS n FROM pragma_table_info('users') WHERE name = 'signup_method'").get().n === 1;
export const YONTEM_ADLARI = { google: "Google", email: "E-posta" };

/** Müşterinin hesap durumu: giriş yapabilen hesap Aktif; askıdaki, doğrulanmamış ya da kapatılmış kayıt Pasif (neden ayrıca yazılır). */
export function hesapDurumu(m) {
  const neden = m.status === "suspended" ? "Askıya alındı" : m.status === "inactive" ? "Kayıt kapalı" : m.userId && !m.emailVerified ? "E-posta doğrulanmadı" : null;
  return { accountState: neden ? "passive" : "active", accountLabel: neden ? "Pasif" : "Aktif", accountNote: neden };
}

export function crmVeri(db, config) {
  const st = {
    kiralamalar: db.prepare(`SELECT * FROM crm_v_rentals WHERE source = ? ORDER BY id`),
    kalemler: db.prepare(`SELECT * FROM crm_v_rental_items WHERE source = ? ORDER BY rental_id, listing_id`),
    webTalepler: db.prepare(`SELECT t.*, k.id AS customer_id, p.display_name AS assignee,
                                    (SELECT count(*) FROM service_status_events e WHERE e.ticket_id = t.id AND e.from_status = 'resolved' AND e.to_status <> 'closed') AS reopened
                               FROM support_tickets t LEFT JOIN crm_customers k ON k.user_id = t.user_id LEFT JOIN profiles p ON p.user_id = t.assigned_to ORDER BY t.id`),
    synTalepler: db.prepare(`SELECT t.*, r.channel FROM crm_syn_tickets t LEFT JOIN crm_syn_rentals r ON r.id = t.rental_id WHERE t.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1) ORDER BY t.id`),
    musteriler: db.prepare(`
      SELECT k.id, k.source, k.user_id, k.external_ref, k.customer_kind, k.acquisition_channel, k.version, k.created_at, k.updated_at,
             coalesce(p.display_name, k.display_name) AS name, coalesce(u.email, k.email) AS email,
             CASE WHEN u.id IS NOT NULL THEN p.city ELSE k.city END AS city, CASE WHEN u.id IS NOT NULL THEN p.district ELSE k.district END AS district,
             CASE WHEN u.id IS NOT NULL THEN u.status ELSE k.status END AS status, u.is_demo, ${kayitYontemiVar(db) ? "u.signup_method" : "NULL AS signup_method"}, u.email_verified_at, u.last_login_at, p.updated_at AS profile_updated_at, p.avatar_path,
             (SELECT count(*) FROM listings l WHERE l.owner_id = k.user_id AND l.deleted_at IS NULL)
               + (SELECT count(*) FROM crm_syn_listings s WHERE s.owner_customer_id = k.id) AS listing_count,
             coalesce((SELECT max(l.created_at) FROM listings l WHERE l.owner_id = k.user_id AND l.deleted_at IS NULL), (SELECT max(s.created_at) FROM crm_syn_listings s WHERE s.owner_customer_id = k.id)) AS last_listing_at
        FROM crm_customers k LEFT JOIN users u ON u.id = k.user_id LEFT JOIN profiles p ON p.user_id = k.user_id
       WHERE (u.id IS NULL OR u.status <> 'deleted') AND NOT EXISTS (SELECT 1 FROM user_roles ro WHERE ro.user_id = k.user_id)
         AND (k.source <> 'synthetic' OR k.dataset_id = (SELECT id FROM crm_datasets WHERE is_reference = 1)) -- eski sentetik sürümler saklanır, listelenmez
       ORDER BY k.id`),
    // P18-C: arşiv durumu, her müşterinin en son arşiv olayı
    arsiv: db.prepare(`SELECT e.customer_id, e.action, e.reason, e.created_at FROM crm_customer_archive_events e
                        WHERE e.id = (SELECT max(id) FROM crm_customer_archive_events x WHERE x.customer_id = e.customer_id)`),
    istekKaynagi: db.prepare("SELECT * FROM rentals"), // P17: site formu mu, asistan mı; 0044: ekibin iki ara aşaması
    ilkGun: db.prepare("SELECT min(created_at) AS t FROM users"),
  };
  let onbellek = null; // { sha, veri }

  function oku(kaynak) {
    const kalem = new Map();
    for (const i of st.kalemler.all(kaynak)) {
      if (!kalem.has(i.rental_id)) kalem.set(i.rental_id, []);
      kalem.get(i.rental_id).push({ listingId: i.listing_id, title: kaynak === "synthetic" ? dersBasligi(i.title) : i.title, category: i.category, gross: i.gross_kurus, discount: i.discount_kurus, refund: i.refund_kurus, net: i.net_kurus, commission: i.commission_kurus });
    }
    const istek = new Map(kaynak === "web" ? st.istekKaynagi.all().map((r) => [r.id, r]) : []);
    const rentals = st.kiralamalar.all(kaynak).map((r) => {
      const items = kalem.get(r.id) ?? [];
      const t = (a) => items.reduce((x, i) => x + i[a], 0);
      const net = t("net");
      return {
        id: r.id, reference: r.reference, renterId: r.renter_customer_id, ownerId: r.owner_customer_id, channel: r.channel, requestSource: istek.get(r.id)?.request_source ?? null,
        reviewAt: istek.get(r.id)?.review_started_at ?? null, returnAskedAt: istek.get(r.id)?.return_requested_at ?? istek.get(r.id)?.return_owner_at ?? istek.get(r.id)?.return_renter_at ?? null, status: r.status,
        paymentStatus: r.payment_status, dispute: r.dispute_status, start: r.start_date, end: r.end_date, createdAt: r.created_at, completedAt: r.completed_at,
        decision: r.decision, decidedAt: r.decided_at, cancelledBy: r.cancelled_by, refundedAt: r.refunded_at,
        day: r.completed_at ? trGunu(r.completed_at) : null, valid: Boolean(r.is_settled) && net > 0 && Boolean(r.completed_at),
        gross: t("gross"), discount: t("discount"), refund: t("refund"), net, commission: t("commission"), items,
        title: items.map((i) => i.title).join(" + ") || "—",
      };
    });
    const tickets = kaynak === "web"
      ? st.webTalepler.all().map((t) => ({
          id: t.id, reference: `#${t.id}`, customerId: t.customer_id, rentalId: t.rental_id, channel: t.rental_id ? "web" : null, category: t.category, priority: t.priority,
          status: t.status, subject: t.subject, assignee: t.assignee, assigneeId: t.assigned_to, createdAt: t.created_at, firstResponseAt: t.first_response_at,
          firstResponseDueAt: t.first_response_due_at, resolvedAt: t.resolved_at, updatedAt: t.updated_at, reopened: t.reopened,
          awaitingReplyAt: t.awaiting_reply_at ?? null, contactName: t.contact_name ?? null, // 0045
        }))
      : st.synTalepler.all().map((t) => ({
          id: t.id, reference: t.external_ref, customerId: t.customer_id, rentalId: t.rental_id, channel: t.channel, category: t.category, priority: t.priority,
          status: t.status, subject: `${t.category} talebi`, assignee: null, assigneeId: null, createdAt: t.created_at, firstResponseAt: t.first_response_at,
          // Hedef, sitedeki öncelik kuralıyla aynı; sürüm 1'de ilk yanıt anı olmadığı için ölçülmez
          firstResponseDueAt: t.first_response_at === null && t.status === "resolved" ? null : new Date(Date.parse(t.created_at) + SYN_ILK_YANIT_SAAT[t.priority] * 3600 * 1000).toISOString(),
          resolvedAt: t.resolved_at, updatedAt: t.resolved_at ?? t.created_at, reopened: 0,
        }));
    return { rentals, tickets };
  }

  /** Sentetik veriyi şu ana getirir (yalnız development; değişiklik yoksa yazmaz). */
  const ilerle = () => sentetikIlerlet(db, config);

  /** Kaynağın olguları + kapsamı + varsayılan dönemi. "all": CRM ekranlarının okuduğu birleşik görünüm. */
  function kaynakAl(ad) {
    if (ad === "all") {
      const web = kaynakAl("web");
      const syn = sentetikVar() ? kaynakAl("synthetic") : null;
      if (syn) onbellek.birlesik ??= isaretle(onbellek.veri, "synthetic");
      const w = isaretle(web.veri, "web");
      // Kapsam en eski kayda uzanır: hesap tablosundan önceki kiralamalar da dönem seçiminde görünür
      const ilk = [web.kapsam.bas, syn?.kapsam.bas, ...w.rentals.map((r) => trGunu(r.createdAt)), ...w.tickets.map((t) => trGunu(t.createdAt))].filter(Boolean).sort()[0];
      return {
        ad,
        veri: syn ? { rentals: [...w.rentals, ...onbellek.birlesik.rentals], tickets: [...w.tickets, ...onbellek.birlesik.tickets] } : w,
        kapsam: { bas: ilk, bit: [web.kapsam.bit, syn?.kapsam.bit].filter(Boolean).sort().at(-1) },
        dataset: syn?.dataset ?? null,
      };
    }
    if (ad === "synthetic") {
      ilerle();
      const ds = config.nodeEnv === "production" ? null : referansVeriSeti(db);
      if (!ds) throw new AppError(404, "SYNTHETIC_NOT_LOADED", "Sentetik ders verisi yüklü değil. Yüklemek için: npm run crm:seed");
      const sha = [ds.id, ds.content_sha256, ds.scope_end, ds.loaded_at].join("|");
      if (onbellek?.sha !== sha) onbellek = { sha, veri: oku("synthetic") };
      return { ad, veri: onbellek.veri, kapsam: { bas: ds.scope_start, bit: ds.scope_end }, dataset: ds };
    }
    const bugun = bugunTR();
    const ilk = st.ilkGun.get().t;
    return { ad: "web", veri: oku("web"), kapsam: { bas: ilk ? trGunu(ilk) : bugun, bit: bugun }, dataset: null };
  }

  const sentetikVar = () => config.nodeEnv !== "production" && Boolean(referansVeriSeti(db));

  /** Bütün müşteriler, kiralama özetleri ve RFM segmentiyle. Sentetik ve web kendi referans gününe göre puanlanır. */
  function musteriler() {
    const kaynaklar = [kaynakAl("web"), ...(sentetikVar() ? [kaynakAl("synthetic")] : [])];
    const ozet = new Map();
    const al = (id) => {
      if (!ozet.has(id)) ozet.set(id, { rentalTotal: 0, ticketCount: 0, lastActivityAt: null, rentedCount: 0, rentedOutCount: 0, validRentals: 0, validRentedOut: 0, netSpendKurus: 0, ownerEarningKurus: 0, ownerCommissionKurus: 0, firstRentalDay: null, lastRentalDay: null, lastOwnerDay: null });
      return ozet.get(id);
    };
    const islem = (o, ...anlar) => { for (const t of anlar) if (t && (!o.lastActivityAt || t > o.lastActivityAt)) o.lastActivityAt = t; };
    const rfm = new Map();
    for (const k of kaynaklar) {
      for (const t of k.veri.tickets) {
        const o = al(t.customerId);
        o.ticketCount += 1;
        islem(o, t.createdAt);
      }
      for (const r of k.veri.rentals) {
        const a = al(r.renterId);
        const b = al(r.ownerId);
        a.rentedCount += 1;
        b.rentedOutCount += 1;
        if (["approved", "confirmed", "in_progress", "completed"].includes(r.status)) a.rentalTotal += 1; // onaylanan, süren ve tamamlanan
        islem(a, r.createdAt, r.completedAt);
        islem(b, r.createdAt, r.completedAt);
        if (!r.valid) continue;
        a.validRentals += 1;
        a.netSpendKurus += r.net;
        if (!a.lastRentalDay || r.day > a.lastRentalDay) a.lastRentalDay = r.day;
        if (!a.firstRentalDay || r.day < a.firstRentalDay) a.firstRentalDay = r.day;
        b.ownerEarningKurus += r.net - r.commission;
        b.ownerCommissionKurus += r.commission;
        b.validRentedOut += 1;
        if (!b.lastOwnerDay || r.day > b.lastOwnerDay) b.lastOwnerDay = r.day;
      }
      for (const [id, x] of rfmHesapla(k.veri.rentals, k.kapsam.bit)) rfm.set(id, x);
    }
    const arsiv = new Map(st.arsiv.all().map((x) => [x.customer_id, x]));
    const refGun = { web: kaynaklar[0].kapsam.bit, synthetic: kaynaklar[1]?.kapsam.bit ?? null };
    return st.musteriler.all().map((m) => {
      const o = al(m.id);
      o.rentalIntervalDays = kiralamaAraligi(o);
      islem(o, m.last_listing_at);
      const ref = refGun[m.source === "synthetic" ? "synthetic" : "web"];
      const ya = yasamDurumu({ ...o, listingCount: m.listing_count, createdAt: m.created_at }, ref);
      const ar = arsiv.get(m.id);
      const kiralar = o.rentedCount > 0;
      const sahip = o.rentedOutCount > 0 || m.listing_count > 0;
      // Beyan edilen tür ile gözlenen davranış birleşir: aynı kişi hem kiralayan hem sahip olabilir
      const r = kiralar || ["renter", "both"].includes(m.customer_kind);
      const s = sahip || ["owner", "both"].includes(m.customer_kind);
      return {
        id: m.id, code: `BV-M${String(m.id).padStart(5, "0")}`, source: m.source, userId: m.user_id, externalRef: m.external_ref,
        name: (m.source === "synthetic" ? dersAdi(m.name) : m.name) ?? "Adsız hesap", email: m.email, city: m.city, district: m.district, status: m.status, kind: r && s ? "both" : r ? "renter" : s ? "owner" : "unknown",
        // Web kaydı da yerelde test olabilir: demo hesabı ya da ayrılmış alan adı
        testRecord: m.source === "synthetic" ? "synthetic" : m.is_demo ? "demo" : testAdresi(m.email) ? "test" : null,
        acquisitionChannel: m.acquisition_channel, emailVerified: Boolean(m.email_verified_at), lastLoginAt: m.last_login_at, listingCount: m.listing_count,
        createdAt: m.created_at, emailVerifiedAt: m.email_verified_at, signupMethod: m.signup_method, version: m.version, profileUpdatedAt: m.profile_updated_at, avatarPath: m.avatar_path,
        ...o, rfm: rfm.get(m.id) ?? null, segment: rfm.get(m.id)?.segment ?? "none",
        ...ya, referenceDay: ref,
        archived: ar?.action === "archive", archivedAt: ar?.action === "archive" ? ar.created_at : null, archiveReason: ar?.action === "archive" ? ar.reason : null,
      };
    });
  }

  return { kaynakAl, musteriler, sentetikVar, ilerle };
}

/* P18-C: müşteri yaşam durumu. RFM segmentinden AYRIDIR: RFM yalnız kiralayanın harcamasını puanlar,
   yaşam durumu kişinin iki rolündeki (kiracı, eşya sahibi) son işlemine bakar. Referans günü kaynağın kapsam sonudur. */
export const AKTIF_GUN = 90;
export const YENI_GUN = 30;
/**
 * P18-C4: kiracı olarak ortalama kiralama aralığı (gün).
 * İlk ve son geçerli kiralama günü arasındaki süre ÷ (geçerli kiralama − 1); ardışık aralıkların ortalamasıyla aynıdır.
 * Tek ya da hiç geçerli kiralamada hesaplanamaz (null). Tarih: RFM ve son kiralama ile aynı gün alanı (tamamlanma günü).
 */
export function kiralamaAraligi({ firstRentalDay, lastRentalDay, validRentals }) {
  if (!firstRentalDay || !lastRentalDay || validRentals < 2) return null;
  const gun = (Date.parse(lastRentalDay + "T00:00:00Z") - Date.parse(firstRentalDay + "T00:00:00Z")) / 864e5;
  return Math.round((gun / (validRentals - 1)) * 10) / 10;
}

export function yasamDurumu(o, ref) {
  if (!ref) return { lifecycle: "no_activity", activeRenter: false, activeOwner: false, isNew: false };
  const sinir = gunEkle(ref, -(AKTIF_GUN - 1)); // son 90 gün: ref dahil
  const activeRenter = Boolean(o.lastRentalDay && o.lastRentalDay >= sinir && o.lastRentalDay <= ref);
  const activeOwner = Boolean(o.lastOwnerDay && o.lastOwnerDay >= sinir && o.lastOwnerDay <= ref);
  const kayit = trGunu(o.createdAt);
  const isNew = kayit >= gunEkle(ref, -(YENI_GUN - 1)) && kayit <= ref;
  const islem = o.validRentals > 0 || o.validRentedOut > 0;
  const lifecycle = activeRenter || activeOwner ? "active" : isNew ? "new" : islem ? "passive"
    : o.rentedCount > 0 || o.rentedOutCount > 0 || o.listingCount > 0 ? "not_completed" : "no_activity";
  return { lifecycle, activeRenter, activeOwner, isNew };
}

/** CRM kiralama satırının aşaması; site ve ekip aynı kuralı kullanır (kiralama-akis.js › asama). */
export const kiraAsamasi = (r, bugun) => asamaDis({ status: r.status, end_date: r.end, review_started_at: r.reviewAt, return_requested_at: r.returnAskedAt }, bugun);
