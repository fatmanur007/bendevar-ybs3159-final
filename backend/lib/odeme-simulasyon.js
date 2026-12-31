/* =====================================================================
   Simülasyon ödeme kuruluşu (backend/lib/odeme-simulasyon.js) · P09
   ---------------------------------------------------------------------
   Gerçek bir pazaryeri ödeme kuruluşunun (ör. iyzico pazaryeri modeli)
   uygulamaya görünen yüzünü taklit eden, TEST etiketli bağdaştırıcı.
   Hiçbir dış servise bağlanmaz, para hareket ettirmez, kart bilgisi
   almaz. Kendi kayıtlarını sim_* tablolarında tutar; uygulama bu
   tablolara dokunmaz, yalnız aşağıdaki arayüzü kullanır:

     altUye(kullaniciId)                     → alt üye (eşya sahibi) anahtarı
     odemeOturumu({...})                     → barındırılan ödeme sayfası (hosted form)
     sorgula(token)                          → sunucudan sunucuya ödeme sorgusu (tek doğruluk kaynağı)
     oturumuKapat(token)                     → açık oturumu sonlandır
     iadeEt({ paymentId, amountKurus, refundKey })   → tam/kısmi iade (anahtarla tekrar güvenli)
     blokeTahsil({ preauthId, amountKurus })         → ön provizyonun bir kısmını/tamamını tahsil, kalanı çöz
     blokeCoz({ preauthId })                          → ön provizyonu serbest bırak
     onayla({ paymentId })                   → pazaryeri onayı: sahibin payı aktarıma girer
     mutabakat()                             → sağlayıcı kayıtları (mutabakat raporu)
     webhookDogrula(basliklar, hamGovde)     → imzalı olay ya da null

   Senaryolar (yalnız TEST sayfasından seçilir; kart alanı yoktur):
     success, card_declined, 3ds_failed, deposit_declined, delayed, cancel
   Gerçek sağlayıcıyla doğrulanmayan noktalar: docs/v2/p09-odeme.md.
   ===================================================================== */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { nowIso } from "./util.js";

const GUN = 24 * 3600 * 1000;
export const SIM_BLOKE_GUN = 25;            // ön provizyon en çok 25 gün açık kalır (BKM kuralı)
export const SIM_GECIKME_MS = 15 * 1000;    // "delayed": sonuç ve webhook 15 sn sonra
export const IMZA_BASLIGI = "x-bendevar-sim-signature";
const IMZA_TOLERANS_MS = 5 * 60 * 1000;

export const SENARYOLAR = Object.freeze({
  success: "Ödeme başarılı",
  card_declined: "Kart reddedildi",
  "3ds_failed": "3D Secure doğrulaması başarısız",
  deposit_declined: "Depozito blokesi alınamadı",
  delayed: "Banka yanıtı gecikiyor (sonuç 15 sn sonra)",
  cancel: "Ödemeden vazgeç ve dön",
});
const HATA_KODU = { card_declined: "CARD_DECLINED", "3ds_failed": "THREEDS_FAILED", deposit_declined: "DEPOSIT_DECLINED" };

export class SaglayiciHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj);
    this.kod = kod;
  }
}

const kimlik = (onek) => `${onek}_${randomBytes(12).toString("hex")}`;

/** Webhook imzası: HMAC-SHA256(gizli, `${t}.${hamGövde}`), onaltılık. */
export function webhookImzala(gizli, hamGovde, tMs = Date.now()) {
  const v1 = createHmac("sha256", gizli).update(`${tMs}.${hamGovde}`).digest("hex");
  return `t=${tMs},v1=${v1}`;
}

/**
 * @param {object} o
 * @param {import("node:sqlite").DatabaseSync} o.db
 * @param {string} o.gizli               webhook imza anahtarı (.env: PAYMENT_WEBHOOK_SECRET)
 * @param {number} o.ucretBp, o.ucretSabit  TEST ücret varsayımı
 * @param {(basliklar: object, govde: string) => Promise<void>} [o.gonder]  webhook teslimi
 * @param {boolean} [o.otomatikWebhook]  false: olay gönderilmez (testler elle gönderir)
 * @param {number} [o.webhookGecikmeMs]
 */
export function simulasyonSaglayici({ db, gizli, ucretBp, ucretSabit, gonder = null, otomatikWebhook = true, webhookGecikmeMs = 1500, log = null }) {
  const st = {
    altUyeBul: db.prepare("SELECT submerchant_key FROM sim_submerchants WHERE external_id = ?"),
    altUyeEkle: db.prepare("INSERT OR IGNORE INTO sim_submerchants (submerchant_key, external_id, created_at) VALUES (?, ?, ?)"),
    oturum: db.prepare("SELECT * FROM sim_checkouts WHERE token = ?"),
    oturumKonusma: db.prepare("SELECT * FROM sim_checkouts WHERE conversation_id = ?"),
    oturumOdeme: db.prepare("SELECT * FROM sim_checkouts WHERE payment_id = ?"),
    oturumBloke: db.prepare("SELECT * FROM sim_checkouts WHERE preauth_id = ?"),
    oturumEkle: db.prepare(`INSERT INTO sim_checkouts (token, conversation_id, callback_url, item_title, charge_kurus, preauth_kurus,
                              submerchant_key, submerchant_kurus, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    sonuc: db.prepare(`UPDATE sim_checkouts SET status = :durum, scenario = :senaryo, failure_code = :kod, payment_id = :odeme,
                         preauth_id = :bloke, fee_kurus = :ucret, preauth_status = :blokeDurum, preauth_expires_at = :blokeSon,
                         result_visible_at = :gorunur, completed_at = :simdi
                       WHERE token = :token AND status = 'open'`),
    gorunurYap: db.prepare("UPDATE sim_checkouts SET status = 'succeeded' WHERE token = ? AND status = 'processing' AND result_visible_at <= ?"),
    sureDoldu: db.prepare("UPDATE sim_checkouts SET status = 'expired', failure_code = 'SESSION_EXPIRED', completed_at = ? WHERE token = ? AND status = 'open'"),
    blokeSuresi: db.prepare("UPDATE sim_checkouts SET preauth_status = 'expired' WHERE preauth_id = ? AND preauth_status = 'held' AND preauth_expires_at <= ?"),
    iadeBul: db.prepare("SELECT * FROM sim_refunds WHERE refund_key = ?"),
    iadeEkle: db.prepare("INSERT INTO sim_refunds (refund_id, refund_key, payment_id, amount_kurus, created_at) VALUES (?, ?, ?, ?, ?)"),
    iadeYaz: db.prepare("UPDATE sim_checkouts SET refunded_kurus = refunded_kurus + ? WHERE payment_id = ?"),
    blokeTahsil: db.prepare("UPDATE sim_checkouts SET preauth_status = 'captured', preauth_captured_kurus = ? WHERE preauth_id = ? AND preauth_status = 'held'"),
    blokeCoz: db.prepare("UPDATE sim_checkouts SET preauth_status = 'released' WHERE preauth_id = ? AND preauth_status = 'held'"),
    onay: db.prepare("UPDATE sim_checkouts SET approved_at = ?, approval_id = ?, settled_at = ? WHERE payment_id = ? AND approved_at IS NULL"),
    hepsi: db.prepare("SELECT * FROM sim_checkouts WHERE status = 'succeeded' ORDER BY created_at, token"),
  };

  const disDurum = (o) => ({
    token: o.token,
    conversationId: o.conversation_id,
    status: o.status,
    chargeKurus: o.charge_kurus,
    preauthKurus: o.preauth_kurus,
    currency: o.currency,
    paymentId: o.payment_id,
    preauthId: o.preauth_id,
    preauthExpiresAt: o.preauth_expires_at,
    feeKurus: o.fee_kurus,
    failureCode: o.failure_code,
    completedAt: o.completed_at,
  });

  /** Süresi dolan oturumları ve gecikmeli sonuçları sağlayıcı tarafında işler. */
  function guncelle(o, simdiMs) {
    const simdi = nowIso(simdiMs);
    if (o.status === "open" && o.expires_at <= simdi) st.sureDoldu.run(simdi, o.token);
    if (o.status === "processing") st.gorunurYap.run(o.token, simdi);
    if (o.preauth_id) st.blokeSuresi.run(o.preauth_id, simdi);
    return st.oturum.get(o.token);
  }

  async function olayGonder(o, tur) {
    if (!otomatikWebhook || !gonder) return;
    const govde = JSON.stringify({
      eventId: kimlik("evt"),
      eventType: tur,
      token: o.token,
      conversationId: o.conversation_id,
      status: o.status,
      occurredAt: nowIso(),
    });
    try {
      await gonder({ "content-type": "application/json", [IMZA_BASLIGI]: webhookImzala(gizli, govde) }, govde);
    } catch (hata) {
      // Gerçek sağlayıcı 2xx alana dek yeniden dener; simülasyonda sorgu ve iş bunu karşılar.
      log?.warn({ err: hata }, "simülasyon webhook teslim edilemedi");
    }
  }
  const zamanla = (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
  };

  return {
    ad: "simulation",
    test: true,

    async altUye(kullaniciId) {
      const dis = `user:${kullaniciId}`;
      const var_ = st.altUyeBul.get(dis);
      if (var_) return var_.submerchant_key;
      st.altUyeEkle.run(kimlik("sim_sub"), dis, nowIso());
      return st.altUyeBul.get(dis).submerchant_key;
    },

    async odemeOturumu({ conversationId, chargeKurus, preauthKurus, submerchantKey, submerchantKurus, itemTitle, callbackUrl, expiresAt }) {
      const var_ = st.oturumKonusma.get(conversationId);
      if (var_) return { token: var_.token, paymentPageUrl: `/odeme-test.html?token=${var_.token}` };
      const token = kimlik("sim_tok");
      st.oturumEkle.run(token, conversationId, callbackUrl, itemTitle.slice(0, 200), chargeKurus, preauthKurus,
        submerchantKey ?? null, submerchantKurus ?? 0, expiresAt, nowIso());
      return { token, paymentPageUrl: `/odeme-test.html?token=${token}` };
    },

    async sorgula(token, simdiMs = Date.now()) {
      const o = st.oturum.get(token);
      if (!o) throw new SaglayiciHatasi("NOT_FOUND", "Ödeme oturumu bulunamadı.");
      return disDurum(guncelle(o, simdiMs));
    },

    async oturumuKapat(token) {
      st.sureDoldu.run(nowIso(), token);
    },

    async iadeEt({ paymentId, amountKurus, refundKey }) {
      const once = st.iadeBul.get(refundKey);
      if (once) return { refundId: once.refund_id, replay: true };
      const o = st.oturumOdeme.get(paymentId);
      if (!o || o.status !== "succeeded") throw new SaglayiciHatasi("NOT_FOUND", "İade edilecek ödeme bulunamadı.");
      if (o.refunded_kurus + amountKurus > o.charge_kurus) throw new SaglayiciHatasi("REFUND_EXCEEDS", "İade tutarı ödemeyi aşıyor.");
      const refundId = kimlik("sim_ref");
      st.iadeEkle.run(refundId, refundKey, paymentId, amountKurus, nowIso());
      st.iadeYaz.run(amountKurus, paymentId);
      return { refundId, replay: false };
    },

    async blokeTahsil({ preauthId, amountKurus, simdiMs = Date.now() }) {
      const o = st.oturumBloke.get(preauthId);
      if (!o) throw new SaglayiciHatasi("NOT_FOUND", "Bloke bulunamadı.");
      guncelle(o, simdiMs);
      const g = st.oturumBloke.get(preauthId);
      if (g.preauth_status === "captured") return { capturedKurus: g.preauth_captured_kurus, replay: true };
      if (g.preauth_status !== "held") throw new SaglayiciHatasi("PREAUTH_NOT_HELD", "Bloke artık açık değil.");
      if (amountKurus > g.preauth_kurus) throw new SaglayiciHatasi("CAPTURE_EXCEEDS", "Tahsil tutarı blokeyi aşıyor.");
      st.blokeTahsil.run(amountKurus, preauthId); // kalan kısım kendiliğinden çözülür (kısmi kapama)
      return { capturedKurus: amountKurus, replay: false };
    },

    async blokeCoz({ preauthId, simdiMs = Date.now() }) {
      const o = st.oturumBloke.get(preauthId);
      if (!o) throw new SaglayiciHatasi("NOT_FOUND", "Bloke bulunamadı.");
      guncelle(o, simdiMs);
      st.blokeCoz.run(preauthId);
      const g = st.oturumBloke.get(preauthId);
      if (g.preauth_status === "captured") throw new SaglayiciHatasi("PREAUTH_CAPTURED", "Bloke tahsil edilmiş.");
      return { status: g.preauth_status };
    },

    async onayla({ paymentId, simdiMs = Date.now() }) {
      const o = st.oturumOdeme.get(paymentId);
      if (!o || o.status !== "succeeded") throw new SaglayiciHatasi("NOT_FOUND", "Onaylanacak ödeme bulunamadı.");
      const simdi = nowIso(simdiMs);
      // Simülasyon: aktarım onayla aynı anda "gerçekleşir". Gerçekte sağlayıcının aktarım takvimine bağlıdır.
      st.onay.run(simdi, kimlik("sim_apr"), simdi, paymentId);
      const g = st.oturumOdeme.get(paymentId);
      return { approvalId: g.approval_id, settledAt: g.settled_at };
    },

    async mutabakat() {
      return st.hepsi.all().map((o) => ({
        token: o.token,
        conversationId: o.conversation_id,
        paymentId: o.payment_id,
        chargeKurus: o.charge_kurus,
        refundedKurus: o.refunded_kurus,
        feeKurus: o.fee_kurus,
        preauthKurus: o.preauth_kurus,
        preauthStatus: o.preauth_status,
        preauthCapturedKurus: o.preauth_captured_kurus,
        submerchantKurus: o.submerchant_kurus,
        approvalId: o.approval_id,
        settledAt: o.settled_at,
      }));
    },

    /* ---------- Barındırılan TEST sayfasının uçları (sağlayıcı tarafı) ---------- */
    oturumBilgisi(token, simdiMs = Date.now()) {
      const o0 = st.oturum.get(token);
      if (!o0) return null;
      const o = guncelle(o0, simdiMs);
      return {
        merchant: "BendeVar (TEST)",
        itemTitle: o.item_title,
        chargeKurus: o.charge_kurus,
        preauthKurus: o.preauth_kurus,
        currency: o.currency,
        status: o.status,
        expiresAt: o.expires_at,
        scenarios: Object.entries(SENARYOLAR).map(([id, ad]) => ({ id, label: ad })),
      };
    },

    async tamamla(token, senaryo, simdiMs = Date.now()) {
      const o0 = st.oturum.get(token);
      if (!o0) throw new SaglayiciHatasi("NOT_FOUND", "Ödeme oturumu bulunamadı.");
      const o = guncelle(o0, simdiMs);
      const donus = o.callback_url;
      if (o.status !== "open") throw new SaglayiciHatasi("SESSION_CLOSED", "Bu ödeme oturumu kapandı. Mağazaya dönüp yeniden başlat.");
      if (senaryo === "cancel") return { redirectUrl: donus };

      const simdi = nowIso(simdiMs);
      const basarili = senaryo === "success" || senaryo === "delayed";
      const ucret = basarili && o.charge_kurus > 0 ? Math.floor((o.charge_kurus * ucretBp + 5000) / 10000) + ucretSabit : 0;
      st.sonuc.run({
        token,
        durum: senaryo === "delayed" ? "processing" : basarili ? "succeeded" : "failed",
        senaryo,
        kod: basarili ? null : HATA_KODU[senaryo] ?? "DECLINED",
        odeme: basarili && o.charge_kurus > 0 ? kimlik("sim_pay") : null,
        bloke: basarili && o.preauth_kurus > 0 ? kimlik("sim_pre") : null,
        ucret,
        blokeDurum: basarili && o.preauth_kurus > 0 ? "held" : "none",
        blokeSon: basarili && o.preauth_kurus > 0 ? nowIso(simdiMs + SIM_BLOKE_GUN * GUN) : null,
        gorunur: senaryo === "delayed" ? nowIso(simdiMs + SIM_GECIKME_MS) : simdi,
        simdi,
      });
      const g = st.oturum.get(token);
      if (senaryo === "delayed") {
        zamanla(() => olayGonder(guncelle(st.oturum.get(token), Date.now()), "checkout.completed"), SIM_GECIKME_MS + 200);
      } else {
        zamanla(() => olayGonder(g, "checkout.completed"), webhookGecikmeMs);
      }
      return { redirectUrl: donus };
    },

    /** İmzayı ve zaman damgasını doğrular; geçerliyse ayrıştırılmış olayı döner. */
    webhookDogrula(basliklar, hamGovde, simdiMs = Date.now()) {
      const baslik = basliklar[IMZA_BASLIGI];
      if (typeof baslik !== "string" || typeof hamGovde !== "string") return null;
      const m = /^t=(\d{10,16}),v1=([a-f0-9]{64})$/.exec(baslik);
      if (!m) return null;
      const t = Number(m[1]);
      if (Math.abs(simdiMs - t) > IMZA_TOLERANS_MS) return null;
      const beklenen = Buffer.from(createHmac("sha256", gizli).update(`${t}.${hamGovde}`).digest("hex"), "hex");
      const gelen = Buffer.from(m[2], "hex");
      if (gelen.length !== beklenen.length || !timingSafeEqual(gelen, beklenen)) return null;
      let olay;
      try {
        olay = JSON.parse(hamGovde);
      } catch {
        return null;
      }
      const metinMi = (v, en) => typeof v === "string" && v.length >= 1 && v.length <= en;
      if (!olay || !metinMi(olay.eventId, 100) || olay.eventId.length < 8 || !metinMi(olay.eventType, 60)
          || !metinMi(olay.token, 100) || !metinMi(olay.occurredAt, 40)) return null;
      return olay;
    },
  };
}
