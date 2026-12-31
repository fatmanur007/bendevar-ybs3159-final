/* =====================================================================
   Destek talebinin kuralla sınıflandırılması ve dağıtılması (backend/lib/destek-yonlendir.js)
   ---------------------------------------------------------------------
   Yapay zekâ kullanılmaz; sonuç her zaman aynı kurallardan çıkar ve ekip değiştirebilir.
     Konu      Müşteri bir konu seçtiyse o kalır. "Diğer" seçtiyse metindeki kelimelere bakılır.
     Öncelik   Güvenlik acil. Kiralamaya bağlı ödeme ve hasar yüksek. Metinde güvenlik riski geçiyorsa acil.
     Sorumlu   Etkin operasyon çalışanlarından açık talebi en az olan (eşitse kayıt sırası).
   ===================================================================== */

const sade = (s) => (s ?? "").toLocaleLowerCase("tr").replace(/[ıİ]/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c");
const KURAL = [
  ["safety", /\b(tehdit|taciz|dolandir|sahte ilan|guvenlig|polis|yaralan|elektrik carp|yangin)/],
  ["payment", /\b(kupon|indirim)/], // "kuponum çalışmıyor" hasar değildir
  ["damage", /\b(hasar|kirik|kirild|bozuk|bozul|calismiyor|eksik parca|parca eksik|parcasi eksik|cizik|depozito kesinti)/],
  ["payment", /\b(odeme|para iade|iade tutar|kart|ucret|kupon|indirim|depozito|fatura)/],
  ["rental", /\b(kiralama|teslim|geri ver|iade gun|gecik|iptal)/],
  ["listing", /\b(ilan|yayin|onay bekl|fotograf)/],
  ["account", /\b(hesap|sifre|giris yap|e-posta|eposta|profil|uyelik)/],
];
const ACIL = /\b(tehdit|taciz|polis|yaralan|elektrik carp|yangin)/;

export function siniflandir({ category, subject, body, hasRental }) {
  const metin = sade(`${subject} ${body}`);
  const konu = category === "other" ? KURAL.find(([, r]) => r.test(metin))?.[0] ?? "other" : category;
  const priority = konu === "safety" || ACIL.test(metin) ? "urgent" : (konu === "payment" || konu === "damage") && hasRental ? "high" : "normal";
  return { category: konu, priority, changed: konu !== category };
}

/** Açık talebi en az olan etkin operasyon çalışanı; yoksa null. haric: talebi açan kişi kendi talebine bakamaz. */
export function sorumluSec(db, haric = null) {
  return db.prepare(`SELECT u.id, p.display_name AS name,
                            (SELECT count(*) FROM support_tickets t WHERE t.assigned_to = u.id AND t.status NOT IN ('resolved', 'closed')) AS acik
                       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
                      WHERE u.status = 'active' AND u.id IS NOT ? AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ops')
                      ORDER BY acik, u.id LIMIT 1`).get(haric) ?? null;
}
