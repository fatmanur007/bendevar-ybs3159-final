/* =====================================================================
   Sentetik ders verisini ortak veri tabanına yükler (database/crm-sentetik.js) · P16
   ---------------------------------------------------------------------
   CRM'in referans veri seti: crm-uretici.js (sürüm 2, seed 20261207, içerik özetiyle kimlikli).
   Yalnız crm_* tablolarına yazar; users, listings, rentals, payments ve e-posta tablolarına dokunmaz.
   Aynı içerik zaten yüklüyse hiçbir şey yapmaz. Üretimde çalışmaz.
   ESKİ SÜRÜM SİLİNMEZ: yeni sürüm yüklenince önceki veri seti is_reference = 0 olur ve olduğu gibi saklanır.
   Görünümler (crm_v_*) ve CRM ekranları yalnız referans sürümü okur.
   ===================================================================== */

import { DEMO_KAPSAM, DEMO_KOMISYON_YUZDE, DEMO_SEED, icerikOzeti } from "./analitik-demo.js";
import { URETICI_SURUMU, crmKayitlariUret } from "./crm-uretici.js";
import { transaction } from "./database.js";
import { nowIso } from "../backend/lib/util.js";

export const REFERANS_KODU = `ders-${DEMO_SEED}-v${URETICI_SURUMU}`;
export const ETIKET = `Sentetik ders veri seti (YBS3159), sürüm ${URETICI_SURUMU}`;

const kucuk = (v) => v.toLowerCase();
const KANAL = { Email: "email", SMS: "sms", InApp: "in_app", Web: "web", App: "app", Referral: "referral" };
const DURUM = { Pending: "pending", Confirmed: "confirmed", InProgress: "in_progress", Completed: "completed", Cancelled: "cancelled", Refunded: "refunded", Open: "open", Resolved: "resolved" };
const KARAR = { Approved: "approved", Rejected: "rejected", Expired: "expired" };
const ONCELIK = { Low: "low", Medium: "normal", High: "high" };
const TALEP_TURU = { Delivery: "Teslim", LateReturn: "Geç iade", Damage: "Hasar", MissingItem: "Eksik parça", Payment: "Ödeme", General: "Genel" };

/** Bütün sürümler, yeniden eskiye. */
export function veriSetleri(db) {
  return db.prepare("SELECT * FROM crm_datasets ORDER BY loaded_at DESC, id DESC").all();
}

export function referansVeriSeti(db) {
  return db.prepare("SELECT * FROM crm_datasets WHERE is_reference = 1").get() ?? null;
}

export function sentetikYukle(db, config) {
  if (config.nodeEnv === "production") throw new Error("Sentetik CRM verisi üretimde yüklenemez.");
  const k = crmKayitlariUret(DEMO_SEED);
  const ozet = icerikOzeti(k);
  const onceki = referansVeriSeti(db);
  if (onceki?.content_sha256 === ozet) return { loaded: false, dataset: onceki };
  const ayniKod = db.prepare("SELECT * FROM crm_datasets WHERE code = ?").get(REFERANS_KODU);
  if (ayniKod) {
    // Kodu aynı, içeriği farklı bir sürüm: üretici değişmiş. Kayıt silinmez; yeni bir sürüm numarası gerekir.
    throw new Error(`${REFERANS_KODU} zaten yüklü ve içeriği farklı. Üretici değiştiyse URETICI_SURUMU artırılmalı; eski kayıt silinmez.`);
  }

  return transaction(db, () => {
    if (onceki) db.prepare("UPDATE crm_datasets SET is_reference = 0 WHERE id = ?").run(onceki.id); // eski sürüm saklanır
    const ds = Number(db.prepare(`INSERT INTO crm_datasets (code, label, seed, scope_start, scope_end, commission_bp, content_sha256, is_reference, loaded_at)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run(REFERANS_KODU, ETIKET, DEMO_SEED, DEMO_KAPSAM.bas, DEMO_KAPSAM.bit, DEMO_KOMISYON_YUZDE * 100, ozet, nowIso()).lastInsertRowid);

    /** Satırları ekler, dış kimlik → yeni kimlik haritası döner. */
    const yaz = (tablo, satirlar, disKimlik, cevir) => {
      const harita = new Map();
      let ekle, alanlar;
      for (const s of satirlar) {
        const x = cevir(s);
        if (!ekle) {
          alanlar = Object.keys(x);
          ekle = db.prepare(`INSERT INTO ${tablo} (${alanlar.join(", ")}) VALUES (${alanlar.map(() => "?").join(", ")})`);
        }
        harita.set(s[disKimlik], Number(ekle.run(...alanlar.map((a) => x[a])).lastInsertRowid));
      }
      return harita;
    };

    const musteri = yaz("crm_customers", k.customers, "customer_id", (c) => ({
      source: "synthetic", dataset_id: ds, external_ref: c.customer_id, display_name: c.display_name, customer_kind: kucuk(c.customer_type),
      acquisition_channel: kucuk(c.acquisition_channel), status: kucuk(c.status), created_at: c.created_at, updated_at: c.created_at,
    }));
    const ilan = yaz("crm_syn_listings", k.products, "product_id", (p) => ({
      dataset_id: ds, external_ref: p.product_id, owner_customer_id: musteri.get(p.owner_customer_id), title: p.listing_name, variety: p.variety,
      category: p.category, daily_price_kurus: p.daily_price, condition: kucuk(p.condition), is_active: p.active, created_at: p.created_at,
    }));
    const kira = yaz("crm_syn_rentals", k.rentals, "rental_id", (r) => ({
      dataset_id: ds, external_ref: r.rental_id, renter_customer_id: musteri.get(r.customer_id), owner_customer_id: musteri.get(r.owner_customer_id),
      channel: KANAL[r.rental_channel], status: DURUM[r.rental_status], start_date: r.start_date, end_date: r.end_date,
      created_at: r.created_at, completed_at: r.completed_at, refunded_at: r.refunded_at,
      decision: r.decision ? KARAR[r.decision] : null, decided_at: r.decided_at, cancelled_by: r.cancelled_by,
    }));
    yaz("crm_syn_rental_items", k.rental_items, "rental_item_id", (i) => ({
      rental_id: kira.get(i.rental_id), listing_id: ilan.get(i.product_id), external_ref: i.rental_item_id, days: i.rental_days,
      daily_price_kurus: i.daily_price_at_rental, discount_kurus: i.discount_amount, refund_kurus: i.refund_amount, commission_bp: DEMO_KOMISYON_YUZDE * 100,
    }));
    yaz("crm_syn_tickets", k.tickets, "ticket_id", (t) => ({
      dataset_id: ds, external_ref: t.ticket_id, customer_id: musteri.get(t.customer_id), rental_id: t.related_rental_id ? kira.get(t.related_rental_id) : null,
      category: TALEP_TURU[t.category], priority: ONCELIK[t.priority], status: DURUM[t.status], created_at: t.created_at, resolved_at: t.resolved_at,
      first_response_at: t.first_response_at,
    }));
    yaz("crm_syn_interactions", k.interactions, "interaction_id", (i) => ({
      dataset_id: ds, external_ref: i.interaction_id, customer_id: musteri.get(i.customer_id), channel: KANAL[i.channel], kind: kucuk(i.interaction_type), created_at: i.interaction_date,
    }));
    const kampanya = yaz("crm_syn_campaigns", k.campaigns, "campaign_id", (c) => ({
      dataset_id: ds, external_ref: c.campaign_id, name: c.campaign_name, channel: KANAL[c.channel], start_date: c.start_date, end_date: c.end_date,
      budget_kurus: c.budget, status: kucuk(c.status),
    }));
    yaz("crm_syn_campaign_events", k.campaign_events, "event_id", (e) => ({
      campaign_id: kampanya.get(e.campaign_id), customer_id: musteri.get(e.customer_id), external_ref: e.event_id, kind: kucuk(e.event_type),
      rental_id: e.related_rental_id ? kira.get(e.related_rental_id) : null, occurred_at: e.event_date,
    }));
    yaz("crm_syn_consents", k.consents, "consent_id", (c) => ({
      dataset_id: ds, external_ref: c.consent_id, customer_id: musteri.get(c.customer_id), channel: KANAL[c.channel],
      granted: c.permission_status === "Granted" ? 1 : 0, created_at: c.updated_at,
    }));
    return { loaded: true, dataset: referansVeriSeti(db) };
  });
}
