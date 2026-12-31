/* =====================================================================
   Destek durumları (backend/lib/destek-durum.js)
   ---------------------------------------------------------------------
   Sitenin ve CRM'in gösterdiği altı durum TEK yerde hesaplanır. Veritabanındaki durum alanları değişmez:
     support_tickets.status   open | in_progress | waiting_user | resolved | closed
     contact_messages.status  new | in_progress | resolved        (+ stage_mark, 0045)
   "open" ikiye ayrılır: ekip hiç yanıt vermediyse Yeni, yanıttan sonra kullanıcı yazdıysa ya da ekip öyle
   işaretlediyse Yanıt Bekliyor (ekipten yanıt bekliyor).
   ===================================================================== */

export const TALEP_ASAMALARI = Object.freeze({
  new: "Yeni", reviewing: "İnceleniyor", awaiting_reply: "Yanıt Bekliyor", waiting_user: "Kullanıcıdan Bilgi Bekleniyor", resolved: "Çözüldü", closed: "Kapatıldı",
});

/** t: support_tickets satırı ya da crm-veri talebi. */
export function talepAsamasi(t) {
  if (t.status === "open") return t.awaiting_reply_at || t.first_response_at || t.awaitingReplyAt || t.firstResponseAt ? "awaiting_reply" : "new";
  return t.status === "in_progress" ? "reviewing" : t.status;
}
export const mesajAsamasi = (m) => (m.status === "new" ? "new" : m.stage_mark ?? (m.status === "in_progress" ? "reviewing" : "resolved"));

export const asamaDis = (asama) => ({ stage: asama, stageLabel: TALEP_ASAMALARI[asama] });

/** Aşamanın veritabanı durumu (destek talebi). */
export const ASAMA_DURUMU = Object.freeze({
  new: "open", awaiting_reply: "open", reviewing: "in_progress", waiting_user: "waiting_user", resolved: "resolved", closed: "closed",
});

/** Ekibin seçebileceği aşamalar. Kapatılmış kayıt değişmez; çözülmüş kayıt yalnız yeniden açılır ya da kapatılır. Yanıt verilmiş kayıt "Yeni" olmaz. */
export function asamaGecisleri(asama, { yanitlandi }) {
  const hepsi = asama === "closed" ? [] : asama === "resolved" ? ["reviewing", "awaiting_reply", "closed"] : Object.keys(TALEP_ASAMALARI).filter((k) => k !== "new" || !yanitlandi);
  return hepsi.filter((k) => k !== asama).map((k) => ({ to: k, label: TALEP_ASAMALARI[k] }));
}

/** 0045 uygulanmamış veritabanında sunucu yine açılır; yeni alanlar yazılmaz. */
export const destekVar = (db) => db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'support_reply_emails'").get().n === 1;
