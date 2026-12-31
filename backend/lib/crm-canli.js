/* =====================================================================
   CRM canlı güncelleme (backend/lib/crm-canli.js)
   ---------------------------------------------------------------------
   Veritabanı değişince açık CRM ekranlarına "hangi konu değişti" bilgisini iletir; kaydın içeriği gönderilmez.
   Ekran yalnız kendi konuları değişmişse verisini yetkili uçlardan yeniden ister.

     konu özeti   Konunun tablolarından sayı, kimlik toplamı, sürüm, durum dağılımı ve bütün *_at alanları özetlenir.
                  Ekleme, güncelleme ve silme özeti değiştirir. Kaynak veritabanıdır: siteden, CRM'den ya da
                  zamanlanmış işten gelen değişiklik ayrı ayrı bildirilmek zorunda değildir.
     ne zaman     Yazma isteği biter bitmez (app.js › onResponse) ve dinleyen varken saniyede bir. SQLite'ın değişiklik
                  sayacı aynıysa hiçbir tablo okunmaz. Dinleyen yoksa çalışmaz.
   Taşıma backend/routes/crm-canli.js içindedir.
   ===================================================================== */

import { createHash } from "node:crypto";
import { bugunTR } from "./tarih.js";

export const KONULAR = Object.freeze({
  customers: ["users", "profiles", "user_roles", "crm_customers", "crm_customer_archive_events", "crm_customer_notes", "staff_notes", "consents"],
  rentals: ["rentals", "rental_status_events", "crm_rental_handover_events", "payments", "refunds", "deposits", "deposit_claims", "damage_reports", "campaign_redemptions"],
  listings: ["listings", "listing_status_events", "availability_blocks", "categories", "listing_equipment", "listing_image_checks", "listing_images"],
  support: ["support_tickets", "support_ticket_messages", "service_status_events", "contact_messages", "contact_replies", "reports", "listing_reports", "crm_ticket_notes", "contact_email_jobs", "support_email_jobs", "support_reply_emails"],
  finance: ["payments", "refunds", "deposits", "payouts", "ledger_entries", "campaign_ledger"],
  campaigns: ["campaigns", "seasonal_campaigns", "crm_campaign_simulations", "campaign_offers", "campaign_events", "campaign_coupons", "campaign_redemptions"],
  tasks: ["crm_work_items", "crm_task_assignments", "dispute_decisions", "rental_evidence"],
  system: ["audit_events", "crm_datasets"],
});
/** Konuyu görmeyen role değiştiği de söylenmez. */
export const konuAcik = (konu, roller) => (konu !== "finance" && konu !== "system") || roller.includes("admin");
const DERS = ["customers", "rentals", "listings", "support", "campaigns"]; // örnek veri ilerleyince değişen konular
const DURUM = ["status", "stage", "payment_status", "dispute_status", "axis", "action", "role"];

export function crmCanli(db, { ilerle = () => {}, aralikMs = 1000, log = null } = {}) {
  const ozetle = (tablo) => {
    const alan = db.prepare("SELECT name FROM pragma_table_info(?)").all(tablo).map((x) => x.name);
    if (!alan.length) return null; // göçü uygulanmamış tablo
    const p = ["count(*)", "coalesce(sum(rowid), 0)"];
    if (alan.includes("version")) p.push("coalesce(sum(version), 0)");
    for (const a of alan.filter((x) => x.endsWith("_at"))) p.push(`count(${a})`, `coalesce(max(${a}), '')`);
    const dagilim = alan.filter((a) => DURUM.includes(a)).map((a) => `(SELECT coalesce(group_concat(k || '=' || n), '') FROM (SELECT ${a} AS k, count(*) AS n FROM ${tablo} GROUP BY 1 ORDER BY 1))`);
    return db.prepare(`SELECT ${[...p, ...dagilim].join(" || '.' || ")} AS d FROM ${tablo}`);
  };
  const st = new Map([...new Set(Object.values(KONULAR).flat())].map((t) => [t, ozetle(t)]).filter(([, s]) => s));
  const ders = db.prepare("SELECT coalesce(group_concat(id || ':' || scope_end || ':' || loaded_at || ':' || is_reference), '') AS d FROM crm_datasets");
  const sayac = db.prepare("SELECT total_changes() AS n");
  const surum = db.prepare("PRAGMA data_version"); // başka bir bağlantının yazdığı değişiklik
  const imza = () => `${sayac.get().n}|${surum.get().data_version}|${bugunTR()}`;

  let son = null; // { imza, konular, at }
  const dinleyen = new Set();
  let saat = null;
  let sirada = false;
  let sonIlerleme = 0;

  /** Güncel konu özetleri. Değişen konu varsa dinleyenlere bildirilir. */
  function denetle() {
    if (Date.now() - sonIlerleme >= 20000) { ilerle(); sonIlerleme = Date.now(); } // örnek veri, eski 20 saniyelik denetimdeki gibi ilerler
    const i = imza();
    if (son?.imza === i) return son;
    const gun = bugunTR();
    const d = new Map([...st].map(([t, s]) => [t, s.get().d]));
    const ek = ders.get().d;
    const konular = Object.fromEntries(Object.entries(KONULAR).map(([k, l]) =>
      [k, createHash("sha256").update([gun, DERS.includes(k) ? ek : "", ...l.map((t) => d.get(t) ?? "")].join("|")).digest("base64url").slice(0, 16)]));
    const degisen = son ? Object.keys(konular).filter((k) => konular[k] !== son.konular[k]) : [];
    son = { imza: i, konular, at: degisen.length || !son ? new Date().toISOString() : son.at };
    if (degisen.length) for (const f of [...dinleyen]) try { f(degisen); } catch (hata) { log?.error({ err: hata }, "CRM canlı bildirimi iletilemedi"); }
    return son;
  }
  const guvenli = () => { try { denetle(); } catch (hata) { log?.error({ err: hata }, "CRM değişiklik denetimi başarısız"); } };

  return {
    /** Rolün görebildiği konular ve bunların tek damgası. */
    durum(roller) {
      const s = denetle();
      const topics = Object.fromEntries(Object.entries(s.konular).filter(([k]) => konuAcik(k, roller)));
      return { stamp: createHash("sha256").update(JSON.stringify(topics)).digest("base64url"), topics, at: s.at };
    },
    dinle(f) {
      dinleyen.add(f);
      if (!saat) { saat = setInterval(guvenli, aralikMs); saat.unref(); }
      return () => { dinleyen.delete(f); if (!dinleyen.size && saat) { clearInterval(saat); saat = null; } };
    },
    /** Yazma isteği bitti: denetim hemen, aynı anda gelenler için bir kez. */
    tetikle() {
      if (sirada || !dinleyen.size) return;
      sirada = true;
      setImmediate(() => { sirada = false; guvenli(); });
    },
    dinleyenSayisi: () => dinleyen.size,
    kapat() { dinleyen.clear(); if (saat) clearInterval(saat); saat = null; },
  };
}
