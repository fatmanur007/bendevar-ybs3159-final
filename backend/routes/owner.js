/* =====================================================================
   Eşya sahibi uçları (backend/routes/owner.js) · P07
   ---------------------------------------------------------------------
   /api/owner/*  — hepsi oturum ister; durum değiştirenler X-CSRF-Token da ister.
   /api/images/:anahtar — yüklenmiş ilan fotoğrafı (erişim denetimli).

   Sahiplik (IDOR koruması): her ilan sorgusu "owner_id = oturumdaki kullanıcı"
   koşulunu taşır. Başkasının ilanı, yokmuş gibi 404 döner; var olduğu
   anlaşılmaz. Görsel ve kapalı gün kimlikleri de ilanın içinden aranır.

   İlan yaşam döngüsü ve moderasyon kuralları: backend/lib/moderasyon.js
   Fotoğraf doğrulama ve EXIF temizliği: backend/lib/gorsel.js
   Talepler burada YALNIZ GÖRÜNTÜLENİR; onay/ret P08'de gelir.
   Kazançlar: kiralama kayıtlarından hesaplanır. Ödeme sistemi (P09) yokken
   hiçbir tutar "ödendi" diye gösterilmez; hepsi "tahmini".
   ===================================================================== */

import multipart from "@fastify/multipart";
import { createReadStream, existsSync } from "node:fs";
import { transaction } from "../../database/database.js";
import { BOLGELER, bolgeBul, yuvarla2 } from "../lib/bolgeler.js";
import {
  ANAHTAR,
  EN_KUCUK_KENAR,
  GorselHatasi,
  ILAN_BASINA_GORSEL,
  MAKS_BAYT,
  dosyaYolu,
  gorselDosyalariniSil,
  gorselSrc,
  gorseliIsle,
  gorseliSakla,
} from "../lib/gorsel.js";
import { ekipmanServisi } from "../lib/ekipman.js";
import { fotoOlc } from "../lib/foto-denetim.js";
import { fiyatDokumu } from "../lib/kiralama.js";
import { kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { DURUM_ADLARI as KIRALAMA_ADLARI, asamaDis, eylemler as kiralamaEylemleri, odemeEtiketi, trSaat, zamanAsimlariniIsle } from "../lib/kiralama-akis.js";
import { DURUM_ADLARI, DUZENLENEBILIR, KURAL_SURUMU, SAHIP_GECISLERI, durumAdi, duzeltmeSql, metinKurallari, olayAdi } from "../lib/moderasyon.js";
import { YAS, oneriServisi } from "../lib/oneri.js";
import { bugunTR, gecerliTarih, gunEkle } from "../lib/tarih.js";
import { AppError, audit, notFound, nowIso, throwIfProblems } from "../lib/util.js";
import { requireUser } from "../security.js";

const ID = { type: "string", pattern: "^[1-9][0-9]{0,15}$" };
const KIMLIK = { params: { type: "object", properties: { id: ID }, required: ["id"] } };
const IKI_KIMLIK = { params: { type: "object", properties: { id: ID, altId: ID }, required: ["id", "altId"] } };
const S = (maxLength) => ({ type: ["string", "null"], maxLength });
const TAM = (minimum, maximum) => ({ type: ["integer", "null"], minimum, maximum });

export const SAHIP_ILAN_SINIRI = 50; // silinmemiş ilan
export const TASLAK_SINIRI = 20;
const KAPALI_GUN_SINIRI = 60;
const ACIKLAMA_EN_AZ = 30;
const KONDISYONLAR = ["new", "like_new", "good", "fair"];
const TAKVIM_GUN = 365;


/** Sihirbaz adımları: eksik alanın hangi adımda düzeltileceğini istemci bu haritadan bulur. */
const ALAN_ADIMI = {
  categoryId: 1, title: 1, brand: 1, model: 1, description: 1, condition: 1, ageBand: 1,
  images: 2,
  dailyPriceKurus: 3, itemValueKurus: 3, depositKurus: 3, minDays: 3, maxDays: 3,
  areaSlug: 4, deliveryPickup: 4, deliveryByOwner: 4, deliveryRadiusKm: 4, pickupAddressId: 4,
  rules: 5,
};

const ILAN_GOVDESI = {
  type: "object",
  additionalProperties: false,
  properties: {
    categoryId: TAM(1, 1e15),
    title: S(400),
    brand: S(300),
    model: S(300),
    description: S(8000),
    condition: S(20),
    dailyPriceKurus: TAM(0, 1e12),
    itemValueKurus: TAM(0, 1e12),
    ageBand: S(10),
    depositKurus: TAM(0, 1e12),
    minDays: TAM(0, 10000),
    maxDays: TAM(0, 10000),
    deliveryPickup: { type: "boolean" },
    deliveryByOwner: { type: "boolean" },
    deliveryRadiusKm: TAM(0, 10000),
    pickupAddressId: TAM(1, 1e15),
    areaSlug: S(120),
    rules: S(3000),
    wizardStep: { type: "integer", minimum: 1, maximum: 6 },
  },
};

const tekSatir = (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v);
const cokSatir = (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : v);
const bosIseNull = (v) => (v === "" ? null : v);

const alanEtiketi = (mahalle, ilce) => (mahalle ? `${mahalle}, ${ilce}` : ilce);
const bolgeSlugu = (l) =>
  l.public_district ? (BOLGELER.find((b) => b.ilce === l.public_district && (b.mahalle ?? null) === (l.public_neighborhood ?? null))?.slug ?? null) : null;

export async function ownerRoutes(app, { ctx }) {
  const { db, config } = ctx;
  app.addHook("preHandler", requireUser);

  await app.register(multipart, {
    limits: { fileSize: MAKS_BAYT, files: 1, fields: 2, fieldSize: 600, parts: 3, headerPairs: 50 },
    throwFileSizeLimit: true,
  });

  const sinir = kiralamaSiniri(db);
  const ekipman = ekipmanServisi(db);
  const oneri = oneriServisi(db);
  // İkisi de 0042 ile gelir; göç uygulanmadıysa yaş sorulmaz
  const yasOku = ekipman ? db.prepare("SELECT age_band FROM listing_details WHERE listing_id = ?") : null;
  const yasYaz = ekipman ? db.prepare(`INSERT INTO listing_details (listing_id, age_band, updated_at) VALUES (?, ?, ?)
    ON CONFLICT (listing_id) DO UPDATE SET age_band = excluded.age_band, updated_at = excluded.updated_at`) : null;
  const st = {
    esyaDegeri: db.prepare("SELECT value_kurus, status, note FROM listing_values WHERE listing_id = ?"),
    esyaDegeriSil: db.prepare("DELETE FROM listing_values WHERE listing_id = ?"),
    esyaDegeriYaz: db.prepare(`INSERT INTO listing_values (listing_id, value_kurus, status, updated_at) VALUES (?, ?, 'pending', ?)
      ON CONFLICT (listing_id) DO UPDATE SET value_kurus = excluded.value_kurus, status = 'pending', note = NULL, reviewed_by = NULL, reviewed_at = NULL,
        updated_at = excluded.updated_at WHERE value_kurus <> excluded.value_kurus OR status = 'returned'`),
    ilan: db.prepare(`SELECT l.*, ${duzeltmeSql("l")} AS duzeltme FROM listings l WHERE l.id = ? AND l.owner_id = ? AND l.deleted_at IS NULL`),
    ilanlarim: db.prepare(`
      SELECT l.*, ${duzeltmeSql("l")} AS duzeltme, c.name AS category_name, pc.name AS parent_category_name,
             (SELECT json_object('path', i.path, 'alt', i.alt_text) FROM listing_images i
               WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
             (SELECT count(*) FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL) AS gorsel_sayisi,
             NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id) AS kesfette,
             (SELECT count(*) FROM rentals r WHERE r.listing_id = l.id AND r.status = 'pending') AS bekleyen,
             (SELECT count(*) FROM rentals r WHERE r.listing_id = l.id AND r.status IN ('confirmed', 'in_progress')) AS aktif
        FROM listings l
        LEFT JOIN categories c ON c.id = l.category_id
        LEFT JOIN categories pc ON pc.id = c.parent_id
       WHERE l.owner_id = ? AND l.deleted_at IS NULL
       ORDER BY CASE l.status WHEN 'pending_review' THEN 0 WHEN 'rejected' THEN 1 WHEN 'draft' THEN 2 WHEN 'published' THEN 3
                              WHEN 'paused' THEN 4 WHEN 'suspended' THEN 5 ELSE 6 END, l.updated_at DESC, l.id DESC`),
    say: db.prepare("SELECT count(*) AS n, sum(status = 'draft') AS taslak FROM listings WHERE owner_id = ? AND deleted_at IS NULL"),
    kategori: db.prepare("SELECT id, name, parent_id FROM categories WHERE id = ? AND is_active = 1"),
    surenTeslim: db.prepare("SELECT count(*) AS n FROM rentals WHERE listing_id = ? AND status IN ('approved', 'confirmed', 'in_progress')"),
    adres: db.prepare("SELECT id FROM private_addresses WHERE id = ? AND user_id = ? AND deleted_at IS NULL"),
    taslakEkle: db.prepare(`INSERT INTO listings (owner_id, status, wizard_step, created_at, updated_at) VALUES (?, 'draft', 1, ?, ?)`),
    gorseller: db.prepare(`SELECT id, path, alt_text, width, height, sort_order FROM listing_images
                            WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`),
    gorsel: db.prepare("SELECT * FROM listing_images WHERE id = ? AND listing_id = ? AND deleted_at IS NULL"),
    gorselSay: db.prepare("SELECT count(*) AS n, coalesce(max(sort_order), -1) AS son FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL"),
    gorselEkle: db.prepare(`INSERT INTO listing_images (listing_id, path, alt_text, width, height, sort_order, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?)`),
    gorselAlt: db.prepare("UPDATE listing_images SET alt_text = ? WHERE id = ? AND listing_id = ?"),
    gorselSira: db.prepare("UPDATE listing_images SET sort_order = ? WHERE id = ? AND listing_id = ?"),
    gorselSil: db.prepare("UPDATE listing_images SET deleted_at = ? WHERE id = ? AND listing_id = ? AND deleted_at IS NULL"),
    olay: db.prepare(`INSERT INTO listing_status_events (listing_id, from_status, to_status, actor_kind, actor_user_id, reason, rule_codes, rules_version, created_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    olaylar: db.prepare(`SELECT from_status, to_status, actor_kind, reason, created_at FROM listing_status_events
                          WHERE listing_id = ? ORDER BY id DESC LIMIT 12`),
    bildir: db.prepare(`INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)`),
    bloklar: db.prepare(`SELECT id, start_date, end_date, reason, note FROM availability_blocks
                          WHERE listing_id = ? AND end_date > ? ORDER BY start_date`),
    blok: db.prepare("SELECT id FROM availability_blocks WHERE id = ? AND listing_id = ?"),
    blokSay: db.prepare("SELECT count(*) AS n FROM availability_blocks WHERE listing_id = ? AND end_date > ?"),
    blokCakisma: db.prepare(`SELECT 'blok' AS tur FROM availability_blocks WHERE listing_id = :id AND start_date < :bit AND :bas < end_date
                             UNION ALL
                             SELECT 'kiralama' FROM rentals WHERE listing_id = :id AND status IN ('confirmed', 'in_progress')
                                AND start_date < :bit AND :bas < end_date LIMIT 1`),
    blokEkle: db.prepare(`INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`),
    blokSil: db.prepare("DELETE FROM availability_blocks WHERE id = ? AND listing_id = ?"),
    ilanKiralamalari: db.prepare(`SELECT start_date, end_date, status FROM rentals
                                   WHERE listing_id = ? AND end_date > ?
                                     AND (status IN ('pending', 'confirmed', 'in_progress')
                                          OR (status = 'approved' AND hold_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
                                   ORDER BY start_date`),
    talepler: db.prepare(`
      SELECT r.*, l.title, p.display_name AS renter_name
        FROM rentals r
        JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles p ON p.user_id = r.renter_id
       WHERE r.owner_id = ?
       ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'confirmed' THEN 2 WHEN 'in_progress' THEN 3 ELSE 4 END,
                r.start_date, r.id
       LIMIT 200`),
  };

  const sahibinIlani = (id, kullanici) => {
    const l = st.ilan.get(id, kullanici);
    if (!l) throw notFound("Bu ilan bulunamadı.");
    return l;
  };

  /* ---------- Dış biçimler ---------- */
  const gorselDis = (g) => ({
    id: g.id,
    src: gorselSrc(g.path),
    thumb: gorselSrc(g.path, { kucuk: true }),
    alt: g.alt_text,
    width: g.width,
    height: g.height,
    sortOrder: g.sort_order,
  });

  function tahmin(l) {
    if (!l.daily_price_kurus) return null;
    const ornek = [...new Set([Math.max(1, l.min_days), 3, 7].filter((g) => g >= l.min_days && g <= l.max_days))].sort((a, b) => a - b);
    return {
      commissionRateBp: config.commissionRateBp,
      examples: ornek.map((gun) => {
        const d = fiyatDokumu(l, gun, config.commissionRateBp);
        return { days: gun, totalKurus: d.totalKurus, commissionKurus: d._komisyon, ownerEarningKurus: d._sahipPayi };
      }),
    };
  }

  /** Yayın için eksik ya da geçersiz alanlar (alan → mesaj). Boşsa ilan yayınlanabilir. */
  function yayinEksikleri(l, gorselSayisi) {
    const e = {};
    if (!l.category_id || !st.kategori.get(l.category_id)) e.categoryId = "Kategori seç.";
    if (!l.title) e.title = "Başlık yaz (3–80 karakter).";
    if (!l.condition) e.condition = "Eşyanın durumunu seç.";
    if ((l.description ?? "").length < ACIKLAMA_EN_AZ) e.description = `Açıklama en az ${ACIKLAMA_EN_AZ} karakter olmalı.`;
    if (!gorselSayisi) e.images = "Kapak fotoğrafını ekle.";
    if (!l.daily_price_kurus) e.dailyPriceKurus = "Günlük ücret yaz.";
    if (sinir.politika().enabled) {
      const v = st.esyaDegeri.get(l.id);
      if (!v) e.itemValueKurus = "Eşyanın güncel değerini yaz.";
      else if (v.status === "returned") e.itemValueKurus = "Değeri düzelt: " + v.note;
    }
    if (!l.public_district) e.areaSlug = "Hizmet bölgeni seç.";
    if (l.delivery_pickup === 1 && !(l.pickup_address_id && st.adres.get(l.pickup_address_id, l.owner_id))) e.pickupAddressId = "Teslim alma için özel adresini seç ya da ekle.";
    if (l.delivery_by_owner === 1 && !l.delivery_radius_km) e.deliveryRadiusKm = "Kaç kilometreye kadar götürebileceğini yaz.";
    return e;
  }

  const eylemler = (l) =>
    Object.entries(SAHIP_GECISLERI)
      .filter(([, kaynak]) => kaynak.includes(l.status))
      .map(([eylem]) => eylem)
      .concat(l.status === "draft" && !l.published_at ? ["delete"] : []);

  function ilanDis(l) {
    const gorseller = st.gorseller.all(l.id);
    const kategori = l.category_id ? st.kategori.get(l.category_id) : null;
    const bugun = bugunTR();
    const deger = st.esyaDegeri.get(l.id);
    const kural = sinir.politika();
    return {
      id: l.id,
      status: l.status,
      statusLabel: durumAdi(l.status, l.duzeltme),
      needsChanges: l.duzeltme === 1,
      statusReason: l.status_reason,
      title: l.title,
      brand: l.brand,
      model: l.model,
      description: l.description,
      categoryId: l.category_id,
      category: kategori ? { id: kategori.id, name: kategori.name, parentId: kategori.parent_id } : null,
      condition: l.condition,
      ...(yasOku ? { ageBand: yasOku.get(l.id)?.age_band ?? null } : {}),
      dailyPriceKurus: l.daily_price_kurus,
      itemValueKurus: deger?.value_kurus ?? null,
      itemValueStatus: deger?.status ?? null,
      itemValueNote: deger?.status === "returned" ? deger.note : null,
      limitTiers: kural.tiers,
      limitsEnabled: kural.enabled,
      depositKurus: l.deposit_kurus,
      minDays: l.min_days,
      maxDays: l.max_days,
      deliveryPickup: l.delivery_pickup === 1,
      deliveryByOwner: l.delivery_by_owner === 1,
      deliveryRadiusKm: l.delivery_radius_km,
      pickupAddressId: l.pickup_address_id,
      areaSlug: bolgeSlugu(l),
      areaLabel: l.public_district ? alanEtiketi(l.public_neighborhood, l.public_district) : null,
      rules: l.rules,
      wizardStep: l.wizard_step,
      images: gorseller.map(gorselDis),
      equipment: ekipman?.durum(l) ?? null,
      photoWarnings: ekipman?.uyarilar(l) ?? [],
      missing: yayinEksikleri(l, gorseller.length),
      fieldSteps: ALAN_ADIMI,
      estimate: tahmin(l),
      actions: eylemler(l),
      canEdit: DUZENLENEBILIR.has(l.status),
      history: st.olaylar.all(l.id).map((o) => ({
        from: o.from_status, to: o.to_status, toLabel: olayAdi(o), by: o.actor_kind, reason: o.reason, at: o.created_at,
      })),
      calendar: {
        from: bugun,
        to: gunEkle(bugun, TAKVIM_GUN),
        blocks: st.bloklar.all(l.id, bugun).map((b) => ({ id: b.id, start: b.start_date, end: b.end_date, reason: b.reason, note: b.note })),
        // Kiracı bilgisi yok: yalnız tarih ve durum
        rentals: st.ilanKiralamalari.all(l.id, bugun).map((r) => ({ start: r.start_date, end: r.end_date, status: r.status })),
      },
      publishedAt: l.published_at,
      submittedAt: l.submitted_at,
      createdAt: l.created_at,
      updatedAt: l.updated_at,
      isDemo: l.is_demo === 1,
    };
  }

  /* ---------- Alan denetimi ---------- */
  /** Gövdeyi sütun → değer haritasına çevirir; biçim hatalarını toplar. Yayın eksiği burada DEĞİL. */
  function alanlariOku(govde, l, kullanici) {
    const k = {};
    const f = {};
    const var_ = (a) => Object.hasOwn(govde, a);

    if (var_("categoryId")) {
      if (govde.categoryId === null) k.category_id = null;
      else if (!st.kategori.get(govde.categoryId)) f.categoryId = "Bu kategori yok.";
      else k.category_id = govde.categoryId;
    }
    if (var_("title")) {
      const v = bosIseNull(tekSatir(govde.title));
      if (v !== null && (v.length < 3 || v.length > 80)) f.title = "Başlık 3–80 karakter olmalı.";
      else k.title = v;
    }
    for (const [a, kolon, ad] of [["brand", "brand", "Marka"], ["model", "model", "Model"]]) {
      if (!var_(a)) continue;
      const v = bosIseNull(tekSatir(govde[a]));
      if (v !== null && v.length > 60) f[a] = `${ad} en çok 60 karakter olabilir.`;
      else k[kolon] = v;
    }
    if (var_("description")) {
      const v = cokSatir(govde.description ?? "");
      if (v.length > 4000) f.description = "Açıklama en çok 4000 karakter olabilir.";
      else k.description = v;
    }
    if (var_("condition")) {
      if (govde.condition === null || govde.condition === "") k.condition = null;
      else if (!KONDISYONLAR.includes(govde.condition)) f.condition = "Geçerli bir durum seç.";
      else k.condition = govde.condition;
    }
    if (var_("ageBand") && govde.ageBand && !Object.hasOwn(YAS, govde.ageBand)) f.ageBand = "Geçerli bir yaş aralığı seç.";
    if (var_("dailyPriceKurus")) {
      const v = govde.dailyPriceKurus;
      if (v !== null && (v < 100 || v > 10_000_000)) f.dailyPriceKurus = "Günlük ücret 1 TL ile 100.000 TL arasında olmalı.";
      else k.daily_price_kurus = v;
    }
    if (var_("itemValueKurus")) {
      const v = govde.itemValueKurus;
      if (v !== null && (v < 100 || v > 1_000_000_000)) f.itemValueKurus = "Eşya değeri 1 TL ile 10.000.000 TL arasında olmalı.";
      else if (v === null && l.status !== "draft" && sinir.politika().enabled) f.itemValueKurus = "Yayındaki ilanda eşya değeri boş bırakılamaz.";
    }
    if (var_("depositKurus")) {
      const v = govde.depositKurus ?? 0;
      if (v > 100_000_000) f.depositKurus = "Depozito en çok 1.000.000 TL olabilir.";
      else k.deposit_kurus = v;
    }
    for (const [a, kolon] of [["minDays", "min_days"], ["maxDays", "max_days"]]) {
      if (!var_(a)) continue;
      const v = govde[a];
      if (v === null || v < 1 || v > 365) f[a] = "Gün sayısı 1 ile 365 arasında olmalı.";
      else k[kolon] = v;
    }
    const enAz = k.min_days ?? l.min_days;
    const enCok = k.max_days ?? l.max_days;
    if (!f.minDays && !f.maxDays && enAz > enCok) f.maxDays = "En uzun süre, en kısa süreden az olamaz.";

    if (var_("deliveryPickup")) k.delivery_pickup = govde.deliveryPickup ? 1 : 0;
    if (var_("deliveryByOwner")) k.delivery_by_owner = govde.deliveryByOwner ? 1 : 0;
    const alma = k.delivery_pickup ?? l.delivery_pickup;
    const getirme = k.delivery_by_owner ?? l.delivery_by_owner;
    if (alma + getirme < 1) f.deliveryPickup = "En az bir teslim yöntemi seç.";
    if (var_("deliveryRadiusKm")) {
      const v = govde.deliveryRadiusKm;
      if (v !== null && (v < 1 || v > 50)) f.deliveryRadiusKm = "Mesafe 1 ile 50 km arasında olmalı.";
      else k.delivery_radius_km = v;
    }
    if (getirme === 0) k.delivery_radius_km = null; // götürme yoksa mesafe de yok

    if (var_("pickupAddressId")) {
      if (govde.pickupAddressId === null) k.pickup_address_id = null;
      // Başkasının adresi: "yok" ile aynı yanıt (adres kimliği sızmaz)
      else if (!st.adres.get(govde.pickupAddressId, kullanici)) f.pickupAddressId = "Bu adres bulunamadı.";
      else k.pickup_address_id = govde.pickupAddressId;
    }
    // Kiracıya söylenen teslim adresi kiralama sürerken buradan da değişemez (adres uçlarındaki kuralın aynısı)
    if (l.delivery_pickup === 1 && l.pickup_address_id && st.surenTeslim.get(l.id).n) {
      if ("pickup_address_id" in k && k.pickup_address_id !== l.pickup_address_id) f.pickupAddressId = "Bu ilanda süren bir kiralama var. Teslim adresini kiralama bitince değiştirebilirsin.";
      if (k.delivery_pickup === 0) f.deliveryPickup = "Bu ilanda süren bir kiralama var. Teslim almayı kiralama bitince kapatabilirsin.";
    }
    if (var_("areaSlug")) {
      if (govde.areaSlug === null || govde.areaSlug === "") {
        Object.assign(k, { public_city: null, public_district: null, public_neighborhood: null, approx_lat: null, approx_lng: null });
      } else {
        const b = bolgeBul(govde.areaSlug);
        if (!b) f.areaSlug = "Listeden bir semt seç.";
        else Object.assign(k, { public_city: b.il, public_district: b.ilce, public_neighborhood: b.mahalle, approx_lat: yuvarla2(b.lat), approx_lng: yuvarla2(b.lng) });
      }
    }
    if (var_("rules")) {
      const v = bosIseNull(cokSatir(govde.rules ?? ""));
      if (v !== null && v.length > 1000) f.rules = "Kurallar en çok 1000 karakter olabilir.";
      else k.rules = v;
    }
    if (var_("wizardStep")) k.wizard_step = govde.wizardStep;
    throwIfProblems(f);
    return k;
  }

  /** Eşya değeri ayrı tabloda durur. Değişen değer yeniden kontrole gider; aynı değer onayı bozmaz. */
  function degerYaz(id, govde) {
    if (yasYaz && Object.hasOwn(govde ?? {}, "ageBand")) yasYaz.run(id, govde.ageBand || null, nowIso());
    if (!Object.hasOwn(govde ?? {}, "itemValueKurus")) return;
    if (govde.itemValueKurus === null) st.esyaDegeriSil.run(id);
    else st.esyaDegeriYaz.run(id, govde.itemValueKurus, nowIso());
  }

  function guncelle(id, k) {
    const kolonlar = Object.keys(k);
    if (!kolonlar.length) return;
    // Kolon adları yalnız alanlariOku()'dan gelir; değerler bağlanır.
    db.prepare(`UPDATE listings SET ${kolonlar.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
      .run(...kolonlar.map((c) => k[c]), nowIso(), id);
  }

  /** Durumu değiştirir ve geçmişe yazar. İşlem içinde çağrılır. */
  function durumYaz(l, yeni, { actorKind, actorUserId, reason = null, codes = null }) {
    const simdi = nowIso();
    db.prepare(`UPDATE listings SET status = ?, status_reason = ?, updated_at = ?,
                  published_at = CASE WHEN ? = 'published' THEN coalesce(published_at, ?) ELSE published_at END,
                  submitted_at = CASE WHEN ? IN ('published', 'pending_review') THEN ? ELSE submitted_at END
                WHERE id = ?`).run(yeni, reason, simdi, yeni, simdi, yeni, simdi, l.id);
    st.olay.run(l.id, l.status, yeni, actorKind, actorUserId, reason, codes ? JSON.stringify(codes) : null, codes ? KURAL_SURUMU : null, simdi);
    audit(db, { actorUserId, action: `listing.${yeni}`, targetType: "listing", targetId: l.id, metadata: { from: l.status, ...(codes ? { rules: codes } : {}) } });
  }

  /**
   * Yayın isteği. Yeni ilan (onaylı: false) her zaman yönetici onayına gider.
   * Duraklatılmış ilan zaten onaylanmıştır: kurala takılmıyorsa doğrudan yayına döner.
   */
  function yayinKarari(l, kullanici, { onayli = false } = {}) {
    const eksik = yayinEksikleri(l, st.gorselSay.get(l.id).n);
    if (Object.keys(eksik).length) {
      throw new AppError(400, "LISTING_INCOMPLETE", "Yayınlamadan önce eksikleri tamamla.", eksik);
    }
    const kural = metinKurallari(l);
    if (onayli && !kural.kodlar.length) {
      durumYaz(l, "published", { actorKind: "owner", actorUserId: kullanici });
      return { outcome: "published", reasons: [] };
    }
    const yeniden = l.status === "rejected";
    if (kural.kodlar.length) durumYaz(l, "pending_review", { actorKind: "system", actorUserId: null, reason: kuralMetni(kural), codes: kural.kodlar });
    else durumYaz(l, "pending_review", { actorKind: "owner", actorUserId: kullanici, reason: yeniden ? "Düzeltilip yeniden gönderildi." : null });
    incelemeBildir(l, kullanici);
    return { outcome: "pending_review", reasons: kural.nedenler, resubmitted: yeniden };
  }
  const kuralMetni = (kural, on = "") => `${on}Otomatik kontrol şunlara takıldı: ${kural.nedenler.join("; ")}.`.slice(0, 500);
  const incelemeBildir = (l, kullanici) => st.bildir.run(kullanici, "listing.review_pending", JSON.stringify({ listingId: l.id, title: l.title }), `listing:${l.id}:review:${nowIso()}`, nowIso());

  /* =========================== İlanlar =========================== */
  app.get("/listings", async (req) => {
    const satirlar = st.ilanlarim.all(req.user.id);
    return {
      statusLabels: DURUM_ADLARI,
      listings: satirlar.map((l) => {
        const kapak = l.kapak ? JSON.parse(l.kapak) : null;
        return {
          id: l.id,
          status: l.status,
          statusLabel: durumAdi(l.status, l.duzeltme),
          needsChanges: l.duzeltme === 1,
          statusReason: l.status_reason,
          title: l.title,
          category: l.category_name ? (l.parent_category_name ? `${l.parent_category_name} › ${l.category_name}` : l.category_name) : null,
          dailyPriceKurus: l.daily_price_kurus,
          areaLabel: l.public_district ? alanEtiketi(l.public_neighborhood, l.public_district) : null,
          cover: kapak ? { src: gorselSrc(kapak.path, { kucuk: true }), alt: kapak.alt } : null,
          imageCount: l.gorsel_sayisi,
          inExplore: l.kesfette === 1,
          pendingRequests: l.bekleyen,
          activeRentals: l.aktif,
          missingCount: Object.keys(yayinEksikleri(l, l.gorsel_sayisi)).length,
          wizardStep: l.wizard_step,
          actions: eylemler(l),
          canEdit: DUZENLENEBILIR.has(l.status),
          updatedAt: l.updated_at,
          publishedAt: l.published_at,
          isDemo: l.is_demo === 1,
        };
      }),
    };
  });

  app.post(
    "/listings",
    { schema: { body: ILAN_GOVDESI }, config: { rateLimit: { max: 30, timeWindow: 60_000 } } },
    async (req, reply) => {
      const s = st.say.get(req.user.id);
      if (s.n >= SAHIP_ILAN_SINIRI) throw new AppError(409, "LISTING_LIMIT", `En çok ${SAHIP_ILAN_SINIRI} ilanın olabilir. Kullanmadığın ilanları arşivle.`);
      if ((s.taslak ?? 0) >= TASLAK_SINIRI) throw new AppError(409, "DRAFT_LIMIT", `En çok ${TASLAK_SINIRI} taslağın olabilir. Önce birini tamamla ya da sil.`);
      const id = transaction(db, () => {
        const simdi = nowIso();
        const yeni = Number(st.taslakEkle.run(req.user.id, simdi, simdi).lastInsertRowid);
        const l = st.ilan.get(yeni, req.user.id);
        guncelle(yeni, alanlariOku(req.body ?? {}, l, req.user.id));
        degerYaz(yeni, req.body);
        st.olay.run(yeni, null, "draft", "owner", req.user.id, null, null, null, simdi);
        audit(db, { actorUserId: req.user.id, action: "listing.draft_created", targetType: "listing", targetId: yeni });
        return yeni;
      });
      return reply.code(201).send({ listing: ilanDis(st.ilan.get(id, req.user.id)) });
    },
  );

  app.get("/listings/:id", { schema: KIMLIK }, async (req) => ({ listing: ilanDis(sahibinIlani(Number(req.params.id), req.user.id)) }));

  app.patch("/listings/:id", { schema: { ...KIMLIK, body: ILAN_GOVDESI } }, async (req) => {
    const id = Number(req.params.id);
    let sonuc = null;
    transaction(db, () => {
      const l = sahibinIlani(id, req.user.id);
      if (!DUZENLENEBILIR.has(l.status) || l.status === "archived") {
        throw new AppError(409, "LISTING_LOCKED", l.status === "archived"
          ? "Arşivdeki ilan düzenlenemez. Önce taslağa geri al."
          : "Bu ilan şu an düzenlenemez. Gerekçe ilan kartında yazıyor.");
      }
      const k = alanlariOku(req.body ?? {}, l, req.user.id);
      const birlesik = { ...l, ...k };
      // Yayındaki ya da incelemedeki ilan eksik bırakılamaz (veri tabanı da bunu zorunlu kılar)
      if (l.status !== "draft") {
        const eksik = yayinEksikleri(birlesik, st.gorselSay.get(id).n);
        delete eksik.itemValueKurus; // eski ilan adım adım tamamlanabilsin; değersiz ilan zaten kiralanamaz
        if (Object.keys(eksik).length) throw new AppError(400, "LISTING_INCOMPLETE", "Yayındaki ilanda bu alanlar boş bırakılamaz.", eksik);
      }
      guncelle(id, k);
      degerYaz(id, req.body);
      // Yayındaki ilanın metni değiştiyse kurallar yeniden çalışır; takılırsa incelemeye geçer
      const metinDegisti = ["title", "brand", "model", "description", "rules", "daily_price_kurus"].some((c) => c in k && k[c] !== l[c]);
      if (l.status === "published" && metinDegisti) {
        const kural = metinKurallari(birlesik);
        if (kural.kodlar.length) {
          durumYaz(st.ilan.get(id, req.user.id), "pending_review", { actorKind: "system", actorUserId: null, reason: kuralMetni(kural, "Düzenlemeden sonra. "), codes: kural.kodlar });
          incelemeBildir(birlesik, req.user.id);
          sonuc = { outcome: "pending_review", reasons: kural.nedenler };
        }
      }
      if (Object.keys(k).some((c) => c !== "wizard_step")) {
        audit(db, { actorUserId: req.user.id, action: "listing.update", targetType: "listing", targetId: id, metadata: { fields: Object.keys(k) } });
      }
      if (Object.hasOwn(req.body ?? {}, "itemValueKurus")) audit(db, { actorUserId: req.user.id, action: "listing.value_declared", targetType: "listing", targetId: id });
    });
    return { listing: ilanDis(st.ilan.get(id, req.user.id)), ...(sonuc ? { moderation: sonuc } : {}) };
  });

  /** Ücret ve depozito önerisi: yalnız okur, hiçbir şey yazmaz. Formda yazılı değer kaydedilmeden denenebilir. */
  app.post(
    "/listings/:id/suggestions",
    { schema: { ...KIMLIK, body: { type: "object", additionalProperties: false, properties: { itemValueKurus: TAM(100, 1_000_000_000) } } }, config: { rateLimit: { max: 60, timeWindow: 60_000 } } },
    async (req) => {
      const l = sahibinIlani(Number(req.params.id), req.user.id);
      const kayitli = st.esyaDegeri.get(l.id);
      const deger = req.body?.itemValueKurus ?? kayitli?.value_kurus ?? null;
      return oneri.hesapla(l, { deger, degerOnayli: kayitli?.status === "approved" && kayitli.value_kurus === deger, yas: yasOku?.get(l.id)?.age_band ?? null });
    },
  );

  /* ---------- Durum eylemleri ---------- */
  const eylem = (ad, fn) =>
    app.post(`/listings/:id/${ad}`, { schema: KIMLIK, config: { rateLimit: { max: 60, timeWindow: 60_000 } } }, async (req) => {
      const id = Number(req.params.id);
      const moderasyon = transaction(db, () => {
        const l = sahibinIlani(id, req.user.id);
        if (!SAHIP_GECISLERI[ad].includes(l.status)) {
          throw new AppError(409, "INVALID_TRANSITION", `"${durumAdi(l.status, l.duzeltme)}" durumundaki ilan için bu işlem yapılamaz.`);
        }
        return fn(l, req.user.id);
      });
      return { listing: ilanDis(st.ilan.get(id, req.user.id)), ...(moderasyon ? { moderation: moderasyon } : {}) };
    });

  eylem("submit", (l, u) => yayinKarari(l, u)); // taslak ya da düzeltilmiş ilan: her zaman yönetici onayı
  eylem("pause", (l, u) => void durumYaz(l, "paused", { actorKind: "owner", actorUserId: u }));
  eylem("resume", (l, u) => yayinKarari(l, u, { onayli: true })); // yalnız yayındaki ilan duraklatılabilir; arada düzenlenmiş olabilir: kurallar yeniden
  eylem("archive", (l, u) => {
    // Arşivdeki ilan eksiksizdir (veri tabanı kuralı). Eksik taslak arşivlenmez, silinir.
    const eksikAlan = ["category_id", "title", "condition", "daily_price_kurus", "public_district"].some((c) => l[c] == null);
    if (eksikAlan) {
      throw new AppError(409, "DRAFT_INCOMPLETE", l.published_at
        ? "Eksik alanları olan taslak arşivlenemez. Önce kategori, başlık, durum, ücret ve bölgeyi doldur."
        : "Eksik taslak arşivlenmez; istersen silebilirsin.");
    }
    durumYaz(l, "archived", { actorKind: "owner", actorUserId: u });
  });
  eylem("restore", (l, u) => void durumYaz(l, "draft", { actorKind: "owner", actorUserId: u }));
  eylem("withdraw", (l, u) => void durumYaz(l, "draft", { actorKind: "owner", actorUserId: u }));

  app.delete("/listings/:id", { schema: KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    const yollar = transaction(db, () => {
      const l = sahibinIlani(id, req.user.id);
      if (l.status !== "draft" || l.published_at) {
        throw new AppError(409, "CANNOT_DELETE", "Yalnız hiç yayınlanmamış taslak silinir. Bu ilanı arşivleyebilirsin.");
      }
      const g = st.gorseller.all(id).map((x) => x.path);
      const simdi = nowIso();
      db.prepare("UPDATE listing_images SET deleted_at = ? WHERE listing_id = ? AND deleted_at IS NULL").run(simdi, id);
      db.prepare("UPDATE listings SET deleted_at = ?, updated_at = ? WHERE id = ?").run(simdi, simdi, id);
      audit(db, { actorUserId: req.user.id, action: "listing.draft_deleted", targetType: "listing", targetId: id });
      return g;
    });
    for (const y of yollar) gorselDosyalariniSil(config.uploadDir, y);
    return reply.code(204).send();
  });

  /* =========================== Fotoğraflar =========================== */
  app.post(
    "/listings/:id/images",
    { schema: KIMLIK, bodyLimit: MAKS_BAYT + 64 * 1024, config: { rateLimit: { max: 40, timeWindow: 60_000 } } },
    async (req, reply) => {
      const id = Number(req.params.id);
      const l = sahibinIlani(id, req.user.id);
      if (!DUZENLENEBILIR.has(l.status) || l.status === "archived") throw new AppError(409, "LISTING_LOCKED", "Bu ilana şu an fotoğraf eklenemez.");
      if (st.gorselSay.get(id).n >= ILAN_BASINA_GORSEL) {
        throw new AppError(409, "IMAGE_LIMIT", `Bir ilanda en çok ${ILAN_BASINA_GORSEL} fotoğraf olabilir.`);
      }

      let parca;
      let ham;
      try {
        parca = await req.file();
        if (!parca) throw new AppError(400, "NO_FILE", "Bir fotoğraf seç.");
        ham = await parca.toBuffer();
      } catch (hata) {
        if (hata instanceof AppError) throw hata;
        if (hata.code === "FST_REQ_FILE_TOO_LARGE") throw new AppError(413, "FILE_TOO_LARGE", `Fotoğraf en çok ${MAKS_BAYT / 1024 / 1024} MB olabilir.`);
        if (hata.code === "FST_INVALID_MULTIPART_CONTENT_TYPE") throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Fotoğraf form verisi (multipart) olarak gönderilmeli.");
        if (hata.statusCode === 413) throw new AppError(413, "TOO_MANY_PARTS", "Her istekte yalnız bir fotoğraf gönder.");
        throw new AppError(400, "BAD_UPLOAD", "Yükleme okunamadı. Yeniden dene.");
      }
      const altHam = typeof parca.fields?.alt?.value === "string" ? tekSatir(parca.fields.alt.value) : "";
      if (altHam && (altHam.length < 5 || altHam.length > 300)) throw new AppError(400, "VALIDATION", "Fotoğraf açıklaması 5–300 karakter olmalı.", { alt: "Fotoğraf açıklaması 5–300 karakter olmalı." });

      let islenmis;
      let olcum = null;
      try {
        // Ölçüm yalnız uyarı üretir; başarısız olursa yükleme durmaz
        [islenmis, olcum] = await Promise.all([gorseliIsle(ham), ekipman ? fotoOlc(ham).catch(() => null) : null]);
      } catch (hata) {
        if (hata instanceof GorselHatasi) throw new AppError(hata.status, hata.code, hata.message);
        throw hata;
      }
      const yol = gorseliSakla(config.uploadDir, islenmis);
      try {
        const gorselId = transaction(db, () => {
          const guncel = sahibinIlani(id, req.user.id); // işlem sırasında silinmiş/kilitlenmiş olabilir
          if (!DUZENLENEBILIR.has(guncel.status) || guncel.status === "archived") throw new AppError(409, "LISTING_LOCKED", "Bu ilana şu an fotoğraf eklenemez.");
          const s = st.gorselSay.get(id);
          if (s.n >= ILAN_BASINA_GORSEL) throw new AppError(409, "IMAGE_LIMIT", `Bir ilanda en çok ${ILAN_BASINA_GORSEL} fotoğraf olabilir.`);
          const alt = altHam || `${guncel.title ?? "İlan"} fotoğrafı ${s.n + 1}`.slice(0, 300);
          const yeni = Number(st.gorselEkle.run(id, yol, alt.length >= 5 ? alt : `${alt} fotoğrafı`, islenmis.width, islenmis.height, s.son + 1, nowIso()).lastInsertRowid);
          if (olcum) ekipman.st.olcumYaz.run(yeni, olcum.sharpness, olcum.dhash, olcum.editor, nowIso());
          db.prepare("UPDATE listings SET updated_at = ? WHERE id = ?").run(nowIso(), id);
          // Denetim kaydına dosya adı ya da içerik yazılmaz
          audit(db, { actorUserId: req.user.id, action: "listing.image_added", targetType: "listing", targetId: id, metadata: { imageId: yeni } });
          return yeni;
        });
        return reply.code(201).send({ image: gorselDis(st.gorsel.get(gorselId, id)), listing: ilanDis(st.ilan.get(id, req.user.id)) });
      } catch (hata) {
        gorselDosyalariniSil(config.uploadDir, yol); // kayıt olmadıysa dosya da kalmasın
        throw hata;
      }
    },
  );

  app.patch(
    "/listings/:id/images/:altId",
    {
      schema: {
        ...IKI_KIMLIK,
        body: { type: "object", additionalProperties: false, required: ["alt"], properties: { alt: { type: "string", maxLength: 600 } } },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const gid = Number(req.params.altId);
      sahibinIlani(id, req.user.id);
      if (!st.gorsel.get(gid, id)) throw notFound("Fotoğraf bulunamadı.");
      const alt = tekSatir(req.body.alt);
      throwIfProblems({ alt: alt.length < 5 || alt.length > 300 ? "Fotoğraf açıklaması 5–300 karakter olmalı." : "" });
      st.gorselAlt.run(alt, gid, id);
      return { image: gorselDis(st.gorsel.get(gid, id)) };
    },
  );

  app.put(
    "/listings/:id/images/order",
    {
      schema: {
        ...KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["imageIds"],
          properties: { imageIds: { type: "array", maxItems: ILAN_BASINA_GORSEL, items: { type: "integer", minimum: 1, maximum: 1e15 } } },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      transaction(db, () => {
        sahibinIlani(id, req.user.id);
        const mevcut = st.gorseller.all(id).map((g) => g.id);
        const yeni = req.body.imageIds;
        if (yeni.length !== mevcut.length || new Set(yeni).size !== yeni.length || !yeni.every((g) => mevcut.includes(g))) {
          throw new AppError(400, "VALIDATION", "Fotoğraf sırası, ilandaki bütün fotoğrafları bir kez içermeli.");
        }
        yeni.forEach((g, i) => st.gorselSira.run(i, g, id));
        db.prepare("UPDATE listings SET updated_at = ? WHERE id = ?").run(nowIso(), id);
      });
      return { images: st.gorseller.all(id).map(gorselDis) };
    },
  );

  app.delete("/listings/:id/images/:altId", { schema: IKI_KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    const gid = Number(req.params.altId);
    const yol = transaction(db, () => {
      const l = sahibinIlani(id, req.user.id);
      const g = st.gorsel.get(gid, id);
      if (!g) throw notFound("Fotoğraf bulunamadı.");
      if (l.status !== "draft" && st.gorselSay.get(id).n <= 1) {
        throw new AppError(409, "LAST_IMAGE", "Yayındaki ya da incelemedeki ilanda en az bir fotoğraf kalmalı. Önce yenisini ekle.");
      }
      st.gorselSil.run(nowIso(), gid, id);
      audit(db, { actorUserId: req.user.id, action: "listing.image_removed", targetType: "listing", targetId: id, metadata: { imageId: gid } });
      return g.path;
    });
    gorselDosyalariniSil(config.uploadDir, yol);
    return reply.code(204).send();
  });

  /* =========================== Ekipman: beyan ve fotoğraf eşleme =========================== */
  if (ekipman) app.put(
    "/listings/:id/equipment",
    {
      schema: {
        ...KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["key"],
          properties: { key: { type: "string", minLength: 1, maxLength: 80 }, included: { type: "boolean" }, imageId: TAM(1, 1e15) },
        },
      },
    },
    async (req) => {
      const id = Number(req.params.id);
      const { key, included = true, imageId = null } = req.body;
      transaction(db, () => {
        const l = sahibinIlani(id, req.user.id);
        if (!DUZENLENEBILIR.has(l.status) || l.status === "archived") throw new AppError(409, "LISTING_LOCKED", "Bu ilan şu an düzenlenemez.");
        const kalem = ekipman.durum(l).items.find((x) => x.key === key);
        if (!kalem) throw notFound("Bu parça listede yok. Sayfayı yenile.");
        // "Pakette yok" yalnız listede beyan edilmemiş parça için söylenir; beyan edilmişse önce listeden çıkarılır
        if (!included && kalem.declared) throw new AppError(409, "ITEM_DECLARED", "Bu parça listende seçili. Pakette yoksa önce listeden çıkar.");
        if (included && !kalem.declared) throw new AppError(409, "ITEM_NOT_DECLARED", "Önce parçayı listene ekle.");
        if (imageId !== null && !st.gorsel.get(imageId, id)) throw notFound("Fotoğraf bulunamadı.");
        ekipman.st.beyanYaz.run(id, key, included ? 1 : 0, included ? imageId : null, nowIso());
        audit(db, { actorUserId: req.user.id, action: "listing.equipment_declared", targetType: "listing", targetId: id, metadata: { item: key, included, imageId } });
      });
      return { listing: ilanDis(st.ilan.get(id, req.user.id)) };
    },
  );

  /* =========================== Takvim (kapalı günler) =========================== */
  app.post(
    "/listings/:id/blocks",
    {
      schema: {
        ...KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["start", "end"],
          properties: { start: { type: "string", maxLength: 10 }, end: { type: "string", maxLength: 10 }, reason: S(20), note: S(400) },
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const { start, end } = req.body;
      const bugun = bugunTR();
      const f = {};
      if (!gecerliTarih(start)) f.start = "Başlangıç gününü seç.";
      if (!gecerliTarih(end)) f.end = "Bitiş gününü seç.";
      if (!f.start && start < bugun) f.start = "Geçmiş bir gün kapatılamaz.";
      if (!f.start && !f.end && end <= start) f.end = "Bitiş, başlangıçtan sonra olmalı.";
      if (!f.end && end > gunEkle(bugun, TAKVIM_GUN + 1)) f.end = "En çok bir yıl sonrasına kadar kapatabilirsin.";
      const neden = req.body.reason ?? "owner_block";
      if (!["owner_block", "maintenance"].includes(neden)) f.reason = "Geçerli bir neden seç.";
      const not = bosIseNull(tekSatir(req.body.note ?? ""));
      if (not && not.length > 200) f.note = "Not en çok 200 karakter olabilir.";
      throwIfProblems(f);
      const blokId = transaction(db, () => {
        const l = sahibinIlani(id, req.user.id);
        if (["archived", "suspended", "removed"].includes(l.status)) throw new AppError(409, "LISTING_LOCKED", "Bu ilanın takvimi şu an değiştirilemez.");
        if (st.blokSay.get(id, bugun).n >= KAPALI_GUN_SINIRI) throw new AppError(409, "BLOCK_LIMIT", "Çok fazla kapalı aralık var. Eskilerden birini kaldır.");
        const c = st.blokCakisma.get({ id, bas: start, bit: end });
        if (c?.tur === "kiralama") throw new AppError(409, "DATES_BOOKED", "Bu günlerde onaylanmış bir kiralama var; kapatılamaz.");
        if (c?.tur === "blok") throw new AppError(409, "DATES_OVERLAP", "Bu günlerin bir kısmı zaten kapalı.");
        const yeni = Number(st.blokEkle.run(id, start, end, neden, not, nowIso()).lastInsertRowid);
        audit(db, { actorUserId: req.user.id, action: "listing.block_added", targetType: "listing", targetId: id, metadata: { blockId: yeni } });
        return yeni;
      });
      return reply.code(201).send({ block: { id: blokId, start, end, reason: neden, note: not }, listing: ilanDis(st.ilan.get(id, req.user.id)) });
    },
  );

  app.delete("/listings/:id/blocks/:altId", { schema: IKI_KIMLIK }, async (req, reply) => {
    const id = Number(req.params.id);
    const bid = Number(req.params.altId);
    transaction(db, () => {
      sahibinIlani(id, req.user.id);
      if (!st.blok.get(bid, id)) throw notFound("Kapalı aralık bulunamadı.");
      st.blokSil.run(bid, id);
      audit(db, { actorUserId: req.user.id, action: "listing.block_removed", targetType: "listing", targetId: id, metadata: { blockId: bid } });
    });
    return reply.code(204).send();
  });

  /* =========================== Talepler, teslim/iade, kazanç =========================== */
  const kiralamaDis = (r, o = ctx.odeme.ozet(r, "owner")) => ({
    id: r.id,
    listing: { id: r.listing_id, title: r.title },
    // Kiracının yalnız görünen adının ilk kelimesi; e-posta ve adres yok
    renterName: r.renter_name ? r.renter_name.split(" ")[0] : "Bir kullanıcı",
    start: r.start_date,
    end: r.end_date,
    days: r.days,
    status: r.status,
    statusLabel: KIRALAMA_ADLARI[r.status],
    ...asamaDis(r),
    statusReason: r.status_reason,
    paymentStatus: r.payment_status,
    paymentLabel: odemeEtiketi(r),
    paymentWaived: r.payment_waived === 1,
    disputeStatus: r.dispute_status,
    responseDueAt: r.status === "pending" ? r.response_due_at : null,
    holdExpiresAt: r.status === "approved" ? r.hold_expires_at : null,
    pickupTime: trSaat(r.pickup_planned_at),
    returnTime: trSaat(r.return_planned_at),
    handover: { ownerConfirmedAt: r.handover_owner_at, renterConfirmedAt: r.handover_renter_at },
    return: { ownerConfirmedAt: r.return_owner_at, renterConfirmedAt: r.return_renter_at },
    late: Boolean(r.late_flagged_at),
    cancelledBy: r.cancelled_by,
    actions: ctx.odeme.eylemleriDuzenle(r, "owner", kiralamaEylemleri(r, "owner"), o),
    payout: o.payout,
    depositStatus: o.deposit?.status ?? null,
    totalKurus: r.total_kurus,
    commissionKurus: r.commission_kurus,
    ownerEarningKurus: r.owner_earning_kurus,
    depositKurus: r.deposit_kurus,
    createdAt: r.created_at,
  });

  // Süresi dolan talepler ve hold'lar listelenmeden önce düşürülür (iş tekrar güvenlidir).
  app.get("/requests", async (req) => {
    zamanAsimlariniIsle(db);
    return { requests: st.talepler.all(req.user.id).map(kiralamaDis) };
  });

  app.get("/handovers", async (req) => {
    zamanAsimlariniIsle(db);
    const bugun = bugunTR();
    const olaylar = [];
    for (const r of st.talepler.all(req.user.id)) {
      // Teslim: kesinleşmiş, dönem bitmemiş. İade: kirada (geç kalanlar dahil) ya da kesinleşmiş.
      if (r.status === "confirmed" && r.end_date > bugun) olaylar.push({ kind: "handover", date: r.start_date, rental: kiralamaDis(r) });
      if (r.status === "in_progress" || (r.status === "confirmed" && r.end_date > bugun)) {
        olaylar.push({ kind: "return", date: r.end_date, overdue: r.status === "in_progress" && r.end_date < bugun, rental: kiralamaDis(r) });
      }
    }
    olaylar.sort((a, b) => a.date.localeCompare(b.date) || a.rental.id - b.rental.id);
    return { items: olaylar };
  });

  // Hak ediş (P09): tutarlar payouts kayıtlarından; tahmini olan yalnız henüz ödenmemiş talepler.
  const hakEdisleri = db.prepare(`SELECT p.*, r.status AS r_status FROM payouts p JOIN rentals r ON r.id = p.rental_id WHERE p.owner_id = ?`);
  app.get("/earnings", async (req) => {
    zamanAsimlariniIsle(db);
    await ctx.odeme.isleriCalistir();
    const satirlar = st.talepler.all(req.user.id);
    const hakEdis = hakEdisleri.all(req.user.id);
    const simdi = nowIso();
    const grup = (label, liste, alan) => ({ label, count: liste.length, ownerEarningKurus: liste.reduce((t, x) => t + x[alan], 0) });
    const bekleyen = hakEdis.filter((h) => h.status === "pending");
    const surenler = bekleyen.filter((h) => ["confirmed", "in_progress"].includes(h.r_status));
    return {
      paymentsLive: false, // gerçek para hareketi yok; ödeme TEST simülasyonu
      paymentMode: ctx.odeme.etkin ? "simulation" : "off",
      commissionRateBp: config.commissionRateBp,
      payoutHoursAfterReturn: 48,
      groups: {
        pending: grup("Onay ya da ödeme bekleyen talepler (tahmini)", satirlar.filter((r) => ["pending", "approved"].includes(r.status)), "owner_earning_kurus"),
        upcoming: grup("Ödemesi alındı, kiralama sürüyor", surenler, "amount_kurus"),
        completed: grup("İade sonrası 48 saat bekleniyor", bekleyen.filter((h) => !surenler.includes(h)), "amount_kurus"),
        disputed: grup("Uyuşmazlık nedeniyle tutuluyor", hakEdis.filter((h) => h.status === "on_hold"), "amount_kurus"),
        released: grup("Aktarım onaylandı", hakEdis.filter((h) => h.status === "released"), "amount_kurus"),
        paid: grup("Aktarıldı", hakEdis.filter((h) => h.status === "paid"), "amount_kurus"),
      },
      checkedAt: simdi,
      rentals: satirlar.filter((r) => ["pending", "approved", "confirmed", "in_progress", "completed"].includes(r.status)
        || hakEdis.some((h) => h.rental_id === r.id && h.amount_kurus > 0)).map(kiralamaDis),
    };
  });

  app.get("/summary", async (req) => {
    const durumlar = db.prepare("SELECT status, count(*) AS n FROM listings WHERE owner_id = ? AND deleted_at IS NULL GROUP BY status").all(req.user.id);
    zamanAsimlariniIsle(db);
    const t = db.prepare(`SELECT sum(status = 'pending') AS bekleyen, sum(status IN ('approved', 'confirmed', 'in_progress')) AS aktif
                            FROM rentals WHERE owner_id = ?`).get(req.user.id);
    return {
      listings: Object.fromEntries(durumlar.map((d) => [d.status, d.n])),
      pendingRequests: t.bekleyen ?? 0,
      activeRentals: t.aktif ?? 0,
    };
  });

  /* ---------- Yardımcı: istemcinin kategori ağacı ve semt listesi zaten herkese açık uçlarda ---------- */
  app.get("/limits", async () => ({
    imagesPerListing: ILAN_BASINA_GORSEL,
    maxImageBytes: MAKS_BAYT,
    minImageEdge: EN_KUCUK_KENAR,
    acceptedImageTypes: ["image/jpeg", "image/png", "image/webp"],
    descriptionMin: ACIKLAMA_EN_AZ,
    commissionRateBp: config.commissionRateBp,
    weeklyPrice: false, // haftalık ücret desteklenmiyor; arayüzde gösterilmez
  }));
}

/* =========================== Fotoğraf sunumu =========================== */
export async function medyaRoutes(app, { ctx }) {
  const { db, config } = ctx;
  const bul = db.prepare(`
    SELECT l.owner_id, l.status, l.deleted_at, u.status AS owner_status
      FROM listing_images i
      JOIN listings l ON l.id = i.listing_id
      JOIN users u ON u.id = l.owner_id
     WHERE i.path = ? AND i.deleted_at IS NULL`);

  app.get(
    "/images/:anahtar",
    {
      schema: {
        params: { type: "object", properties: { anahtar: { type: "string", pattern: "^[a-f0-9]{32}$" } }, required: ["anahtar"] },
        querystring: { type: "object", properties: { boyut: { type: "string", enum: ["kucuk"] } } },
      },
    },
    async (req, reply) => {
      const anahtar = req.params.anahtar;
      if (!ANAHTAR.test(anahtar)) throw notFound("Fotoğraf bulunamadı.");
      const r = bul.get(`yukleme/${anahtar}.webp`);
      const herkeseAcik = r && !r.deleted_at && r.status === "published" && r.owner_status === "active";
      const sahibi = r && !r.deleted_at && req.user?.id === r.owner_id;
      // Onaya gönderilen ilanı inceleyen ekip fotoğrafı da görür; taslaklar yalnız sahibinindir
      const inceleyen = r && !r.deleted_at && r.status !== "draft" && ["admin", "ops"].some((x) => req.user?.roles.includes(x));
      if (!herkeseAcik && !sahibi && !inceleyen) throw notFound("Fotoğraf bulunamadı.");
      const dosya = dosyaYolu(config.uploadDir, anahtar, req.query?.boyut === "kucuk");
      if (!existsSync(dosya)) throw notFound("Fotoğraf bulunamadı.");
      reply.header("Cache-Control", herkeseAcik ? "public, max-age=600" : "private, no-store");
      reply.header("Content-Disposition", "inline");
      return reply.type("image/webp").send(createReadStream(dosya));
    },
  );
}
