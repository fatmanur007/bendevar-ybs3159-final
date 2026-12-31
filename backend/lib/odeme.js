/* =====================================================================
   Ödeme, depozito, iade ve hak ediş kuralları (backend/lib/odeme.js) · P09
   ---------------------------------------------------------------------
   Belge: docs/v2/p09-odeme.md. Sağlayıcı yalnız TEST etiketli simülasyon
   (backend/lib/odeme-simulasyon.js); gerçek tahsilat yok.

   İlkeler
   - Tutar her zaman kiralamanın sunucudaki teklif kaydından gelir; istemci
     yalnız gördüğü tutarı "beklenen" olarak yollar, uyuşmazsa 409.
   - Ödeme başarısını tek başına ne tarayıcı dönüşü ne webhook belirler:
     ikisi de sağlayıcıya sunucudan sorgu yaptırır, tutar / para birimi /
     işlem eşleşmesi doğrulanırsa sonuç uygulanır (sonucuUygula).
   - Her deneme bir ödeme niyeti (payments) ve benzersiz idempotency anahtarı.
     Kiralamaya yalnız bir ödeme kabul edilir; geç ya da mükerrer gelen başarı
     kaydedilir ve tamamı iade edilir.
   - Dış çağrılar veri tabanı işleminin dışında yapılır; karar işlemin içinde
     kaydedilir, iş (isleriCalistir) bekleyen dış adımları anahtarla tekrar
     güvenli biçimde tamamlar.

   Kullanıcı kararları (2026-12-10)
   - Depozito ön provizyon (bloke), tahsil edilmez. Bloke en çok 25 gün açık
     kalır; iade + 48 saatlik kanıt penceresini kapsayamayacak kadar erken
     ödenen kiralamada bloke teslimden önce ayrı adımda alınır.
   - Geç iptal (ücretsiz iptal süresinden sonra, kiracı): kira bedelinin %50'si
     iade. Sahip iptali ve sistem iptalinde tam iade.
   - Hasar kesintisi yalnız iki taraf anlaşırsa: sahip önerir, kiracı kabul
     ederse kısmi tahsil; reddederse uyuşmazlık personel kararını bekler.
   - Hak ediş iadeden 48 saat sonra, açık uyuşmazlık yoksa serbest bırakılır.

   Kupon (lib/kampanya.js): karttan "kira − kupon" çekilir, farkı BendeVar'ın kampanya bütçesi karşılar.
   Sahibin hak edişi ve komisyon indirimsiz kira üzerinden kalır; depozitoya kupon uygulanmaz.
   ===================================================================== */

import { kiralamaSiniri } from "./kiralama-siniri.js";
import { randomBytes } from "node:crypto";
import { transaction } from "../../database/database.js";
import { gecIptalBol } from "./kampanya.js";
import { SURELER, bildir, durumKaydet, holdCanli, kanitAsamasi, trGunBasi } from "./kiralama-akis.js";
import { bugunTR, gunEkle } from "./tarih.js";
import { AppError, audit, nowIso } from "./util.js";

const DAKIKA = 60 * 1000;
const SAAT = 60 * DAKIKA;
const GUN = 24 * SAAT;

export const ODEME = Object.freeze({
  oturumDakika: 30,          // barındırılan ödeme sayfasının en uzun ömrü (hold süresini aşmaz)
  blokeGun: 25,              // ön provizyonun açık kalabileceği en uzun süre (BKM kuralı)
  gecIptalIadeBp: 5000,      // geç iptalde iade oranı
  hakEdisSaat: SURELER.kanitSaat, // iadeden sonra hak ediş / depozito serbest bırakma
  kesintiYanitSaat: 48,      // kiracının kesinti teklifine yanıt süresi
  iadeDenemeSiniri: 5,
  yakinKapanisSaat: 24,      // kapanmış denemeler bu süre boyunca geç sonuç için sorgulanır
});

/** 0003/0007 CHECK'leriyle aynı yuvarlama: yarım kuruş yukarı. */
export const oranla = (tutar, bp) => Math.floor((tutar * bp + 5000) / 10000);
/** Komisyonun içindeki KDV (KDV dahil varsayımı; mali onay gerekir). */
export const kdvAyir = (komisyon, kdvBp) => komisyon - Math.round((komisyon * 10000) / (10000 + kdvBp));

export const IADE_NEDENLERI = Object.freeze({
  renter_cancel: "Ücretsiz iptal: tam iade",
  renter_cancel_late: "Geç iptal: kira bedelinin %50'si iade",
  owner_cancel: "Eşya sahibi iptal etti: tam iade",
  system_cancel: "Teslim gerçekleşmedi: tam iade",
  late_payment: "Ödeme süresi dolduktan sonra ulaştı: tam iade",
  duplicate: "Mükerrer ödeme: tam iade",
});
export const DEPOZITO_ADLARI = Object.freeze({
  not_held: "Bloke henüz alınmadı",
  held: "Kartta bloke (tahsil edilmedi)",
  released: "Bloke çözüldü",
  partially_captured: "Bir kısmı tahsil edildi, kalanı çözüldü",
  captured: "Tamamı tahsil edildi",
  expired: "Bloke süresi doldu",
  cancelled: "Alınmadı (kiralama iptal)",
});
export const HAKEDIS_ADLARI = Object.freeze({
  pending: "Bekliyor",
  on_hold: "Uyuşmazlık nedeniyle tutuluyor",
  released: "Aktarım onaylandı",
  paid: "Aktarıldı",
  cancelled: "İptal (tam iade)",
});
export const KESINTI_ADLARI = Object.freeze({
  proposed: "Kiracının yanıtı bekleniyor",
  accepted: "Kiracı kabul etti",
  rejected: "Kiracı reddetti: personel incelemesi",
  expired: "Yanıt verilmedi: personel incelemesi",
});
export const HATA_ADLARI = Object.freeze({
  CARD_DECLINED: "Kart reddedildi. Başka bir kartla yeniden deneyebilirsin.",
  THREEDS_FAILED: "3D Secure doğrulaması tamamlanmadı. Yeniden deneyebilirsin.",
  DEPOSIT_DECLINED: "Depozito blokesi alınamadı; kira bedeli de çekilmedi.",
  SESSION_EXPIRED: "Ödeme sayfasının süresi doldu.",
  SUPERSEDED: "Yerine yeni bir ödeme denemesi başlatıldı.",
  RENTAL_CANCELLED: "Kiralama iptal edildi.",
  HOLD_EXPIRED: "Ödeme süresi doldu.",
  PROVIDER_ERROR: "Ödeme kuruluşuna ulaşılamadı.",
  DECLINED: "Ödeme onaylanmadı.",
});

/** Depozito blokesinin iade gününün sonu + 48 saati kapsayabildiği en erken an. */
const kapsamaAcilisMs = (r) => trGunBasi(gunEkle(r.end_date, 1)) + ODEME.hakEdisSaat * SAAT - ODEME.blokeGun * GUN;
/**
 * Depozito blokesinin alınabileceği en erken an. Uzun kiralamada bloke dönemi kapsayamaz;
 * o durumda en geç alış gününden bir gün önce alınabilir (süre dolunca 'expired').
 */
export const depozitoAcilisMs = (r) => Math.min(kapsamaAcilisMs(r), trGunBasi(r.start_date) - GUN);
export const depozitoKipi = (r, simdiMs) => (simdiMs >= depozitoAcilisMs(r) ? "with_payment" : "before_handover");
/** Bloke, iade + kanıt penceresini kapsıyor mu? */
export const blokeKapsar = (r, sonIso) => Boolean(sonIso) && Date.parse(sonIso) >= trGunBasi(gunEkle(r.end_date, 1)) + ODEME.hakEdisSaat * SAAT;

const rastgele = (onek) => `${onek}-${randomBytes(12).toString("hex")}`;

/**
 * @param {object} o
 * @param {import("node:sqlite").DatabaseSync} o.db
 * @param {object|null} o.saglayici  simülasyon bağdaştırıcısı; null = ödeme kapalı
 * @param {object} o.ayarlar         config.payments + commissionRateBp
 * @param {object|null} o.kampanya   kupon kuralları (lib/kampanya.js); null = 0047 uygulanmamış
 */
export function odemeServisi({ db, saglayici, ayarlar, kampanya = null, log = null }) {
  const etkin = Boolean(saglayici);
  const st = {
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    ilanBasligi: db.prepare("SELECT title FROM listings WHERE id = ?"),
    odeme: db.prepare("SELECT * FROM payments WHERE id = ?"),
    anahtarla: db.prepare("SELECT * FROM payments WHERE idempotency_key = ?"),
    tokenla: db.prepare("SELECT * FROM payments WHERE provider_token = ?"),
    kabulEdilen: db.prepare("SELECT * FROM payments WHERE rental_id = ? AND purpose = ? AND accepted = 1"),
    denemeler: db.prepare("SELECT * FROM payments WHERE rental_id = ? ORDER BY id DESC"),
    acikDenemeler: db.prepare("SELECT * FROM payments WHERE rental_id = ? AND purpose = ? AND status IN ('initiated', 'processing')"),
    kiralamaAcikDenemeleri: db.prepare("SELECT * FROM payments WHERE rental_id = ? AND status IN ('initiated', 'processing')"),
    esitlenecek: db.prepare(`SELECT * FROM payments WHERE rental_id = ? AND provider_token IS NOT NULL
                               AND (status IN ('initiated', 'processing') OR (status IN ('cancelled', 'expired') AND updated_at > ?))`),
    tumEsitlenecek: db.prepare(`SELECT * FROM payments WHERE provider_token IS NOT NULL
                                  AND (status IN ('initiated', 'processing') OR (status IN ('cancelled', 'expired') AND updated_at > ?))
                                ORDER BY id`),
    tokensuzSuresiGecen: db.prepare("SELECT id FROM payments WHERE provider_token IS NULL AND status = 'initiated' AND expires_at <= ?"),
    odemeEkle: db.prepare(`INSERT INTO payments (rental_id, purpose, provider, is_test, conversation_id, idempotency_key, charge_kurus, preauth_kurus,
                             commission_rate_bp, commission_kurus, owner_share_kurus, expires_at, created_at, updated_at)
                           VALUES (?, ?, 'simulation', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    tokenYaz: db.prepare("UPDATE payments SET provider_token = ?, updated_at = ? WHERE id = ? AND provider_token IS NULL"),
    kapat: db.prepare(`UPDATE payments SET status = ?, failure_code = ?, updated_at = ? WHERE id = ? AND status IN ('initiated', 'processing')`),
    isleniyor: db.prepare("UPDATE payments SET status = 'processing', updated_at = ? WHERE id = ? AND status = 'initiated'"),
    odendi: db.prepare(`UPDATE payments SET status = 'paid', paid_at = ?, provider_payment_id = ?, provider_preauth_id = ?,
                          provider_fee_kurus = ?, failure_code = NULL, updated_at = ? WHERE id = ? AND status <> 'paid'`),
    kabulEt: db.prepare("UPDATE payments SET accepted = 1, updated_at = ? WHERE id = ? AND status = 'paid'"),
    blokesiCozulecek: db.prepare(`SELECT * FROM payments WHERE status = 'paid' AND accepted = 0 AND preauth_kurus > 0
                                    AND preauth_released_at IS NULL ORDER BY id`),
    blokeCozuldu: db.prepare("UPDATE payments SET preauth_released_at = ?, updated_at = ? WHERE id = ? AND preauth_released_at IS NULL"),
    // Kiralama
    kesinlestir: db.prepare(`UPDATE rentals SET status = 'confirmed', payment_status = 'paid', confirmed_at = ?, updated_at = ?
                              WHERE id = ? AND status = 'approved'`),
    odemeDurumu: db.prepare("UPDATE rentals SET payment_status = ?, updated_at = ? WHERE id = ? AND payment_status = ?"),
    rakipTalepler: db.prepare(`SELECT * FROM rentals WHERE listing_id = ? AND id <> ? AND status = 'pending'
                                AND start_date < ? AND ? < end_date`),
    rakipReddet: db.prepare("UPDATE rentals SET status = 'rejected', status_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'"),
    uyusmazlik: db.prepare("UPDATE rentals SET dispute_status = ?, updated_at = ? WHERE id = ? AND dispute_status <> ?"),
    // Alt üye
    hesapEkle: db.prepare("INSERT OR IGNORE INTO payout_accounts (user_id, provider, submerchant_key, is_test, created_at) VALUES (?, 'simulation', ?, 1, ?)"),
    // Depozito
    depozito: db.prepare("SELECT * FROM deposits WHERE rental_id = ?"),
    depozitoEkle: db.prepare(`INSERT INTO deposits (rental_id, amount_kurus, mode, status, payment_id, provider_preauth_id, authorized_at,
                                auth_expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    depozitoBloke: db.prepare(`UPDATE deposits SET status = 'held', payment_id = ?, provider_preauth_id = ?, authorized_at = ?, auth_expires_at = ?,
                                 updated_at = ? WHERE rental_id = ? AND status = 'not_held'`),
    depozitoKapat: db.prepare(`UPDATE deposits SET status = ?, captured_kurus = ?, settled_at = ?, updated_at = ?
                                 WHERE id = ? AND status = ?`),
    blokedekiler: db.prepare("SELECT d.*, r.status AS r_status FROM deposits d JOIN rentals r ON r.id = d.rental_id WHERE d.status = 'held' ORDER BY d.id"),
    alinmayanlar: db.prepare(`SELECT d.* FROM deposits d JOIN rentals r ON r.id = d.rental_id
                               WHERE d.status = 'not_held' AND r.status IN ('cancelled', 'expired', 'rejected', 'completed')`),
    // Kesinti
    kesinti: db.prepare("SELECT * FROM deposit_claims WHERE rental_id = ?"),
    kesintiEkle: db.prepare(`INSERT INTO deposit_claims (rental_id, damage_report_id, amount_kurus, note, status, respond_due_at, created_at, updated_at)
                             VALUES (?, ?, ?, ?, 'proposed', ?, ?, ?)`),
    kesintiYanit: db.prepare("UPDATE deposit_claims SET status = ?, responded_at = ?, updated_at = ? WHERE id = ? AND status = 'proposed'"),
    suresiDolanKesintiler: db.prepare("SELECT * FROM deposit_claims WHERE status = 'proposed' AND respond_due_at <= ?"),
    sahipAcikRaporu: db.prepare(`SELECT id FROM damage_reports WHERE rental_id = ? AND reporter_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1`),
    sahipRaporlariniKapat: db.prepare(`UPDATE damage_reports SET status = 'resolved', resolution_note = ?, updated_at = ?
                                         WHERE rental_id = ? AND reporter_role = 'owner' AND status = 'open'`),
    acikRaporSay: db.prepare("SELECT count(*) AS n FROM damage_reports WHERE rental_id = ? AND status = 'open'"),
    // Uyuşmazlık kararı (P11, yalnız yönetici)
    karar: db.prepare("SELECT * FROM dispute_decisions WHERE rental_id = ?"),
    kararEkle: db.prepare(`INSERT INTO dispute_decisions (rental_id, claim_id, decided_by, captured_kurus, note, created_at)
                           VALUES (?, ?, ?, ?, ?, ?)`),
    tumRaporlariKapat: db.prepare(`UPDATE damage_reports SET status = 'resolved', resolution_note = ?, updated_at = ?
                                     WHERE rental_id = ? AND status = 'open'`),
    // İade
    iadeEkle: db.prepare(`INSERT OR IGNORE INTO refunds (payment_id, idempotency_key, amount_kurus, commission_reversal_kurus, owner_reversal_kurus,
                            reason, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`),
    iadeler: db.prepare("SELECT * FROM refunds WHERE payment_id = ? ORDER BY id"),
    kiralamaIadeleri: db.prepare(`SELECT f.*, p.accepted FROM refunds f JOIN payments p ON p.id = f.payment_id WHERE p.rental_id = ? ORDER BY f.id`),
    bekleyenIadeler: db.prepare("SELECT * FROM refunds WHERE status = 'pending' OR (status = 'failed' AND attempts < ?) ORDER BY id"),
    iadeYeniden: db.prepare("UPDATE refunds SET status = 'pending', updated_at = ? WHERE id = ? AND status = 'failed'"),
    iadeBasarili: db.prepare(`UPDATE refunds SET status = 'succeeded', provider_refund_id = ?, completed_at = ?, attempts = attempts + 1,
                                failure_code = NULL, updated_at = ? WHERE id = ? AND status = 'pending'`),
    iadeBasarisiz: db.prepare("UPDATE refunds SET status = 'failed', failure_code = ?, attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'pending'"),
    basariliIadeToplami: db.prepare("SELECT COALESCE(SUM(amount_kurus), 0) AS n FROM refunds WHERE payment_id = ? AND status = 'succeeded'"),
    acikIadeSay: db.prepare("SELECT count(*) AS n FROM refunds WHERE payment_id = ? AND status <> 'succeeded'"),
    // Hak ediş
    hakEdis: db.prepare("SELECT * FROM payouts WHERE rental_id = ?"),
    hakEdisEkle: db.prepare(`INSERT INTO payouts (owner_id, rental_id, payment_id, rent_share_kurus, amount_kurus, status, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`),
    hakEdisPay: db.prepare(`UPDATE payouts SET rent_share_kurus = ?, amount_kurus = ? + deposit_capture_kurus, available_at = ?, updated_at = ?
                              WHERE id = ? AND status IN ('pending', 'on_hold')`),
    hakEdisDepozito: db.prepare(`UPDATE payouts SET deposit_capture_kurus = ?, amount_kurus = rent_share_kurus + ?, updated_at = ?
                                   WHERE rental_id = ? AND status IN ('pending', 'on_hold')`),
    hakEdisDurum: db.prepare("UPDATE payouts SET status = ?, updated_at = ? WHERE id = ? AND status = ?"),
    hakEdisZaman: db.prepare("UPDATE payouts SET available_at = ?, updated_at = ? WHERE id = ? AND available_at IS NULL"),
    hakEdisSerbest: db.prepare(`UPDATE payouts SET status = 'released', released_at = ?, provider_approval_id = ?, updated_at = ?
                                  WHERE id = ? AND status = 'pending'`),
    hakEdisOdendi: db.prepare("UPDATE payouts SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status = 'released'"),
    acikHakEdisler: db.prepare(`SELECT p.*, r.status AS r_status, r.dispute_status, r.return_actual_at
                                  FROM payouts p JOIN rentals r ON r.id = p.rental_id
                                 WHERE p.status IN ('pending', 'on_hold') ORDER BY p.id`),
    serbestHakEdisler: db.prepare("SELECT * FROM payouts WHERE status = 'released' ORDER BY id"),
    // Defter
    defter: db.prepare(`INSERT OR IGNORE INTO ledger_entries (rental_id, payment_id, refund_id, payout_id, kind, amount_kurus, is_test, entry_key, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`),
    // Webhook
    olayEkle: db.prepare(`INSERT OR IGNORE INTO payment_events (provider, event_id, event_type, provider_token, occurred_at, received_at, payload_json)
                          VALUES ('simulation', ?, ?, ?, ?, ?, ?)`),
    olay: db.prepare("SELECT * FROM payment_events WHERE provider = 'simulation' AND event_id = ?"),
    olayIslendi: db.prepare("UPDATE payment_events SET processed_at = ?, outcome = ? WHERE id = ?"),
    // Mutabakat
    odenmisler: db.prepare("SELECT * FROM payments WHERE status = 'paid' ORDER BY id"),
  };

  // Kabul edilen ödeme + kupon = kira toplamı; tutmayan kiralama mutabakatta fark olarak görünür
  const kuponFarklari = kampanya && db.prepare(`SELECT * FROM (SELECT p.conversation_id, p.charge_kurus, r.total_kurus,
      coalesce((SELECT l.amount_kurus FROM campaign_redemptions x JOIN campaign_ledger l ON l.redemption_id = x.id AND l.kind = 'coupon_cost' WHERE x.payment_id = p.id), 0) AS kupon
    FROM payments p JOIN rentals r ON r.id = p.rental_id WHERE p.purpose = 'rental' AND p.accepted = 1) WHERE charge_kurus + kupon <> total_kurus`);

  const defterYaz = (r, { odeme = null, iade = null, hakEdis = null }, tur, tutar, anahtar, simdi) => {
    if (tutar > 0) st.defter.run(r.id ?? r, odeme, iade, hakEdis, tur, tutar, anahtar, simdi);
  };

  /* =========================== Sonucu uygulama (tek doğruluk yolu) =========================== */
  /**
   * Sağlayıcı sorgusunun sonucunu kayda geçirir. İşlem içinde, tekrar güvenli.
   * Döner: 'applied' | 'no_change' | 'mismatch'
   */
  function sonucuUygula(odemeId, q, simdiMs = Date.now()) {
    return transaction(db, () => {
      const p = st.odeme.get(odemeId);
      const simdi = nowIso(simdiMs);
      if (!p || q.conversationId !== p.conversation_id || q.token !== p.provider_token) {
        audit(db, { action: "payment.mismatch", targetType: "payment", targetId: p?.id ?? null, metadata: { field: "conversation" } });
        return "mismatch";
      }
      if (q.status === "open") return "no_change";
      if (q.status === "processing") return st.isleniyor.run(simdi, p.id).changes ? "applied" : "no_change";
      if (q.status === "failed" || q.status === "expired") {
        if (!st.kapat.run(q.status === "failed" ? "failed" : "expired", q.failureCode ?? "DECLINED", simdi, p.id).changes) return "no_change";
        audit(db, { action: "payment.failed", targetType: "payment", targetId: p.id, metadata: { rentalId: p.rental_id, code: q.failureCode } });
        return "applied";
      }
      if (q.status !== "succeeded") return "no_change";

      // Sunucudan tutar / para birimi / işlem eşleşmesi
      const tutarTamam = q.chargeKurus === p.charge_kurus && q.preauthKurus === p.preauth_kurus && q.currency === p.currency
        && (p.charge_kurus === 0 || Boolean(q.paymentId)) && (p.preauth_kurus === 0 || Boolean(q.preauthId));
      if (!tutarTamam) {
        audit(db, { action: "payment.mismatch", targetType: "payment", targetId: p.id, metadata: { rentalId: p.rental_id, field: "amount" } });
        return "mismatch";
      }
      if (p.status === "paid") return "no_change";
      st.odendi.run(q.completedAt ?? simdi, q.paymentId ?? null, q.preauthId ?? null, q.feeKurus ?? 0, simdi, p.id);
      const o = st.odeme.get(p.id);
      const r = st.kiralama.get(p.rental_id);
      audit(db, { action: "payment.succeeded", targetType: "payment", targetId: p.id, metadata: { rentalId: r.id, purpose: p.purpose, test: true } });

      // Defter: her tahsilat kaydedilir (kabul edilmese de; iade karşı kayıtla kapanır)
      if (o.charge_kurus > 0) {
        const kdv = kdvAyir(o.commission_kurus, ayarlar.commissionVatBp);
        defterYaz(r, { odeme: o.id }, "rent_charged", o.charge_kurus, `pay:${o.id}:rent`, simdi);
        defterYaz(r, { odeme: o.id }, "commission", o.commission_kurus, `pay:${o.id}:commission`, simdi);
        defterYaz(r, { odeme: o.id }, "commission_vat", kdv, `pay:${o.id}:vat`, simdi);
        defterYaz(r, { odeme: o.id }, "owner_share", o.owner_share_kurus, `pay:${o.id}:owner`, simdi);
        defterYaz(r, { odeme: o.id }, "provider_fee", o.provider_fee_kurus, `pay:${o.id}:fee`, simdi);
      }

      if (o.purpose === "rental") {
        const baskaKabul = st.kabulEdilen.get(r.id, "rental");
        // Kuponlu ödeme ancak kupon hâlâ bu müşterinin hakkıysa kabul edilir (kapanmış denemenin geç gelen sonucu)
        const kupon = kampanya?.odemedeki(o.id) ?? null;
        if (!baskaKabul && holdCanli(r, simdi) && (!kupon || kampanya.uygula(kupon, simdi))) {
          kiralamayiKesinlestir(r, o, q, simdi, kupon);
          return "applied";
        }
        if (kupon) kampanya.birak(kupon, simdi);
        // Süre doldu, kiralama iptal edildi ya da ödeme zaten alındı: kabul edilmez, tamamı iade.
        const neden = baskaKabul ? "duplicate" : "late_payment";
        iadeOlustur(o, o.charge_kurus, o.commission_kurus, neden, simdi);
        if (!baskaKabul && st.odemeDurumu.run("refund_pending", simdi, r.id, "unpaid").changes) {
          durumKaydet(db, r, "refund_pending", { eksen: "payment", eski: "unpaid", neden: IADE_NEDENLERI[neden], simdi });
        }
        bildir(db, r.renter_id, "payment.refunded_unaccepted", r, { simdi, anahtar: `payment:${o.id}:unaccepted`, ek: { reason: neden } });
        audit(db, { action: "payment.not_accepted", targetType: "payment", targetId: o.id, metadata: { rentalId: r.id, reason: neden } });
        return "applied";
      }

      // Depozito adımı
      const d = st.depozito.get(r.id);
      if (d && d.status === "not_held" && r.status === "confirmed" && !st.kabulEdilen.get(r.id, "deposit")) {
        st.kabulEt.run(simdi, o.id);
        st.depozitoBloke.run(o.id, q.preauthId, simdi, q.preauthExpiresAt, simdi, r.id);
        defterYaz(r, { odeme: o.id }, "deposit_held", d.amount_kurus, `dep:${d.id}:held`, simdi);
        durumKaydet(db, r, "held", { eksen: "deposit", eski: "not_held", neden: "Depozito kartta bloke edildi (TEST).", simdi });
        bildir(db, r.owner_id, "deposit.held", r, { simdi });
        return "applied";
      }
      audit(db, { action: "payment.not_accepted", targetType: "payment", targetId: o.id, metadata: { rentalId: r.id, reason: "deposit_not_needed" } });
      return "applied"; // bloke, kabul edilmeyen ödeme olarak işte çözülür
    });
  }

  function kiralamayiKesinlestir(r, o, q, simdi, kupon = null) {
    st.kabulEt.run(simdi, o.id);
    if (!st.kesinlestir.run(simdi, simdi, r.id).changes) throw new Error("kiralama kesinleştirilemedi");
    durumKaydet(db, r, "paid", { eksen: "payment", eski: r.payment_status, neden: "Ödeme sağlayıcıdan doğrulandı (TEST).", simdi });
    durumKaydet(db, r, "confirmed", { neden: "Ödeme doğrulandı; kiralama kesinleşti.", simdi });
    if (r.deposit_kurus > 0) {
      const blokeli = o.preauth_kurus > 0;
      st.depozitoEkle.run(r.id, r.deposit_kurus, blokeli ? "with_payment" : "before_handover", blokeli ? "held" : "not_held",
        blokeli ? o.id : null, blokeli ? q.preauthId : null, blokeli ? simdi : null, blokeli ? q.preauthExpiresAt : null, simdi, simdi);
      if (blokeli) {
        const d = st.depozito.get(r.id);
        defterYaz(r, { odeme: o.id }, "deposit_held", d.amount_kurus, `dep:${d.id}:held`, simdi);
        durumKaydet(db, r, "held", { eksen: "deposit", eski: null, neden: "Depozito kartta bloke edildi (TEST).", simdi });
      }
    }
    const sahipPayi = o.owner_share_kurus + (kupon?.owner_part_kurus ?? 0); // kupon sahibin hak edişini azaltmaz
    st.hakEdisEkle.run(r.owner_id, r.id, o.id, sahipPayi, sahipPayi, simdi, simdi);
    bildir(db, r.owner_id, "rental.confirmed", r, { simdi });
    bildir(db, r.renter_id, "rental.confirmed", r, { simdi, anahtar: "confirmed-renter" });
    audit(db, { action: "rental.confirmed", targetType: "rental", targetId: r.id, metadata: { paymentId: o.id, test: true } });
    // Aynı günlere bekleyen diğer talepler artık karşılanamaz.
    for (const d of st.rakipTalepler.all(r.listing_id, r.id, r.end_date, r.start_date)) {
      const neden = "Bu günler başka bir kiralama için kesinleşti.";
      if (!st.rakipReddet.run(neden, simdi, d.id).changes) continue;
      durumKaydet(db, d, "rejected", { neden, simdi });
      bildir(db, d.renter_id, "rental.rejected", d, { simdi });
    }
  }

  function iadeOlustur(o, tutar, komisyonDuzeltme, neden, simdi) {
    const anahtar = `iade-${o.conversation_id}-${neden}`;
    return st.iadeEkle.run(o.id, anahtar, tutar, komisyonDuzeltme, tutar - komisyonDuzeltme, neden, simdi, simdi).changes > 0;
  }

  /* =========================== Ödeme başlatma =========================== */
  const sayfaAdresi = (token) => `/odeme-test.html?token=${encodeURIComponent(token)}`;

  async function baslat({ rentalId, kullanici, purpose, idempotencyKey, expectedChargeKurus, expectedDepositKurus, couponId = null }) {
    if (!etkin) throw new AppError(503, "PAYMENTS_UNAVAILABLE", "Ödeme altyapısı bu ortamda açık değil.");
    await esitle(rentalId); // önceki denemenin gerçek sonucu: mükerrer ödemeyi önler
    const simdiMs = Date.now();
    const simdi = nowIso(simdiMs);
    const karar = transaction(db, () => {
      const r = st.kiralama.get(rentalId);
      if (!r || r.renter_id !== kullanici) throw new AppError(404, "NOT_FOUND", "Kiralama bulunamadı.");
      const once = st.anahtarla.get(idempotencyKey);
      if (once) {
        if (once.rental_id !== rentalId || once.purpose !== purpose || (kampanya?.odemedeki(once.id)?.coupon_id ?? null) !== couponId) {
          throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Bu istek anahtarı başka bir ödeme için kullanıldı.");
        }
        return { odeme: once, kapatilacak: [], replay: true };
      }
      let charge;
      let preauth;
      let kupon = null;
      let kapatilacak = [];
      const oncekileriKapat = () => { // yerine geçilen deneme ayırdığı kuponu da bırakır
        kapatilacak = st.acikDenemeler.all(r.id, purpose);
        for (const k of kapatilacak) st.kapat.run("cancelled", "SUPERSEDED", simdi, k.id);
      };
      if (couponId !== null && (purpose !== "rental" || !kampanya)) throw new AppError(400, "COUPON_NOT_ALLOWED", "Kupon yalnız kira ödemesinde kullanılabilir.");
      if (purpose === "rental") {
        if (st.kabulEdilen.get(r.id, "rental")) throw new AppError(409, "ALREADY_PAID", "Bu kiralamanın ödemesi alındı.");
        if (r.status === "expired" && r.approved_at) {
          throw new AppError(409, "HOLD_EXPIRED", "Ödeme süresi doldu; günler yeniden açıldı. Yeni bir talep gönderebilirsin.");
        }
        if (!holdCanli(r, simdi)) throw new AppError(409, "INVALID_STATE", "Bu kiralama ödeme adımında değil.");
        kiralamaSiniri(db).odemeOncesi(r);
        if (couponId !== null) {
          oncekileriKapat();
          kupon = kampanya.hazirla(r, couponId, simdi);
        }
        charge = kupon ? kupon.kart : r.total_kurus;
        preauth = r.deposit_kurus > 0 && depozitoKipi(r, simdiMs) === "with_payment" ? r.deposit_kurus : 0;
      } else {
        const d = st.depozito.get(r.id);
        if (r.status !== "confirmed" || !d || d.status !== "not_held") throw new AppError(409, "INVALID_STATE", "Depozito blokesi bu aşamada alınamaz.");
        if (simdiMs < depozitoAcilisMs(r)) {
          throw new AppError(409, "TOO_EARLY", "Depozito blokesi henüz alınamaz; kiralama ayrıntısındaki tarihten itibaren dene.");
        }
        charge = 0;
        preauth = d.amount_kurus;
      }
      if (expectedChargeKurus !== charge || expectedDepositKurus !== r.deposit_kurus) {
        throw new AppError(409, "PRICE_CHANGED", "Tutar değişti. Sayfayı yenileyip yeni tutarı kontrol et.");
      }
      if (!kupon) oncekileriKapat();
      const sonMs = Math.min(simdiMs + ODEME.oturumDakika * DAKIKA, purpose === "rental" ? Date.parse(r.hold_expires_at) : Infinity);
      const komisyon = purpose !== "rental" ? 0 : kupon ? kupon.kartKomisyon : r.commission_kurus;
      const sahip = purpose === "rental" ? charge - komisyon : 0;
      const id = Number(st.odemeEkle.run(r.id, purpose, rastgele("bv"), idempotencyKey, charge, preauth,
        r.commission_rate_bp, komisyon, sahip, nowIso(sonMs), simdi, simdi).lastInsertRowid);
      if (kupon) kampanya.ayir(r, kupon, id, simdi);
      audit(db, { actorUserId: kullanici, action: "payment.initiated", targetType: "payment", targetId: id, metadata: { rentalId: r.id, purpose, test: true } });
      return { odeme: st.odeme.get(id), kapatilacak, replay: false };
    });

    for (const k of karar.kapatilacak) {
      if (k.provider_token) await saglayici.oturumuKapat(k.provider_token).catch((h) => log?.warn({ err: h }, "oturum kapatılamadı"));
    }
    let p = karar.odeme;
    if (p.status === "initiated" && !p.provider_token) {
      try {
        const r = st.kiralama.get(rentalId);
        const altUye = await saglayici.altUye(r.owner_id);
        st.hesapEkle.run(r.owner_id, altUye, simdi);
        const o = await saglayici.odemeOturumu({
          conversationId: p.conversation_id,
          chargeKurus: p.charge_kurus,
          preauthKurus: p.preauth_kurus,
          submerchantKey: altUye,
          submerchantKurus: p.owner_share_kurus,
          itemTitle: st.ilanBasligi.get(r.listing_id)?.title ?? "Kiralama",
          callbackUrl: `/odeme.html?kiralama=${r.id}&donus=1${purpose === "deposit" ? "&amac=depozito" : ""}`,
          expiresAt: p.expires_at,
        });
        st.tokenYaz.run(o.token, nowIso(), p.id);
      } catch (hata) {
        log?.warn({ err: hata }, "ödeme oturumu açılamadı");
        st.kapat.run("failed", "PROVIDER_ERROR", nowIso(), p.id);
        throw new AppError(503, "PROVIDER_UNAVAILABLE", "Ödeme kuruluşuna şu an ulaşılamıyor. Biraz sonra yeniden dene.");
      }
      p = st.odeme.get(p.id);
    }
    const acik = p.status === "initiated" && p.expires_at > nowIso();
    return { payment: odemeDis(p), paymentPageUrl: acik && p.provider_token ? sayfaAdresi(p.provider_token) : null, replay: karar.replay };
  }

  /* =========================== Eşitleme (sunucudan sorgu) =========================== */
  async function denemeyiEsitle(p, simdiMs = Date.now()) {
    let q;
    try {
      q = await saglayici.sorgula(p.provider_token, simdiMs);
    } catch (hata) {
      log?.warn({ err: hata, paymentId: p.id }, "ödeme sorgulanamadı");
      return "error";
    }
    const sonuc = sonucuUygula(p.id, q, simdiMs);
    // Hâlâ açık oturum: süresi dolduysa ya da deneme bizim tarafta kapandıysa sağlayıcıda da kapat.
    const g = st.odeme.get(p.id);
    const r = st.kiralama.get(g.rental_id);
    const odenebilir = g.purpose === "rental" ? holdCanli(r, nowIso(simdiMs)) : st.depozito.get(r.id)?.status === "not_held" && r.status === "confirmed";
    if (q.status === "open" && (g.status !== "initiated" || g.expires_at <= nowIso(simdiMs) || !odenebilir)) {
      await saglayici.oturumuKapat(g.provider_token).catch(() => {});
      const kod = g.expires_at <= nowIso(simdiMs) ? "SESSION_EXPIRED" : g.purpose === "rental" && r.status === "expired" ? "HOLD_EXPIRED" : "RENTAL_CANCELLED";
      st.kapat.run(g.expires_at <= nowIso(simdiMs) ? "expired" : "cancelled", kod, nowIso(simdiMs), g.id);
    }
    return sonuc;
  }

  async function esitle(rentalId, simdiMs = Date.now()) {
    if (!etkin) return;
    const sinir = nowIso(simdiMs - ODEME.yakinKapanisSaat * SAAT);
    for (const p of st.esitlenecek.all(rentalId, sinir)) await denemeyiEsitle(p, simdiMs);
  }

  /** Tarayıcı dönüşü: yalnız sorgu tetikler, sonucu kendisi belirlemez. */
  async function dogrula(rentalId, simdiMs = Date.now()) {
    await esitle(rentalId, simdiMs);
    await isleriCalistir(simdiMs);
  }

  /* =========================== Webhook =========================== */
  async function webhookIsle(basliklar, hamGovde) {
    if (!etkin) throw new AppError(404, "NOT_FOUND", "Bulunamadı.");
    const olay = saglayici.webhookDogrula(basliklar, hamGovde);
    if (!olay) throw new AppError(401, "INVALID_SIGNATURE", "İmza doğrulanamadı.");
    const simdi = nowIso();
    // Hassas veri yok: yalnız olay türü, belirteç, durum ve zaman saklanır.
    const yuk = JSON.stringify({ eventType: olay.eventType, token: olay.token, status: String(olay.status ?? "").slice(0, 20), occurredAt: olay.occurredAt });
    st.olayEkle.run(olay.eventId, olay.eventType, olay.token, olay.occurredAt, simdi, yuk);
    const kayit = st.olay.get(olay.eventId);
    if (kayit.processed_at && kayit.outcome !== "error") return { received: true, duplicate: true };
    const p = st.tokenla.get(olay.token);
    let sonuc = "unknown_payment";
    if (p) {
      // Olayın söylediği durum değil, sağlayıcının şu anki kaydı esas alınır (sıra dışı olaylar zararsız).
      sonuc = await denemeyiEsitle(p);
      if (sonuc === "error") {
        st.olayIslendi.run(nowIso(), "error", kayit.id);
        throw new AppError(503, "PROVIDER_UNAVAILABLE", "Ödeme doğrulanamadı; olay yeniden denenebilir.");
      }
    }
    st.olayIslendi.run(nowIso(), sonuc, kayit.id);
    await isleriCalistir();
    return { received: true, duplicate: false, outcome: sonuc };
  }

  /* =========================== İptal (kiralama işleminin içinde) =========================== */
  /**
   * Kiralama iptal edilirken çağrılır (çağıranın işlemi içinde). İade kararını kaydeder;
   * sağlayıcıya iade isteğini iş gönderir. Döner: { refundKurus, reason }.
   */
  function iptalOdemesi(r, { rol, gec = false, simdi = nowIso() }) {
    for (const k of st.kiralamaAcikDenemeleri.all(r.id)) st.kapat.run("cancelled", "RENTAL_CANCELLED", simdi, k.id);
    const d = st.depozito.get(r.id);
    if (d && d.status === "not_held") {
      st.depozitoKapat.run("cancelled", 0, simdi, simdi, d.id, "not_held");
    }
    const o = st.kabulEdilen.get(r.id, "rental");
    if (!o) return { refundKurus: 0, reason: null };
    const neden = rol === "system" ? "system_cancel" : rol === "owner" ? "owner_cancel" : gec ? "renter_cancel_late" : "renter_cancel";
    const kismi = gec && rol === "renter";
    const kupon = kampanya?.uygulanan(r.id) ?? null;
    let iade = kismi ? oranla(o.charge_kurus, ODEME.gecIptalIadeBp) : o.charge_kurus;
    const kalan = o.charge_kurus - iade;
    // Komisyon tabanı: kalan kira (hizmet bedeli 0; bkz. lib/kiralama.js)
    let sahipKalan = kalan - oranla(kalan, o.commission_rate_bp);
    let komisyonDuzeltme = o.commission_kurus - (kalan - sahipKalan);
    if (kupon && kismi) { // kart ve kupon payı aynı oranda geri alınır; kalan kira ikisinin toplamıdır
      const b = gecIptalBol({ kartSahip: o.owner_share_kurus, kartKomisyon: o.commission_kurus, butceSahip: kupon.owner_part_kurus, butceKomisyon: kupon.commission_part_kurus }, ODEME.gecIptalIadeBp, o.commission_rate_bp);
      ({ iade, sahipKalan, iadeKomisyon: komisyonDuzeltme } = b);
      kampanya.geriAl(kupon, b.kuponIadeSahip, b.kuponIadeKomisyon, simdi);
    } else if (kupon) kampanya.geriAl(kupon, kupon.owner_part_kurus, kupon.commission_part_kurus, simdi);
    iadeOlustur(o, iade, komisyonDuzeltme, neden, simdi);
    if (st.odemeDurumu.run("refund_pending", simdi, r.id, "paid").changes) {
      durumKaydet(db, r, "refund_pending", { eksen: "payment", eski: "paid", neden: IADE_NEDENLERI[neden], simdi });
    }
    const h = st.hakEdis.get(r.id);
    if (h) {
      if (kalan === 0) st.hakEdisDurum.run("cancelled", simdi, h.id, h.status);
      else st.hakEdisPay.run(sahipKalan, sahipKalan, simdi, simdi, h.id);
    }
    return { refundKurus: iade, reason: neden };
  }

  /* =========================== Depozito kesintisi =========================== */
  function kesintiOner(r, kullanici, { amountKurus, note }, simdiMs = Date.now()) {
    const simdi = nowIso(simdiMs);
    if (r.owner_id !== kullanici) throw new AppError(403, "WRONG_PARTY", "Kesintiyi yalnız eşya sahibi önerebilir.");
    const d = st.depozito.get(r.id);
    if (!d || d.status !== "held") throw new AppError(409, "INVALID_STATE", "Kartta bloke edilmiş depozito yok.");
    if (st.kesinti.get(r.id)) throw new AppError(409, "CLAIM_EXISTS", "Bu kiralama için kesinti teklifi zaten gönderildi.");
    if (kanitAsamasi(r, simdiMs, bugunTR(new Date(simdiMs))) !== "return") {
      throw new AppError(409, "INVALID_STATE", "Kesinti, iade aşamasında ve iadeden sonraki 48 saat içinde önerilebilir.");
    }
    const rapor = st.sahipAcikRaporu.get(r.id, kullanici);
    if (!rapor) throw new AppError(409, "REPORT_REQUIRED", "Önce hasar ya da eksik bildirimi aç; kesinti o bildirime bağlanır.");
    if (!Number.isInteger(amountKurus) || amountKurus < 100 || amountKurus > d.amount_kurus) {
      throw new AppError(400, "VALIDATION", "Kesinti 1 TL ile depozito tutarı arasında olmalı.", { amountKurus: "Depozitoyu aşamaz." });
    }
    st.kesintiEkle.run(r.id, rapor.id, amountKurus, note, nowIso(simdiMs + ODEME.kesintiYanitSaat * SAAT), simdi, simdi);
    bildir(db, r.renter_id, "deposit.claim_proposed", r, { simdi, ek: { amountKurus } });
    audit(db, { actorUserId: kullanici, action: "deposit.claim_proposed", targetType: "rental", targetId: r.id, metadata: { amountKurus } });
  }

  function kesintiYanitla(r, kullanici, karar, simdiMs = Date.now()) {
    const simdi = nowIso(simdiMs);
    if (r.renter_id !== kullanici) throw new AppError(403, "WRONG_PARTY", "Teklifi yalnız kiracı yanıtlayabilir.");
    const k = st.kesinti.get(r.id);
    if (!k) throw new AppError(404, "NOT_FOUND", "Kesinti teklifi bulunamadı.");
    if (k.status === (karar === "accept" ? "accepted" : "rejected")) return { replay: true };
    if (k.status !== "proposed" || k.respond_due_at <= simdi) throw new AppError(409, "INVALID_STATE", "Bu teklif artık yanıtlanamaz.");
    st.kesintiYanit.run(karar === "accept" ? "accepted" : "rejected", simdi, simdi, k.id);
    if (karar === "accept") {
      st.sahipRaporlariniKapat.run(`Kiracı depozitodan ${(k.amount_kurus / 100).toFixed(2)} TL kesintiyi kabul etti.`, simdi, r.id);
      if (st.acikRaporSay.get(r.id).n === 0 && st.uyusmazlik.run("resolved", simdi, r.id, "resolved").changes) {
        durumKaydet(db, r, "resolved", { eksen: "dispute", eski: "open", aktor: kullanici, tur: "renter", neden: "Kiracı kesinti teklifini kabul etti.", simdi });
      }
      bildir(db, r.owner_id, "deposit.claim_accepted", r, { simdi });
    } else {
      bildir(db, r.owner_id, "deposit.claim_rejected", r, { simdi });
    }
    audit(db, { actorUserId: kullanici, action: `deposit.claim_${karar === "accept" ? "accepted" : "rejected"}`, targetType: "rental", targetId: r.id });
    return { replay: false };
  }

  /* =========================== Uyuşmazlık kararı (P11) ===========================
     Taraflar anlaşamadığında (teklif reddedildi, süresi doldu ya da hiç teklif yok) yönetici karar verir.
     Kesinti 0 ile sahibin talep ettiği tutar arasındadır; teklif yoksa yalnız 0 (sahip kesinti istemedi).
     Para hareketi burada olmaz: karar kaydedilir, tahsil ya da serbest bırakma iş döngüsünde aynı TEST
     yolundan yapılır (kabul edilen teklifle aynı). Karar değiştirilemez ve kiralama başına birdir. */
  function uyusmazlikKarari(rentalId, yonetici, { capturedKurus, note }, simdiMs = Date.now()) {
    const simdi = nowIso(simdiMs);
    return transaction(db, () => {
      const r = st.kiralama.get(rentalId);
      if (!r) throw new AppError(404, "NOT_FOUND", "Kiralama bulunamadı.");
      if (st.karar.get(r.id)) throw new AppError(409, "ALREADY_DECIDED", "Bu uyuşmazlık için karar zaten verildi.");
      if (r.dispute_status !== "open") throw new AppError(409, "NO_OPEN_DISPUTE", "Bu kiralamada açık uyuşmazlık yok.");
      if (yonetici === r.renter_id || yonetici === r.owner_id) throw new AppError(403, "PARTY_CONFLICT", "Tarafı olduğun kiralamaya karar veremezsin.");
      const k = st.kesinti.get(r.id);
      if (k && k.status === "proposed") throw new AppError(409, "CLAIM_PENDING", "Kiracının teklife yanıt süresi henüz dolmadı.");
      const d = st.depozito.get(r.id);
      const ust = k && k.status !== "accepted" ? Math.min(k.amount_kurus, d?.status === "held" ? d.amount_kurus : 0) : 0;
      if (!Number.isInteger(capturedKurus) || capturedKurus < 0 || capturedKurus > ust) {
        throw new AppError(400, "VALIDATION", ust ? `Kesinti 0 ile ${(ust / 100).toFixed(2)} TL arasında olmalı.` : "Kesinti teklifi ya da blokede depozito yok; kesinti 0 olmalı.",
          { capturedKurus: "Geçersiz tutar." });
      }
      st.kararEkle.run(r.id, k?.id ?? null, yonetici, capturedKurus, note, simdi);
      const ozet = capturedKurus ? `Ekip kararı: depozitodan ${(capturedKurus / 100).toFixed(2)} TL kesinti.` : "Ekip kararı: kesinti yok, depozito serbest bırakılır.";
      st.tumRaporlariKapat.run(ozet, simdi, r.id);
      st.uyusmazlik.run("resolved", simdi, r.id, "resolved");
      durumKaydet(db, r, "resolved", { eksen: "dispute", eski: "open", aktor: yonetici, tur: "admin", neden: ozet, simdi });
      for (const kisi of [r.renter_id, r.owner_id]) {
        bildir(db, kisi, "dispute.resolved", r, { simdi, anahtar: `dispute.resolved-${kisi}`, ek: { capturedKurus } });
      }
      audit(db, { actorUserId: yonetici, action: "dispute.decided", targetType: "rental", targetId: r.id, metadata: { capturedKurus, claimId: k?.id ?? null } });
      return st.karar.get(r.id);
    });
  }

  /* =========================== İş: bekleyen dış adımlar =========================== */
  let zincir = Promise.resolve();
  /** Tekrar güvenli; çakışan çağrılar sıraya girer. */
  function isleriCalistir(simdiMs) {
    if (!etkin) return Promise.resolve(null);
    const calis = zincir.then(() => tekCalisma(simdiMs ?? Date.now()));
    zincir = calis.catch((hata) => log?.error({ err: hata }, "ödeme işi başarısız"));
    return calis;
  }

  async function tekCalisma(simdiMs) {
    const simdi = nowIso(simdiMs);
    const s = { esitlenen: 0, iade: 0, blokeCozulen: 0, tahsil: 0, blokeSuresi: 0, kesintiSuresi: 0, hakEdis: 0, aktarim: 0 };

    // 1) Açık ve yakın zamanda kapanmış denemeler: gerçek sonucu sorgula, gereken oturumu kapat.
    for (const p of st.tumEsitlenecek.all(nowIso(simdiMs - ODEME.yakinKapanisSaat * SAAT))) {
      if ((await denemeyiEsitle(p, simdiMs)) === "applied") s.esitlenen += 1;
    }
    for (const { id } of st.tokensuzSuresiGecen.all(simdi)) st.kapat.run("expired", "SESSION_EXPIRED", simdi, id);

    // 2) Kabul edilmeyen ödemelerin blokesi
    for (const p of st.blokesiCozulecek.all()) {
      try {
        await saglayici.blokeCoz({ preauthId: p.provider_preauth_id, simdiMs });
      } catch (hata) {
        if (!["PREAUTH_CAPTURED"].includes(hata.kod)) log?.warn({ err: hata }, "bloke çözülemedi");
      }
      st.blokeCozuldu.run(simdi, simdi, p.id);
      s.blokeCozulen += 1;
    }

    // 3) İadeler (anahtarla tekrar güvenli)
    for (const f of st.bekleyenIadeler.all(ODEME.iadeDenemeSiniri)) {
      if (f.status === "failed") st.iadeYeniden.run(simdi, f.id);
      const o = st.odeme.get(f.payment_id);
      let sonuc;
      try {
        sonuc = await saglayici.iadeEt({ paymentId: o.provider_payment_id, amountKurus: f.amount_kurus, refundKey: f.idempotency_key });
      } catch (hata) {
        st.iadeBasarisiz.run(String(hata.kod ?? "PROVIDER_ERROR").slice(0, 60), simdi, f.id);
        log?.warn({ err: hata, refundId: f.id }, "iade yapılamadı");
        continue;
      }
      transaction(db, () => {
        if (!st.iadeBasarili.run(sonuc.refundId, simdi, simdi, f.id).changes) return;
        const r = st.kiralama.get(o.rental_id);
        defterYaz(r, { odeme: o.id, iade: f.id }, "refund", f.amount_kurus, `ref:${f.id}:refund`, simdi);
        defterYaz(r, { odeme: o.id, iade: f.id }, "commission_reversal", f.commission_reversal_kurus, `ref:${f.id}:commission`, simdi);
        defterYaz(r, { odeme: o.id, iade: f.id }, "owner_share_reversal", f.owner_reversal_kurus, `ref:${f.id}:owner`, simdi);
        if (r.payment_status === "refund_pending" && st.acikIadeSay.get(o.id).n === 0) {
          const kabulEdilen = st.kabulEdilen.get(r.id, "rental");
          const toplam = st.basariliIadeToplami.get(o.id).n;
          const yeni = !kabulEdilen || toplam >= o.charge_kurus ? "refunded" : "partially_refunded";
          if (st.odemeDurumu.run(yeni, simdi, r.id, "refund_pending").changes) {
            durumKaydet(db, r, yeni, { eksen: "payment", eski: "refund_pending", neden: "İade ödeme kuruluşuna iletildi (TEST).", simdi });
          }
        }
        bildir(db, r.renter_id, "payment.refunded", r, { simdi, anahtar: `refund:${f.id}`, ek: { amountKurus: f.amount_kurus, reason: f.reason } });
        audit(db, { action: "payment.refunded", targetType: "payment", targetId: o.id, metadata: { refundId: f.id, amountKurus: f.amount_kurus, reason: f.reason } });
      });
      s.iade += 1;
    }

    // 4) Depozito: süre dolumu, kabul edilen kesinti, serbest bırakma
    for (const d of st.blokedekiler.all()) {
      const r = st.kiralama.get(d.rental_id);
      const k = st.kesinti.get(r.id);
      const karar = st.karar.get(r.id);
      // Tahsil edilecek tutar: kabul edilen teklif ya da yöneticinin kararı (P11)
      const alinacak = k && k.status === "accepted" ? k.amount_kurus : karar?.captured_kurus > 0 ? karar.captured_kurus : 0;
      if (d.auth_expires_at <= simdi) {
        transaction(db, () => {
          if (!st.depozitoKapat.run("expired", 0, simdi, simdi, d.id, "held").changes) return;
          defterYaz(r, { odeme: d.payment_id }, "deposit_expired", d.amount_kurus, `dep:${d.id}:expired`, simdi);
          durumKaydet(db, r, "expired", { eksen: "deposit", eski: "held", neden: "Bloke süresi doldu; ödeme kuruluşu blokeyi kaldırdı.", simdi });
          bildir(db, r.owner_id, "deposit.expired", r, { simdi });
          bildir(db, r.renter_id, "deposit.expired", r, { simdi, anahtar: "deposit.expired-renter" });
          audit(db, { action: "deposit.expired", targetType: "rental", targetId: r.id });
        });
        s.blokeSuresi += 1;
        continue;
      }
      if (alinacak > 0) {
        let tahsil;
        try {
          tahsil = await saglayici.blokeTahsil({ preauthId: d.provider_preauth_id, amountKurus: alinacak, simdiMs });
        } catch (hata) {
          log?.warn({ err: hata, depositId: d.id }, "depozito tahsil edilemedi");
          continue;
        }
        transaction(db, () => {
          const tam = tahsil.capturedKurus >= d.amount_kurus;
          if (!st.depozitoKapat.run(tam ? "captured" : "partially_captured", tahsil.capturedKurus, simdi, simdi, d.id, "held").changes) return;
          defterYaz(r, { odeme: d.payment_id }, "deposit_captured", tahsil.capturedKurus, `dep:${d.id}:captured`, simdi);
          defterYaz(r, { odeme: d.payment_id }, "deposit_released", d.amount_kurus - tahsil.capturedKurus, `dep:${d.id}:released`, simdi);
          st.hakEdisDepozito.run(tahsil.capturedKurus, tahsil.capturedKurus, simdi, r.id);
          durumKaydet(db, r, tam ? "captured" : "partially_captured", { eksen: "deposit", eski: "held", neden: karar && !(k && k.status === "accepted") ? "Ekip kararıyla kesinti tahsil edildi (TEST)." : "Kabul edilen kesinti tahsil edildi (TEST).", simdi });
          bildir(db, r.renter_id, "deposit.captured", r, { simdi, ek: { amountKurus: tahsil.capturedKurus } });
          audit(db, { action: "deposit.captured", targetType: "rental", targetId: r.id, metadata: { amountKurus: tahsil.capturedKurus } });
        });
        s.tahsil += 1;
        continue;
      }
      const iptal = ["cancelled", "expired", "rejected"].includes(r.status);
      const bitti = r.status === "completed" && r.return_actual_at
        && Date.parse(r.return_actual_at) + ODEME.hakEdisSaat * SAAT <= simdiMs
        && r.dispute_status !== "open" && !(k && k.status === "proposed");
      if (!iptal && !bitti) continue;
      try {
        await saglayici.blokeCoz({ preauthId: d.provider_preauth_id, simdiMs });
      } catch (hata) {
        log?.warn({ err: hata, depositId: d.id }, "depozito çözülemedi");
        continue;
      }
      transaction(db, () => {
        if (!st.depozitoKapat.run("released", 0, simdi, simdi, d.id, "held").changes) return;
        defterYaz(r, { odeme: d.payment_id }, "deposit_released", d.amount_kurus, `dep:${d.id}:released`, simdi);
        durumKaydet(db, r, "released", { eksen: "deposit", eski: "held", neden: iptal ? "Kiralama iptal edildi; bloke çözüldü." : "İade sorunsuz; bloke çözüldü.", simdi });
        bildir(db, r.renter_id, "deposit.released", r, { simdi });
        audit(db, { action: "deposit.released", targetType: "rental", targetId: r.id });
      });
      s.blokeCozulen += 1;
    }
    for (const d of st.alinmayanlar.all()) {
      // Bloke hiç alınmadı ve artık gerekmiyor (iptal / dönem sona erdi)
      st.depozitoKapat.run("cancelled", 0, simdi, simdi, d.id, "not_held");
    }

    // 5) Yanıtsız kesinti teklifleri personel incelemesine düşer
    for (const k of st.suresiDolanKesintiler.all(simdi)) {
      if (!st.kesintiYanit.run("expired", simdi, simdi, k.id).changes) continue;
      const r = st.kiralama.get(k.rental_id);
      bildir(db, r.owner_id, "deposit.claim_expired", r, { simdi });
      bildir(db, r.renter_id, "deposit.claim_expired", r, { simdi, anahtar: "deposit.claim_expired-renter" });
      s.kesintiSuresi += 1;
    }

    // 6) Hak ediş: uyuşmazlıkta tut, süre dolunca sağlayıcıya onay ver
    for (const h of st.acikHakEdisler.all()) {
      const r = st.kiralama.get(h.rental_id);
      const k = st.kesinti.get(r.id);
      const d = st.depozito.get(r.id);
      if (r.status === "completed" && !h.available_at) {
        st.hakEdisZaman.run(nowIso(Date.parse(r.return_actual_at) + ODEME.hakEdisSaat * SAAT), simdi, h.id);
      }
      const karar = st.karar.get(r.id);
      const tutuluyor = r.dispute_status === "open" || (k && k.status === "proposed")
        || (d?.status === "held" && ((k && k.status === "accepted") || karar?.captured_kurus > 0));
      if (tutuluyor && h.status === "pending") {
        st.hakEdisDurum.run("on_hold", simdi, h.id, "pending");
        bildir(db, r.owner_id, "payout.on_hold", r, { simdi });
        continue;
      }
      if (tutuluyor) continue;
      if (h.status === "on_hold") st.hakEdisDurum.run("pending", simdi, h.id, "on_hold");
      const g = st.hakEdis.get(r.id);
      const sure = g.available_at && g.available_at <= simdi;
      const kiralamaBitti = r.status === "completed" || r.status === "cancelled";
      if (!sure || !kiralamaBitti || st.acikIadeSay.get(g.payment_id).n > 0) continue;
      const o = st.odeme.get(g.payment_id);
      let onay;
      try {
        onay = await saglayici.onayla({ paymentId: o.provider_payment_id, simdiMs });
      } catch (hata) {
        log?.warn({ err: hata, payoutId: g.id }, "hak ediş onayı verilemedi");
        continue;
      }
      transaction(db, () => {
        if (!st.hakEdisSerbest.run(simdi, onay.approvalId, simdi, g.id).changes) return;
        defterYaz(r, { hakEdis: g.id }, "payout_released", g.amount_kurus, `pyt:${g.id}:released`, simdi);
        bildir(db, r.owner_id, "payout.released", r, { simdi, ek: { amountKurus: g.amount_kurus } });
        audit(db, { action: "payout.released", targetType: "rental", targetId: r.id, metadata: { amountKurus: g.amount_kurus } });
      });
      s.hakEdis += 1;
    }

    // 7) Mutabakat: sağlayıcının aktardığı hak edişler "aktarıldı"
    const serbest = st.serbestHakEdisler.all();
    if (serbest.length) {
      const rapor = new Map((await saglayici.mutabakat()).map((x) => [x.approvalId, x]));
      for (const g of serbest) {
        const x = rapor.get(g.provider_approval_id);
        if (!x?.settledAt) continue;
        transaction(db, () => {
          if (!st.hakEdisOdendi.run(x.settledAt, simdi, g.id).changes) return;
          defterYaz(g.rental_id, { hakEdis: g.id }, "payout_paid", g.amount_kurus, `pyt:${g.id}:paid`, simdi);
        });
        s.aktarim += 1;
      }
    }
    return s;
  }

  /* =========================== Mutabakat raporu (personel) =========================== */
  async function mutabakat() {
    if (!etkin) throw new AppError(503, "PAYMENTS_UNAVAILABLE", "Ödeme altyapısı bu ortamda açık değil.");
    const saglayiciKayitlari = await saglayici.mutabakat();
    const sagMap = new Map(saglayiciKayitlari.map((x) => [x.conversationId, x]));
    const farklar = [];
    const bizdeOlan = new Set();
    const toplam = { chargedKurus: 0, refundedKurus: 0, feeKurus: 0, commissionKurus: 0, ownerShareKurus: 0 };
    for (const p of st.odenmisler.all()) {
      bizdeOlan.add(p.conversation_id);
      const x = sagMap.get(p.conversation_id);
      const iade = st.basariliIadeToplami.get(p.id).n;
      toplam.chargedKurus += p.charge_kurus;
      toplam.refundedKurus += iade;
      toplam.feeKurus += p.provider_fee_kurus;
      if (!x) {
        farklar.push({ conversationId: p.conversation_id, field: "missing_at_provider" });
        continue;
      }
      if (x.chargeKurus !== p.charge_kurus) farklar.push({ conversationId: p.conversation_id, field: "charge", ours: p.charge_kurus, provider: x.chargeKurus });
      if (x.refundedKurus !== iade) farklar.push({ conversationId: p.conversation_id, field: "refunded", ours: iade, provider: x.refundedKurus });
      if (x.feeKurus !== p.provider_fee_kurus) farklar.push({ conversationId: p.conversation_id, field: "fee", ours: p.provider_fee_kurus, provider: x.feeKurus });
    }
    for (const x of saglayiciKayitlari) {
      if (!bizdeOlan.has(x.conversationId)) farklar.push({ conversationId: x.conversationId, field: "missing_in_ledger" });
    }
    const defter = db.prepare("SELECT kind, SUM(amount_kurus) AS n FROM ledger_entries GROUP BY kind").all();
    const d = Object.fromEntries(defter.map((x) => [x.kind, x.n]));
    // Kuponun karşıladığı pay kampanya defterindedir: karttan gelenle birlikte komisyon ve sahip payını tamamlar
    const kupon = kampanya?.maliyet().allTime ?? { netCostKurus: 0, ownerTopUpKurus: 0, commissionWaivedKurus: 0 };
    toplam.commissionKurus = (d.commission ?? 0) - (d.commission_reversal ?? 0) + kupon.commissionWaivedKurus;
    toplam.ownerShareKurus = (d.owner_share ?? 0) - (d.owner_share_reversal ?? 0) + (d.deposit_captured ?? 0) + kupon.ownerTopUpKurus;
    toplam.couponCostKurus = kupon.netCostKurus;
    if (kampanya) for (const x of kuponFarklari.all()) farklar.push({ conversationId: x.conversation_id, field: "coupon", ours: x.charge_kurus + x.kupon, provider: x.total_kurus });
    return {
      test: true,
      provider: saglayici.ad,
      generatedAt: nowIso(),
      checked: st.odenmisler.all().length,
      mismatches: farklar,
      totals: toplam,
      ledger: d,
    };
  }

  /* =========================== Ekran özeti =========================== */
  const odemeDis = (p) => ({
    id: p.id,
    purpose: p.purpose,
    status: p.status,
    chargeKurus: p.charge_kurus,
    preauthKurus: p.preauth_kurus,
    failureCode: p.failure_code,
    failureLabel: p.failure_code ? HATA_ADLARI[p.failure_code] ?? HATA_ADLARI.DECLINED : null,
    expiresAt: p.expires_at,
    paidAt: p.paid_at,
    createdAt: p.created_at,
    test: p.is_test === 1,
  });

  /** Kiralamada kullanılan kupon. Eşya sahibi yalnız tutarı görür: hak edişi değişmez, müşterinin kampanyası söylenmez. */
  const kuponDis = (r, rol) => {
    const k = kampanya?.kiradaki(r.id);
    if (!k || k.status === "reserved") return null;
    return { amountKurus: k.amountKurus, reversedKurus: k.reversedKurus, returned: k.status === "reversed", ...(rol === "renter" ? { name: k.campaign } : {}) };
  };

  /** Kiralama ayrıntısındaki ödeme bloğu ve ödemeye bağlı eylemler. */
  function ozet(r, rol, simdiMs = Date.now()) {
    const simdi = nowIso(simdiMs);
    const kabul = st.kabulEdilen.get(r.id, "rental");
    const denemeler = st.denemeler.all(r.id);
    const d = st.depozito.get(r.id);
    const k = st.kesinti.get(r.id);
    const h = rol === "owner" ? st.hakEdis.get(r.id) : null;
    const iadeler = st.kiralamaIadeleri.all(r.id);
    const sonDeneme = denemeler.find((p) => p.purpose === "rental") ?? null;
    const sonDepozitoDenemesi = denemeler.find((p) => p.purpose === "deposit") ?? null;
    const depozitoAcilis = r.deposit_kurus > 0 ? nowIso(depozitoAcilisMs(r)) : null;
    return {
      provider: etkin ? saglayici.ad : null,
      enabled: etkin,
      test: true,
      paid: Boolean(kabul),
      paidKurus: kabul?.charge_kurus ?? 0,
      coupon: kuponDis(r, rol),
      paidAt: kabul?.paid_at ?? null,
      lastAttempt: rol === "renter" && sonDeneme && !kabul ? odemeDis(sonDeneme) : null,
      lastDepositAttempt: rol === "renter" && sonDepozitoDenemesi && d?.status === "not_held" ? odemeDis(sonDepozitoDenemesi) : null,
      refunds: iadeler.map((f) => ({
        amountKurus: f.amount_kurus,
        reason: f.reason,
        reasonLabel: IADE_NEDENLERI[f.reason],
        status: f.status,
        completedAt: f.completed_at,
      })),
      deposit: r.deposit_kurus > 0
        ? {
            amountKurus: r.deposit_kurus,
            status: d?.status ?? null,
            statusLabel: d ? DEPOZITO_ADLARI[d.status] : null,
            mode: d?.mode ?? (r.status === "approved" ? depozitoKipi(r, simdiMs) : null),
            authorizedAt: d?.authorized_at ?? null,
            authExpiresAt: d?.auth_expires_at ?? null,
            coversReturn: d?.auth_expires_at ? blokeKapsar(r, d.auth_expires_at) : null,
            availableFrom: depozitoAcilis,
            capturedKurus: d?.captured_kurus ?? 0,
          }
        : null,
      claim: k
        ? { amountKurus: k.amount_kurus, note: k.note, status: k.status, statusLabel: KESINTI_ADLARI[k.status], respondDueAt: k.respond_due_at, createdAt: k.created_at }
        : null,
      payout: h
        ? {
            amountKurus: h.amount_kurus,
            rentShareKurus: h.rent_share_kurus,
            depositCaptureKurus: h.deposit_capture_kurus,
            status: h.status,
            statusLabel: HAKEDIS_ADLARI[h.status],
            availableAt: h.available_at,
            releasedAt: h.released_at,
            paidAt: h.paid_at,
          }
        : null,
      policy: {
        lateCancelRefundBp: ODEME.gecIptalIadeBp,
        payoutHoursAfterReturn: ODEME.hakEdisSaat,
        depositHoldDays: ODEME.blokeGun,
        claimResponseHours: ODEME.kesintiYanitSaat,
        sessionMinutes: ODEME.oturumDakika,
        ...(rol === "owner" ? { commissionRateBp: r.commission_rate_bp } : {}),
        assumption: true,
      },
      _depozito: d ?? null,
      _kesinti: k ?? null,
      _simdi: simdi,
    };
  }

  /** Ödemeye bağlı eylemler (P08 eylemlerine eklenir / onları süzer). */
  function eylemleriDuzenle(r, rol, eylemListesi, o, simdiMs = Date.now()) {
    const e = [...eylemListesi];
    const simdi = nowIso(simdiMs);
    const d = o._depozito;
    // Depozito gerekiyorsa teslim, bloke alınmadan onaylanamaz (eski demo kayıtları hariç).
    const depozitoEksik = r.deposit_kurus > 0 && r.payment_waived !== 1 && d?.status !== "held";
    if (depozitoEksik) {
      const i = e.indexOf("confirmHandover");
      if (i !== -1) e.splice(i, 1);
    }
    if (etkin && rol === "renter" && r.status === "confirmed" && d?.status === "not_held" && simdiMs >= depozitoAcilisMs(r) && bugunTR(new Date(simdiMs)) < r.end_date) {
      e.push("payDeposit");
    }
    const k = o._kesinti;
    if (rol === "owner" && d?.status === "held" && !k && kanitAsamasi(r, simdiMs, bugunTR(new Date(simdiMs))) === "return") e.push("proposeClaim");
    if (rol === "renter" && k?.status === "proposed" && k.respond_due_at > simdi) e.push("respondClaim");
    return e;
  }

  return {
    etkin,
    saglayici,
    baslat,
    dogrula,
    esitle,
    sonucuUygula,
    webhookIsle,
    iptalOdemesi,
    kesintiOner,
    kesintiYanitla,
    uyusmazlikKarari,
    isleriCalistir,
    mutabakat,
    ozet,
    eylemleriDuzenle,
    odemeDis,
  };
}

/** Yanıta konmadan önce iç alanları atar. */
export const disOzet = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));
