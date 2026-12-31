/* =====================================================================
   Destek yanıtının kullanıcıya e-postası (backend/lib/yanit-postasi.js)
   ---------------------------------------------------------------------
   Ekibin yanıtıyla AYNI işlemde bir iş kaydı açılır; gönderim sonra ve ayrıdır, hatası yanıtı etkilemez.
     Destek talebi     hesabın doğrulanmış adresine "yanıt geldi" bilgisi ve talebin bağlantısı. Yanıt metni e-postaya konmaz.
                       Hesabın e-posta bildirimi kapalıysa ya da adresi doğrulanmamışsa gönderilmez (skipped).
     İletişim formu    gönderenin hesabı yoktur; yanıtın metni e-postayla gider.
   Sağlayıcı: { gonder({ to, subject, text, html }) } (kimlik iletileriyle aynı Gmail hesabı). Yoksa iş bekler;
   yerel geliştirmede ileti dev_mail_outbox'a yazılır ve öyle işaretlenir.
   "sent" = posta sunucusu kabul etti; kutuya ulaştığının kanıtı değildir.
   ===================================================================== */

import { destekVar } from "./destek-durum.js";
import { gonderilebilirAdres } from "./eposta-gmail.js";
import { iletisimYaniti, talepYaniti } from "./eposta-sablon.js";
import { nowIso } from "./util.js";

const EN_COK_DENEME = 3;
const BEKLEME_MS = 5 * 60 * 1000;
const GECERLILIK_MS = 24 * 60 * 60 * 1000; // sağlayıcı sonradan bağlanırsa eski yanıtlar topluca gönderilmez
const TAKILDI_MS = 15 * 60 * 1000;

export function yanitPostasi(db, { saglayici = null, mailer, config, site = "", log } = {}) {
  if (!destekVar(db)) return { bagli: false, ekle() {}, calistir: async () => ({ sent: 0, failed: 0 }), bitir: async () => {} };
  const st = {
    ekle: db.prepare("INSERT INTO support_reply_emails (ticket_message_id, contact_reply_id, status, next_attempt_at, created_at, updated_at) VALUES (?1, ?2, 'pending', ?3, ?3, ?3)"),
    takilan: db.prepare("UPDATE support_reply_emails SET status = 'failed', last_error = 'UNCERTAIN', updated_at = ?1 WHERE status = 'sending' AND updated_at < ?2"),
    eskiler: db.prepare("UPDATE support_reply_emails SET status = 'failed', last_error = 'EXPIRED', updated_at = ?1 WHERE status = 'pending' AND created_at < ?2"),
    bekleyen: db.prepare(`
      SELECT j.id, j.attempts, tm.ticket_id, t.subject AS talep_konusu, u.email, u.status AS hesap, u.email_verified_at, coalesce(s.notify_message_email, 1) AS izin,
             c.email AS form_eposta, c.is_synthetic, c.reference_code, r.body AS yanit
        FROM support_reply_emails j
        LEFT JOIN support_ticket_messages tm ON tm.id = j.ticket_message_id LEFT JOIN support_tickets t ON t.id = tm.ticket_id
        LEFT JOIN users u ON u.id = t.user_id LEFT JOIN user_settings s ON s.user_id = u.id
        LEFT JOIN contact_replies r ON r.id = j.contact_reply_id LEFT JOIN contact_messages c ON c.id = r.message_id
       WHERE j.status = 'pending' AND j.next_attempt_at <= ? ORDER BY j.id LIMIT 20`),
    al: db.prepare("UPDATE support_reply_emails SET status = 'sending', attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'pending'"),
    yaz: db.prepare("UPDATE support_reply_emails SET status = ?1, last_error = ?2, sent_at = ?3, next_attempt_at = coalesce(?4, next_attempt_at), updated_at = ?5 WHERE id = ?6"),
  };
  /** Gönderilmeyecekse kısa neden kodu. */
  const engel = (i) => {
    if (i.ticket_id === null) return i.is_synthetic ? "RESERVED" : null;
    if (i.hesap !== "active") return "INACTIVE";
    if (!i.email_verified_at) return "UNVERIFIED";
    if (i.izin !== 1) return "OPTED_OUT";
    return null;
  };
  let suren = null;

  async function tur(simdiMs) {
    const sonuc = { sent: 0, failed: 0 };
    const an = (ek = 0) => nowIso(simdiMs + ek);
    st.takilan.run(an(), an(-TAKILDI_MS));
    st.eskiler.run(an(), an(-GECERLILIK_MS));
    for (const i of st.bekleyen.all(an())) {
      const adres = i.ticket_id === null ? i.form_eposta : i.email;
      const neden = engel(i) ?? (saglayici && !gonderilebilirAdres(adres) ? "RESERVED" : null); // demo adresine posta gitmez
      if (neden) { st.yaz.run("skipped", neden, null, null, an(), i.id); continue; }
      const ileti = i.ticket_id === null ? iletisimYaniti({ kod: i.reference_code, yanit: i.yanit }) : talepYaniti({ no: i.ticket_id, adres: `${site}/destek.html?talep=${i.ticket_id}` });
      if (!saglayici) {
        mailer.send({ to: adres, subject: ileti.subject, body: ileti.text });
        st.yaz.run("dev_outbox", null, null, null, an(), i.id);
        continue;
      }
      if (!st.al.run(an(), i.id).changes) continue; // başka bir süreç aldı
      try {
        await saglayici.gonder({ to: adres, ...ileti });
      } catch (hata) {
        const deneme = i.attempts + 1;
        const kod = hata?.belirsiz ? "UNCERTAIN" : /^[A-Z0-9_]{1,40}$/.test(hata?.code ?? "") ? hata.code : "PROVIDER_ERROR";
        const bitti = Boolean(hata?.belirsiz || hata?.kalici || deneme >= EN_COK_DENEME);
        st.yaz.run(bitti ? "failed" : "pending", kod, null, an(deneme * BEKLEME_MS), an(), i.id);
        log?.warn({ isId: i.id, kod, deneme, bitti }, "destek yanıtı e-postası gönderilemedi"); // adres yazılmaz
        sonuc.failed += 1;
        if (kod === "EAUTH") break;
        continue;
      }
      st.yaz.run("sent", null, an(), null, an(), i.id);
      sonuc.sent += 1;
    }
    return sonuc;
  }

  return {
    bagli: Boolean(saglayici),
    /** Yanıtla aynı işlemde çağrılır. */
    ekle({ talepMesaji = null, iletisimYaniti: yanit = null }, simdi) {
      st.ekle.run(talepMesaji, yanit, simdi);
    },
    calistir(simdiMs = Date.now()) {
      if (!saglayici && !config.devMailbox) return Promise.resolve({ sent: 0, failed: 0 });
      suren ??= tur(simdiMs).finally(() => { suren = null; });
      return suren;
    },
    bitir: async () => { await suren?.catch(() => {}); },
  };
}
