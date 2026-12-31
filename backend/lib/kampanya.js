/* =====================================================================
   Segment kampanyaları ve kuponlar (backend/lib/kampanya.js) · 0047
   ---------------------------------------------------------------------
   Pazarlama hazırlar, yönetici bütçe ve kullanım sınırıyla onaylar, kupon uygun müşteriye tanımlanır,
   müşteri ödeme adımında kullanır; kullanım, iade ve bütçe CRM'e aynı kayıtlardan yansır.

     durum      draft → pending → planned → active → completed; ayrıca rejected, paused, archived.
                campaigns.status eski ekranlar için kaba karşılığıyla birlikte yazılır.
     kitle      Mevcut RFM hesabından (crm.musteriler) gelir. Ekrana ve pazarlamaya yalnız sayı döner.
     para       T kira toplamı, K komisyon, O = T − K sahibin payı, D kupon. Karttan T − D çekilir.
                D'yi BendeVar karşılar: sahibin payı ve komisyon indirimsiz T üzerinden kalır.
     sınırlar   Bütçe, kullanım sayısı, tek hak ve tek kupon kuralı veri tabanı tetikleyicilerindedir;
                aynı anda gelen iki istek de aynı denetimden geçer.
   Müşteriye dönen hiçbir yanıtta segment adı ya da kodu yoktur.
   ===================================================================== */

import { randomInt } from "node:crypto";
import { isConstraintError, transaction } from "../../database/database.js";
import { RFM_SEGMENTLER } from "./crm-metrik.js";
import { gorselSrc } from "./gorsel.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "./tarih.js";
import { AppError, audit, notFound, nowIso } from "./util.js";

const GUN = 86400000;
export const kampanyaVar = (db) => Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'campaign_offers'").get());

export const ASAMALAR = Object.freeze({
  draft: "Taslak", pending: "Onay bekliyor", rejected: "Reddedildi", planned: "Planlandı",
  active: "Aktif", paused: "Duraklatıldı", completed: "Tamamlandı", archived: "Arşivlendi",
});
const KABA = { draft: "draft", pending: "draft", rejected: "draft", planned: "draft", active: "active", paused: "active", completed: "ended", archived: "archived" };
export const TEMALAR = Object.freeze({ yildiz: "Yıldız", komsu: "Komşuluk", donus: "Geri dönüş", ayri: "Özel ilgi", sade: "Sade" });
export const AVANTAJLAR = Object.freeze({
  none: { label: "Yok", customer: null },
  early_access: { label: "Yeni kampanyalara erken erişim", customer: "Sana uygun yeni kampanyaları başlamadan önce burada görürsün." },
  category_suggestions: { label: "Geçmiş kategorilerine uygun ilan önerileri", customer: "Daha önce kiraladığın kategorilerden ilanları senin için seçtik." },
  priority_support: { label: "Öncelikli müşteri desteği", customer: "Kuponun geçerliyken destek taleplerin öncelikli sıraya alınır." },
});
const UYKU_GUN = 90; // son geçerli kiralaması bundan eski olan müşteri kuponla dönerse geri kazanılmış sayılır
/* Yeni kayıt olanlar RFM'de yoktur (RFM için kiralama gerekir): başlangıç gününden sonra kaydolup hiç kiralamamış üyeler.
   Yeni göç gerekmesin diye campaigns.segment = 'never_rented' ve rfm_segment = NULL olarak saklanır. */
export const YENI_KAYIT = Object.freeze({ code: "signup", label: "Yeni kayıt olanlar", goal: "İlk kiralamaya teşvik" });
const yeniKayitMi = (c) => c.segment === "never_rented" && !c.rfm_segment;
const segmentAdi = (kod) => kod === YENI_KAYIT.code ? YENI_KAYIT.label : RFM_SEGMENTLER.find((s) => s.code === kod)?.label ?? (kod === "none" ? "Geçerli kiralaması yok" : kod);

/* =========================== Para hesabı =========================== */

/** Kuponlu ödemenin paylaşımı. Kart tutarı önce sahibin payına gider; açığı ve kalan komisyonu kampanya bütçesi tamamlar. */
export function kuponBol(toplam, komisyon, kupon) {
  const sahip = toplam - komisyon;
  const kart = toplam - kupon;
  if (!(kupon > 0) || kart < 100) throw new Error("kupon tutarı kiraya uygun değil");
  const kartSahip = Math.min(sahip, kart);
  const kartKomisyon = kart - kartSahip;
  return { kart, kartSahip, kartKomisyon, butceSahip: sahip - kartSahip, butceKomisyon: komisyon - kartKomisyon };
}

const yuvarla = (tutar, bp) => Math.floor((tutar * bp + 5000) / 10000);
/**
 * Geç iptal: kart ödemesinin ve kuponun aynı oranı geri alınır. Kalan kiranın komisyonu %10'dur, gerisi sahibindir.
 * Kart ve bütçe tarafındaki geri alımlar hiçbir zaman eksiye düşmez; bir kuruşluk yuvarlama gerekirse sahibin lehinedir.
 */
export function gecIptalBol({ kartSahip, kartKomisyon, butceSahip, butceKomisyon }, iadeBp, komisyonBp) {
  const kart = kartSahip + kartKomisyon;
  const kupon = butceSahip + butceKomisyon;
  const iade = yuvarla(kart, iadeBp);
  const kuponIade = yuvarla(kupon, iadeBp);
  const kartKalan = kart - iade;
  const kuponKalan = kupon - kuponIade;
  const kalan = kartKalan + kuponKalan;
  const temel = kalan - yuvarla(kalan, komisyonBp);
  for (const sahip of [temel, temel + 1, temel - 1, temel + 2]) {
    const alt = Math.max(0, kartKalan - kartKomisyon, sahip - Math.min(butceSahip, kuponKalan));
    const ust = Math.min(kartSahip, kartKalan, sahip - Math.max(0, kuponKalan - butceKomisyon));
    if (alt > ust || sahip > kalan) continue;
    const yeniKartSahip = ust;
    const yeniButceSahip = sahip - yeniKartSahip;
    return {
      iade, kuponIade, sahipKalan: sahip,
      iadeSahip: kartSahip - yeniKartSahip, iadeKomisyon: kartKomisyon - (kartKalan - yeniKartSahip),
      kuponIadeSahip: butceSahip - yeniButceSahip, kuponIadeKomisyon: butceKomisyon - (kuponKalan - yeniButceSahip),
    };
  }
  throw new Error("kupon iadesi paylaştırılamadı");
}

/* =========================== Servis =========================== */

/** ctx.crm ve ctx.temasKapali sonradan bağlanır; ödeme servisi bu nesneyi ondan önce kullanır. */
export function kampanyaServisi(db, ctx, { log = null } = {}) {
  if (!kampanyaVar(db)) return null; // göç uygulanmamış: site ve CRM eskisi gibi çalışır
  const CANLI = "('reserved', 'applied', 'partially_reversed')";
  const NET = "amount_kurus - reversed_owner_kurus - reversed_commission_kurus";
  const TEKLIF = `SELECT c.id, c.name, c.start_date, c.end_date, c.budget_kurus, c.segment, c.rfm_segment, c.created_by, c.created_at, c.archived_at, o.*,
      pc.display_name AS creator, ps.display_name AS submitter, pa.display_name AS approver
    FROM campaigns c JOIN campaign_offers o ON o.campaign_id = c.id
    LEFT JOIN profiles pc ON pc.user_id = c.created_by LEFT JOIN profiles ps ON ps.user_id = o.submitted_by LEFT JOIN profiles pa ON pa.user_id = o.approved_by`;
  const KUPON = `SELECT k.*, c.name, c.end_date, c.segment, c.rfm_segment, o.stage, o.theme, o.headline, o.message, o.perk_kind, o.approved_budget_kurus, o.approved_max_uses
    FROM campaign_coupons k JOIN campaigns c ON c.id = k.campaign_id JOIN campaign_offers o ON o.campaign_id = k.campaign_id`;
  const st = {
    liste: db.prepare(`${TEKLIF} ORDER BY c.id DESC`),
    bul: db.prepare(`${TEKLIF} WHERE c.id = ?`),
    adetler: db.prepare("SELECT stage, count(*) AS n FROM campaign_offers GROUP BY stage"),
    asamadakiler: db.prepare(`${TEKLIF} WHERE o.stage = ? ORDER BY c.id`),
    ekle: db.prepare(`INSERT INTO campaigns (name, channel, consent_purpose, segment, start_date, end_date, budget_kurus, status, created_by, updated_by, created_at, updated_at, rfm_segment)
                      VALUES (?, 'in_app', 'none', ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`),
    teklifEkle: db.prepare(`INSERT INTO campaign_offers (campaign_id, theme, goal, headline, message, perk_kind, coupon_kurus, min_spend_kurus, validity_days, max_uses, city, min_rentals, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    guncelle: db.prepare("UPDATE campaigns SET name = ?, start_date = ?, end_date = ?, budget_kurus = ?, segment = ?, rfm_segment = ?, updated_by = ?, updated_at = ? WHERE id = ?"),
    teklifGuncelle: db.prepare(`UPDATE campaign_offers SET theme = ?, goal = ?, headline = ?, message = ?, perk_kind = ?, coupon_kurus = ?, min_spend_kurus = ?, validity_days = ?, max_uses = ?,
                                  city = ?, min_rentals = ?, version = version + 1, updated_at = ? WHERE campaign_id = ? AND version = ?`),
    kabaDurum: db.prepare("UPDATE campaigns SET status = ?, archived_at = ?, updated_by = coalesce(?, updated_by), updated_at = ? WHERE id = ?"),
    sinir: db.prepare("UPDATE campaign_offers SET approved_budget_kurus = ?, approved_max_uses = ?, version = version + 1, updated_at = ? WHERE campaign_id = ?"),
    olayEkle: db.prepare("INSERT INTO campaign_events (campaign_id, action, from_stage, to_stage, actor_id, note, budget_kurus, max_uses, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
    olaylar: db.prepare("SELECT e.*, p.display_name AS actor FROM campaign_events e LEFT JOIN profiles p ON p.user_id = e.actor_id WHERE e.campaign_id = ? ORDER BY e.id DESC"),
    yeniUyeler: db.prepare(`SELECT u.id FROM users u WHERE u.status = 'active' AND u.email_verified_at IS NOT NULL AND date(u.created_at, '+3 hours') >= ?
                               AND NOT EXISTS (SELECT 1 FROM user_roles x WHERE x.user_id = u.id)
                               AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = u.id AND r.status IN ('confirmed', 'in_progress', 'completed'))`),
    baskaKiralama: db.prepare("SELECT 1 FROM rentals WHERE renter_id = ? AND id <> ? AND status IN ('confirmed', 'in_progress', 'completed') LIMIT 1"),
    // Kupon
    kuponlu: db.prepare("SELECT user_id FROM campaign_coupons WHERE campaign_id = ?"),
    kuponEkle: db.prepare(`INSERT INTO campaign_coupons (campaign_id, user_id, code, amount_kurus, min_spend_kurus, assigned_segment, assigned_last_day, assigned_at, expires_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    bildirimEkle: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, 'campaign.coupon', ?, ?, ?)"),
    kisininKuponlari: db.prepare(`${KUPON} WHERE k.user_id = ? ORDER BY k.expires_at, k.id`),
    kupon: db.prepare(`${KUPON} WHERE k.id = ?`),
    gorulmeyen: db.prepare(`${KUPON} WHERE k.user_id = ? AND k.notified_at IS NULL AND k.seen_at IS NULL AND k.expires_at > ? AND o.stage IN ('active', 'completed') ORDER BY k.amount_kurus DESC, k.id LIMIT 1`),
    karsilandi: db.prepare("UPDATE campaign_coupons SET notified_at = ? WHERE id = ? AND user_id = ? AND notified_at IS NULL"),
    goruldu: db.prepare("UPDATE campaign_coupons SET seen_at = ? WHERE user_id = ? AND seen_at IS NULL"),
    kampanyaKuponlari: db.prepare("SELECT * FROM campaign_coupons WHERE campaign_id = ? ORDER BY id"),
    // Kullanım
    kullanim: db.prepare(`SELECT * FROM campaign_redemptions WHERE coupon_id = ? AND status IN ${CANLI}`),
    kiralamaKullanimi: db.prepare(`SELECT x.*, c.name, k.code, k.expires_at FROM campaign_redemptions x JOIN campaigns c ON c.id = x.campaign_id JOIN campaign_coupons k ON k.id = x.coupon_id
                                    WHERE x.rental_id = ? AND x.status <> 'released' ORDER BY x.status IN ${CANLI} DESC, x.id DESC LIMIT 1`),
    uygulanan: db.prepare("SELECT * FROM campaign_redemptions WHERE rental_id = ? AND status = 'applied'"),
    odemeKullanimi: db.prepare("SELECT * FROM campaign_redemptions WHERE payment_id = ?"),
    ayir: db.prepare(`INSERT INTO campaign_redemptions (coupon_id, campaign_id, rental_id, payment_id, amount_kurus, owner_part_kurus, commission_part_kurus, created_at, updated_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    uygula: db.prepare("UPDATE campaign_redemptions SET status = 'applied', applied_at = ?, updated_at = ? WHERE id = ? AND status IN ('reserved', 'released')"),
    birak: db.prepare("UPDATE campaign_redemptions SET status = 'released', updated_at = ? WHERE id = ? AND status = 'reserved'"),
    geriAl: db.prepare("UPDATE campaign_redemptions SET status = ?, reversed_owner_kurus = ?, reversed_commission_kurus = ?, reversed_at = ?, updated_at = ? WHERE id = ? AND status = 'applied'"),
    defter: db.prepare(`INSERT INTO campaign_ledger (redemption_id, campaign_id, rental_id, kind, amount_kurus, owner_part_kurus, commission_part_kurus, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    toplam: db.prepare(`SELECT count(*) AS uses, coalesce(sum(${NET}), 0) AS committed,
                          count(CASE WHEN status = 'reserved' THEN 1 END) AS reserved, coalesce(sum(CASE WHEN status = 'reserved' THEN amount_kurus END), 0) AS reservedKurus
                          FROM campaign_redemptions WHERE campaign_id = ? AND status IN ${CANLI}`),
    kampanyaKullanimlari: db.prepare("SELECT x.*, k.user_id FROM campaign_redemptions x JOIN campaign_coupons k ON k.id = x.coupon_id WHERE x.campaign_id = ? ORDER BY x.id"),
    kuponSayisi: db.prepare("SELECT count(*) AS n, count(CASE WHEN k.notified_at IS NOT NULL OR k.seen_at IS NOT NULL OR b.read_at IS NOT NULL THEN 1 END) AS reached FROM campaign_coupons k LEFT JOIN notifications b ON b.user_id = k.user_id AND b.dedupe_key = 'campaign:' || k.campaign_id WHERE k.campaign_id = ?"),
    acikKupon: db.prepare(`SELECT count(*) AS n FROM campaign_coupons k WHERE k.campaign_id = ? AND k.expires_at > ? AND NOT EXISTS (SELECT 1 FROM campaign_redemptions x WHERE x.coupon_id = k.id AND x.status IN ('applied', 'partially_reversed'))`),
    acikAyrilan: db.prepare("SELECT count(*) AS n FROM campaign_redemptions WHERE campaign_id = ? AND status = 'reserved'"),
    onerilen: db.prepare(`SELECT l.id, l.title, l.daily_price_kurus, l.public_district,
                            (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS image
                          FROM listings l JOIN categories c ON c.id = l.category_id
                         WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.owner_id <> ?1
                           AND coalesce(c.parent_id, c.id) IN (SELECT coalesce(gc.parent_id, gc.id) FROM rentals r JOIN listings gl ON gl.id = r.listing_id JOIN categories gc ON gc.id = gl.category_id
                                                                 WHERE r.renter_id = ?1 AND r.status = 'completed')
                           AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.renter_id = ?1 AND r.listing_id = l.id)
                         ORDER BY l.published_at DESC, l.id DESC LIMIT 3`),
    kisiAra: db.prepare(`${KUPON} JOIN users u ON u.id = k.user_id LEFT JOIN profiles p ON p.user_id = k.user_id
                          WHERE k.code = ?1 OR u.email = ?2 OR p.display_name LIKE ?3 ESCAPE '\\' OR k.id IN (SELECT coupon_id FROM campaign_redemptions WHERE rental_id = ?4) ORDER BY k.id DESC LIMIT 50`),
    kisiKuponlari: db.prepare(`${KUPON} WHERE k.user_id = ? ORDER BY k.id DESC`),
    kisi: db.prepare("SELECT u.id, u.email, p.display_name AS name, k.id AS customer_id FROM users u LEFT JOIN profiles p ON p.user_id = u.id LEFT JOIN crm_customers k ON k.user_id = u.id WHERE u.id = ?"),
    kuponunKullanimlari: db.prepare("SELECT * FROM campaign_redemptions WHERE coupon_id = ? ORDER BY id DESC"),
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    maliyet: db.prepare(`SELECT kind, count(*) AS n, sum(amount_kurus) AS total, sum(owner_part_kurus) AS owner, sum(commission_part_kurus) AS commission FROM campaign_ledger
                          WHERE (?1 IS NULL OR date(created_at, '+3 hours') >= ?1) AND (?2 IS NULL OR date(created_at, '+3 hours') <= ?2) GROUP BY kind`),
    maliyetKampanya: db.prepare(`SELECT c.id, c.name, o.stage, o.approved_budget_kurus AS budget, sum(CASE l.kind WHEN 'coupon_cost' THEN l.amount_kurus ELSE -l.amount_kurus END) AS spent, count(CASE WHEN l.kind = 'coupon_cost' THEN 1 END) AS uses
                                   FROM campaign_ledger l JOIN campaigns c ON c.id = l.campaign_id JOIN campaign_offers o ON o.campaign_id = c.id GROUP BY c.id ORDER BY spent DESC`),
    kiralamaDefteri: db.prepare("SELECT rental_id, sum(CASE kind WHEN 'coupon_cost' THEN amount_kurus ELSE -amount_kurus END) AS net, sum(CASE kind WHEN 'coupon_cost' THEN commission_part_kurus ELSE -commission_part_kurus END) AS commission FROM campaign_ledger GROUP BY rental_id"),
  };

  const olay = (id, action, once, sonra, actor, simdi, { note = null, budget = null, uses = null } = {}) => {
    st.olayEkle.run(id, action, once, sonra, actor, note, budget, uses, simdi);
    audit(db, { actorUserId: actor, action: `campaign.${action}`, targetType: "campaign", targetId: id, metadata: { from: once, to: sonra } });
  };
  const teklif = (id) => st.bul.get(id) ?? (() => { throw notFound("Kampanya bulunamadı."); })();
  function asamaYap(c, yeni, simdi, aktor, alanlar = {}) {
    const s = { stage: yeni, updated_at: simdi, ...alanlar };
    const ad = Object.keys(s);
    db.prepare(`UPDATE campaign_offers SET ${ad.map((a) => `${a} = ?`).join(", ")}, version = version + 1 WHERE campaign_id = ?`).run(...ad.map((a) => s[a]), c.campaign_id);
    st.kabaDurum.run(KABA[yeni], yeni === "archived" ? simdi : null, aktor, simdi, c.campaign_id);
  }
  const bekle = (c, ...izinli) => {
    if (!izinli.includes(c.stage)) throw new AppError(409, "INVALID_TRANSITION", `“${ASAMALAR[c.stage]}” durumundaki kampanyada bu işlem yapılamaz.`);
  };

  /* ---------- Kitle ---------- */
  function kitle({ rfmSegment, city = null, minRentals = 0, start = null }) {
    const sehir = city?.toLocaleLowerCase("tr") ?? null;
    const yeni = rfmSegment === YENI_KAYIT.code ? new Set(st.yeniUyeler.all(start ?? bugunTR()).map((x) => x.id)) : null;
    const hepsi = ctx.crm.musteriler().filter((m) => m.userId !== null && m.source !== "synthetic" && m.status === "active" && !m.archived && (yeni ? yeni.has(m.userId) : m.segment === rfmSegment)
      && (!sehir || m.city?.toLocaleLowerCase("tr") === sehir) && (yeni || m.validRentals >= minRentals));
    const kapali = ctx.temasKapali();
    return { segmentSize: hepsi.length, uygun: hepsi.filter((m) => !kapali.has(m.userId)) };
  }
  const kitleSayisi = (o) => { const k = kitle(o); return { segmentSize: k.segmentSize, reachable: k.uygun.length, suppressed: k.segmentSize - k.uygun.length }; };
  const hedefKodu = (c) => (yeniKayitMi(c) ? YENI_KAYIT.code : c.rfm_segment);
  const hedef = (c) => ({ rfmSegment: hedefKodu(c), city: c.city, minRentals: c.min_rentals, start: c.start_date });

  /* ---------- Kupon tanımlama ---------- */
  const HARF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // karışan karakterler yok
  const yeniKod = () => "BV" + Array.from({ length: 8 }, () => HARF[randomInt(HARF.length)]).join("");
  /** Etkin kampanyanın kuponunu, henüz almamış uygun müşterilere tanımlar. Müşteri segmentten çıksa da kuponu kalır. */
  function tanimla(c, simdiMs) {
    const simdi = nowIso(simdiMs);
    const var_ = new Set(st.kuponlu.all(c.campaign_id).map((x) => x.user_id));
    const doluluk = st.toplam.get(c.campaign_id);
    if (doluluk.uses >= c.approved_max_uses || doluluk.committed + c.coupon_kurus > c.approved_budget_kurus) return 0; // kullanılamayacak kupon dağıtılmaz
    let n = 0;
    for (const m of kitle(hedef(c)).uygun) {
      if (var_.has(m.userId)) continue;
      const son = nowIso(simdiMs + c.validity_days * GUN);
      const id = Number(st.kuponEkle.run(c.campaign_id, m.userId, yeniKod(), c.coupon_kurus, c.min_spend_kurus, m.segment ?? "none", m.lastRentalDay ?? null, simdi, son).lastInsertRowid);
      st.bildirimEkle.run(m.userId, JSON.stringify({ couponId: id, title: c.name, amountKurus: c.coupon_kurus, until: son }), `campaign:${c.campaign_id}`, simdi);
      n += 1;
    }
    if (n) audit(db, { action: "campaign.coupons_assigned", targetType: "campaign", targetId: c.campaign_id, metadata: { count: n } });
    return n;
  }

  /** Yeni hesap doğrulanınca: hoş geldin kuponu dakikalık işi beklemeden tanımlanır. Hata kaydı engellemez; iş yeniden dener. */
  function yeniKayit() {
    try {
      const l = st.asamadakiler.all("active").filter((c) => yeniKayitMi(c) && c.start_date <= bugunTR() && c.end_date >= bugunTR());
      if (l.length) transaction(db, () => { for (const c of l) tanimla(c, Date.now()); });
    } catch (h) { log?.error({ err: h }, "hoş geldin kuponu tanımlanamadı"); }
  }

  /** Zamanlanmış iş: başlangıcı gelen kampanya açılır, biten kapanır, yeni uygun müşteriye kupon tanımlanır. Tekrar güvenlidir. */
  function calistir(simdiMs = Date.now()) {
    const bugun = bugunTR(new Date(simdiMs));
    const simdi = nowIso(simdiMs);
    return transaction(db, () => {
      const s = { baslayan: 0, biten: 0, kupon: 0 };
      for (const c of [...st.asamadakiler.all("planned"), ...st.asamadakiler.all("active"), ...st.asamadakiler.all("paused")]) {
        if (c.end_date < bugun) {
          asamaYap(c, "completed", simdi, null, { completed_at: simdi });
          olay(c.campaign_id, "completed", c.stage, "completed", null, simdi, { note: "Bitiş tarihi geçti." });
          s.biten += 1;
        } else if (c.stage === "planned" && c.start_date <= bugun) {
          asamaYap(c, "active", simdi, null, { activated_at: simdi });
          olay(c.campaign_id, "activated", "planned", "active", null, simdi, { note: "Başlangıç tarihi geldi." });
          s.baslayan += 1;
        }
      }
      for (const c of st.asamadakiler.all("active")) s.kupon += tanimla(c, simdiMs);
      return s;
    });
  }

  /* ---------- CRM: hazırlama ve onay ---------- */
  function dogrula(b) {
    const p = {};
    const tek = (v) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim();
    const d = { ...b, name: tek(b.name), goal: tek(b.goal), headline: tek(b.headline), message: tek(b.message), city: tek(b.city) || null };
    const uz = (a, en, cok, ad) => { if (d[a].length < en || d[a].length > cok) p[a] = `${ad} ${en} ile ${cok} karakter arasında olmalı.`; };
    uz("name", 3, 120, "Kampanya adı"); uz("goal", 3, 200, "Amaç"); uz("headline", 3, 80, "Başlık"); uz("message", 10, 400, "Mesaj");
    if (RFM_SEGMENTLER.some((s) => `${d.name} ${d.headline} ${d.message}`.toLocaleLowerCase("tr").includes(s.label.toLocaleLowerCase("tr")) && !["new"].includes(s.code))) p.message = "Müşterinin göreceği ad ve metinde CRM segment adı kullanılamaz.";
    if (d.rfmSegment === YENI_KAYIT.code) d.minRentals = 0; // hiç kiralamamış kişide en az kiralama koşulu olmaz
    else if (!RFM_SEGMENTLER.some((s) => s.code === d.rfmSegment)) p.rfmSegment = "Bir müşteri segmenti seç.";
    if (!(d.couponKurus >= 100 && d.couponKurus <= 1000000)) p.couponKurus = "Kupon 1 TL ile 10.000 TL arasında olmalı.";
    else if (d.couponKurus % 100) p.couponKurus = "Kupon tutarı tam lira olmalı.";
    if (!(d.minSpendKurus >= d.couponKurus + 100)) p.minSpendKurus = "En düşük kiralama tutarı kupondan en az 1 TL yüksek olmalı.";
    if (!(d.validityDays >= 1 && d.validityDays <= 180)) p.validityDays = "Geçerlilik 1 ile 180 gün arasında olmalı.";
    if (!(d.maxUses >= 1 && d.maxUses <= 100000)) p.maxUses = "Kullanım sayısı en az 1 olmalı.";
    if (!(d.budgetKurus >= d.couponKurus)) p.budgetKurus = "Bütçe en az bir kuponu karşılamalı.";
    if (!gecerliTarih(d.start)) p.start = "Geçerli bir tarih seç.";
    if (!gecerliTarih(d.end)) p.end = "Geçerli bir tarih seç.";
    if (!p.start && !p.end && d.end < d.start) p.end = "Bitiş başlangıçtan önce olamaz.";
    if (!p.start && !p.end && gunFarki(d.start, d.end) > 366) p.end = "Kampanya en çok bir yıl sürebilir.";
    if (Object.keys(p).length) throw new AppError(400, "VALIDATION", "Kampanya bilgilerini kontrol et.", p);
    return d;
  }
  const tl = (k) => (k / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + " TL";
  const govde = (c) => ({
    name: c.name, goal: c.goal, theme: c.theme, headline: c.headline, message: c.message, perk: c.perk_kind, rfmSegment: hedefKodu(c), city: c.city, minRentals: c.min_rentals,
    couponKurus: c.coupon_kurus, minSpendKurus: c.min_spend_kurus, validityDays: c.validity_days, maxUses: c.max_uses, budgetKurus: c.budget_kurus, start: c.start_date, end: c.end_date,
  });

  const sakla = (d) => (d.rfmSegment === YENI_KAYIT.code ? ["never_rented", null] : ["all", d.rfmSegment]);
  function yaz(d, aktor, simdi) {
    const [segment, rfm] = sakla(d);
    const id = Number(st.ekle.run(d.name, segment, d.start, d.end, d.budgetKurus, aktor, aktor, simdi, simdi, rfm).lastInsertRowid);
    st.teklifEkle.run(id, d.theme, d.goal, d.headline, d.message, d.perk, d.couponKurus, d.minSpendKurus, d.validityDays, d.maxUses, d.city, d.minRentals, simdi);
    return id;
  }
  const olustur = (b, aktor) => transaction(db, () => {
    const simdi = nowIso();
    const id = yaz(dogrula(b), aktor, simdi);
    olay(id, "created", null, "draft", aktor, simdi);
    return id;
  });
  const duzenle = (id, b, aktor) => transaction(db, () => {
    const c = teklif(id);
    if (!["draft", "rejected"].includes(c.stage)) throw new AppError(409, "CAMPAIGN_LOCKED", "Onaya giden kampanya değiştirilemez. Önce taslağa çek.");
    const { version, ...alan } = b;
    if (version !== c.version) throw new AppError(409, "STALE", "Kampanya bu sırada değişti. Yeniden açıp düzenle.");
    const d = dogrula({ ...govde(c), ...alan });
    const simdi = nowIso();
    st.guncelle.run(d.name, d.start, d.end, d.budgetKurus, ...sakla(d), aktor, simdi, id);
    st.teklifGuncelle.run(d.theme, d.goal, d.headline, d.message, d.perk, d.couponKurus, d.minSpendKurus, d.validityDays, d.maxUses, d.city, d.minRentals, simdi, id, version);
    if (c.stage === "rejected") asamaYap(c, "draft", simdi, aktor);
    olay(id, "updated", c.stage, "draft", aktor, simdi);
  });
  const cogalt = (id, aktor) => transaction(db, () => {
    const c = teklif(id);
    const simdi = nowIso();
    const bugun = bugunTR();
    const yeni = yaz({ ...govde(c), name: `${c.name.slice(0, 110)} (kopya)`, start: bugun, end: gunEkle(bugun, Math.max(0, gunFarki(c.start_date, c.end_date))) }, aktor, simdi);
    olay(yeni, "duplicated", null, "draft", aktor, simdi, { note: `Kaynak: ${c.name}`.slice(0, 500) });
    return yeni;
  });
  const gonder = (id, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "draft");
    dogrula(govde(c));
    if (c.end_date < bugunTR()) throw new AppError(400, "VALIDATION", "Bitiş tarihi geçmiş. Tarihleri güncelle.", { end: "Bugünden sonraki bir tarih seç." });
    const simdi = nowIso();
    asamaYap(c, "pending", simdi, aktor, { submitted_by: aktor, submitted_at: simdi, decision_note: null, approved_by: null, approved_at: null, approved_budget_kurus: null, approved_max_uses: null });
    olay(id, "submitted", "draft", "pending", aktor, simdi, { budget: c.budget_kurus, uses: c.max_uses });
  });
  const geriCek = (id, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "pending", "planned");
    const simdi = nowIso();
    asamaYap(c, "draft", simdi, aktor, { approved_by: null, approved_at: null, approved_budget_kurus: null, approved_max_uses: null });
    olay(id, "withdrawn", c.stage, "draft", aktor, simdi);
  });
  const sinirDenetle = (c, butce, kullanim) => {
    const p = {};
    if (butce < c.coupon_kurus) p.budgetKurus = `Bütçe en az bir kuponu (${tl(c.coupon_kurus)}) karşılamalı.`;
    if (kullanim < 1) p.maxUses = "En az 1 kullanım onaylanmalı.";
    if (Object.keys(p).length) throw new AppError(400, "VALIDATION", "Onay sınırlarını kontrol et.", p);
  };
  const onayla = (id, { budgetKurus, maxUses, note = null }, aktor, simdiMs = Date.now()) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "pending");
    if (c.submitted_by === aktor) throw new AppError(403, "SELF_APPROVAL", "Kendi gönderdiğin kampanyayı onaylayamazsın.");
    sinirDenetle(c, budgetKurus, maxUses);
    if (budgetKurus > c.budget_kurus || maxUses > c.max_uses) throw new AppError(400, "VALIDATION", "Onay, istenen bütçeyi ve kullanım sayısını aşamaz.", { budgetKurus: `İstenen: ${tl(c.budget_kurus)}, ${c.max_uses} kullanım.` });
    const bugun = bugunTR(new Date(simdiMs));
    if (c.end_date < bugun) throw new AppError(409, "CAMPAIGN_ENDED", "Kampanyanın bitiş tarihi geçmiş. Gerekçesiyle reddet; pazarlama yeni tarih versin.");
    const simdi = nowIso(simdiMs);
    const yeni = c.start_date <= bugun ? "active" : "planned";
    asamaYap(c, yeni, simdi, aktor, { approved_by: aktor, approved_at: simdi, approved_budget_kurus: budgetKurus, approved_max_uses: maxUses, decision_note: note, ...(yeni === "active" ? { activated_at: simdi } : {}) });
    olay(id, "approved", "pending", yeni, aktor, simdi, { note, budget: budgetKurus, uses: maxUses });
    return { stage: yeni, assigned: yeni === "active" ? tanimla(teklif(id), simdiMs) : 0 };
  });
  const reddet = (id, note, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "pending");
    const simdi = nowIso();
    asamaYap(c, "rejected", simdi, aktor, { decision_note: note });
    olay(id, "rejected", "pending", "rejected", aktor, simdi, { note });
  });
  const duraklat = (id, note, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "active");
    const simdi = nowIso();
    asamaYap(c, "paused", simdi, aktor);
    olay(id, "paused", "active", "paused", aktor, simdi, { note });
  });
  const surdur = (id, aktor, simdiMs = Date.now()) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "paused");
    if (c.end_date < bugunTR(new Date(simdiMs))) throw new AppError(409, "CAMPAIGN_ENDED", "Kampanyanın bitiş tarihi geçti; yeniden açılamaz.");
    const simdi = nowIso(simdiMs);
    asamaYap(c, "active", simdi, aktor);
    olay(id, "resumed", "paused", "active", aktor, simdi);
    tanimla(teklif(id), simdiMs);
  });
  const sinirla = (id, { budgetKurus, maxUses, note }, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "planned", "active", "paused");
    sinirDenetle(c, budgetKurus, maxUses);
    const t = st.toplam.get(id);
    if (budgetKurus < t.committed || maxUses < t.uses) throw new AppError(409, "LIMIT_BELOW_USED", `Kullanılan ${tl(t.committed)} ve ${t.uses} kuponun altına inilemez.`);
    const simdi = nowIso();
    st.sinir.run(budgetKurus, maxUses, simdi, id);
    olay(id, "limits_changed", c.stage, c.stage, aktor, simdi, { note, budget: budgetKurus, uses: maxUses });
  });
  const bitir = (id, note, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "active", "paused", "planned");
    const simdi = nowIso();
    asamaYap(c, "completed", simdi, aktor, { completed_at: simdi });
    olay(id, "completed", c.stage, "completed", aktor, simdi, { note });
  });
  const arsivle = (id, aktor) => transaction(db, () => {
    const c = teklif(id);
    bekle(c, "draft", "rejected", "completed");
    const simdi = nowIso();
    const acik = st.acikKupon.get(id, simdi).n;
    if (acik) throw new AppError(409, "OPEN_COUPONS", `${acik} müşterinin süresi dolmamış kuponu var. Süreleri dolunca arşivleyebilirsin.`);
    if (st.acikAyrilan.get(id).n) throw new AppError(409, "OPEN_COUPONS", "Ödemesi süren bir kupon kullanımı var.");
    asamaYap(c, "archived", simdi, aktor);
    olay(id, "archived", c.stage, "archived", aktor, simdi);
  });

  /* ---------- Ödeme ---------- */
  /** Kuponun bu kiralamada kullanılmasına engel; yoksa null. */
  function engel(k, r, simdi) {
    if (k.stage === "paused") return ["COUPON_PAUSED", "Bu kampanya kısa bir süre için kullanıma kapalı."];
    if (!["active", "completed"].includes(k.stage)) return ["COUPON_CLOSED", "Bu kampanya kullanıma kapalı."];
    if (k.expires_at <= simdi) return ["COUPON_EXPIRED", "Kuponun süresi doldu."];
    const x = st.kullanim.get(k.id);
    if (x && x.status !== "reserved") return ["COUPON_USED", "Bu kupon daha önce kullanıldı."];
    if (x && x.rental_id !== r?.id) return ["COUPON_RESERVED", "Bu kupon başka bir kiralamanın açık ödeme sayfasında. O ödemeyi tamamla ya da en çok 30 dakika bekle."];
    const t = st.toplam.get(k.campaign_id);
    const [adet, tutar] = x ? [t.uses - 1, t.committed - x.amount_kurus] : [t.uses, t.committed];
    if (adet >= k.approved_max_uses || tutar + k.amount_kurus > k.approved_budget_kurus) return ["COUPON_EXHAUSTED", "Bu kampanyanın kullanım hakkı doldu."];
    if (yeniKayitMi(k) && st.baskaKiralama.get(k.user_id, r?.id ?? 0)) return ["COUPON_FIRST_RENTAL", "Bu kupon yalnız ilk kiralamanda geçerli."];
    if (r && r.total_kurus < k.min_spend_kurus) return ["COUPON_MIN_SPEND", `En az ${tl(k.min_spend_kurus)} kira tutarında geçerli.`];
    return null;
  }

  /** Ödeme açılırken (çağıranın işleminde): kuponu doğrular ve paylaşımı döner. */
  function hazirla(r, kuponId, simdi) {
    const k = st.kupon.get(kuponId);
    if (!k || k.user_id !== r.renter_id) throw new AppError(404, "COUPON_NOT_FOUND", "Kupon bulunamadı.");
    const e = engel(k, r, simdi);
    if (e) throw new AppError(409, e[0], e[1]);
    return { kupon: k, ...kuponBol(r.total_kurus, r.commission_kurus, k.amount_kurus) };
  }
  function ayir(r, b, odemeId, simdi) {
    try {
      st.ayir.run(b.kupon.id, b.kupon.campaign_id, r.id, odemeId, b.kupon.amount_kurus, b.butceSahip, b.butceKomisyon, simdi, simdi);
    } catch (h) {
      if (isConstraintError(h)) throw new AppError(409, "COUPON_UNAVAILABLE", "Kupon bu sırada kullanıma kapandı. Sayfayı yenileyip yeniden dene.");
      throw h;
    }
  }
  const odemedeki = (odemeId) => st.odemeKullanimi.get(odemeId) ?? null;
  /** Ödeme doğrulandı: kullanım ve bütçe kaydı kesinleşir. Kupon bu sırada başka yerde harcandıysa false. */
  function uygula(x, simdi) {
    try {
      if (!st.uygula.run(simdi, simdi, x.id).changes) return false;
    } catch (h) {
      if (isConstraintError(h)) return false;
      throw h;
    }
    st.defter.run(x.id, x.campaign_id, x.rental_id, "coupon_cost", x.amount_kurus, x.owner_part_kurus, x.commission_part_kurus, simdi);
    audit(db, { action: "campaign.coupon_used", targetType: "rental", targetId: x.rental_id, metadata: { campaignId: x.campaign_id, amountKurus: x.amount_kurus } });
    return true;
  }
  const birak = (x, simdi) => st.birak.run(simdi, x.id);
  const uygulanan = (kiralamaId) => st.uygulanan.get(kiralamaId) ?? null;
  /** İptal: tam iadede hak geri verilir, geç iptalde kalan kısım bütçeden harcanmış sayılır. */
  function geriAl(x, sahip, komisyon, simdi) {
    const tam = sahip + komisyon === x.amount_kurus;
    st.geriAl.run(tam ? "reversed" : "partially_reversed", sahip, komisyon, simdi, simdi, x.id);
    if (sahip + komisyon > 0) st.defter.run(x.id, x.campaign_id, x.rental_id, "coupon_reversal", sahip + komisyon, sahip, komisyon, simdi);
    audit(db, { action: "campaign.coupon_reversed", targetType: "rental", targetId: x.rental_id, metadata: { campaignId: x.campaign_id, amountKurus: sahip + komisyon, full: tam } });
  }

  /* ---------- Site ---------- */
  const kuponDis = (k, simdi) => {
    const x = st.kullanim.get(k.id);
    const kullanildi = x && x.status !== "reserved";
    const e = engel(k, x ? { id: x.rental_id, total_kurus: Infinity } : null, simdi);
    const durum = kullanildi ? "used" : k.expires_at <= simdi || k.stage === "archived" ? "expired" : "active";
    return {
      id: k.id, code: k.code, name: k.name, headline: k.headline, message: k.message, theme: k.theme, perk: AVANTAJLAR[k.perk_kind].customer,
      amountKurus: k.amount_kurus, minSpendKurus: k.min_spend_kurus, assignedAt: k.assigned_at, expiresAt: k.expires_at, status: durum,
      note: durum === "active" ? (x ? "Ödeme sayfası açık olan bir kiralamada bekliyor." : e?.[1] ?? null) : null, usable: durum === "active" && !e,
      usedAt: kullanildi ? x.applied_at : null, rentalId: x?.rental_id ?? null,
    };
  };
  function hesabim(kisi) {
    const simdi = nowIso();
    const kuponlar = st.kisininKuponlari.all(kisi).map((k) => ({ ...kuponDis(k, simdi), _perk: k.perk_kind }));
    const acik = (tur) => kuponlar.some((k) => k.status === "active" && k._perk === tur);
    st.goruldu.run(simdi, kisi);
    let yakinda = [];
    if (acik("early_access")) {
      yakinda = st.asamadakiler.all("planned").filter((c) => kitle(hedef(c)).uygun.some((m) => m.userId === kisi))
        .map((c) => ({ name: c.name, headline: c.headline, theme: c.theme, amountKurus: c.coupon_kurus, minSpendKurus: c.min_spend_kurus, start: c.start_date }));
    }
    return {
      coupons: kuponlar.map(({ _perk, ...k }) => k), upcoming: yakinda,
      suggestions: acik("category_suggestions") ? st.onerilen.all(kisi).map((l) => ({ id: l.id, title: l.title, dailyPriceKurus: l.daily_price_kurus, district: l.public_district, image: l.image ? gorselSrc(l.image, { kucuk: true }) : null })) : [],
    };
  }
  const karsilama = (kisi) => {
    const k = st.gorulmeyen.get(kisi, nowIso());
    return k ? { id: k.id, name: k.name, headline: k.headline, message: k.message, theme: k.theme, amountKurus: k.amount_kurus, minSpendKurus: k.min_spend_kurus, expiresAt: k.expires_at } : null;
  };
  const kiralamaKuponlari = (r) => {
    const simdi = nowIso();
    return st.kisininKuponlari.all(r.renter_id).map((k) => [k, engel(k, r, simdi)]).filter(([k, e]) => !e || (k.expires_at > simdi && !["COUPON_USED", "COUPON_CLOSED"].includes(e[0])))
      .map(([k, e]) => ({ id: k.id, code: k.code, name: k.name, theme: k.theme, amountKurus: k.amount_kurus, minSpendKurus: k.min_spend_kurus, expiresAt: k.expires_at,
        usable: !e, reason: e?.[1] ?? null, chargeKurus: e ? null : r.total_kurus - k.amount_kurus }))
      .sort((a, b) => b.usable - a.usable || b.amountKurus - a.amountKurus);
  };
  /** Kuponu geçerli olan ve öncelikli destek avantajı taşıyan müşteri (destek sırası bunu okur). */
  const oncelikli = (kisi) => { const simdi = nowIso(); return st.kisininKuponlari.all(kisi).some((k) => k.perk_kind === "priority_support" && k.stage !== "archived" && k.expires_at > simdi); };

  /* ---------- CRM çıktıları ---------- */
  const butce = (c) => {
    const t = st.toplam.get(c.campaign_id);
    const ust = c.approved_budget_kurus;
    return { requestedKurus: c.budget_kurus, approvedKurus: ust, spentKurus: t.committed - t.reservedKurus, reservedKurus: t.reservedKurus, remainingKurus: ust === null ? null : ust - t.committed,
      uses: t.uses - t.reserved, reservedUses: t.reserved, requestedUses: c.max_uses, approvedUses: c.approved_max_uses,
      exhausted: ust !== null && (t.uses >= c.approved_max_uses || t.committed + c.coupon_kurus > ust) };
  };
  const ozetDis = (c, { kitleyle = true } = {}) => {
    const s = st.kuponSayisi.get(c.campaign_id);
    return {
      id: c.campaign_id, stage: c.stage, stageLabel: ASAMALAR[c.stage], version: c.version, ...govde(c), rfmSegmentLabel: segmentAdi(hedefKodu(c)), themeLabel: TEMALAR[c.theme], perkLabel: AVANTAJLAR[c.perk_kind].label,
      budget: butce(c), assigned: s.n, reached: s.reached, createdBy: c.creator ?? null, submittedBy: c.submitter ?? null, submittedAt: c.submitted_at, approvedBy: c.approver ?? null, approvedAt: c.approved_at,
      decisionNote: c.decision_note, activatedAt: c.activated_at, completedAt: c.completed_at, updatedAt: c.updated_at,
      audience: kitleyle && !["completed", "archived"].includes(c.stage) ? kitleSayisi(hedef(c)) : null,
    };
  };
  const adetler = () => Object.fromEntries(st.adetler.all().map((x) => [x.stage, x.n]));
  const liste = () => st.liste.all().map((c) => ozetDis(c));

  /** Performans: yalnız gerçek kupon, kiralama ve defter kayıtlarından; pazarlamaya kişi bilgisi dönmez. */
  function performans(c) {
    const kuponlar = st.kampanyaKuponlari.all(c.campaign_id);
    const kullanimlar = st.kampanyaKullanimlari.all(c.campaign_id).filter((x) => ["applied", "partially_reversed", "reversed"].includes(x.status));
    const gecerliKullanim = kullanimlar.filter((x) => x.status !== "reversed");
    const s = st.kuponSayisi.get(c.campaign_id);
    const b = butce(c);
    if (!kuponlar.length) return { hasData: false, assigned: 0, reached: 0, used: 0 };
    const web = ctx.crm.kaynakAl("web").veri.rentals;
    const kira = new Map(web.map((r) => [r.id, r]));
    const musteri = new Map(ctx.crm.musteriler().filter((m) => m.userId !== null).map((m) => [m.userId, m]));
    const kupon = new Map(kuponlar.map((k) => [k.user_id, k]));
    const gecerli = gecerliKullanim.filter((x) => kira.get(x.rental_id)?.valid);
    const geriKazanilan = new Set(gecerli.filter((x) => { const k = kupon.get(x.user_id); return k.assigned_last_day && gunFarki(k.assigned_last_day, bugunTR(new Date(k.assigned_at))) > UYKU_GUN; }).map((x) => x.user_id));

    // Önce ve sonra: her müşteri için kuponun tanımlandığı günün iki yanındaki eşit uzunlukta pencere
    const bugun = bugunTR();
    const once = { rentals: 0, volumeKurus: 0 }, sonra = { rentals: 0, volumeKurus: 0 };
    let olculen = 0, gunTop = 0;
    for (const k of kuponlar) {
      const gun = bugunTR(new Date(k.assigned_at));
      const n = Math.min(90, gunFarki(gun, bugun));
      const m = musteri.get(k.user_id);
      if (n < 1 || !m) continue;
      olculen += 1; gunTop += n;
      for (const r of web) {
        if (r.renterId !== m.id || !r.valid) continue;
        const fark = gunFarki(gun, r.day);
        const h = fark > 0 && fark <= n ? sonra : fark <= 0 && fark > -n ? once : null;
        if (h) { h.rentals += 1; h.volumeKurus += r.net; }
      }
    }
    const gecis = new Map();
    for (const k of kuponlar) {
      const son = musteri.get(k.user_id)?.segment;
      if (!son) continue;
      const a = `${k.assigned_segment}>${son}`;
      gecis.set(a, (gecis.get(a) ?? 0) + 1);
    }
    const gunler = new Map();
    const g = (an) => { const d = bugunTR(new Date(an)); if (!gunler.has(d)) gunler.set(d, { day: d, assigned: 0, used: 0, spentKurus: 0 }); return gunler.get(d); };
    for (const k of kuponlar) g(k.assigned_at).assigned += 1;
    for (const x of kullanimlar) {
      const d = g(x.applied_at);
      if (x.status !== "reversed") d.used += 1;
      d.spentKurus += x.amount_kurus;
      if (x.reversed_at) g(x.reversed_at).spentKurus -= x.reversed_owner_kurus + x.reversed_commission_kurus;
    }
    const seri = [];
    if (gunler.size) {
      const bas = [...gunler.keys()].sort()[0];
      const son = [bugun, ...gunler.keys()].sort().at(-1);
      for (let d = bas; d <= son && seri.length < 400; d = gunEkle(d, 1)) seri.push(gunler.get(d) ?? { day: d, assigned: 0, used: 0, spentKurus: 0 });
    }
    return {
      hasData: true, assigned: s.n, reached: s.reached, used: gecerliKullanim.length, returned: kullanimlar.length - gecerliKullanim.length,
      useRate: s.n ? Math.round((gecerliKullanim.length * 1000) / s.n) / 10 : null,
      validRentals: gecerli.length, volumeKurus: gecerli.reduce((t, x) => t + kira.get(x.rental_id).net, 0),
      discountCostKurus: b.spentKurus, remainingBudgetKurus: b.remainingKurus, wonBack: geriKazanilan.size, wonBackDays: UYKU_GUN,
      behavior: olculen ? { customers: olculen, averageDays: Math.round(gunTop / olculen), before: once, after: sonra } : null,
      transitions: [...gecis].map(([a, n]) => { const [from, to] = a.split(">"); return { from, fromLabel: segmentAdi(from), to, toLabel: segmentAdi(to), count: n, changed: from !== to }; }).sort((x, y) => y.count - x.count),
      series: seri,
    };
  }
  const ayrinti = (id) => {
    const c = teklif(id);
    return {
      campaign: ozetDis(c), performance: performans(c),
      events: st.olaylar.all(id).map((e) => ({ id: e.id, action: e.action, from: e.from_stage, to: e.to_stage, toLabel: ASAMALAR[e.to_stage], actor: e.actor ?? null, automatic: e.actor_id === null, note: e.note, budgetKurus: e.budget_kurus, maxUses: e.max_uses, at: e.created_at })),
    };
  };
  /** Finans: bütçe defterinden kupon maliyeti. Sahip payı ve komisyon payı yalnız yöneticinin ekranına gider. */
  function maliyet({ bas = null, bit = null } = {}) {
    const topla = (l) => { const f = (k) => l.find((x) => x.kind === k) ?? { n: 0, total: 0, owner: 0, commission: 0 }; const a = f("coupon_cost"), b = f("coupon_reversal");
      return { uses: a.n, costKurus: a.total, reversalKurus: b.total, netCostKurus: a.total - b.total, ownerTopUpKurus: a.owner - b.owner, commissionWaivedKurus: a.commission - b.commission }; };
    return { inPeriod: topla(st.maliyet.all(bas, bit)), allTime: topla(st.maliyet.all(null, null)),
      campaigns: st.maliyetKampanya.all().map((x) => ({ id: x.id, name: x.name, stage: x.stage, stageLabel: ASAMALAR[x.stage], approvedKurus: x.budget, spentKurus: x.spent, uses: x.uses })) };
  }
  const defterler = () => new Map(st.kiralamaDefteri.all().map((x) => [x.rental_id, x]));

  /* ---------- Operasyon: kupon sorunu ve kiralamadaki indirim ---------- */
  const KULLANIM = { reserved: "Ödeme bekliyor", applied: "Kullanıldı", partially_reversed: "Geç iptal: hakkı kullanıldı", reversed: "Tam iade: hakkı geri verildi", released: "Ödeme tamamlanmadı, bırakıldı" };
  const kiradaki = (id) => {
    const x = st.kiralamaKullanimi.get(id);
    return x ? { campaign: x.name, code: x.code, amountKurus: x.amount_kurus, reversedKurus: x.reversed_owner_kurus + x.reversed_commission_kurus, status: x.status, statusLabel: KULLANIM[x.status], appliedAt: x.applied_at } : null;
  };
  const DURUM = { active: "Kullanılabilir", used: "Kullanıldı", expired: "Süresi doldu" };
  const musteriKuponlari = (kisi) => { const simdi = nowIso(); return st.kisiKuponlari.all(kisi).map((k) => { const d = kuponDis(k, simdi);
    return { campaign: k.name, code: k.code, amountKurus: k.amount_kurus, assignedAt: k.assigned_at, expiresAt: k.expires_at, status: d.status, statusLabel: DURUM[d.status], usedAt: d.usedAt, rentalId: d.usedAt ? d.rentalId : null }; }); };
  /* kisiyle: ad ve e-postayla arama ve müşteri bilgisi yalnız yöneticiye açık. Pazarlama kupon ya da kiralama numarasıyla arar, kişi bilgisi görmez. */
  function kuponAra(q, kisiyle) {
    const simdi = nowIso();
    const no = /^#?\d{1,12}$/.test(q) ? Number(q.replace("#", "")) : -1;
    return st.kisiAra.all(q.toUpperCase(), ...(kisiyle ? [q.toLowerCase(), `%${q.replace(/[\\%_]/g, (h) => "\\" + h)}%`] : [null, null]), no).map((k) => {
      const p = kisiyle ? st.kisi.get(k.user_id) : null;
      const e = engel(k, null, simdi);
      return {
        id: k.id, code: k.code, campaign: k.name, customer: p && { id: p.customer_id, name: p.name ?? "Adsız hesap", email: p.email }, amountKurus: k.amount_kurus, minSpendKurus: k.min_spend_kurus,
        assignedAt: k.assigned_at, expiresAt: k.expires_at, usable: !e, problem: e?.[1] ?? null,
        uses: st.kuponunKullanimlari.all(k.id).map((x) => { const r = st.kiralama.get(x.rental_id); return { rentalId: x.rental_id, rentalTotalKurus: r.total_kurus, amountKurus: x.amount_kurus, status: x.status, statusLabel: KULLANIM[x.status], at: x.applied_at ?? x.created_at }; }),
      };
    });
  }

  return {
    calistir: (ms) => { try { return calistir(ms); } catch (h) { log?.error({ err: h }, "kampanya işi başarısız"); throw h; } },
    /** Yeni kayıt kampanyasıysa hedefi ve kitlesi; değilse null (kampanya listesi okur). */
    yeniKayitHedefi: (id) => { const c = st.bul.get(id); return c && yeniKayitMi(c) ? { label: YENI_KAYIT.label, audience: kitleSayisi(hedef(c)) } : null; },
    yeniKayit, kitleSayisi, olustur, duzenle, cogalt, gonder, geriCek, onayla, reddet, duraklat, surdur, sinirla, bitir, arsivle,
    hazirla, ayir, odemedeki, uygula, birak, uygulanan, geriAl,
    hesabim, karsilama, karsilandi: (kisi, id) => st.karsilandi.run(nowIso(), id, kisi).changes > 0, kiralamaKuponlari, oncelikli,
    liste, adetler, ayrinti, maliyet, defterler, kiradaki, kuponAra, musteriKuponlari,
    bekleyenler: () => st.asamadakiler.all("pending"), sonKararlar: () => st.liste.all().filter((c) => c.approved_at || c.stage === "rejected"),
    teklifMi: (id) => Boolean(st.bul.get(id)),
  };
}
