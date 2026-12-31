/* =====================================================================
   Kiralama akışı kuralları (backend/lib/kiralama-akis.js) · P08
   ---------------------------------------------------------------------
   Durum geçişleri, süreler, izinli eylemler ve zaman aşımı işi TEK yerde.
   Belge: docs/v2/p08-kiralama.md. Veri tabanı geçişleri ayrıca
   0007 › rentals_status_transition tetikleyicisiyle zorunlu kılar.

   Rezervasyon ekseni (rentals.status):
     pending ──onayla (sahip)──▶ approved ──ödeme doğrulandı (P09)──▶ confirmed
        │ reddet (sahip)            │ hold süresi doldu (sistem)            │ iki taraf teslimi onayladı
        │ geri çek (kiracı)         │ iptal (kiracı / sahip)                ▼
        │ yanıt süresi doldu        ▼                                   in_progress
        ▼                       expired / cancelled                       │ iki taraf iadeyi onayladı
     rejected / cancelled / expired                                       ▼
                                                                       completed
     confirmed → cancelled: kiracı ya da sahip iptal eder; teslim dönem
     içinde onaylanmazsa sistem iptal eder (teslim gerçekleşmedi).

   Ödeme ekseni (payment_status): unpaid → paid → refund_pending → refunded /
   partially_refunded. Kurallar ve kayıtlar backend/lib/odeme.js (P09; TEST
   simülasyonu). P08'in demo kesinleştirmesi kapandı; payment_waived = 1 yalnız
   eski geliştirme kayıtlarında kalır ("Ödeme alınmadı (demo onayı)").
   Uyuşmazlık ekseni (dispute_status): açık hasar raporu varken 'open'.
   Gecikme (geç iade) bir durum değil, olaydır: late_flagged_at + rental_events.

   Zaman: tarihler Türkiye takvim günü; Türkiye 2016'dan beri sabit UTC+3.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { bugunTR, gunEkle } from "./tarih.js";
import { audit, nowIso } from "./util.js";

const SAAT = 3600 * 1000;

/** İş kuralları (kullanıcı kararı 2026-12-10: 24 sa yanıt, 12 sa hold, 24 sa'e kadar ücretsiz iptal). */
export const SURELER = Object.freeze({
  yanitSaat: 24,          // sahibin talebi yanıtlama süresi (alış gününü geçmez)
  holdSaat: 12,           // onaydan sonra ödeme için günlerin tutulduğu süre (alış gününü geçmez)
  ucretsizIptalSaat: 24,  // alış gününün başından bu kadar öncesine dek kiracı iptali ücretsiz
  kanitSaat: 48,          // iade tamamlandıktan sonra fotoğraf/hasar bildirimi için süre
});

export const DURUM_ADLARI = Object.freeze({
  pending: "Onay bekliyor",
  approved: "Onaylandı · ödeme bekleniyor",
  confirmed: "Kesinleşti",
  in_progress: "Kirada",
  completed: "Tamamlandı",
  cancelled: "İptal edildi",
  rejected: "Reddedildi",
  expired: "Süresi doldu",
});

/* Yedi aşama: CRM'in ve kullanıcının ekranında aynı adla görünen kiralama durumu. Ayrı bir durum alanı DEĞİLDİR;
   kiralama durumundan, ekibin iki işaretinden (0044) ve iade adımından hesaplanır. */
export const ASAMA_ADLARI = Object.freeze({
  new: "Yeni Talep",
  awaiting: "Onay Bekliyor",
  approved: "Onaylandı",
  active: "Devam Ediyor",
  returning: "İade Bekliyor",
  completed: "Tamamlandı",
  cancelled: "İptal Edildi",
});
const DURUM_ASAMASI = { approved: "approved", confirmed: "approved", completed: "completed", cancelled: "cancelled", rejected: "cancelled", expired: "cancelled" };
/** r: rentals satırı (ya da aynı adlı alanları taşıyan nesne). */
export function asama(r, bugun = bugunTR()) {
  if (r.status === "pending") return r.review_started_at ? "awaiting" : "new";
  if (r.status === "in_progress") return r.return_requested_at || r.return_owner_at || r.return_renter_at || r.end_date <= bugun ? "returning" : "active";
  return DURUM_ASAMASI[r.status] ?? "cancelled";
}
/** 0044 uygulanmadan da sunucu açılır: aşama durumdan hesaplanır, form adı ve ekip işaretleri tutulmaz. */
export const takipVar = (db) => db.prepare("SELECT count(*) AS n FROM pragma_table_info('rentals') WHERE name = 'review_started_at'").get().n === 1;
/** İstemciye giden aşama alanları. */
export const asamaDis = (r, bugun) => {
  const a = asama(r, bugun);
  return { stage: a, stageLabel: ASAMA_ADLARI[a] };
};

/**
 * Ekibin CRM'de seçebileceği aşamalar. Her aşama döner; seçilemeyenin nedeni yazılır. Sunucu her istekte yeniden denetler.
 * Ödeme, depozito ve takvim kuralları ekip için de geçerlidir: ödenmemiş ya da günü gelmemiş kiralama başlatılamaz.
 */
export function ekipGecisleri(r, { yonetici = false, taraf = false, depozito = null, bugun = bugunTR() } = {}) {
  const simdiki = asama(r, bugun);
  const bekliyor = r.status === "pending";
  const kirada = r.status === "in_progress";
  const neden = {
    new: () => (bekliyor ? null : "Talep yanıtlandı; başa alınamaz."),
    awaiting: () => (bekliyor ? null : "Talep yanıtlandı; başa alınamaz."),
    approved: () => (!bekliyor ? "Onay aşaması geçildi." : !yonetici ? "Eşya sahibi adına onayı yalnız yönetici verir." : null),
    active: () => {
      if (bekliyor) return "Önce talep onaylanmalı ve kiracı ödemeli.";
      if (r.status === "approved") return "Kiracının ödemesi bekleniyor.";
      if (kirada) return r.return_owner_at || r.return_renter_at ? "Taraflardan biri iadeyi onayladı." : r.end_date <= bugun ? "İade günü geldi." : null;
      if (!yonetici) return "Teslimi taraflar adına yalnız yönetici kaydeder.";
      if (bugun < r.start_date) return "Teslim günü henüz gelmedi.";
      if (bugun >= r.end_date) return "Kiralama dönemi bitti.";
      return r.deposit_kurus > 0 && r.payment_waived !== 1 && depozito !== "held" ? "Depozito henüz bloke edilmedi." : null;
    },
    returning: () => (kirada ? null : "Eşya henüz teslim edilmedi."),
    completed: () => (!kirada ? "Eşya henüz teslim edilmedi." : !yonetici ? "İadeyi taraflar adına yalnız yönetici kaydeder." : null),
    cancelled: () => {
      if (kirada) return "Eşya kiracıda; önce iade alınmalı.";
      if (r.handover_owner_at || r.handover_renter_at) return "Teslim başladı; iptal edilemez.";
      return r.status === "confirmed" && !yonetici ? "Ödemesi alınmış kiralamayı yalnız yönetici iptal eder." : null;
    },
  };
  const kapali = ["completed", "cancelled"].includes(simdiki);
  const sonuc = {
    new: "İnceleme işareti kalkar; talep yeniden yeni sayılır.",
    awaiting: "Kiracıya talebinin incelendiği ve eşya sahibinin onayının beklendiği bildirilir.",
    approved: "Talep eşya sahibi adına onaylanır, günler tutulur ve kiracının ödeme süresi başlar. Geri alınamaz.",
    active: kirada ? "İade bekleme işareti kalkar." : "Teslim iki taraf adına kaydedilir ve kiralama başlar. Geri alınamaz.",
    returning: "Kiracıya ve eşya sahibine iadenin beklendiği bildirilir.",
    completed: "İade iki taraf adına kaydedilir ve kiralama kapanır. Geri alınamaz.",
    cancelled: "Gerekçeyi kiracı ve eşya sahibi görür. Ödeme alındıysa tamamı iade edilir. Geri alınamaz.",
  };
  return Object.entries(ASAMA_ADLARI).filter(([k]) => k !== simdiki).map(([k, label]) => {
    const why = kapali ? "Kapanmış kiralamanın durumu değişmez." : taraf ? "Bu kiralamanın tarafısın; başka bir yetkili değiştirmeli." : neden[k]();
    return { to: k, label, allowed: why === null, why, note: sonuc[k] };
  });
}

export const ODEME_ADLARI = Object.freeze({
  unpaid: "Ödeme alınmadı",
  authorized: "Ödeme onaylandı",
  paid: "Ödendi",
  failed: "Ödeme başarısız",
  refund_pending: "İade işleniyor",
  refunded: "İade edildi",
  partially_refunded: "Kısmen iade edildi",
});

/** Ödeme ekseninin kullanıcıya gösterilen adı. Demo kesinleştirmede "ödendi" denmez. */
export const odemeEtiketi = (r) => (r.payment_waived ? "Ödeme alınmadı (demo onayı)" : ODEME_ADLARI[r.payment_status]);

/** Günleri tutan kiralama koşulu (SQL). :simdi parametresi gerekir. */
export const ENGELLEYEN = "(r.status IN ('confirmed', 'in_progress') OR (r.status = 'approved' AND r.hold_expires_at > :simdi))";
/** Takvimi etkileyen ya da sahibin görmesi gereken açık durumlar. */
export const ACIK_DURUMLAR = ["pending", "approved", "confirmed", "in_progress"];

/** Türkiye takvim gününün başladığı an (UTC ms). */
export const trGunBasi = (gun) => Date.parse(`${gun}T00:00:00+03:00`);
/** Belirli günde, Türkiye saatiyle HH:MM (ISO, UTC). */
export const trZaman = (gun, saat) => new Date(Date.parse(`${gun}T${saat}:00+03:00`)).toISOString();
/** ISO zamanı → Türkiye saatiyle "HH:MM". */
export const trSaat = (iso) =>
  iso ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : null;

export const yanitSonu = (olusturmaMs, baslangic) =>
  nowIso(Math.min(olusturmaMs + SURELER.yanitSaat * SAAT, trGunBasi(gunEkle(baslangic, 1))));
export const holdSonu = (simdiMs, baslangic) =>
  nowIso(Math.min(simdiMs + SURELER.holdSaat * SAAT, trGunBasi(gunEkle(baslangic, 1))));
export const ucretsizIptalSonu = (baslangic) => nowIso(trGunBasi(baslangic) - SURELER.ucretsizIptalSaat * SAAT);

/** Hold canlı mı? */
export const holdCanli = (r, simdi) => r.status === "approved" && r.hold_expires_at > simdi;

/** Kanıt ve hasar bildiriminin açık olduğu aşama (yoksa null). */
export function kanitAsamasi(r, simdiMs, bugun) {
  if (r.status === "confirmed" && bugun >= r.start_date) return "handover";
  if (r.status === "in_progress") return r.return_owner_at || r.return_renter_at || bugun >= r.end_date ? "return" : "during";
  if (r.status === "completed" && r.return_actual_at && simdiMs - Date.parse(r.return_actual_at) <= SURELER.kanitSaat * SAAT) return "return";
  return null;
}

/**
 * Bu kullanıcının bu kiralamada şu an yapabileceği eylemler.
 * rol: 'renter' | 'owner'. Sunucu her eylemde aynı koşulu yeniden denetler.
 */
export function eylemler(r, rol, { simdiMs = Date.now(), odeme = false } = {}) {
  const simdi = nowIso(simdiMs);
  const bugun = bugunTR(new Date(simdiMs));
  const e = [];
  if (r.status === "pending" && r.response_due_at > simdi) {
    if (rol === "owner") e.push("approve", "reject");
    if (rol === "renter") e.push("withdraw");
  }
  if (holdCanli(r, simdi) && rol === "renter" && odeme) e.push("pay");
  if ((holdCanli(r, simdi) || r.status === "confirmed") && !(r.status === "confirmed" && (r.handover_owner_at || r.handover_renter_at))) e.push("cancel");
  if (r.status === "confirmed" && bugun >= r.start_date && bugun < r.end_date) {
    if (!(rol === "owner" ? r.handover_owner_at : r.handover_renter_at)) e.push("confirmHandover");
  }
  if (r.status === "in_progress" && !(rol === "owner" ? r.return_owner_at : r.return_renter_at)) e.push("confirmReturn");
  if (kanitAsamasi(r, simdiMs, bugun)) e.push("addEvidence", "reportDamage");
  return e;
}

/* ---------------- Ortak kayıt yardımcıları ---------------- */
const onbellek = new WeakMap();
const iptalKancalari = new WeakMap();
/** Sistem iptalinde ödeme iadesini kaydeden kanca (P09: odemeServisi.iptalOdemesi). */
export function iptalKancasiKaydet(db, fn) {
  iptalKancalari.set(db, fn);
}
export function akisSorgulari(db) {
  let s = onbellek.get(db);
  if (s) return s;
  s = {
    durumOlayi: db.prepare(`INSERT INTO rental_status_events (rental_id, axis, from_status, to_status, actor_user_id, actor_kind, reason, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    olay: db.prepare(`INSERT OR IGNORE INTO rental_events (rental_id, kind, actor_user_id, actor_kind, note, created_at)
                      VALUES (?, ?, ?, ?, ?, ?)`),
    bildir: db.prepare(`INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)`),
    suresiDolanTalepler: db.prepare("SELECT * FROM rentals WHERE status = 'pending' AND response_due_at <= ?"),
    suresiDolanHoldlar: db.prepare("SELECT * FROM rentals WHERE status = 'approved' AND hold_expires_at <= ?"),
    teslimEdilmeyenler: db.prepare("SELECT * FROM rentals WHERE status = 'confirmed' AND end_date <= ?"),
    gecikenler: db.prepare("SELECT * FROM rentals WHERE status = 'in_progress' AND end_date < ? AND late_flagged_at IS NULL"),
    dusur: db.prepare(`UPDATE rentals SET status = 'expired', status_reason = ?, updated_at = ? WHERE id = ? AND status = ?`),
    sistemIptal: db.prepare(`UPDATE rentals SET status = 'cancelled', cancelled_by = 'system', status_reason = ?, updated_at = ?
                              WHERE id = ? AND status = 'confirmed'`),
    gecikmeIsaretle: db.prepare("UPDATE rentals SET late_flagged_at = ?, updated_at = ? WHERE id = ? AND late_flagged_at IS NULL"),
    // Hatırlatmalar (P10): teslim/iade günü yarın ya da bugünse bir kez bildirilir (dedupe_key).
    yaklasanTeslim: db.prepare(`SELECT r.* FROM rentals r WHERE r.status = 'confirmed' AND r.start_date BETWEEN ? AND ?
                                   AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = r.renter_id
                                                    AND n.dedupe_key = 'rental:' || r.id || ':handover_soon')`),
    yaklasanIade: db.prepare(`SELECT r.* FROM rentals r WHERE r.status = 'in_progress' AND r.end_date BETWEEN ? AND ?
                                 AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = r.renter_id
                                                  AND n.dedupe_key = 'rental:' || r.id || ':return_soon')`),
  };
  onbellek.set(db, s);
  return s;
}

/** Durum geçmişi kaydı. */
export function durumKaydet(db, r, yeni, { aktor = null, tur = "system", neden = null, eksen = "rental", eski = r.status, simdi = nowIso() } = {}) {
  akisSorgulari(db).durumOlayi.run(r.id, eksen, eski, yeni, aktor, tur, neden, simdi);
}

/** Uygulama içi bildirim; aynı (kullanıcı, olay) iki kez yazılmaz. */
export function bildir(db, kullanici, tip, r, { simdi = nowIso(), anahtar = tip.replace(/^rental\./, ""), ek = {} } = {}) {
  akisSorgulari(db).bildir.run(
    kullanici, tip,
    JSON.stringify({ rentalId: r.id, listingId: r.listing_id, start: r.start_date, end: r.end_date, ...ek }),
    `rental:${r.id}:${anahtar}`, simdi,
  );
}

/**
 * Zaman aşımları. Hem zamanlayıcıdan (her dakika) hem de kiralama uçlarının başında çağrılır.
 * Tekrar çalışması güvenlidir: her güncelleme eski durumu koşul olarak kullanır, olay ve
 * bildirimler yalnız gerçekten değişen satır için yazılır; benzersiz dizinler mükerreri engeller.
 * Takvim doğruluğu bu işe bağlı değildir: süresi geçmiş hold sorgularda zaten günleri tutmaz.
 */
export function zamanAsimlariniIsle(db, simdiMs = Date.now()) {
  const s = akisSorgulari(db);
  const simdi = nowIso(simdiMs);
  const bugun = bugunTR(new Date(simdiMs));
  return transaction(db, () => {
    const sonuc = { talep: 0, hold: 0, teslimYok: 0, gecikme: 0, hatirlatma: 0 };

    for (const r of s.suresiDolanTalepler.all(simdi)) {
      const neden = "Eşya sahibi süresi içinde yanıt vermedi.";
      if (!s.dusur.run(neden, simdi, r.id, "pending").changes) continue;
      durumKaydet(db, r, "expired", { neden, simdi });
      bildir(db, r.renter_id, "rental.expired", r, { simdi });
      bildir(db, r.owner_id, "rental.expired", r, { simdi, anahtar: "expired-owner" });
      audit(db, { actorUserId: null, action: "rental.expired", targetType: "rental", targetId: r.id, metadata: { from: "pending" } });
      sonuc.talep += 1;
    }

    for (const r of s.suresiDolanHoldlar.all(simdi)) {
      const neden = "Ödeme süresi doldu; günler yeniden açıldı.";
      if (!s.dusur.run(neden, simdi, r.id, "approved").changes) continue;
      durumKaydet(db, r, "expired", { neden, simdi });
      bildir(db, r.renter_id, "rental.hold_expired", r, { simdi });
      bildir(db, r.owner_id, "rental.hold_expired", r, { simdi, anahtar: "hold_expired-owner" });
      audit(db, { actorUserId: null, action: "rental.hold_expired", targetType: "rental", targetId: r.id });
      sonuc.hold += 1;
    }

    // Kiralama dönemi bitti ama iki taraf teslimi onaylamadı: teslim gerçekleşmedi sayılır.
    for (const r of s.teslimEdilmeyenler.all(bugun)) {
      const neden = "Teslim, kiralama dönemi içinde iki tarafça onaylanmadı.";
      if (!s.sistemIptal.run(neden, simdi, r.id).changes) continue;
      durumKaydet(db, r, "cancelled", { neden, simdi });
      iptalKancalari.get(db)?.(r, { rol: "system", simdi }); // tam iade kararı (dış çağrıyı ödeme işi yapar)
      bildir(db, r.renter_id, "rental.no_handover", r, { simdi });
      bildir(db, r.owner_id, "rental.no_handover", r, { simdi, anahtar: "no_handover-owner" });
      audit(db, { actorUserId: null, action: "rental.no_handover", targetType: "rental", targetId: r.id });
      sonuc.teslimYok += 1;
    }

    // Geç iade: iade günü geçti, iade iki tarafça onaylanmadı. Durum değişmez; olay bir kez yazılır.
    for (const r of s.gecikenler.all(bugun)) {
      if (!s.gecikmeIsaretle.run(simdi, simdi, r.id).changes) continue;
      s.olay.run(r.id, "late", null, "system", `İade günü (${r.end_date}) geçti.`, simdi);
      bildir(db, r.renter_id, "rental.late", r, { simdi });
      bildir(db, r.owner_id, "rental.late", r, { simdi, anahtar: "late-owner" });
      audit(db, { actorUserId: null, action: "rental.late", targetType: "rental", targetId: r.id });
      sonuc.gecikme += 1;
    }

    // Yaklaşan teslim ve iade hatırlatmaları (P10). Tekrar çalışırsa benzersiz anahtar mükerreri önler.
    const yarin = gunEkle(bugun, 1);
    for (const r of s.yaklasanTeslim.all(bugun, yarin)) {
      bildir(db, r.renter_id, "rental.handover_soon", r, { simdi });
      bildir(db, r.owner_id, "rental.handover_soon", r, { simdi, anahtar: "handover_soon-owner" });
      sonuc.hatirlatma += 1;
    }
    for (const r of s.yaklasanIade.all(bugun, yarin)) {
      bildir(db, r.renter_id, "rental.return_soon", r, { simdi });
      bildir(db, r.owner_id, "rental.return_soon", r, { simdi, anahtar: "return_soon-owner" });
      sonuc.hatirlatma += 1;
    }
    return sonuc;
  });
}

/** Sunucu açıkken her dakika zaman aşımlarını işler. Kapanışta durdurulur. */
export function zamanlayiciBaslat(db, log, aralikMs = 60 * 1000) {
  const calis = () => {
    try {
      const s = zamanAsimlariniIsle(db);
      if (s.talep || s.hold || s.teslimYok || s.gecikme) log?.info({ zamanAsimi: s }, "kiralama zaman aşımları işlendi");
    } catch (hata) {
      log?.error({ err: hata }, "kiralama zaman aşımı işi başarısız");
    }
  };
  calis();
  const t = setInterval(calis, aralikMs);
  t.unref();
  return () => clearInterval(t);
}
