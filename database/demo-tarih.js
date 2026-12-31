/* =====================================================================
   Demo üyelik ve ilan tarihleri (database/demo-tarih.js) · 2026-12-26
   ---------------------------------------------------------------------
   Kullanım: DATABASE_PATH=… node database/demo-tarih.js
   Neden: demo tohumları bütün üye ve ilanlara tek sabit an (TOHUM_ANI, 1 Aralık 2026) yazar;
   bu yüzden sitede herkes Aralık'ta başlamış görünüyordu. Burada tarihler aylara yayılır.
   - Yalnız is_demo = 1 olan ve tarihi hâlâ TOHUM_ANI olan kayda yazar. Gerçek üyenin, gerçek
     ilanın ve işlem geçmişinin tarihine dokunmaz; yeniden çalıştırmak hiçbir şeyi değiştirmez.
   - Sıra korunur: üyelik < ilan < o ilanın ilk kiralaması; kişinin ilk kiralaması ya da
     değerlendirmesi üyelikten sonradır. Kiralama ve değerlendirme kayıtları değişmez.
   - Aynı veride hep aynı sonuç çıkar (rastgelelik yok), hiçbir tarih TOHUM_ANI'ndan ileri olmaz.
   Yol açıkça verilmelidir: varsayılan (asıl geliştirme) veri tabanına buradan yazılmaz.
   ===================================================================== */
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { audit } from "../backend/lib/util.js";
import { openDatabase, transaction } from "./database.js";

export const TOHUM_ANI = "2026-12-01T09:00:00.000Z"; // seed.js ve demo-kesfet36.js'teki T
const EN_ESKI = Date.parse("2025-02-03T07:00:00.000Z");
const EN_YENI = Date.parse(TOHUM_ANI) - 6 * 864e5;
const GUN = 864e5;
const kesir = (x) => x - Math.floor(x);
/** Aralığa eşit dağılan, sıraya bağlı an; saat ve dakika da değişir. */
function an(sira, oran, bas, bit) {
  const gun = Math.floor(kesir((sira + 1) * oran) * Math.max(0, Math.floor((bit - bas) / GUN)));
  const t = bas + gun * GUN + (((sira * 7) % 12) * 60 + ((sira * 17) % 60)) * 6e4;
  return Math.min(t, bit);
}
const iso = (ms) => new Date(ms).toISOString();
const once = (deger, gun) => (deger ? Date.parse(deger) - gun * GUN : Infinity);

/** @returns {{ uye: number, ilan: number }} tarihi düzeltilen demo kayıt sayısı */
export function demoTarihleriYay(db) {
  const st = {
    uyeler: db.prepare(`SELECT u.id,
        (SELECT min(created_at) FROM rentals WHERE u.id IN (owner_id, renter_id)) AS kira,
        (SELECT min(created_at) FROM reviews WHERE u.id IN (author_id, subject_user_id)) AS yorum,
        (SELECT min(created_at) FROM listings WHERE owner_id = u.id AND created_at <> ?1) AS ilan
      FROM users u WHERE u.is_demo = 1 AND u.created_at = ?1 ORDER BY u.id`),
    uye: db.prepare(`UPDATE users SET created_at = ?1, email_verified_at = CASE WHEN email_verified_at = ?3 THEN ?1 ELSE email_verified_at END
                      WHERE id = ?2 AND is_demo = 1 AND created_at = ?3`),
    profil: db.prepare("UPDATE profiles SET created_at = ? WHERE user_id = ? AND created_at = ?"),
    crm: db.prepare("UPDATE crm_customers SET created_at = ? WHERE user_id = ? AND source <> 'synthetic' AND created_at = ?"),
    ilanlar: db.prepare(`SELECT l.id, l.status, l.published_at, u.created_at AS uyelik, (SELECT min(created_at) FROM rentals WHERE listing_id = l.id) AS kira
      FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.is_demo = 1 AND u.is_demo = 1 AND l.created_at = ? ORDER BY l.id`),
    ilan: db.prepare(`UPDATE listings SET created_at = ?1, published_at = CASE WHEN published_at = ?4 THEN ?2 ELSE published_at END
                       WHERE id = ?3 AND is_demo = 1 AND created_at = ?4`),
  };
  const sonuc = { uye: 0, ilan: 0 };
  transaction(db, () => {
    st.uyeler.all(TOHUM_ANI).forEach((u, i) => {
      const bit = Math.min(EN_YENI - 7 * GUN, once(u.kira, 45), once(u.yorum, 45), once(u.ilan, 1));
      const t = iso(an(i, 0.618034, Math.min(EN_ESKI, bit), bit));
      sonuc.uye += Number(st.uye.run(t, u.id, TOHUM_ANI).changes);
      st.profil.run(t, u.id, TOHUM_ANI);
      st.crm.run(t, u.id, TOHUM_ANI);
    });
    st.ilanlar.all(TOHUM_ANI).forEach((l, i) => {
      const bas = Date.parse(l.uyelik) + 2 * GUN, bit = Math.min(EN_YENI, once(l.kira, 3));
      const t = an(i, 0.7548777, Math.min(bas, bit), bit);
      sonuc.ilan += Number(st.ilan.run(iso(t - 40 * 6e4), iso(t), l.id, TOHUM_ANI).changes);
    });
    if (sonuc.uye || sonuc.ilan) audit(db, { action: "seed.loaded", metadata: { part: "demo-tarih", users: sonuc.uye, listings: sonuc.ilan } });
  });
  return sonuc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const vt = process.env.DATABASE_PATH;
  if (!vt || !existsSync(vt) || path.basename(vt) === "bendevar-dev.sqlite") {
    console.error("DATABASE_PATH açıkça verilmeli; asıl geliştirme veri tabanına yazılmaz.");
    process.exit(1);
  }
  const db = openDatabase(vt);
  try {
    const s = demoTarihleriYay(db);
    console.log(`Tarihi düzeltilen demo kayıt: ${s.uye} üye, ${s.ilan} ilan`);
  } finally {
    db.close();
  }
}
