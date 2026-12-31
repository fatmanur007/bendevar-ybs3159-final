/* =====================================================================
   Sohbette teklif (backend/routes/teklif.js) · 2026-12-23
   ---------------------------------------------------------------------
   POST /api/conversations/:id/offers                     teklif gönder (iki taraf)
   POST /api/conversations/:id/offers/:teklif/accept      kabul (yalnız karşı taraf)
   POST /api/conversations/:id/offers/:teklif/decline     ret (yalnız karşı taraf)
   POST /api/conversations/:id/offers/:teklif/withdraw    geri çek (yalnız gönderen)

   - Fiyatı sunucu hesaplar: günlük ücret × gün. Özel teklif bu tutarın altında bir kira önerir;
     fark rentals.discount_kurus olur, komisyon oranı değişmez.
   - Kabul kiralamayı KESİNLEŞTİRMEZ. Konuşmanın talebi hâlâ bekliyorsa gün ve tutarı güncellenir,
     yoksa kiracı adına yeni talep açılır. Eşya sahibi her zamanki gibi saat seçip onaylar, kiracı öder.
   - Yeni teklif, konuşmadaki açık teklifin yerine geçer.
   iletisimRoutes içinden çağrılır; konuşma erişimi ve engel denetimi oradan gelir.
   ===================================================================== */
import { transaction } from "../../database/database.js";
import { bildir, durumKaydet, yanitSonu, zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { doluHatasi, fiyatDokumu, takvimSorgulari, tarihleriDenetle, tarihlerDolu } from "../lib/kiralama.js";
import { teklifeAcik } from "../lib/iletisim.js";
import { bugunTR } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso, validationError } from "../lib/util.js";
import { requireUser } from "../security.js";
import { ilanGetir, ilanSorgulari } from "./ilan.js";

export const TEKLIF_SAAT = 48;
const EN_AZ_KURUS = 100;
const ACIK_TALEP_SINIRI = 10; // rentals.js ile aynı

const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
const GUN = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
const gunYaz = (t) => GUN.format(new Date(`${t}T00:00:00Z`));

export function teklifDis(o, kullanici, simdi = nowIso()) {
  const durum = o.status === "pending" && o.expires_at <= simdi ? "expired" : o.status;
  return {
    id: o.id,
    messageId: o.message_id,
    mine: o.sender_id === kullanici,
    start: o.start_date,
    end: o.end_date,
    days: o.days,
    listTotalKurus: o.total_kurus + o.discount_kurus,
    discountKurus: o.discount_kurus,
    totalKurus: o.total_kurus,
    depositKurus: o.deposit_kurus,
    status: durum,
    expiresAt: o.expires_at,
    rentalId: o.result_rental_id,
  };
}

export function teklifUclari(app, { db, config, konusmaAl, yazmaDenetimi, anahtarTekrari, mesajYaz, mesajDis, kimlik, istemciAnahtari }) {
  const st = {
    ...ilanSorgulari(db),
    ...takvimSorgulari(db),
    teklif: db.prepare("SELECT * FROM conversation_offers WHERE id = ? AND conversation_id = ?"),
    gizli: db.prepare("SELECT hidden_at FROM messages WHERE id = ?"),
    ekle: db.prepare(`INSERT INTO conversation_offers (conversation_id, message_id, sender_id, start_date, end_date, days,
                        daily_price_kurus, discount_kurus, total_kurus, deposit_kurus, expires_at, created_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    eskiler: db.prepare("UPDATE conversation_offers SET status = 'replaced', decided_at = ? WHERE conversation_id = ? AND status = 'pending'"),
    karar: db.prepare("UPDATE conversation_offers SET status = ?, decided_at = ?, result_rental_id = ? WHERE id = ? AND status = 'pending'"),
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    kesisen: db.prepare(`SELECT id FROM rentals WHERE listing_id = ? AND renter_id = ? AND id <> ?
                          AND status IN ('pending', 'approved', 'confirmed', 'in_progress') AND start_date < ? AND ? < end_date LIMIT 1`),
    acikTalep: db.prepare("SELECT count(*) AS n FROM rentals WHERE renter_id = ? AND status = 'pending'"),
    talepGuncelle: db.prepare(`UPDATE rentals SET start_date = :bas, end_date = :bit, days = :gun, daily_price_kurus = :gunluk, subtotal_kurus = :ara,
        discount_kurus = :indirim, service_fee_kurus = 0, commission_rate_bp = :bp, commission_kurus = :komisyon, owner_earning_kurus = :pay,
        deposit_kurus = :depozito, total_kurus = :toplam, response_due_at = :son, updated_at = :simdi WHERE id = :id AND status = 'pending'`),
    talepEkle: db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status,
        daily_price_kurus, subtotal_kurus, discount_kurus, service_fee_kurus, commission_rate_bp, commission_kurus,
        owner_earning_kurus, deposit_kurus, total_kurus, currency, request_key, response_due_at, created_at, updated_at)
      VALUES (:ilan, :kiraci, :sahip, :bas, :bit, :gun, 'pending', 'unpaid', :gunluk, :ara, :indirim, 0, :bp, :komisyon, :pay, :depozito, :toplam,
        'TRY', :anahtar, :son, :simdi, :simdi)`),
  };

  const sinir = kiralamaSiniri(db);
  const kapaliKiralamaDenetimi = (r) => {
    if (!teklifeAcik(r)) throw new AppError(409, "OFFER_NOT_ALLOWED", "Bu kiralama iptal edildi ya da kapandı; teklif verilemez. Yeni günler için ilan sayfasından talep gönder.");
  };

  /** Gün, takvim ve kiracının çakışan başka talebi. Hem gönderirken hem kabulde denetlenir. */
  const denetle = (r, bas, bit) => {
    const l = ilanGetir(st, r.listing_id);
    const gun = tarihleriDenetle(l, bas, bit, bugunTR());
    if (tarihlerDolu(st, l.id, bas, bit)) throw doluHatasi();
    // Konuşmanın bekleyen talebi güncelleneceği için kendisiyle çakışmaz
    if (st.kesisen.get(l.id, r.renter_id, r.status === "pending" ? r.id : 0, bit, bas)) {
      throw new AppError(409, "DUPLICATE_REQUEST", "Bu eşya için bu günlerle çakışan başka bir kiralama kaydı zaten var.");
    }
    return { l, gun };
  };

  const konusmaninTeklifi = (req) => {
    const { k, r } = konusmaAl(Number(req.params.id), req.user.id);
    const o = st.teklif.get(Number(req.params.teklif), k.id);
    if (!o || st.gizli.get(o.message_id).hidden_at) throw notFound("Teklif bulunamadı.");
    return { k, r, o };
  };

  const gonderSinir = { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `teklif:${req.user?.id ?? req.ip}` } };

  app.post(
    "/conversations/:id/offers",
    {
      preHandler: requireUser,
      config: gonderSinir,
      schema: {
        params: kimlik,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["start", "end", "clientKey"],
          properties: {
            start: { type: "string", maxLength: 10 },
            end: { type: "string", maxLength: 10 },
            totalKurus: { type: "integer", minimum: 0, maximum: 1e12 }, // yalnız özel teklif
            clientKey: istemciAnahtari,
          },
        },
      },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const b = req.body;
      zamanAsimlariniIsle(db);
      return transaction(db, () => {
        const { k, r } = konusmaAl(Number(req.params.id), ben);
        const onceki = anahtarTekrari(b.clientKey, ben, k.id);
        if (onceki) return { message: mesajDis(onceki, ben, k.id), replay: true };
        yazmaDenetimi(r, ben);
        kapaliKiralamaDenetimi(r);
        const { l, gun } = denetle(r, b.start, b.end);
        const ara = fiyatDokumu(l, gun, config.commissionRateBp).subtotalKurus;
        const toplam = b.totalKurus ?? ara;
        if (toplam < EN_AZ_KURUS || (b.totalKurus !== undefined && toplam >= ara)) {
          throw validationError({ totalKurus: `Teklif 1 TL ile ${TL.format(ara / 100)} TL arasında olmalı; liste tutarından düşük yaz.` });
        }
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        const metin = `${toplam < ara ? "Özel teklif" : "Kiralama teklifi"}: ${gunYaz(b.start)} – ${gunYaz(b.end)}, ${gun} gün, toplam ${TL.format(toplam / 100)} TL.`;
        const mesajId = mesajYaz(k, r, ben, b.clientKey, metin, simdi);
        st.eskiler.run(simdi, k.id);
        st.ekle.run(k.id, mesajId, ben, b.start, b.end, gun, l.daily_price_kurus, ara - toplam, toplam, l.deposit_kurus,
          nowIso(simdiMs + TEKLIF_SAAT * 3600000), simdi);
        audit(db, { actorUserId: ben, action: "offer.sent", targetType: "rental", targetId: r.id, metadata: { days: gun, totalKurus: toplam } });
        return reply.code(201).send({ message: mesajDis(mesajId, ben, k.id), replay: false });
      });
    },
  );

  const PARAMS = {
    type: "object",
    required: ["id", "teklif"],
    properties: { id: kimlik.properties.id, teklif: kimlik.properties.id },
  };
  const kapaliHatasi = () => new AppError(409, "OFFER_CLOSED", "Bu teklif artık açık değil. Sayfayı yenileyip son durumu gör.");

  app.post("/conversations/:id/offers/:teklif/accept", { preHandler: requireUser, config: gonderSinir, schema: { params: PARAMS } }, async (req) => {
    const ben = req.user.id;
    zamanAsimlariniIsle(db);
    return transaction(db, () => {
      const { k, r, o } = konusmaninTeklifi(req);
      if (o.sender_id === ben) throw new AppError(403, "WRONG_PARTY", "Kendi teklifini kabul edemezsin; karşı tarafın yanıtını bekle.");
      if (o.status === "accepted") return { rentalId: o.result_rental_id, replay: true };
      const simdiMs = Date.now();
      const simdi = nowIso(simdiMs);
      if (o.status !== "pending" || o.expires_at <= simdi) throw kapaliHatasi();
      yazmaDenetimi(r, ben);
      kapaliKiralamaDenetimi(r);
      const { l } = denetle(r, o.start_date, o.end_date);
      const bp = config.commissionRateBp;
      const komisyon = Math.floor((o.total_kurus * bp + 5000) / 10000); // 0003 CHECK ile aynı yuvarlama
      const ortak = {
        bas: o.start_date, bit: o.end_date, gun: o.days, gunluk: o.daily_price_kurus, ara: o.total_kurus + o.discount_kurus,
        indirim: o.discount_kurus, bp, komisyon, pay: o.total_kurus - komisyon, depozito: o.deposit_kurus, toplam: o.total_kurus,
        son: yanitSonu(simdiMs, o.start_date), simdi,
      };
      let kiralamaId = r.id;
      if (r.status === "pending") {
        sinir.talepDegisti(r, { kendisi: ben === r.renter_id });
        if (!st.talepGuncelle.run({ ...ortak, id: r.id }).changes) throw kapaliHatasi();
      } else {
        if (st.acikTalep.get(r.renter_id).n >= ACIK_TALEP_SINIRI) {
          throw new AppError(409, "TOO_MANY_PENDING", "Kiracının çok sayıda bekleyen talebi var; önce onlar yanıtlanmalı.");
        }
        const sinirKaydi = sinir.yeniTalep({ kiraci: r.renter_id, ilanId: l.id, kendisi: ben === r.renter_id });
        kiralamaId = Number(st.talepEkle.run({ ...ortak, ilan: l.id, kiraci: r.renter_id, sahip: r.owner_id, anahtar: `teklif-${String(o.id).padStart(12, "0")}` }).lastInsertRowid);
        const yeni = st.kiralama.get(kiralamaId);
        sinirKaydi?.kaydet(kiralamaId, simdi);
        durumKaydet(db, yeni, "pending", { aktor: ben, tur: ben === r.renter_id ? "renter" : "owner", eski: null, simdi });
        bildir(db, r.owner_id, "rental.requested", yeni, { simdi });
      }
      st.karar.run("accepted", simdi, kiralamaId, o.id);
      mesajYaz(k, r, ben, `teklif-kabul-${String(o.id).padStart(12, "0")}`, "Teklifi kabul ettim.", simdi);
      audit(db, { actorUserId: ben, action: "offer.accepted", targetType: "rental", targetId: kiralamaId, metadata: { offerId: o.id, totalKurus: o.total_kurus, updated: kiralamaId === r.id } });
      return { rentalId: kiralamaId, replay: false };
    });
  });

  const kapat = (yol, durum, gonderenMi, uyari) =>
    app.post(`/conversations/:id/offers/:teklif/${yol}`, { preHandler: requireUser, config: gonderSinir, schema: { params: PARAMS } }, async (req) =>
      transaction(db, () => {
        const { r, o } = konusmaninTeklifi(req);
        if ((o.sender_id === req.user.id) !== gonderenMi) throw new AppError(403, "WRONG_PARTY", uyari);
        if (o.status === durum) return { ok: true, replay: true };
        if (o.status !== "pending") throw kapaliHatasi();
        st.karar.run(durum, nowIso(), null, o.id);
        audit(db, { actorUserId: req.user.id, action: `offer.${durum}`, targetType: "rental", targetId: r.id, metadata: { offerId: o.id } });
        return { ok: true, replay: false };
      }));
  kapat("decline", "declined", false, "Kendi teklifini reddedemezsin; istersen geri çek.");
  kapat("withdraw", "withdrawn", true, "Bu teklifi yalnız gönderen geri çekebilir.");
}
