/* =====================================================================
   Google hesabı bağlantısı (backend/lib/google-bag.js) · A02
   ---------------------------------------------------------------------
   - Bağlantı yalnız Google'ın değişmeyen kimliğiyle (sub) kurulur; e-posta
     benzerliği iki hesabı birleştirmez.
   - Bağlı Google hesabı, e-postası sonradan değişse de aynı BendeVar hesabını açar.
   - Kaldırılan bağlantı "kaldırıldı" olarak kalır: o hesapta Google ile giriş
     (aynı e-postayla bile) yeniden bağlanana kadar kapalıdır.
   GOOGLE_LINKING açılmamışsa ya da 0040 göçü uygulanmamışsa servis devre dışıdır; Google ile giriş eskisi gibi çalışır.
   Bir kez açıldıktan sonra kapatılırsa kaldırılmış bağlantıların engeli de kalkar: kapatmadan önce bunu karara bağla.
   ===================================================================== */

import { isConstraintError, transaction } from "../../database/database.js";
import { nowIso } from "./util.js";

/** a•••@gmail.com: bağlı hesabı tanımaya yeter, adresin tamamını saklamaz. */
export const epostaMaskele = (e) => String(e).replace(/^(.)[^@]*(?=@)/, "$1•••");

export function googleBagServisi(db, { acik = false } = {}) {
  if (!acik || !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_identities'").get()) {
    return { hazir: false, kisi: () => null, engel: () => "", durum: () => ({ linked: false, disabled: false, emailHint: null, linkedAt: null }) };
  }
  const st = {
    kisi: db.prepare("SELECT user_id FROM user_identities WHERE provider = 'google' AND subject = ? AND unlinked_at IS NULL"),
    acik: db.prepare("SELECT subject, email_hint, linked_at FROM user_identities WHERE provider = 'google' AND user_id = ? AND unlinked_at IS NULL"),
    eski: db.prepare("SELECT 1 FROM user_identities WHERE provider = 'google' AND user_id = ? LIMIT 1"),
    baskasi: db.prepare("SELECT 1 FROM users WHERE email = ? AND id <> ? AND status <> 'deleted'"),
    ekle: db.prepare("INSERT INTO user_identities (user_id, provider, subject, email_hint, linked_at) VALUES (?, 'google', ?, ?, ?)"),
    kaldir: db.prepare("UPDATE user_identities SET unlinked_at = ? WHERE provider = 'google' AND user_id = ? AND unlinked_at IS NULL"),
  };
  return {
    hazir: true,
    /** Bu Google kimliğine bağlı BendeVar kullanıcısı. */
    kisi: (sub) => (sub ? st.kisi.get(sub)?.user_id ?? null : null),
    /** E-posta eşleşmesiyle giriş bu hesapta yasak mı? "" | "baska" | "kaldirildi" */
    engel: (kullanici) => (st.acik.get(kullanici) ? "baska" : st.eski.get(kullanici) ? "kaldirildi" : ""),
    durum(kullanici) {
      const a = st.acik.get(kullanici);
      return { linked: Boolean(a), disabled: !a && Boolean(st.eski.get(kullanici)), emailHint: a?.email_hint ?? null, linkedAt: a?.linked_at ?? null };
    },
    /** "" başarılı; "kullanimda": bu Google hesabı başka bir BendeVar hesabının; "bagli": zaten bir bağlantı var. */
    bagla(kullanici, { sub, email }) {
      if (!sub) return "hata";
      return transaction(db, () => {
        if (st.acik.get(kullanici)) return "bagli";
        if (st.kisi.get(sub) || st.baskasi.get(email, kullanici)) return "kullanimda";
        try {
          st.ekle.run(kullanici, sub, epostaMaskele(email), nowIso());
        } catch (hata) {
          if (isConstraintError(hata, "unique")) return "kullanimda";
          throw hata;
        }
        return "";
      });
    },
    kaldir: (kullanici) => st.kaldir.run(nowIso(), kullanici).changes === 1,
  };
}
