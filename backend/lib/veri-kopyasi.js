/* =====================================================================
   Verilerimin kopyası (backend/lib/veri-kopyasi.js) · A02
   ---------------------------------------------------------------------
   Her sorgu oturumdaki kullanıcının numarasıyla sınırlıdır.
   Dosyaya GİRMEZ: parola özeti, oturum belirteci, doğrulama kodu, iki adım anahtarı;
   karşı tarafın adı, e-postası, adresi ve yazdıkları; engellenen kişinin adı;
   ekip notları ve moderasyon kayıtları.
   Dosya diske yazılmaz; yalnız yanıtta gider.
   ===================================================================== */

import { cihazOzeti } from "./cihaz.js";
import { kayitYontemiVar } from "./crm-veri.js";
import { kampanyaVar } from "./kampanya.js";
import { destekVar } from "./destek-durum.js";
import { takipVar } from "./kiralama-akis.js";
import { nowIso } from "./util.js";

export function veriKopyasi(db) {
  const h = (sql) => db.prepare(sql);
  const st = {
    hesap: h(`SELECT email, status, ${kayitYontemiVar(db) ? "signup_method, " : ""}email_verified_at, last_login_at, created_at FROM users WHERE id = ?`),
    profil: h("SELECT display_name, bio, city, district, neighborhood, avatar_path IS NOT NULL AS foto FROM profiles WHERE user_id = ?"),
    ayar: h("SELECT default_mode, notify_rental_email, notify_message_email, notify_reminder_email FROM user_settings WHERE user_id = ?"),
    izin: h("SELECT purpose, granted, document_version, source, created_at FROM consents WHERE user_id = ? ORDER BY id"),
    adres: h(`SELECT label, line1, line2, neighborhood, district, city, postal_code, created_at FROM private_addresses
               WHERE user_id = ? AND deleted_at IS NULL ORDER BY id`),
    ilan: h(`SELECT id, title, brand, model, description, condition, daily_price_kurus, deposit_kurus, rules, public_district, public_neighborhood,
                    status, created_at, published_at FROM listings WHERE owner_id = ? AND deleted_at IS NULL ORDER BY id`),
    kiralama: h(`SELECT r.id, CASE WHEN r.renter_id = ?1 THEN 'renter' ELSE 'owner' END AS rol, l.title, r.start_date, r.end_date, r.status,
                        r.total_kurus, r.deposit_kurus, r.owner_earning_kurus, ${takipVar(db) ? "CASE WHEN r.renter_id = ?1 THEN r.renter_full_name END" : "NULL"} AS formdaki_ad, r.created_at
                   FROM rentals r JOIN listings l ON l.id = r.listing_id WHERE ?1 IN (r.renter_id, r.owner_id) ORDER BY r.id`),
    odeme: h(`SELECT p.rental_id, p.purpose, p.is_test, p.charge_kurus, p.preauth_kurus, p.status, p.created_at, p.paid_at
                FROM payments p JOIN rentals r ON r.id = p.rental_id WHERE r.renter_id = ? ORDER BY p.id`),
    kazanc: h("SELECT rental_id, amount_kurus, status, created_at, paid_at FROM payouts WHERE owner_id = ? ORDER BY id"),
    mesaj: h("SELECT conversation_id, body, image_path IS NOT NULL AS foto, created_at FROM messages WHERE sender_id = ? ORDER BY id"),
    yazilan: h("SELECT rental_id, rating, body, created_at FROM reviews WHERE author_id = ? AND deleted_at IS NULL ORDER BY id"),
    alinan: h("SELECT rating, body, created_at FROM reviews WHERE subject_user_id = ? AND deleted_at IS NULL AND hidden_at IS NULL ORDER BY id"),
    favori: h("SELECT f.listing_id, l.title, f.created_at FROM favorites f JOIN listings l ON l.id = f.listing_id WHERE f.user_id = ? ORDER BY f.created_at"),
    engel: h("SELECT created_at FROM user_blocks WHERE blocker_id = ? ORDER BY id"),
    destek: h(`SELECT id, category, status, subject, ${destekVar(db) ? "contact_name" : "NULL"} AS form_ad, created_at FROM support_tickets WHERE user_id = ? ORDER BY id`),
    kupon: kampanyaVar(db) ? h(`SELECT c.name, k.code, k.amount_kurus, k.min_spend_kurus, k.assigned_at, k.expires_at,
                                 (SELECT x.applied_at FROM campaign_redemptions x WHERE x.coupon_id = k.id AND x.status IN ('applied', 'partially_reversed')) AS used_at
                               FROM campaign_coupons k JOIN campaigns c ON c.id = k.campaign_id WHERE k.user_id = ? ORDER BY k.id`) : null,
    oturum: h("SELECT user_agent, created_at, last_seen_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY id"),
  };
  const evet = (v) => v === 1;

  return (id) => {
    const u = st.hesap.get(id), p = st.profil.get(id), a = st.ayar.get(id);
    return {
      bilgi: {
        aciklama: "BendeVar hesabındaki kendi verilerinin kopyası. Tutarlar kuruştur, saatler UTC'dir.",
        hazirlanma: nowIso(),
        dahilDegil: ["Parolan ve giriş belirteçlerin", "Başka kişilerin adı, iletişim bilgisi, adresi ve sana yazdıkları", "Fotoğraf dosyaları", "İletişim formundan gönderdiklerin"],
      },
      hesap: { eposta: u.email, durum: u.status, epostaDogrulandi: u.email_verified_at, sonGiris: u.last_login_at, acilis: u.created_at },
      profil: { ad: p.display_name, hakkinda: p.bio, il: p.city, ilce: p.district, mahalle: p.neighborhood, fotografVar: evet(p.foto) },
      tercihler: {
        hesabimAcilinca: a?.default_mode ?? "renter",
        kiralamaEpostasi: evet(a?.notify_rental_email ?? 1), mesajEpostasi: evet(a?.notify_message_email ?? 1), hatirlatmaEpostasi: evet(a?.notify_reminder_email ?? 1),
      },
      izinGecmisi: st.izin.all(id).map((x) => ({ konu: x.purpose, verildi: evet(x.granted), metinSurumu: x.document_version, kaynak: x.source, tarih: x.created_at })),
      adresler: st.adres.all(id).map((x) => ({ ad: x.label, satir1: x.line1, satir2: x.line2, mahalle: x.neighborhood, ilce: x.district, il: x.city, postaKodu: x.postal_code, eklenme: x.created_at })),
      ilanlar: st.ilan.all(id).map((x) => ({ no: x.id, baslik: x.title, marka: x.brand, model: x.model, aciklama: x.description, durumu: x.condition, gunlukKurus: x.daily_price_kurus,
        depozitoKurus: x.deposit_kurus, kurallar: x.rules, ilce: x.public_district, mahalle: x.public_neighborhood, yayin: x.status, acilis: x.created_at, yayinTarihi: x.published_at })),
      kiralamalar: st.kiralama.all(id).map((x) => ({ no: x.id, rol: x.rol === "renter" ? "kiralayan" : "eşya sahibi", ilan: x.title, baslangic: x.start_date, bitis: x.end_date, durum: x.status,
        ...(x.rol === "renter" ? { toplamKurus: x.total_kurus, depozitoKurus: x.deposit_kurus } : { kazancKurus: x.owner_earning_kurus }), acilis: x.created_at })),
      odemeler: st.odeme.all(id).map((x) => ({ kiralama: x.rental_id, tur: x.purpose, denemeKaydi: evet(x.is_test), tutarKurus: x.charge_kurus, depozitoKurus: x.preauth_kurus, durum: x.status, acilis: x.created_at, odeme: x.paid_at })),
      kuponlar: (st.kupon?.all(id) ?? []).map((x) => ({ kampanya: x.name, kod: x.code, tutarKurus: x.amount_kurus, enAzKiraKurus: x.min_spend_kurus, tanimlanma: x.assigned_at, sonGun: x.expires_at, kullanim: x.used_at })),
      kazanclar: st.kazanc.all(id).map((x) => ({ kiralama: x.rental_id, tutarKurus: x.amount_kurus, durum: x.status, acilis: x.created_at, odeme: x.paid_at })),
      yazdiginMesajlar: st.mesaj.all(id).map((x) => ({ konusma: x.conversation_id, metin: x.body, fotografVar: evet(x.foto), tarih: x.created_at })),
      yazdiginDegerlendirmeler: st.yazilan.all(id).map((x) => ({ kiralama: x.rental_id, puan: x.rating, metin: x.body, tarih: x.created_at })),
      hakkindakiDegerlendirmeler: st.alinan.all(id).map((x) => ({ puan: x.rating, metin: x.body, tarih: x.created_at })),
      favoriler: st.favori.all(id).map((x) => ({ ilan: x.listing_id, baslik: x.title, tarih: x.created_at })),
      engellemeler: st.engel.all(id).map((x) => ({ tarih: x.created_at })),
      destekKayitlari: st.destek.all(id).map((x) => ({ no: x.id, konu: x.category, baslik: x.subject, formdakiAd: x.form_ad, durum: x.status, acilis: x.created_at })),
      acikOturumlar: st.oturum.all(id).map((x) => ({ cihaz: cihazOzeti(x.user_agent), acilis: x.created_at, sonGorulme: x.last_seen_at })),
    };
  };
}
