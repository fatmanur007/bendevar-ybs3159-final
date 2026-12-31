/* =====================================================================
   Kiralama uçları (backend/routes/rentals.js) · P06 talep, P08 akış, P09 ödeme
   ---------------------------------------------------------------------
   POST /api/rentals                         talep gönder (kiracı)
   GET  /api/rentals/:id                     ayrıntı, tarihçe, izinli eylemler (iki taraf)
   POST /api/rentals/:id/withdraw            bekleyen talebi geri çek (kiracı)
   POST /api/rentals/:id/approve             talebi onayla → süreli hold (sahip)
   POST /api/rentals/:id/reject              talebi reddet (sahip)
   POST /api/rentals/:id/payment/checkout    ödeme niyeti + barındırılan ödeme sayfası (kiracı; P09, TEST)
   POST /api/rentals/:id/payment/verify      tarayıcı dönüşü: sağlayıcıya sunucudan sorgu (kiracı)
   POST /api/rentals/:id/deposit-claim       depozitodan kesinti teklifi (sahip)
   POST /api/rentals/:id/deposit-claim/respond  teklifi kabul / ret (kiracı)
   POST /api/rentals/:id/cancel              iptal (kiracı ya da sahip)
   POST /api/rentals/:id/handover            "teslim ettim / teslim aldım" (iki taraf)
   POST /api/rentals/:id/return              "iade aldım / iade ettim" (iki taraf)
   POST /api/rentals/:id/evidence            fotoğraf kanıtı (multipart, iki taraf)
   GET  /api/rentals/:id/evidence/:anahtar   kanıt fotoğrafı (yalnız iki taraf)
   POST /api/rentals/:id/damage              hasar / eksik bildirimi (iki taraf)
   POST /api/rentals/:id/damage/:altId/withdraw  bildirimi geri çek (bildiren)

   Durum makinesi, süreler ve izinler: backend/lib/kiralama-akis.js ve
   docs/v2/p08-kiralama.md. Her yazma tek bir BEGIN IMMEDIATE işlemidir;
   takvim çakışması veri tabanı tetikleyicisiyle de engellenir.
   Taraf olmayan kullanıcı kiralamayı hiç görmez (404). Taraf ama yetkisiz
   adım → 403. Durumu uymayan adım → 409. Aynı adımın tekrarı → 200 + replay.
   ===================================================================== */

import multipart from "@fastify/multipart";
import { createReadStream, existsSync } from "node:fs";
import { isConstraintError, transaction } from "../../database/database.js";
import { bugunTR } from "../lib/tarih.js";
import { disFiyat, doluHatasi, fiyatDokumu, takvimSorgulari, tarihleriDenetle, tarihlerDolu } from "../lib/kiralama.js";
import {
  DURUM_ADLARI, SURELER, akisSorgulari, odemeEtiketi, bildir, durumKaydet, eylemler, holdCanli, holdSonu,
  asamaDis, kanitAsamasi, takipVar, trSaat, trZaman, ucretsizIptalSonu, yanitSonu, zamanAsimlariniIsle,
} from "../lib/kiralama-akis.js";
import { ANAHTAR, GorselHatasi, MAKS_BAYT, dosyaYolu, gorselDosyalariniSil, gorselSrc, gorseliIsle, gorseliSakla, yolAnahtari } from "../lib/gorsel.js";
import { basamak, kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { disOzet } from "../lib/odeme.js";
import { AppError, audit, notFound, nowIso, sha256Hex } from "../lib/util.js";
import { requireUser } from "../security.js";
import { ekipmanServisi } from "../lib/ekipman.js";
import { aciklamaBolumleri, ilanGetir, ilanSorgulari } from "./ilan.js";

const ACIK_TALEP_SINIRI = 10;
const KANIT_SINIRI = 6;      // kişi başına, aşama başına fotoğraf
const ACIK_RAPOR_SINIRI = 3; // kişi başına, kiralama başına açık hasar bildirimi
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, required: ["id"] };
const SAAT = { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" };
const NOT = (max) => ({ type: "string", maxLength: max * 2 });
const tekSatir = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
const metin = (v) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : "");

const ROL_ADI = { renter: "kiracı", owner: "eşya sahibi" };

const disTalep = (r) => ({
  id: r.id,
  listingId: r.listing_id,
  start: r.start_date,
  end: r.end_date,
  days: r.days,
  status: r.status,
  statusLabel: DURUM_ADLARI[r.status],
  ...asamaDis(r),
  paymentStatus: r.payment_status,
  dailyPriceKurus: r.daily_price_kurus,
  subtotalKurus: r.subtotal_kurus,
  discountKurus: r.discount_kurus,
  serviceFeeKurus: r.service_fee_kurus,
  totalKurus: r.total_kurus,
  depositKurus: r.deposit_kurus,
  currency: r.currency,
  createdAt: r.created_at,
});

export async function rentalRoutes(app, { ctx }) {
  const { db, config, odeme } = ctx;

  await app.register(multipart, {
    limits: { fileSize: MAKS_BAYT, files: 1, fields: 0, parts: 1, headerPairs: 50 },
    throwFileSizeLimit: true,
  });

  const st = {
    ...ilanSorgulari(db),
    ...takvimSorgulari(db),
    anahtarla: db.prepare("SELECT * FROM rentals WHERE request_key = ?"),
    talep: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    kesisenTalebim: db.prepare(`SELECT id FROM rentals
                                 WHERE listing_id = ? AND renter_id = ? AND status IN ('pending', 'approved', 'confirmed', 'in_progress')
                                   AND start_date < ? AND ? < end_date LIMIT 1`),
    acikTalepSayisi: db.prepare("SELECT count(*) AS n FROM rentals WHERE renter_id = ? AND status = 'pending'"),
    taslak: db.prepare("SELECT * FROM assistant_drafts WHERE token_hash = ? AND user_id = ?"),
    taslakKullan: db.prepare("UPDATE assistant_drafts SET used_at = ?, rental_id = ? WHERE id = ?"),
    kaynakYaz: db.prepare("UPDATE rentals SET request_source = ? WHERE id = ?"),
    ekle: db.prepare(`
      INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status,
        daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
        owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key, response_due_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TRY', ?, ?, ?, ?)`),
    adYaz: takipVar(db) ? db.prepare("UPDATE rentals SET renter_full_name = ? WHERE id = ?") : null, // kiralama formundaki ad soyad (0044)
    geriCek: db.prepare(`UPDATE rentals SET status = 'cancelled', cancelled_by = 'renter', status_reason = 'Kiracı talebi geri çekti.', updated_at = ?
                          WHERE id = ? AND status = 'pending'`),
    onayla: db.prepare(`UPDATE rentals SET status = 'approved', approved_at = :simdi, hold_expires_at = :hold,
                          pickup_planned_at = :alis, return_planned_at = :iade, meeting_note = :not, updated_at = :simdi
                         WHERE id = :id AND status = 'pending'`),
    reddet: db.prepare("UPDATE rentals SET status = 'rejected', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'"),
    iptal: db.prepare(`UPDATE rentals SET status = 'cancelled', cancelled_by = ?, cancel_late = ?, status_reason = ?, updated_at = ?
                        WHERE id = ? AND status IN ('approved', 'confirmed')`),
    teslimSahip: db.prepare("UPDATE rentals SET handover_owner_at = ?, updated_at = ? WHERE id = ? AND status = 'confirmed' AND handover_owner_at IS NULL"),
    teslimKiraci: db.prepare("UPDATE rentals SET handover_renter_at = ?, updated_at = ? WHERE id = ? AND status = 'confirmed' AND handover_renter_at IS NULL"),
    // Ekip iki taraf adına kaydeder (CRM); tarafın kendi onayı varsa zamanı korunur
    teslimEkip: db.prepare(`UPDATE rentals SET handover_owner_at = coalesce(handover_owner_at, :simdi), handover_renter_at = coalesce(handover_renter_at, :simdi), updated_at = :simdi
                             WHERE id = :id AND status = 'confirmed'`),
    iadeEkip: db.prepare(`UPDATE rentals SET return_owner_at = coalesce(return_owner_at, :simdi), return_renter_at = coalesce(return_renter_at, :simdi), updated_at = :simdi
                           WHERE id = :id AND status = 'in_progress'`),
    basla: db.prepare(`UPDATE rentals SET status = 'in_progress', pickup_actual_at = ?, updated_at = ?
                        WHERE id = ? AND status = 'confirmed' AND handover_owner_at IS NOT NULL AND handover_renter_at IS NOT NULL`),
    iadeSahip: db.prepare("UPDATE rentals SET return_owner_at = ?, updated_at = ? WHERE id = ? AND status = 'in_progress' AND return_owner_at IS NULL"),
    iadeKiraci: db.prepare("UPDATE rentals SET return_renter_at = ?, updated_at = ? WHERE id = ? AND status = 'in_progress' AND return_renter_at IS NULL"),
    bitir: db.prepare(`UPDATE rentals SET status = 'completed', return_actual_at = ?, updated_at = ?
                        WHERE id = ? AND status = 'in_progress' AND return_owner_at IS NOT NULL AND return_renter_at IS NOT NULL`),
    gecikme: db.prepare("UPDATE rentals SET late_flagged_at = ?, updated_at = ? WHERE id = ? AND late_flagged_at IS NULL"),
    uyusmazlik: db.prepare("UPDATE rentals SET dispute_status = ?, updated_at = ? WHERE id = ? AND dispute_status <> ?"),
    // Ayrıntı
    ilanOzeti: db.prepare(`
      SELECT l.id, l.category_id, l.title, l.description, l.status, l.deleted_at, l.public_district, l.public_neighborhood, l.delivery_pickup, l.delivery_by_owner,
             l.pickup_address_id,
             (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
             (SELECT i.alt_text FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak_alt
        FROM listings l WHERE l.id = ?`),
    acilanlar: db.prepare(`
      SELECT l.id, l.title, l.daily_price_kurus, l.public_district, l.public_neighborhood,
             (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
             (SELECT i.alt_text FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak_alt
        FROM listings l JOIN listing_values v ON v.listing_id = l.id AND v.status = 'approved' JOIN users u ON u.id = l.owner_id AND u.status = 'active'
       WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.owner_id <> :kisi AND v.value_kurus > :alt AND v.value_kurus <= :ust
         AND NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id)
       ORDER BY v.value_kurus, l.id LIMIT 4`),
    adres: db.prepare(`SELECT line1, line2, neighborhood, district, city, postal_code FROM private_addresses
                        WHERE id = ? AND user_id = ? AND deleted_at IS NULL`),
    ad: db.prepare("SELECT display_name FROM profiles WHERE user_id = ?"),
    tarihce: db.prepare(`
      SELECT 'status' AS tur, axis AS ad, from_status, to_status, actor_kind, reason AS note, created_at, id
        FROM rental_status_events WHERE rental_id = :id
      UNION ALL
      SELECT 'event', kind, NULL, NULL, actor_kind, note, created_at, id
        FROM rental_events WHERE rental_id = :id
      -- Aynı anda yazılan kayıtlarda operasyon olayı (ör. iade onayı, hasar) onun yol açtığı durum değişikliğinden önce gelir
      ORDER BY created_at, tur, id`),
    kanitlar: db.prepare("SELECT id, uploader_id, stage, path, width, height, created_at FROM rental_evidence WHERE rental_id = ? ORDER BY id"),
    kanitSay: db.prepare("SELECT count(*) AS n FROM rental_evidence WHERE rental_id = ? AND uploader_id = ? AND stage = ?"),
    kanitEkle: db.prepare(`INSERT INTO rental_evidence (rental_id, uploader_id, stage, path, width, height, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?)`),
    kanitBul: db.prepare("SELECT id FROM rental_evidence WHERE rental_id = ? AND path = ?"),
    raporlar: db.prepare(`SELECT id, reporter_id, reporter_role, stage, description, status, created_at FROM damage_reports
                           WHERE rental_id = ? ORDER BY id`),
    rapor: db.prepare("SELECT * FROM damage_reports WHERE id = ? AND rental_id = ?"),
    acikRaporSay: db.prepare("SELECT count(*) AS n FROM damage_reports WHERE rental_id = ? AND status = 'open'"),
    acikRaporumSay: db.prepare("SELECT count(*) AS n FROM damage_reports WHERE rental_id = ? AND reporter_id = ? AND status = 'open'"),
    teslimNotu: db.prepare(`SELECT note FROM rental_events WHERE rental_id = ? AND kind IN ('handover_owner', 'handover_renter')
                             AND note IS NOT NULL ORDER BY id LIMIT 1`),
    raporEkle: db.prepare(`INSERT INTO damage_reports (rental_id, reporter_id, reporter_role, stage, description, status, created_at, updated_at)
                           VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`),
    raporGeriCek: db.prepare("UPDATE damage_reports SET status = 'withdrawn', updated_at = ? WHERE id = ? AND status = 'open'"),
    depozitoDurumu: db.prepare("SELECT status FROM deposits WHERE rental_id = ?"),
    bekleyenKesinti: db.prepare("SELECT id FROM deposit_claims WHERE damage_report_id = ? AND status = 'proposed'"),
  };
  const akis = akisSorgulari(db);
  const sinir = kiralamaSiniri(db);
  const ekipman = ekipmanServisi(db);

  /* ---------- Yardımcılar ---------- */
  /** Kiralamayı ve isteyenin rolünü getirir. Taraf değilse kiralama yokmuş gibi (IDOR). */
  const tarafAl = (id, kullanici) => {
    const r = st.talep.get(id);
    const rol = r && (r.renter_id === kullanici ? "renter" : r.owner_id === kullanici ? "owner" : null);
    if (!rol) throw notFound("Kiralama bulunamadı.");
    return { r, rol };
  };
  const yalniz = (rol, gereken) => {
    if (rol !== gereken) throw new AppError(403, "WRONG_PARTY", `Bu adımı yalnız ${ROL_ADI[gereken]} yapabilir.`);
  };
  const durumHatasi = (mesaj) => new AppError(409, "INVALID_STATE", mesaj);
  const karsiTaraf = (r, rol) => (rol === "renter" ? r.owner_id : r.renter_id);
  /** Tetikleyici hatalarını API hatasına çevirir. */
  const vtHatasi = (hata) => {
    if (isConstraintError(hata) && /takvim cakismasi/.test(hata.message)) return doluHatasi();
    if (isConstraintError(hata) && /gecersiz kiralama durum gecisi/.test(hata.message)) return durumHatasi("Kiralama bu adıma uygun durumda değil.");
    return hata;
  };
  /** Lazy zaman aşımı: her kiralama ucundan önce. İş tekrar güvenlidir. */
  const zamanAsimi = () => zamanAsimlariniIsle(db);
  /** Zaman aşımı + ödeme işi (geç sonuç, iade, depozito, hak ediş). */
  const guncelle = async () => {
    zamanAsimi();
    await odeme.isleriCalistir();
  };

  const ozetKisi = (kullanici) => {
    const ad = st.ad.get(kullanici)?.display_name;
    return ad ? ad.split(" ")[0] : "Bir kullanıcı";
  };

  /* Teslim listesi ilk teslim onayının olay notuna yazılır: ilan düzenlense de iki taraf aynı listeye bakar. */
  const LISTE = "Kontrol listesi: ";
  function listeNotu(parcalar) {
    if (!parcalar.length) return null;
    let n = parcalar.length;
    const yazi = () => LISTE + [...parcalar.slice(0, n), ...(n < parcalar.length ? [`ve ${parcalar.length - n} parça daha`] : [])].join("; ");
    while (n > 0 && [...yazi()].length > 500) n -= 1;
    return n ? yazi() : null;
  }
  const listeOku = (not) => (not?.startsWith(LISTE) ? not.slice(LISTE.length).split("; ") : null);

  /** Bu iadenin kazandırdığı puan, iade ve sınır. Kayıtlardan, iade anındaki duruma göre hesaplanır. */
  function kazanim(r, rol, kullanici) {
    const p = sinir.politika();
    if (!p.enabled) return null;
    const an = r.return_actual_at ?? r.updated_at;
    const once = sinir.kisiDurumu(kullanici, { an, bitenHaric: r.id });
    const sonra = sinir.kisiDurumu(kullanici, { an });
    const eski = p.tiers[basamak(once, p)].limitKurus;
    const yeni = p.tiers[basamak(sonra, p)].limitKurus;
    const seviye = (n) => p.tiers.findLast((t) => n >= t.points).name;
    return {
      points: sonra.points - once.points, pointsBefore: once.points, pointsAfter: sonra.points,
      returnsBefore: once.returns, returnsAfter: sonra.returns, returnPending: rol === "renter" && r.dispute_status === "open",
      levelBefore: seviye(once.points), levelAfter: seviye(sonra.points), limitBeforeKurus: eski, limitAfterKurus: yeni,
      opened: yeni > eski ? st.acilanlar.all({ kisi: kullanici, alt: eski, ust: yeni }).map((l) => ({
        id: l.id, title: l.title, dailyPriceKurus: l.daily_price_kurus,
        areaLabel: l.public_neighborhood ? `${l.public_neighborhood}, ${l.public_district}` : l.public_district,
        image: l.kapak ? { src: gorselSrc(l.kapak, { kucuk: true }), alt: l.kapak_alt } : null,
      })) : [],
    };
  }

  /** Ayrıntı: yalnız iki tarafa; özel adres yalnız kiracıya ve yalnız gereken aşamada. */
  const detay = (r, rol, kullanici) => {
    const simdiMs = Date.now();
    const l = st.ilanOzeti.get(r.listing_id);
    const yayinda = l && !l.deleted_at && l.status === "published";
    const onaydanSonra = !["pending", "rejected", "expired"].includes(r.status) && Boolean(r.approved_at);
    const adresAsamasi = ["confirmed", "in_progress"].includes(r.status) && l?.delivery_pickup === 1 && l.pickup_address_id;
    const adres = adresAsamasi && rol === "renter" ? st.adres.get(l.pickup_address_id, r.owner_id) : null;
    const anahtarSrc = (yol, kucuk) => `/api/rentals/${r.id}/evidence/${yolAnahtari(yol)}${kucuk ? "?boyut=kucuk" : ""}`;
    const odemeOzeti = odeme.ozet(r, rol, simdiMs);
    const inceleme = sinir.kayit(r.id);
    const sabitListe = listeOku(st.teslimNotu.get(r.id)?.note);
    return {
      id: r.id,
      role: rol,
      status: r.status,
      statusLabel: DURUM_ADLARI[r.status],
      ...asamaDis(r),
      statusReason: r.status_reason,
      paymentStatus: r.payment_status,
      paymentLabel: odemeEtiketi(r),
      paymentWaived: r.payment_waived === 1,
      paymentsLive: false, // gerçek tahsilat yok; ödeme TEST simülasyonu
      payment: disOzet(odemeOzeti),
      disputeStatus: r.dispute_status,
      listing: l
        ? {
            id: l.id,
            title: l.title,
            available: yayinda,
            areaLabel: l.public_neighborhood ? `${l.public_neighborhood}, ${l.public_district}` : l.public_district,
            image: l.kapak && (yayinda || rol === "owner" || !gorselSrc(l.kapak).startsWith("/api/"))
              ? { src: gorselSrc(l.kapak, { kucuk: true }), alt: l.kapak_alt } : null,
            deliveryPickup: l.delivery_pickup === 1,
            deliveryByOwner: l.delivery_by_owner === 1,
            contents: sabitListe ?? aciklamaBolumleri(l.description || "").contents, // teslim listesi
            contentsVerified: ekipman?.kiraciyaOzet(l).items.filter((x) => x.status === "verified").map((x) => x.label) ?? [], // ekibin ilan fotoğrafında gördüğü parçalar
            contentsFixed: Boolean(sabitListe), // teslimde kaydedildi; ilan sonradan değişse de aynı kalır
          }
        : null,
      counterpart: { role: rol === "renter" ? "owner" : "renter", name: ozetKisi(karsiTaraf(r, rol)) },
      start: r.start_date,
      end: r.end_date,
      days: r.days,
      price: {
        dailyPriceKurus: r.daily_price_kurus,
        subtotalKurus: r.subtotal_kurus,
        discountKurus: r.discount_kurus,
        serviceFeeKurus: r.service_fee_kurus,
        totalKurus: r.total_kurus,
        depositKurus: r.deposit_kurus,
        ...(rol === "owner" ? { commissionKurus: r.commission_kurus, ownerEarningKurus: r.owner_earning_kurus } : {}),
      },
      deadlines: {
        responseDueAt: r.status === "pending" ? r.response_due_at : null,
        holdExpiresAt: r.status === "approved" ? r.hold_expires_at : null,
        freeCancelUntil: ["approved", "confirmed"].includes(r.status) ? ucretsizIptalSonu(r.start_date) : null,
      },
      meeting: onaydanSonra
        ? {
            pickupPlannedAt: r.pickup_planned_at,
            returnPlannedAt: r.return_planned_at,
            pickupTime: trSaat(r.pickup_planned_at),
            returnTime: trSaat(r.return_planned_at),
            note: r.meeting_note,
          }
        : null,
      pickupAddress: adres
        ? { line1: adres.line1, line2: adres.line2, neighborhood: adres.neighborhood, district: adres.district, city: adres.city, postalCode: adres.postal_code }
        : null,
      addressShared: Boolean(adresAsamasi),
      handover: { ownerConfirmedAt: r.handover_owner_at, renterConfirmedAt: r.handover_renter_at, actualAt: r.pickup_actual_at },
      return: { ownerConfirmedAt: r.return_owner_at, renterConfirmedAt: r.return_renter_at, actualAt: r.return_actual_at },
      late: Boolean(r.late_flagged_at),
      lateFlaggedAt: r.late_flagged_at,
      cancellation: r.status === "cancelled" ? { by: r.cancelled_by, late: r.cancel_late === 1, reason: r.status_reason } : null,
      evidence: st.kanitlar.all(r.id).map((k) => ({
        id: k.id,
        stage: k.stage,
        mine: k.uploader_id === kullanici,
        by: k.uploader_id === r.owner_id ? "owner" : "renter",
        src: anahtarSrc(k.path, false),
        thumb: anahtarSrc(k.path, true),
        width: k.width,
        height: k.height,
        createdAt: k.created_at,
      })),
      evidenceStage: kanitAsamasi(r, simdiMs, bugunTR(new Date(simdiMs))),
      damageReports: st.raporlar.all(r.id).map((d) => ({
        id: d.id,
        mine: d.reporter_id === kullanici,
        by: d.reporter_role,
        stage: d.stage,
        description: d.description,
        status: d.status,
        createdAt: d.created_at,
      })),
      timeline: st.tarihce.all({ id: r.id }).map((o) => ({
        type: o.tur,
        axis: o.tur === "status" ? o.ad : null,
        kind: o.tur === "event" ? o.ad : null,
        from: o.from_status,
        to: o.to_status,
        by: o.actor_kind,
        note: o.note && o.note.replace(" (TEST)", ""), // kayıtta kalır, ekranda yinelenmez
        at: o.created_at,
      })),
      actions: odeme.eylemleriDuzenle(r, rol, eylemler(r, rol, { simdiMs, odeme: odeme.etkin }), odemeOzeti, simdiMs)
        .filter((e) => !(e === "approve" && inceleme && ["pending", "rejected"].includes(inceleme.review_status))),
      limitReview: inceleme && inceleme.review_status !== "none"
        ? { status: inceleme.review_status, note: rol === "renter" ? inceleme.note : null, decidedAt: inceleme.decided_at } : null,
      gain: r.status === "completed" ? kazanim(r, rol, kullanici) : null,
      // P10: konuşma, değerlendirme ve karşı tarafın aldığı değerlendirmeler
      communication: ctx.iletisim.kiralamaOzeti(r, kullanici, rol, simdiMs),
      policy: {
        responseHours: SURELER.yanitSaat,
        holdHours: SURELER.holdSaat,
        freeCancelHours: SURELER.ucretsizIptalSaat,
        evidenceHoursAfterReturn: SURELER.kanitSaat,
        assumption: true,
      },
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  };
  const yanit = (id, kullanici, ek = {}) => {
    const r = st.talep.get(id);
    const rol = r.renter_id === kullanici ? "renter" : "owner";
    return { rental: detay(r, rol, kullanici), ...ek };
  };

  /* =========================== Talep (P06) =========================== */
  app.post(
    "/rentals",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 30, timeWindow: 60 * 1000, keyGenerator: (req) => `talep:${req.user?.id ?? req.ip}` } },
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["listingId", "start", "end", "requestKey", "expectedTotalKurus"],
          properties: {
            listingId: { type: "integer", minimum: 1 },
            start: { type: "string", maxLength: 10 },
            end: { type: "string", maxLength: 10 },
            requestKey: { type: "string", minLength: 16, maxLength: 100, pattern: "^[A-Za-z0-9_-]+$" },
            expectedTotalKurus: { type: "integer", minimum: 0 },
            renterName: { type: "string", maxLength: 240 }, // kiralama formundaki ad soyad; asistan ve teklif akışında hesaptaki ad kullanılır
            assistantDraft: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" }, // P17: onaylanan asistan özeti
          },
        },
      },
    },
    async (req, reply) => {
      const b = req.body;
      const kullanici = req.user.id;
      const adSoyad = b.renterName === undefined ? null : tekSatir(b.renterName);
      if (adSoyad !== null && (adSoyad.length > 60 || !/^\p{L}[\p{L}\p{M}'’.-]*( [\p{L}\p{M}'’.-]+)+$/u.test(adSoyad))) {
        throw new AppError(400, "VALIDATION", "Adını ve soyadını yaz.", { renterName: "Adını ve soyadını yaz (en çok 60 karakter)." });
      }
      zamanAsimi();

      const sonuc = transaction(db, () => {
        // 1. Aynı anahtarla gelen tekrar (çift tıklama, ağ yeniden denemesi)
        const onceki = st.anahtarla.get(b.requestKey);
        if (onceki) {
          if (onceki.renter_id === kullanici && onceki.listing_id === b.listingId && onceki.start_date === b.start && onceki.end_date === b.end) {
            return { kod: 200, talep: onceki, tekrar: true };
          }
          throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Bu istek daha önce farklı bilgilerle gönderildi. Sayfayı yenileyip yeniden dene.");
        }

        // Asistan özeti (P17): bu kullanıcıya, bu ilana ve bu günlere ait, süresi dolmamış ve kullanılmamış olmalı
        let taslak = null;
        if (b.assistantDraft) {
          taslak = st.taslak.get(sha256Hex(b.assistantDraft), kullanici);
          if (!taslak || taslak.used_at || taslak.expires_at <= nowIso() || taslak.listing_id !== b.listingId || taslak.start_date !== b.start || taslak.end_date !== b.end) {
            throw new AppError(409, "DRAFT_EXPIRED", "Bu işlem özetinin süresi doldu ya da kullanıldı. Yeni bir özet hazırla.");
          }
        }

        // 2. İlan ve taraf
        const l = ilanGetir(st, b.listingId);
        if (l.owner_id === kullanici) throw new AppError(403, "OWN_LISTING", "Bu senin ilanın; kendi ilanını kiralayamazsın.");
        // P10: taraflardan biri ötekini engellediyse yeni talep gönderilemez (engelin yönü söylenmez)
        if (ctx.iletisim.engelDurumu(kullanici, l.owner_id)) {
          throw new AppError(403, "BLOCKED", "Bu ilan sahibine talep gönderemezsin.");
        }

        // 3. Tarih, süre, takvim
        const gun = tarihleriDenetle(l, b.start, b.end, bugunTR());
        if (tarihlerDolu(st, l.id, b.start, b.end)) throw doluHatasi();
        const kesisen = st.kesisenTalebim.get(l.id, kullanici, b.end, b.start);
        if (kesisen) {
          throw new AppError(409, "DUPLICATE_REQUEST", "Bu ilan için bu günlerle çakışan bir talebin zaten var.", { rentalId: String(kesisen.id) });
        }
        if (st.acikTalepSayisi.get(kullanici).n >= ACIK_TALEP_SINIRI) {
          throw new AppError(409, "TOO_MANY_PENDING", `Aynı anda en çok ${ACIK_TALEP_SINIRI} bekleyen talebin olabilir. Önce birini geri çek ya da yanıt bekle.`);
        }

        // 4. Fiyat: sunucu hesaplar; istemcinin gördüğü toplam eskiyse kayıt yapılmaz
        const d = fiyatDokumu(l, gun, config.commissionRateBp);
        if (d.totalKurus !== b.expectedTotalKurus) return { kod: 409, fiyat: d };

        // Kiralama sınırı: kimlik, eşya değeri, puan ve iade, süren kiralamalar. Aynı işlemde okunur ve yazılır.
        const sinirKaydi = sinir.yeniTalep({ kiraci: kullanici, ilanId: l.id });

        // 5. Kayıt + durum tarihçesi + sahibe bildirim + denetim
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        const yeni = Number(
          st.ekle.run(
            l.id, kullanici, l.owner_id, b.start, b.end, gun,
            d.dailyPriceKurus, d.subtotalKurus, d.discountKurus, d.serviceFeeKurus, d._komisyonBp, d._komisyon,
            d._sahipPayi, d.depositKurus, d.totalKurus, b.requestKey, yanitSonu(simdiMs, b.start), simdi, simdi,
          ).lastInsertRowid,
        );
        if (adSoyad) st.adYaz?.run(adSoyad, yeni);
        if (taslak) {
          st.kaynakYaz.run(taslak.client === "desktop" ? "assistant_desktop" : "assistant_web", yeni);
          st.taslakKullan.run(simdi, yeni, taslak.id);
        }
        const r = st.talep.get(yeni);
        sinirKaydi?.kaydet(yeni, simdi);
        durumKaydet(db, r, "pending", { aktor: kullanici, tur: "renter", eski: null, simdi });
        bildir(db, l.owner_id, "rental.requested", r, { simdi });
        audit(db, { actorUserId: kullanici, action: "rental.requested", targetType: "rental", targetId: yeni, metadata: { listingId: l.id, days: gun, ...(taslak ? { via: `assistant_${taslak.client}` } : {}) } });
        return { kod: 201, talep: r };
      });

      if (sonuc.kod === 409) {
        return reply.code(409).send({
          error: { code: "PRICE_CHANGED", message: "Fiyat güncellendi. Yeni dökümü kontrol edip talebi yeniden gönder." },
          quote: disFiyat(sonuc.fiyat),
        });
      }
      return reply.code(sonuc.kod).send({ rental: disTalep(sonuc.talep), replay: Boolean(sonuc.tekrar) });
    },
  );

  /* =========================== Ayrıntı =========================== */
  app.get("/rentals/:id", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req, reply) => {
    tarafAl(Number(req.params.id), req.user.id); // taraf değilse 404, işe dokunmadan
    await guncelle();
    const { r, rol } = tarafAl(Number(req.params.id), req.user.id);
    reply.header("Cache-Control", "private, no-store");
    return { rental: detay(r, rol, req.user.id) };
  });

  /* =========================== Geri çek (kiracı) =========================== */
  app.post("/rentals/:id/withdraw", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id);
    zamanAsimi();
    return transaction(db, () => {
      const r = st.talep.get(id);
      // Başkasının talebi yokmuş gibi davranır (IDOR)
      if (!r || r.renter_id !== req.user.id) throw notFound("Talep bulunamadı.");
      if (r.status !== "pending") {
        throw new AppError(409, "NOT_WITHDRAWABLE", "Bu talep artık geri çekilemez; yalnız yanıt bekleyen talepler geri çekilebilir. Onaylanmış kiralamayı iptal edebilirsin.");
      }
      const simdi = nowIso();
      st.geriCek.run(simdi, id);
      durumKaydet(db, r, "cancelled", { aktor: req.user.id, tur: "renter", neden: "Kiracı talebi geri çekti.", simdi });
      bildir(db, r.owner_id, "rental.withdrawn", r, { simdi });
      audit(db, { actorUserId: req.user.id, action: "rental.withdrawn", targetType: "rental", targetId: id });
      return { rental: disTalep(st.talep.get(id)) };
    });
  });

  /* =========================== Onayla (sahip) =========================== */
  app.post(
    "/rentals/:id/approve",
    {
      preHandler: requireUser,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["pickupTime", "returnTime"],
          properties: { pickupTime: SAAT, returnTime: SAAT, meetingNote: NOT(300) },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const b = req.body;
      const not = metin(b.meetingNote ?? "");
      if (not.length > 300) throw new AppError(400, "VALIDATION", "Buluşma notu en çok 300 karakter olabilir.", { meetingNote: "En çok 300 karakter." });
      zamanAsimi();
      try {
        return transaction(db, () => {
          const { r, rol } = tarafAl(id, req.user.id);
          yalniz(rol, "owner");
          if (["approved", "confirmed", "in_progress", "completed"].includes(r.status)) return yanit(id, req.user.id, { replay: true });
          if (r.status === "expired") throw new AppError(409, "EXPIRED", "Bu talebin yanıt süresi doldu.");
          if (r.status !== "pending") throw durumHatasi("Bu talep artık yanıtlanamaz.");

          onayla(r, { aktor: req.user.id, tur: "owner", alis: b.pickupTime, iade: b.returnTime, not });
          return yanit(id, req.user.id, { replay: false });
        });
      } catch (hata) {
        throw vtHatasi(hata);
      }
    },
  );

  /** Onay çekirdeği: eşya sahibi ve CRM aynı denetimlerden geçer. İşlem içinde çağrılır; r beklemede olmalı. */
  function onayla(r, { aktor, tur, alis, iade, not = "", neden = null }) {
    const l = st.ilan.get(r.listing_id);
    if (!l || l.deleted_at || !["published", "paused"].includes(l.status)) {
      throw new AppError(409, "LISTING_UNAVAILABLE", "İlan şu an kiralamaya açık değil; talep onaylanamaz.");
    }
    const simdiMs = Date.now();
    const simdi = nowIso(simdiMs);
    if (r.start_date < bugunTR(new Date(simdiMs))) throw durumHatasi("Alış günü geçti; bu talep onaylanamaz.");
    if (tarihlerDolu(st, r.listing_id, r.start_date, r.end_date)) throw doluHatasi();
    sinir.sahipOnayi(r); // paralel onaylar sıraya girer; ikincisi birincinin değerini görür
    st.onayla.run({ id: r.id, simdi, hold: holdSonu(simdiMs, r.start_date), alis: trZaman(r.start_date, alis), iade: trZaman(r.end_date, iade), not: not || null });
    durumKaydet(db, r, "approved", { aktor, tur, neden, simdi });
    bildir(db, r.renter_id, "rental.approved", r, { simdi });
    audit(db, { actorUserId: aktor, action: "rental.approved", targetType: "rental", targetId: r.id, metadata: tur === "owner" ? undefined : { by: tur } });
  }

  /* =========================== Reddet (sahip) =========================== */
  app.post(
    "/rentals/:id/reject",
    {
      preHandler: requireUser,
      schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, properties: { reason: NOT(300) } } },
    },
    async (req) => {
      const id = Number(req.params.id);
      const neden = tekSatir(req.body?.reason ?? "");
      if (neden.length > 300) throw new AppError(400, "VALIDATION", "Gerekçe en çok 300 karakter olabilir.", { reason: "En çok 300 karakter." });
      zamanAsimi();
      return transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        yalniz(rol, "owner");
        if (r.status === "rejected") return yanit(id, req.user.id, { replay: true });
        if (r.status === "expired") throw new AppError(409, "EXPIRED", "Bu talebin yanıt süresi doldu.");
        if (r.status !== "pending") throw durumHatasi("Bu talep artık reddedilemez. Onaylanmış kiralamayı iptal edebilirsin.");
        const simdi = nowIso();
        st.reddet.run(neden || null, simdi, id);
        durumKaydet(db, r, "rejected", { aktor: req.user.id, tur: "owner", neden: neden || null, simdi });
        bildir(db, r.renter_id, "rental.rejected", r, { simdi });
        audit(db, { actorUserId: req.user.id, action: "rental.rejected", targetType: "rental", targetId: id });
        return yanit(id, req.user.id, { replay: false });
      });
    },
  );

  /* =========================== Ödeme (P09, TEST simülasyonu) =========================== */
  const ANAHTAR_SEMA = { type: "string", minLength: 16, maxLength: 100, pattern: "^[A-Za-z0-9_-]+$" };
  app.post(
    "/rentals/:id/payment/checkout",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 20, timeWindow: 60 * 1000, keyGenerator: (req) => `odeme:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["purpose", "idempotencyKey", "expectedChargeKurus", "expectedDepositKurus"],
          properties: {
            purpose: { type: "string", enum: ["rental", "deposit"] },
            idempotencyKey: ANAHTAR_SEMA,
            expectedChargeKurus: { type: "integer", minimum: 0 },
            expectedDepositKurus: { type: "integer", minimum: 0 },
            couponId: { type: "integer", minimum: 1, maximum: 1e15 },
          },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const { rol } = tarafAl(id, req.user.id);
      yalniz(rol, "renter");
      await guncelle();
      try {
        return await odeme.baslat({
          rentalId: id,
          kullanici: req.user.id,
          purpose: req.body.purpose,
          idempotencyKey: req.body.idempotencyKey,
          expectedChargeKurus: req.body.expectedChargeKurus,
          expectedDepositKurus: req.body.expectedDepositKurus,
          couponId: req.body.couponId ?? null,
        });
      } catch (hata) {
        throw vtHatasi(hata);
      }
    },
  );

  // Kiracının bu kiralamada kullanabileceği kuponlar; tutar ve uygunluk sunucuda hesaplanır
  app.get("/rentals/:id/coupons", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id);
    const { rol, r } = tarafAl(id, req.user.id);
    yalniz(rol, "renter");
    return { coupons: r.status === "approved" ? ctx.kampanya?.kiralamaKuponlari(r) ?? [] : [] };
  });

  // Tarayıcı ödeme sayfasından döndü. Dönüş tek başına başarı sayılmaz: sağlayıcı sunucudan sorgulanır.
  app.post("/rentals/:id/payment/verify", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id);
    tarafAl(id, req.user.id);
    zamanAsimi();
    await odeme.dogrula(id);
    return yanit(id, req.user.id);
  });

  app.post(
    "/rentals/:id/deposit-claim",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `kesinti:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["amountKurus", "note"],
          properties: { amountKurus: { type: "integer", minimum: 1 }, note: NOT(500) },
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const not = metin(req.body.note);
      if (not.length < 10 || not.length > 500) throw new AppError(400, "VALIDATION", "Kesinti gerekçesini 10–500 karakterle yaz.", { note: "10–500 karakter." });
      await guncelle();
      transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        yalniz(rol, "owner");
        odeme.kesintiOner(r, req.user.id, { amountKurus: req.body.amountKurus, note: not });
      });
      await odeme.isleriCalistir();
      return reply.code(201).send(yanit(id, req.user.id));
    },
  );

  app.post(
    "/rentals/:id/deposit-claim/respond",
    {
      preHandler: requireUser,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["decision"], properties: { decision: { type: "string", enum: ["accept", "reject"] } } },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      await guncelle();
      const sonuc = transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        yalniz(rol, "renter");
        return odeme.kesintiYanitla(r, req.user.id, req.body.decision);
      });
      await odeme.isleriCalistir(); // kabul: kısmi tahsil ve kalan blokenin çözülmesi
      return yanit(id, req.user.id, sonuc);
    },
  );

  /* =========================== İptal (iki taraf) =========================== */
  app.post(
    "/rentals/:id/cancel",
    {
      preHandler: requireUser,
      schema: { params: KIMLIK, body: { type: "object", additionalProperties: false, properties: { reason: NOT(300) } } },
    },
    async (req) => {
      const id = Number(req.params.id);
      const neden = tekSatir(req.body?.reason ?? "");
      if (neden.length > 300) throw new AppError(400, "VALIDATION", "Gerekçe en çok 300 karakter olabilir.", { reason: "En çok 300 karakter." });
      tarafAl(id, req.user.id);
      await guncelle();
      const sonuc = transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        if (r.status === "cancelled" && r.cancelled_by === rol) return { replay: true };
        if (r.status === "pending") throw durumHatasi(rol === "renter" ? "Bekleyen talebi geri çekebilirsin." : "Bekleyen talebi reddedebilirsin.");
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        const iptalEdilebilir = holdCanli(r, simdi) || (r.status === "confirmed" && !r.handover_owner_at && !r.handover_renter_at);
        if (!iptalEdilebilir) throw durumHatasi("Bu kiralama bu aşamada iptal edilemez. Sorun varsa destekle iletişime geç.");
        if (rol === "owner" && neden.length < 5) {
          throw new AppError(400, "VALIDATION", "Onaylanmış kiralamayı iptal ederken kiracıya kısa bir gerekçe yaz.", { reason: "En az 5 karakter." });
        }
        const gec = rol === "renter" && simdi > ucretsizIptalSonu(r.start_date) ? 1 : 0;
        const kayit = neden || (rol === "renter" ? "Kiracı iptal etti." : null);
        st.iptal.run(rol, gec, kayit, simdi, id);
        durumKaydet(db, r, "cancelled", {
          aktor: req.user.id, tur: rol, simdi,
          neden: rol === "owner" ? `Eşya sahibi iptali: ${neden}` : gec ? `Geç iptal (alıştan ${SURELER.ucretsizIptalSaat} saatten az önce).${neden ? " " + neden : ""}` : kayit,
        });
        bildir(db, karsiTaraf(r, rol), rol === "owner" ? "rental.cancelled_by_owner" : "rental.cancelled_by_renter", r, { simdi, anahtar: "cancelled" });
        // İade kararı aynı işlemde kaydedilir; sağlayıcıya iade isteğini ödeme işi gönderir.
        const iade = odeme.iptalOdemesi(r, { rol, gec: Boolean(gec), simdi });
        audit(db, { actorUserId: req.user.id, action: "rental.cancelled", targetType: "rental", targetId: id,
          metadata: { by: rol, late: Boolean(gec), from: r.status, refundKurus: iade.refundKurus } });
        return { replay: false, cancellation: { late: Boolean(gec), refundKurus: iade.refundKurus, refundReason: iade.reason, paymentsLive: false } };
      });
      await odeme.isleriCalistir();
      return yanit(id, req.user.id, sonuc);
    },
  );

  /* =========================== Teslim: çift taraf onayı =========================== */
  app.post("/rentals/:id/handover", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id);
    zamanAsimi();
    return transaction(db, () => {
      const { r, rol } = tarafAl(id, req.user.id);
      const benimki = rol === "owner" ? r.handover_owner_at : r.handover_renter_at;
      if (r.status === "in_progress" || r.status === "completed" || (r.status === "confirmed" && benimki)) return yanit(id, req.user.id, { replay: true });
      if (r.status !== "confirmed") throw durumHatasi("Teslim yalnız kesinleşmiş kiralamada onaylanabilir.");
      const simdi = nowIso();
      teslimDenetle(r);

      (rol === "owner" ? st.teslimSahip : st.teslimKiraci).run(simdi, simdi, id);
      akis.olay.run(id, rol === "owner" ? "handover_owner" : "handover_renter", req.user.id, rol,
        r.handover_owner_at || r.handover_renter_at ? null : listeNotu(aciklamaBolumleri(st.ilanOzeti.get(r.listing_id)?.description || "").contents), simdi);
      if (!baslat(r, { aktor: req.user.id, tur: rol, neden: "İki taraf teslimi onayladı.", simdi })) {
        bildir(db, karsiTaraf(r, rol), "rental.handover_waiting", r, { simdi });
        audit(db, { actorUserId: req.user.id, action: "rental.handover_confirmed", targetType: "rental", targetId: id, metadata: { by: rol } });
      }
      return yanit(id, req.user.id, { replay: false });
    });
  });

  function teslimDenetle(r) {
    const bugun = bugunTR();
    if (bugun < r.start_date) throw new AppError(409, "TOO_EARLY", `Teslim, alış gününde (${r.start_date}) onaylanabilir.`);
    if (bugun >= r.end_date) throw durumHatasi("Kiralama dönemi bitti; teslim artık onaylanamaz.");
    if (r.deposit_kurus > 0 && r.payment_waived !== 1 && st.depozitoDurumu.get(r.id)?.status !== "held") {
      throw new AppError(409, "DEPOSIT_REQUIRED", "Teslimden önce depozito kiracının kartında bloke edilmeli.");
    }
  }
  /** İki teslim onayı da varsa kiralamayı başlatır; yoksa false. */
  function baslat(r, { aktor, tur, neden, simdi }) {
    if (!st.basla.run(simdi, simdi, r.id).changes) return false;
    durumKaydet(db, r, "in_progress", { aktor, tur, neden, simdi });
    bildir(db, r.renter_id, "rental.started", r, { simdi });
    bildir(db, r.owner_id, "rental.started", r, { simdi, anahtar: "started-owner" });
    audit(db, { actorUserId: aktor, action: "rental.started", targetType: "rental", targetId: r.id });
    return true;
  }
  /** İki iade onayı da varsa kiralamayı tamamlar; yoksa false. Gecikme bir kez kaydedilir. */
  function tamamla(r, { aktor, tur, neden, simdi }) {
    const bugun = bugunTR();
    if (bugun > r.end_date && st.gecikme.run(simdi, simdi, r.id).changes) {
      akis.olay.run(r.id, "late", null, "system", `İade günü (${r.end_date}) geçti.`, simdi);
    }
    if (!st.bitir.run(simdi, simdi, r.id).changes) return false;
    durumKaydet(db, r, "completed", { aktor, tur, neden, simdi });
    bildir(db, r.renter_id, "rental.completed", r, { simdi });
    bildir(db, r.owner_id, "rental.completed", r, { simdi, anahtar: "completed-owner" });
    audit(db, { actorUserId: aktor, action: "rental.completed", targetType: "rental", targetId: r.id, metadata: { late: bugun > r.end_date } });
    return true;
  }

  /* CRM'in kullandığı adımlar (routes/crm.js). Aynı denetimler, bildirimler ve ödeme kuralları geçerlidir; işlem içinde çağrılır. */
  const EKIP_NOTU = "BendeVar ekibi kaydetti.";
  ctx.kiralamaEkip = {
    onayla(r, o) {
      try { onayla(r, { ...o, neden: "BendeVar ekibi eşya sahibi adına onayladı." }); } catch (hata) { throw vtHatasi(hata); }
      bildir(db, r.owner_id, "rental.approved_by_staff", r);
    },
    teslim(r, { aktor, tur }) {
      teslimDenetle(r);
      const simdi = nowIso();
      st.teslimEkip.run({ id: r.id, simdi });
      if (!baslat(r, { aktor, tur, neden: EKIP_NOTU, simdi })) throw durumHatasi("Kiralama başlatılamadı.");
    },
    iade(r, { aktor, tur }) {
      const simdi = nowIso();
      st.iadeEkip.run({ id: r.id, simdi });
      if (!tamamla(r, { aktor, tur, neden: EKIP_NOTU, simdi })) throw durumHatasi("Kiralama tamamlanamadı.");
    },
    depozito: (id) => st.depozitoDurumu.get(id)?.status ?? null,
    hazirla: guncelle,
  };

  /* =========================== İade: çift taraf onayı =========================== */
  app.post(
    "/rentals/:id/return",
    {
      preHandler: requireUser,
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          properties: { condition: { type: "string", enum: ["ok", "damaged"] }, note: NOT(1000) },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const kosul = req.body?.condition ?? "ok";
      const not = metin(req.body?.note ?? "");
      zamanAsimi();
      return transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        const benimki = rol === "owner" ? r.return_owner_at : r.return_renter_at;
        if (r.status === "completed" || (r.status === "in_progress" && benimki)) return yanit(id, req.user.id, { replay: true });
        if (r.status !== "in_progress") throw durumHatasi("İade yalnız kiradaki eşya için onaylanabilir.");
        if (kosul === "damaged") {
          if (rol !== "owner") throw new AppError(400, "VALIDATION", "Hasar bildirimini ayrı formdan gönder.", { condition: "Yalnız eşya sahibi iadede hasar işaretler." });
          if (not.length < 10 || not.length > 1000) throw new AppError(400, "VALIDATION", "Hasarı 10–1000 karakterle anlat.", { note: "10–1000 karakter." });
        }
        const simdi = nowIso();
        (rol === "owner" ? st.iadeSahip : st.iadeKiraci).run(simdi, simdi, id);
        akis.olay.run(id, rol === "owner" ? "return_owner" : "return_renter", req.user.id, rol, kosul === "damaged" ? "Eşya hasarlı teslim alındı." : null, simdi);
        if (kosul === "damaged") hasarAc(r, req.user.id, "owner", "return", not, simdi);

        if (!tamamla(r, { aktor: req.user.id, tur: rol, neden: "İki taraf iadeyi onayladı.", simdi })) {
          bildir(db, karsiTaraf(r, rol), "rental.return_waiting", r, { simdi });
          audit(db, { actorUserId: req.user.id, action: "rental.return_confirmed", targetType: "rental", targetId: id, metadata: { by: rol, condition: kosul } });
        }
        return yanit(id, req.user.id, { replay: false });
      });
    },
  );

  /* =========================== Hasar / uyuşmazlık =========================== */
  /** İşlem içinde çağrılır: rapor + uyuşmazlık ekseni + karşı tarafa bildirim. Otomatik bedel yok. */
  function hasarAc(r, kullanici, rol, asama, aciklama, simdi) {
    if (st.acikRaporumSay.get(r.id, kullanici).n >= ACIK_RAPOR_SINIRI) {
      throw new AppError(409, "REPORT_LIMIT", `Bu kiralamada en çok ${ACIK_RAPOR_SINIRI} açık bildirimin olabilir.`);
    }
    const raporId = Number(st.raporEkle.run(r.id, kullanici, rol, asama, aciklama, simdi, simdi).lastInsertRowid);
    akis.olay.run(r.id, "damage_reported", kullanici, rol, null, simdi);
    const once = st.talep.get(r.id).dispute_status;
    if (st.uyusmazlik.run("open", simdi, r.id, "open").changes) {
      durumKaydet(db, r, "open", { eksen: "dispute", eski: once, aktor: kullanici, tur: rol, neden: "Hasar / eksik bildirimi açıldı.", simdi });
    }
    bildir(db, karsiTaraf(r, rol), "rental.damage_reported", r, { simdi, anahtar: `damage:${raporId}` });
    audit(db, { actorUserId: kullanici, action: "rental.damage_reported", targetType: "rental", targetId: r.id, metadata: { reportId: raporId, stage: asama } });
    return raporId;
  }

  app.post(
    "/rentals/:id/damage",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `hasar:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["description"], properties: { description: NOT(1000) } },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const aciklama = metin(req.body.description);
      if (aciklama.length < 10 || aciklama.length > 1000) {
        throw new AppError(400, "VALIDATION", "Ne olduğunu 10–1000 karakterle anlat.", { description: "10–1000 karakter." });
      }
      zamanAsimi();
      return transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        const asama = kanitAsamasi(r, Date.now(), bugunTR());
        if (!asama) throw durumHatasi("Hasar bildirimi teslimden iadeden sonraki 48 saate kadar açılabilir.");
        hasarAc(r, req.user.id, rol, asama, aciklama, nowIso());
        return reply.code(201).send(yanit(id, req.user.id));
      });
    },
  );

  app.post(
    "/rentals/:id/damage/:altId/withdraw",
    {
      preHandler: requireUser,
      schema: {
        params: {
          type: "object",
          properties: { id: KIMLIK.properties.id, altId: KIMLIK.properties.id },
          required: ["id", "altId"],
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const raporId = Number(req.params.altId);
      return transaction(db, () => {
        const { r, rol } = tarafAl(id, req.user.id);
        const d = st.rapor.get(raporId, id);
        if (!d || d.reporter_id !== req.user.id) throw notFound("Bildirim bulunamadı.");
        if (d.status === "withdrawn") return yanit(id, req.user.id, { replay: true });
        if (d.status !== "open") throw durumHatasi("Bu bildirim artık geri çekilemez.");
        if (st.bekleyenKesinti.get(raporId)) throw durumHatasi("Bu bildirime bağlı kesinti teklifi yanıt bekliyor; şimdi geri çekilemez.");
        const simdi = nowIso();
        st.raporGeriCek.run(simdi, raporId);
        akis.olay.run(id, "damage_withdrawn", req.user.id, rol, null, simdi);
        if (st.acikRaporSay.get(id).n === 0 && st.uyusmazlik.run("resolved", simdi, id, "resolved").changes) {
          durumKaydet(db, r, "resolved", { eksen: "dispute", eski: "open", aktor: req.user.id, tur: rol, neden: "Açık bildirim kalmadı (geri çekildi).", simdi });
        }
        bildir(db, karsiTaraf(r, rol), "rental.damage_withdrawn", r, { simdi, anahtar: `damage:${raporId}:withdrawn` });
        audit(db, { actorUserId: req.user.id, action: "rental.damage_withdrawn", targetType: "rental", targetId: id, metadata: { reportId: raporId } });
        return yanit(id, req.user.id, { replay: false });
      });
    },
  );

  /* =========================== Fotoğraf kanıtı =========================== */
  app.post(
    "/rentals/:id/evidence",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 20, timeWindow: 60 * 1000, keyGenerator: (req) => `kanit:${req.user?.id ?? req.ip}` } },
      schema: { params: KIMLIK },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      zamanAsimi();
      const ilk = tarafAl(id, req.user.id);
      const asama = kanitAsamasi(ilk.r, Date.now(), bugunTR());
      if (!asama) throw durumHatasi("Fotoğraf kanıtı teslim gününden iadeden sonraki 48 saate kadar eklenebilir.");
      if (st.kanitSay.get(id, req.user.id, asama).n >= KANIT_SINIRI) {
        throw new AppError(409, "EVIDENCE_LIMIT", `Bu aşamada en çok ${KANIT_SINIRI} fotoğraf ekleyebilirsin.`);
      }

      let ham;
      try {
        const parca = await req.file();
        if (!parca) throw new AppError(400, "NO_FILE", "Bir fotoğraf seç.");
        ham = await parca.toBuffer();
      } catch (hata) {
        if (hata instanceof AppError) throw hata;
        if (hata.code === "FST_REQ_FILE_TOO_LARGE") throw new AppError(413, "FILE_TOO_LARGE", `Fotoğraf en çok ${MAKS_BAYT / 1024 / 1024} MB olabilir.`);
        if (hata.code === "FST_INVALID_MULTIPART_CONTENT_TYPE") throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Fotoğraf form verisi (multipart) olarak gönderilmeli.");
        if (hata.statusCode === 413) throw new AppError(413, "TOO_MANY_PARTS", "Her istekte yalnız bir fotoğraf gönder.");
        throw new AppError(400, "BAD_UPLOAD", "Yükleme okunamadı. Yeniden dene.");
      }
      let islenmis;
      try {
        islenmis = await gorseliIsle(ham); // imza denetimi, yeniden kodlama, konum/EXIF silinir
      } catch (hata) {
        if (hata instanceof GorselHatasi) throw new AppError(hata.status, hata.code, hata.message);
        throw hata;
      }
      const yol = gorseliSakla(config.uploadDir, islenmis);
      try {
        return transaction(db, () => {
          const { r } = tarafAl(id, req.user.id);
          const guncelAsama = kanitAsamasi(r, Date.now(), bugunTR());
          if (!guncelAsama) throw durumHatasi("Fotoğraf kanıtı bu aşamada eklenemez.");
          if (st.kanitSay.get(id, req.user.id, guncelAsama).n >= KANIT_SINIRI) {
            throw new AppError(409, "EVIDENCE_LIMIT", `Bu aşamada en çok ${KANIT_SINIRI} fotoğraf ekleyebilirsin.`);
          }
          const simdi = nowIso();
          st.kanitEkle.run(id, req.user.id, guncelAsama, yol, islenmis.width, islenmis.height, simdi);
          const rol = r.renter_id === req.user.id ? "renter" : "owner";
          akis.olay.run(id, "evidence", req.user.id, rol, null, simdi);
          audit(db, { actorUserId: req.user.id, action: "rental.evidence_added", targetType: "rental", targetId: id, metadata: { stage: guncelAsama } });
          return reply.code(201).send(yanit(id, req.user.id));
        });
      } catch (hata) {
        gorselDosyalariniSil(config.uploadDir, yol);
        throw hata;
      }
    },
  );

  app.get(
    "/rentals/:id/evidence/:anahtar",
    {
      preHandler: requireUser,
      schema: {
        params: {
          type: "object",
          properties: { id: KIMLIK.properties.id, anahtar: { type: "string", pattern: "^[a-f0-9]{32}$" } },
          required: ["id", "anahtar"],
        },
        querystring: { type: "object", properties: { boyut: { type: "string", enum: ["kucuk"] } } },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const anahtar = req.params.anahtar;
      tarafAl(id, req.user.id);
      if (!ANAHTAR.test(anahtar) || !st.kanitBul.get(id, `yukleme/${anahtar}.webp`)) throw notFound("Fotoğraf bulunamadı.");
      const dosya = dosyaYolu(config.uploadDir, anahtar, req.query?.boyut === "kucuk");
      if (!existsSync(dosya)) throw notFound("Fotoğraf bulunamadı.");
      reply.header("Cache-Control", "private, no-store");
      reply.header("Content-Disposition", "inline");
      return reply.type("image/webp").send(createReadStream(dosya));
    },
  );
}
