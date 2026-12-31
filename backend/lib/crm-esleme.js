/* =====================================================================
   Site ↔ CRM eşleme denetimi (crm-esleme.js)
   ---------------------------------------------------------------------
   Site ve CRM aynı veritabanını okur: kiralama CRM'e kopyalanmaz, crm_v_rentals görünümü rentals satırının kendisidir.
   Kopma tek yerde olabilir: hesabın müşteri kaydı (crm_customers) yoksa görünüm o hesabın kiralamalarını göstermez.
   Kaydı normalde users_crm_kaydi tetikleyicisi (0013) hesapla aynı işlemde açar. Bu iş açılışta ve her dakika bakar,
   eksik kaydı aynı kuralla tamamlar ve sonucu denetim kaydına yazar. Başarısız olan sonraki turda yeniden denenir.
   ===================================================================== */

import { transaction } from "../../database/database.js";
import { audit, nowIso } from "./util.js";

const EKSIK = "SELECT u.id, u.email, u.created_at, u.updated_at FROM users u WHERE NOT EXISTS (SELECT 1 FROM crm_customers k WHERE k.user_id = u.id)";

/** CRM listesinde bulunmayan ya da birden çok görünen site kiralamaları (sağlıklı durumda boştur). */
export const KOPUK_KIRALAMA_SQL = `SELECT r.id FROM rentals r LEFT JOIN (SELECT id, count(*) AS n FROM crm_v_rentals WHERE source = 'web' GROUP BY id) v ON v.id = r.id WHERE coalesce(v.n, 0) <> 1`;

export function crmEsleme(db, { log } = {}) {
  const st = {
    eksik: db.prepare(`${EKSIK} ORDER BY u.id`),
    bagla: db.prepare("UPDATE crm_customers SET user_id = ?, version = version + 1, updated_at = ? WHERE source = 'crm' AND user_id IS NULL AND email = ?"),
    ekle: db.prepare("INSERT INTO crm_customers (source, user_id, created_at, updated_at) VALUES ('web', ?, ?, ?)"),
    kiralama: db.prepare("SELECT count(*) AS n FROM rentals WHERE renter_id = ?1 OR owner_id = ?1"),
    sonKayit: db.prepare("SELECT action FROM audit_events WHERE target_type = 'user' AND target_id = ? AND action IN ('crm.sync_failed', 'crm.sync_repaired') ORDER BY id DESC LIMIT 1"),
  };
  return {
    calistir() {
      const sonuc = { repaired: 0, failed: 0 };
      for (const u of st.eksik.all()) {
        try {
          transaction(db, () => {
            const bagli = st.bagla.run(u.id, nowIso(), u.email).changes > 0; // ekip önce eklediyse ikinci müşteri açılmaz
            if (!bagli) st.ekle.run(u.id, u.created_at, u.updated_at);
            audit(db, { action: "crm.sync_repaired", targetType: "user", targetId: u.id, metadata: { rentals: st.kiralama.get(u.id).n, linked: bagli } });
          });
          sonuc.repaired += 1;
        } catch (hata) {
          sonuc.failed += 1;
          log?.error({ err: hata, userId: u.id }, "CRM müşteri eşlemesi başarısız; yeniden denenecek");
          // Her dakika aynı satır yazılmaz: başarısızlık bir kez kaydedilir, düzelince ayrıca yazılır
          try {
            if (st.sonKayit.get(u.id)?.action !== "crm.sync_failed") audit(db, { action: "crm.sync_failed", targetType: "user", targetId: u.id });
          } catch { /* denetim kaydı da yazılamıyorsa günlükteki satır kalır */ }
        }
      }
      if (sonuc.repaired) log?.warn({ crmEsleme: sonuc }, "eksik CRM müşteri kaydı tamamlandı");
      return sonuc;
    },
  };
}
