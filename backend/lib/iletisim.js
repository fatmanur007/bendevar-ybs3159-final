/* =====================================================================
   İletişim yardımcıları (backend/lib/iletisim.js) · P10
   ---------------------------------------------------------------------
   - metinTemizle: kullanıcı metnini düz metin olarak saklanacak biçime getirir.
     HTML kaçışı burada yapılmaz: API JSON döner, istemci textContent ile yazar.
     Denetim karakterleri ve yön değiştiren Unicode işaretleri (sahte görünüm) silinir.
   - iletisimGizle: kiralama kesinleşmeden yazılan telefon, e-posta ve IBAN'ı
     gizler. Aslı hiçbir yerde saklanmaz.
   - bildirimEpostalari: uygulama içi bildirimin e-posta kopyası. Gmail bağlıysa
     kodlarla aynı hesaptan gider; değilse development/test'te geliştirme posta
     kutusuna yazılır. Kullanıcının bildirim ayarı ve doğrulanmış e-postası
     gerekir. İçerikte mesaj metni olmaz.
   ===================================================================== */

import { destekVar } from "./destek-durum.js";
import { gonderilebilirAdres } from "./eposta-gmail.js";
import { bildirimIletisi } from "./eposta-sablon.js";
import { nowIso } from "./util.js";

// C0/C1 denetim karakterleri (satır sonu ve sekme hariç) ve yön değiştiren işaretler
const DENETIM = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩﻿]/g;

/** Kullanıcı metni: NFC, CRLF → LF, denetim karakteri yok, satır içi boşluk sade, en çok bir boş satır. */
export function metinTemizle(v) {
  if (typeof v !== "string") return "";
  return v
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(DENETIM, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const IBAN = /\bTR(?:[\s.-]?\d){24}\b/gi;
const EPOSTA = /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\s*\.\s*[A-Z]{2,}/gi;
// En az 10 rakam içeren, rakam / boşluk / nokta / tire / parantez dizisi (telefon numarası biçimleri)
const RAKAM_DIZISI = /\+?\(?\d[\d\s().-]{8,}\d/g;

/**
 * Telefon, e-posta ve IBAN'ı gizler. { metin, gizlendi } döner.
 * Tarih (8 rakam) ve tutarlar etkilenmez; 10–13 rakamlı diziler telefon sayılır.
 */
export function iletisimGizle(metin) {
  let gizlendi = false;
  let m = metin.replace(IBAN, () => { gizlendi = true; return "[IBAN gizlendi]"; });
  m = m.replace(EPOSTA, () => { gizlendi = true; return "[e-posta gizlendi]"; });
  m = m.replace(RAKAM_DIZISI, (parca) => {
    const n = parca.replace(/\D/g, "").length;
    if (n < 10 || n > 13) return parca;
    gizlendi = true;
    return "[telefon gizlendi]";
  });
  return { metin: m, gizlendi };
}

// Başka uygulamaya ya da dış iletişime yönlendirme (2026-12-22, kullanıcı kararı: mesajlarda her durumda engellenir)
const BAGLANTI = /(?:https?:\/\/|www\.|\b(?:t\.me|wa\.me|bit\.ly)\/|\b[a-z0-9-]+\.(?:com|net|org|me|io|com\.tr)\b)/i;
const UYGULAMA = /\b(?:wh?ats?\s?app|whatsap|watsap|vatsap|telegram|telgram|instagram|insta|snapchat|facebook|messenger|discord|tiktok|skype|viber|twitter|signal)|\b(?:wp(?:den|dan|ye|ya)?|bip(?:ten|den|e|a)?|snap|dm)\b/i;
const NUMARA_ISTEGI = /\b(?:numara(?:m|mı|mi|nı|ni|yı|yi|n)|telefon(?:um|unu|un)?\s*numara|cep\s*(?:no|numara)|tel\s*no|gsm)\b/i;

/** Türkçe harfleri sadeleştirir (ı→i …), uygulama adı aramasında "İnstagram", "Whatsapp'tan" gibi yazımları yakalar. */
function sade(metin) {
  return metin.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (h) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[h]).replace(/['’]/g, "");
}

/**
 * Mesajda dış iletişime yönlendiren bir şey var mı? Varsa nedenini, yoksa null döner.
 * Telefon (10–13 rakam), e-posta, IBAN, bağlantı, başka mesajlaşma uygulaması adı ve numara isteği engellenir.
 */
export function iletisimEngeli(metin) {
  const t = String(metin ?? "");
  const s = sade(t);
  if (new RegExp(IBAN.source, "i").test(t)) return "IBAN";
  if (new RegExp(EPOSTA.source, "i").test(t)) return "e-posta adresi";
  for (const parca of t.match(RAKAM_DIZISI) ?? []) {
    const n = parca.replace(/\D/g, "").length;
    if (n >= 10 && n <= 13) return "telefon numarası";
  }
  if (BAGLANTI.test(t)) return "bağlantı";
  if (UYGULAMA.test(s)) return "başka bir uygulama";
  if (NUMARA_ISTEGI.test(s)) return "telefon numarası isteği";
  return null;
}

/** İletişim bilgisinin açık olduğu kiralama durumları: kesinleşmiş ve iptal edilmemiş. */
export const ACIK_ILETISIM = new Set(["confirmed", "in_progress", "completed"]);

/** Konuşmaya yazılabilen durumlar ve kapanıştan sonra yazışmanın açık kaldığı süre. */
export const YAZILABILIR = new Set(["pending", "approved", "confirmed", "in_progress"]);
export const KAPANIS_SONRASI_GUN = 14;

/** Konuşma yazılabilir mi? Kapanmış kiralamada son durum değişikliğinden sonra 14 gün. */
export function yazilabilir(r, simdiMs = Date.now()) {
  if (YAZILABILIR.has(r.status)) return true;
  const kapanis = Date.parse(r.updated_at);
  return Number.isFinite(kapanis) && simdiMs - kapanis < KAPANIS_SONRASI_GUN * 86400000;
}

/** Teklif verilebilir mi? Reddedilen, iptal edilen ya da süresi dolan kiralamada teklif düğmesi çıkmaz;
    yeni günler için ilandan yeni talep gönderilir (2026-12-23). */
const TEKLIFE_KAPALI = new Set(["cancelled", "rejected", "expired"]);
export const teklifeAcik = (r, simdiMs) => yazilabilir(r, simdiMs) && !TEKLIFE_KAPALI.has(r.status);

/** Üyelik tarihi (SQL ifadesi). Demo üyelerin örnek kiralama ve değerlendirmeleri hesap kaydından eski tarihlidir;
    demo hesapta en eski kayıt esas alınır ki "üyelikten önce yorum" gibi çelişki görünmesin. Gerçek üyede hesap tarihidir. */
export const uyelikSql = (u) => `CASE WHEN ${u}.is_demo = 1 THEN min(${u}.created_at,
    coalesce((SELECT min(created_at) FROM rentals WHERE ${u}.id IN (owner_id, renter_id) AND is_demo = 1), ${u}.created_at),
    coalesce((SELECT min(created_at) FROM reviews WHERE ${u}.id IN (author_id, subject_user_id) AND is_demo = 1), ${u}.created_at))
  ELSE ${u}.created_at END`;

/* ---------- Bildirimlerin e-posta kopyası ---------- */

// Tür → hangi ayar ve e-posta konusu. Listede olmayan tür için e-posta gönderilmez.
const EPOSTA_TURLERI = {
  "message.new": ["notify_message_email", "Yeni mesajın var"],
  "review.received": ["notify_message_email", "Hakkında yeni bir değerlendirme yazıldı"],
  "support.replied": ["notify_message_email", "Destek talebine yanıt geldi"],
  "support.resolved": ["notify_message_email", "Destek talebin çözüldü olarak işaretlendi"],
  "rental.requested": ["notify_rental_email", "Yeni kiralama talebi"],
  "rental.approved": ["notify_rental_email", "Kiralama talebin onaylandı"],
  "rental.approved_by_staff": ["notify_rental_email", "Gelen talebi BendeVar ekibi senin adına onayladı"],
  "rental.return_requested": ["notify_reminder_email", "Eşyanın iadesi bekleniyor"],
  "rental.rejected": ["notify_rental_email", "Kiralama talebin reddedildi"],
  "rental.confirmed": ["notify_rental_email", "Kiralama kesinleşti"],
  "rental.cancelled_by_owner": ["notify_rental_email", "Kiralama eşya sahibi tarafından iptal edildi"],
  "rental.cancelled_by_staff": ["notify_rental_email", "Kiralama BendeVar ekibi tarafından iptal edildi"],
  "rental.cancelled_by_renter": ["notify_rental_email", "Kiralama kiracı tarafından iptal edildi"],
  "rental.handover_soon": ["notify_reminder_email", "Teslim günü yaklaşıyor"],
  "rental.return_soon": ["notify_reminder_email", "İade günü yaklaşıyor"],
  "rental.late": ["notify_reminder_email", "İade günü geçti"],
};
// E-posta yalnız yeni bildirimler için: geriye dönük toplu gönderim yapılmaz.
const EPOSTA_PENCERESI_MS = 30 * 60 * 1000;

/** email_state sütunu 0009'dan beri yalnız "işlendi" bilgisini taşır; 'skipped' gerçek gönderimde de kullanılır (yeni göç açılmadı).
    Gönderilemeyenler günlüğe düşer. Bildirimler günlük Gmail hakkının en çok yarısını kullanır: kodlara her zaman yer kalır. */
export function bildirimEpostalari(db, { mailer, saglayici = null, config, site = "", log = null }) {
  const GUNLUK = Math.max(1, Math.floor(config.verification.dailyMax / 2));
  // ponytail: sayaç bellekte, tek süreç için; yeniden başlatınca sıfırlanır
  let gidenler = [];
  let kuyruk = Promise.resolve();
  const s = {
    bekleyen: db.prepare(`
      SELECT n.id, n.type, n.payload_json, u.email, u.email_verified_at, u.status,
             coalesce(st.notify_message_email, 1) AS notify_message_email,
             coalesce(st.notify_rental_email, 1) AS notify_rental_email,
             coalesce(st.notify_reminder_email, 1) AS notify_reminder_email
        FROM notifications n JOIN users u ON u.id = n.user_id
        LEFT JOIN user_settings st ON st.user_id = n.user_id
       WHERE n.email_state IS NULL AND n.created_at >= ? ORDER BY n.id LIMIT 100`),
    eskiler: db.prepare("UPDATE notifications SET email_state = 'skipped' WHERE email_state IS NULL AND created_at < ?"),
    isaretle: db.prepare("UPDATE notifications SET email_state = ? WHERE id = ? AND email_state IS NULL"),
    geriAl: db.prepare("UPDATE notifications SET email_state = NULL WHERE id = ?"),
  };
  /** Sırayla gönderir, çağıranı bekletmez. Gitmediği kesin olan geçici hatada bildirim sıraya döner (30 dakikalık pencere içinde yeniden denenir). */
  const yolla = (n, ileti) => {
    kuyruk = kuyruk.then(() => saglayici.gonder({ to: n.email, ...ileti })).catch((hata) => {
      const yeniden = !hata?.belirsiz && !hata?.kalici && hata?.code !== "EAUTH";
      log?.warn({ bildirimId: n.id, code: hata?.code, yeniden }, "bildirim e-postası gönderilemedi"); // adres yazılmaz
      if (yeniden) s.geriAl.run(n.id);
    });
  };
  const yanitAyri = destekVar(db); // destek yanıtının e-postası kendi kuyruğundan gider (lib/yanit-postasi.js)
  function calistir(simdiMs = Date.now()) {
    gidenler = gidenler.filter((t) => simdiMs - t < 24 * 60 * 60 * 1000);
    const sinir = nowIso(simdiMs - EPOSTA_PENCERESI_MS);
    s.eskiler.run(sinir);
    let gonderilen = 0;
    for (const n of s.bekleyen.all(sinir)) {
      const tanim = yanitAyri && n.type === "support.replied" ? null : EPOSTA_TURLERI[n.type];
      let durum = "skipped";
      // Demo adreslerine (.test) gerçek posta denenmez
      if (tanim && n.status === "active" && n.email_verified_at && n[tanim[0]] === 1 && (!saglayici || gonderilebilirAdres(n.email))) {
        if (saglayici && gidenler.length >= GUNLUK) {
          log?.warn({ bildirimId: n.id }, "bildirim e-postası günlük sınıra takıldı");
          s.isaretle.run("skipped", n.id);
          continue;
        }
        if (!s.isaretle.run(saglayici ? "skipped" : config.devMailbox ? "dev_outbox" : "no_provider", n.id).changes) continue;
        const veri = JSON.parse(n.payload_json);
        const yol = veri.conversationId ? `mesajlar.html?konusma=${veri.conversationId}`
          : veri.ticketId ? `destek.html?talep=${veri.ticketId}`
          : veri.rentalId ? `kiralama.html?id=${veri.rentalId}` : "hesap.html#bildirimler";
        const ileti = bildirimIletisi({ baslik: tanim[1], adres: `${site}/${yol}` });
        if (saglayici) {
          gidenler.push(simdiMs);
          yolla(n, ileti);
        } else mailer.send({ to: n.email, subject: ileti.subject, body: ileti.text });
        gonderilen += 1;
        continue;
      }
      s.isaretle.run(durum, n.id);
    }
    return gonderilen;
  }
  return { calistir, bitir: () => kuyruk };
}

/* ---------- Kiralamaya bağlı konuşma ve değerlendirme özeti ---------- */

export const YORUM_PENCERESI_GUN = 30; // tamamlandıktan sonra değerlendirme yazma süresi
export const DUZENLEME_SAATI = 48; // yazdıktan sonra düzenleme süresi

export function iletisimServisi(db) {
  const s = {
    konusma: db.prepare("SELECT * FROM conversations WHERE rental_id = ?"),
    konusmaEkle: db.prepare("INSERT OR IGNORE INTO conversations (rental_id, created_at, updated_at) VALUES (?, ?, ?)"),
    okunmamis: db.prepare(`SELECT count(*) AS n FROM messages m
                            WHERE m.conversation_id = ?1 AND m.sender_id <> ?2 AND m.hidden_at IS NULL
                              AND m.id > coalesce((SELECT last_read_message_id FROM conversation_reads
                                                    WHERE conversation_id = ?1 AND user_id = ?2), 0)`),
    engel: db.prepare("SELECT blocker_id FROM user_blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)"),
    yorum: db.prepare("SELECT * FROM reviews WHERE rental_id = ? AND author_id = ?"),
    yorumOzeti: db.prepare(`SELECT count(*) AS n, avg(rating) AS ort FROM reviews
                             WHERE subject_user_id = ? AND direction = ? AND deleted_at IS NULL AND hidden_at IS NULL`),
  };

  const konusmaAl = (rentalId, simdi = nowIso()) => {
    s.konusmaEkle.run(rentalId, simdi, simdi);
    return s.konusma.get(rentalId);
  };

  /** 'by_me', 'by_other' ya da null. İki yönlü engelde 'by_me' önceliklidir. */
  const engelDurumu = (ben, o) => {
    const satirlar = s.engel.all(ben, o);
    if (satirlar.some((x) => x.blocker_id === ben)) return "by_me";
    return satirlar.length ? "by_other" : null;
  };

  /** Değerlendirme yazılabilir mi? Ödenmiş, tamamlanmış kiralama; tamamlandıktan sonra 30 gün. */
  const yorumSonu = (r) => {
    if (r.status !== "completed" || r.payment_waived === 1 || !["paid", "partially_refunded"].includes(r.payment_status)) return null;
    const bitis = Date.parse(r.return_actual_at);
    return Number.isFinite(bitis) ? bitis + YORUM_PENCERESI_GUN * 86400000 : null;
  };

  const ozet = (kullanici, yon) => {
    const o = s.yorumOzeti.get(kullanici, yon);
    return { count: o.n, average: o.n ? Math.round(o.ort * 10) / 10 : null };
  };

  const yorumDis = (y, simdiMs) => ({
    id: y.id,
    rating: y.rating,
    body: y.body,
    createdAt: y.created_at,
    editedAt: y.edited_at,
    canEdit: !y.deleted_at && !y.hidden_at && simdiMs - Date.parse(y.created_at) < DUZENLEME_SAATI * 3600000,
    deleted: Boolean(y.deleted_at),
    hidden: y.hidden_at ? { reason: y.hidden_reason } : null,
  });

  /** Kiralama ayrıntısına eklenen bölüm. Yalnız taraflardan biri için çağrılır. */
  const kiralamaOzeti = (r, kullanici, rol, simdiMs = Date.now()) => {
    const karsi = rol === "renter" ? r.owner_id : r.renter_id;
    const k = s.konusma.get(r.id);
    const engel = engelDurumu(kullanici, karsi);
    const son = yorumSonu(r);
    const benim = s.yorum.get(r.id, kullanici);
    const onun = s.yorum.get(r.id, karsi);
    return {
      conversation: {
        id: k?.id ?? null,
        unread: k ? s.okunmamis.get(k.id, kullanici).n : 0,
        canWrite: !engel && yazilabilir(r, simdiMs),
        blocked: engel,
        contactShared: ACIK_ILETISIM.has(r.status),
      },
      review: {
        canWrite: !benim && son !== null && simdiMs < son,
        dueAt: son && !benim ? nowIso(son) : null,
        mine: benim ? yorumDis(benim, simdiMs) : null,
        theirs: onun && !onun.deleted_at && !onun.hidden_at ? { rating: onun.rating, body: onun.body, createdAt: onun.created_at, editedAt: onun.edited_at } : null,
      },
      // Karşı tarafın aldığı değerlendirmeler: kiracı için "kiracı olarak", sahip için "eşya sahibi olarak"
      counterpartReviews: ozet(karsi, rol === "renter" ? "renter_to_owner" : "owner_to_renter"),
    };
  };

  return { konusmaAl, engelDurumu, yorumSonu, yorumDis, ozet, kiralamaOzeti };
}
