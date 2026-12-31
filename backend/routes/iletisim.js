/* =====================================================================
   Mesajlar, engelleme, şikâyet ve değerlendirmeler (backend/routes/iletisim.js) · P10
   ---------------------------------------------------------------------
   GET    /api/conversations                         konuşmalarım
   POST   /api/rentals/:id/conversation              kiralamanın konuşmasını aç (iki taraf)
   GET    /api/conversations/:id                     konuşma ve mesajlar (?before= / ?after=)
   POST   /api/conversations/:id/messages            metin mesajı (clientKey ile tekrar güvenli)
   POST   /api/conversations/:id/images?anahtar=     fotoğraf mesajı (multipart, tek dosya)
   GET    /api/conversations/:id/images/:anahtar     fotoğraf (yalnız iki taraf, önbelleksiz)
   POST   /api/conversations/:id/read                okundu işareti
   POST   /api/conversations/:id/clear               sohbeti kendi görünümünden temizle (0020)
   POST   /api/conversations/:id/block               karşı tarafı engelle
   DELETE /api/conversations/:id/block               engeli kaldır
   GET    /api/me/blocks · DELETE /api/me/blocks/:id engellediklerim
   POST   /api/reports                               kullanıcı / mesaj / değerlendirme bildir
   POST   /api/rentals/:id/review                    değerlendirme yaz (gönderilince yayımlanır)
   PATCH  /api/rentals/:id/review                    48 saat içinde düzenle
   DELETE /api/rentals/:id/review                    değerlendirmeyi kaldır
   GET    /api/me/reviews                            yazdıklarım, hakkımda yazılanlar, bekleyenler

   Erişim: konuşma kiralamaya bağlıdır; taraf olmayan her istek 404 alır (var olduğu da
   söylenmez). Tetikleyiciler aynı kuralı veri tabanında da uygular.
   Metin düz metindir: sunucu temizler, istemci textContent ile yazar.
   ===================================================================== */

import { teklifDis, teklifUclari } from "./teklif.js";
import multipart from "@fastify/multipart";
import { createReadStream, existsSync } from "node:fs";
import { isConstraintError, transaction } from "../../database/database.js";
import { UYGUNSUZ_UYARISI, uygunsuzMu } from "../lib/uygunsuz.js";
import { ANAHTAR, GorselHatasi, MAKS_BAYT, dosyaYolu, gorselDosyalariniSil, gorseliIsle, gorseliSakla, gorselSrc, yolAnahtari } from "../lib/gorsel.js";
import { ACIK_ILETISIM, DUZENLEME_SAATI, iletisimEngeli, iletisimGizle, metinTemizle, teklifeAcik, yazilabilir } from "../lib/iletisim.js";
import { DURUM_ADLARI, asamaDis, takipVar } from "../lib/kiralama-akis.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { requireUser } from "../security.js";

const KIMLIK_DESENI = "^[1-9][0-9]{0,15}$";
const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: KIMLIK_DESENI } }, required: ["id"] };
const ISTEMCI_ANAHTARI = { type: "string", pattern: "^[A-Za-z0-9_-]{16,100}$" };
const SAYFA = 50;
const GUNLUK_MESAJ = 200;            // kişi başına, tüm konuşmalarda
const GUNLUK_FOTOGRAF = 10;          // kişi başına, konuşma başına
const TEKRAR_PENCERESI_DK = 10;      // aynı metin bu süre içinde aynı konuşmaya ikinci kez gönderilemez
const ON_IZLEME = 120;
const CEVRIMICI_MS = 2 * 60 * 1000; // oturum kaydı dakikada bir tazelenir (security.js)

const ilkAd = (ad) => (ad ? ad.split(" ")[0] : "Bir kullanıcı");

/** Tek fotoğraflık multipart isteği okur, güvenli hattan geçirir ve saklar. Saklanan yolu döner. */
export async function fotografAl(req, uploadDir) {
  let ham;
  try {
    const parca = await req.file();
    if (!parca) throw new AppError(400, "NO_FILE", "Bir fotoğraf seç.");
    ham = await parca.toBuffer();
  } catch (hata) {
    if (hata instanceof AppError) throw hata;
    if (hata.code === "FST_REQ_FILE_TOO_LARGE") throw new AppError(413, "FILE_TOO_LARGE", `Fotoğraf en çok ${MAKS_BAYT / 1024 / 1024} MB olabilir.`);
    if (hata.code === "FST_INVALID_MULTIPART_CONTENT_TYPE") throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Fotoğraf form verisi (multipart) olarak gönderilmeli.");
    if (hata.statusCode === 413) throw new AppError(413, "TOO_MANY_PARTS", "Her istekte yalnız bir fotoğraf gönder.");
    throw new AppError(400, "BAD_UPLOAD", "Yükleme okunamadı. Yeniden dene.");
  }
  let islenmis;
  try {
    islenmis = await gorseliIsle(ham); // imza denetimi, yeniden kodlama, konum/EXIF silinir
  } catch (hata) {
    if (hata instanceof GorselHatasi) throw new AppError(hata.status, hata.code, hata.message);
    throw hata;
  }
  return { yol: gorseliSakla(uploadDir, islenmis), width: islenmis.width, height: islenmis.height };
}

/** Erişim denetimli fotoğraf yanıtı. */
export function fotografGonder(reply, uploadDir, anahtar, kucuk, onbellek = "private, no-store") {
  const dosya = dosyaYolu(uploadDir, anahtar, kucuk);
  if (!existsSync(dosya)) throw notFound("Fotoğraf bulunamadı.");
  reply.header("Cache-Control", onbellek);
  reply.header("Content-Disposition", "inline");
  return reply.type("image/webp").send(createReadStream(dosya));
}

export async function iletisimRoutes(app, { ctx }) {
  const { db, config } = ctx;
  const servis = ctx.iletisim;

  await app.register(multipart, {
    limits: { fileSize: MAKS_BAYT, files: 1, fields: 0, parts: 1, headerPairs: 50 },
    throwFileSizeLimit: true,
  });

  // Değerlendirme satırındaki küçük ürün görseli ve kişinin fotoğrafı (yalnız ikisinin konuşması varsa)
  const KAPAK = `(SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak,
             (SELECT c.id FROM conversations c WHERE c.rental_id = r.id) AS konusma`;
  const st = {
    kiralama: db.prepare("SELECT * FROM rentals WHERE id = ?"),
    ilan: db.prepare(`SELECT l.id, l.title, l.daily_price_kurus,
             (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak
        FROM listings l WHERE l.id = ?`),
    ad: db.prepare("SELECT display_name, avatar_path FROM profiles WHERE user_id = ?"),
    konusmaId: db.prepare(`SELECT c.*, r.renter_id, r.owner_id FROM conversations c JOIN rentals r ON r.id = c.rental_id WHERE c.id = ?`),
    konusmalarim: db.prepare(`
      SELECT c.id, c.rental_id, c.last_message_at, r.status, r.start_date, r.end_date, r.renter_id, r.owner_id, r.updated_at,
             l.id AS listing_id, l.title,
             (SELECT display_name FROM profiles WHERE user_id = CASE WHEN r.renter_id = ?1 THEN r.owner_id ELSE r.renter_id END) AS karsi_ad,
             (SELECT avatar_path FROM profiles WHERE user_id = CASE WHEN r.renter_id = ?1 THEN r.owner_id ELSE r.renter_id END) AS karsi_foto,
             (SELECT json_object('id', m.id, 'sender', m.sender_id, 'body', m.body, 'image', m.image_path IS NOT NULL,
                                 'hidden', m.hidden_at IS NOT NULL, 'at', m.created_at)
                FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS son,
             coalesce((SELECT cleared_through_message_id FROM conversation_clears z WHERE z.conversation_id = c.id AND z.user_id = ?1), 0) AS temiz,
             (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> ?1 AND m.hidden_at IS NULL
                 AND m.id > coalesce((SELECT last_read_message_id FROM conversation_reads x
                                       WHERE x.conversation_id = c.id AND x.user_id = ?1), 0)) AS okunmamis
        FROM conversations c JOIN rentals r ON r.id = c.rental_id JOIN listings l ON l.id = r.listing_id
       WHERE ?1 IN (r.renter_id, r.owner_id) AND c.last_message_at IS NOT NULL
       ORDER BY c.last_message_at DESC LIMIT 100`),
    temizNokta: db.prepare("SELECT cleared_through_message_id AS id FROM conversation_clears WHERE conversation_id = ? AND user_id = ?"),
    temizle: db.prepare(`INSERT INTO conversation_clears (conversation_id, user_id, cleared_through_message_id, cleared_at) VALUES (?1, ?2, ?3, ?4)
                         ON CONFLICT (conversation_id, user_id) DO UPDATE
                           SET cleared_through_message_id = max(cleared_through_message_id, excluded.cleared_through_message_id), cleared_at = excluded.cleared_at`),
    // Aynı kişiyle diğer konuşmalar (başka kiralamalar): en yeni önce.
    ayniKisi: db.prepare(`
      SELECT c.id, c.last_message_at, r.id AS rental_id, ${takipVar(db) ? "r.review_started_at, r.return_requested_at" : "NULL AS review_started_at, NULL AS return_requested_at"}, r.return_owner_at, r.return_renter_at, r.status, r.start_date, r.end_date, l.title,
             (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id
                 AND m.id > coalesce((SELECT cleared_through_message_id FROM conversation_clears z WHERE z.conversation_id = c.id AND z.user_id = ?1), 0)) AS adet,
             (SELECT m.body FROM messages m WHERE m.conversation_id = c.id AND m.hidden_at IS NULL
                 AND m.id > coalesce((SELECT cleared_through_message_id FROM conversation_clears z WHERE z.conversation_id = c.id AND z.user_id = ?1), 0)
               ORDER BY m.id DESC LIMIT 1) AS son
        FROM conversations c JOIN rentals r ON r.id = c.rental_id JOIN listings l ON l.id = r.listing_id
       WHERE c.id <> ?3 AND c.last_message_at IS NOT NULL
         AND ((r.renter_id = ?1 AND r.owner_id = ?2) OR (r.owner_id = ?1 AND r.renter_id = ?2))
       ORDER BY c.last_message_at DESC LIMIT 20`),
    sonMesajlar: db.prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?"),
    oncekiler: db.prepare("SELECT * FROM messages WHERE conversation_id = ? AND id < ? ORDER BY id DESC LIMIT ?"),
    sonrakiler: db.prepare("SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id LIMIT ?"),
    anahtarla: db.prepare("SELECT * FROM messages WHERE client_key = ?"),
    mesajEkle: db.prepare(`INSERT INTO messages (conversation_id, sender_id, client_key, body, redacted, image_path, image_width, image_height, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    mesaj: db.prepare("SELECT * FROM messages WHERE id = ?"),
    teklifler: db.prepare(`SELECT o.* FROM conversation_offers o JOIN messages m ON m.id = o.message_id
                            WHERE o.conversation_id = ? AND m.hidden_at IS NULL ORDER BY o.id DESC LIMIT 100`),
    mesajTeklifi: db.prepare("SELECT * FROM conversation_offers WHERE message_id = ?"),
    okuduguSon: db.prepare("SELECT last_read_message_id AS id FROM conversation_reads WHERE conversation_id = ? AND user_id = ?"),
    cevrimici: db.prepare("SELECT 1 FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND last_seen_at > ? LIMIT 1"),
    sonGuncelle: db.prepare("UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?"),
    okundu: db.prepare(`INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id, updated_at) VALUES (?1, ?2, ?3, ?4)
                        ON CONFLICT (conversation_id, user_id) DO UPDATE
                          SET last_read_message_id = max(last_read_message_id, excluded.last_read_message_id), updated_at = excluded.updated_at`),
    sonMesajId: db.prepare("SELECT coalesce(max(id), 0) AS id FROM messages WHERE conversation_id = ?"),
    mesajBildirimleriniOku: db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND type = 'message.new' AND read_at IS NULL
                                         AND json_extract(payload_json, '$.conversationId') = ?`),
    ilkOkunmamis: db.prepare(`SELECT min(m.id) AS id FROM messages m WHERE m.conversation_id = ?1 AND m.sender_id = ?2
                                AND m.id > coalesce((SELECT last_read_message_id FROM conversation_reads
                                                      WHERE conversation_id = ?1 AND user_id = ?3), 0)`),
    bildir: db.prepare("INSERT OR IGNORE INTO notifications (user_id, type, payload_json, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?)"),
    gunlukMesaj: db.prepare("SELECT count(*) AS n FROM messages WHERE sender_id = ? AND created_at > ?"),
    gunlukFotograf: db.prepare(`SELECT count(*) AS n FROM messages WHERE sender_id = ? AND conversation_id = ?
                                  AND image_path IS NOT NULL AND created_at > ?`),
    tekrar: db.prepare(`SELECT 1 FROM messages WHERE sender_id = ? AND conversation_id = ? AND body = ? AND created_at > ? LIMIT 1`),
    fotografBul: db.prepare("SELECT id, hidden_at FROM messages WHERE conversation_id = ? AND image_path = ?"),
    engelle: db.prepare("INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)"),
    engelKaldir: db.prepare("DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?"),
    engellerim: db.prepare(`SELECT b.id, b.created_at, p.display_name FROM user_blocks b LEFT JOIN profiles p ON p.user_id = b.blocked_id
                             WHERE b.blocker_id = ? ORDER BY b.id DESC`),
    engelSil: db.prepare("DELETE FROM user_blocks WHERE id = ? AND blocker_id = ?"),
    // Şikâyet
    acikSikayet: db.prepare(`SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND reported_user_id = ?
                               AND coalesce(message_id, 0) = ? AND coalesce(review_id, 0) = ? AND status IN ('open', 'reviewing')`),
    sikayetEkle: db.prepare(`INSERT INTO reports (reporter_id, target_type, reported_user_id, rental_id, message_id, review_id, reason, details, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    yorumId: db.prepare("SELECT * FROM reviews WHERE id = ?"),
    // Değerlendirme
    yorum: db.prepare("SELECT * FROM reviews WHERE rental_id = ? AND author_id = ?"),
    yorumEkle: db.prepare(`INSERT INTO reviews (rental_id, author_id, subject_user_id, direction, rating, body, created_at, updated_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    yorumDuzenle: db.prepare("UPDATE reviews SET rating = ?, body = ?, edited_at = ?, updated_at = ? WHERE id = ?"),
    yorumSil: db.prepare("UPDATE reviews SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"),
    hakkimda: db.prepare(`
      SELECT rv.*, l.title, p.display_name, p.avatar_path, (SELECT status FROM users WHERE id = rv.author_id) AS kisi_durum, ${KAPAK} FROM reviews rv JOIN rentals r ON r.id = rv.rental_id JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles p ON p.user_id = rv.author_id
       WHERE rv.subject_user_id = ? AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL ORDER BY rv.id DESC LIMIT 50`),
    yazdiklarim: db.prepare(`
      SELECT rv.*, l.title, p.display_name, p.avatar_path, (SELECT status FROM users WHERE id = rv.subject_user_id) AS kisi_durum, ${KAPAK} FROM reviews rv JOIN rentals r ON r.id = rv.rental_id JOIN listings l ON l.id = r.listing_id
        LEFT JOIN profiles p ON p.user_id = rv.subject_user_id
       WHERE rv.author_id = ? AND rv.deleted_at IS NULL ORDER BY rv.id DESC LIMIT 50`),
    yorumBekleyen: db.prepare(`
      SELECT r.*, l.title, ${KAPAK} FROM rentals r JOIN listings l ON l.id = r.listing_id
       WHERE ?1 IN (r.renter_id, r.owner_id) AND r.status = 'completed' AND r.payment_waived = 0
         AND r.payment_status IN ('paid', 'partially_refunded') AND r.return_actual_at > ?2
         AND NOT EXISTS (SELECT 1 FROM reviews rv WHERE rv.rental_id = r.id AND rv.author_id = ?1)
       ORDER BY r.return_actual_at DESC LIMIT 20`),
  };

  /* ---------- Ortak ---------- */
  const tarafMi = (r, kullanici) => r && (r.renter_id === kullanici || r.owner_id === kullanici);
  const rolu = (r, kullanici) => (r.renter_id === kullanici ? "renter" : "owner");
  const karsi = (r, kullanici) => (r.renter_id === kullanici ? r.owner_id : r.renter_id);

  /** Konuşma ve kiralaması; taraf değilse 404 (konuşmanın varlığı da söylenmez). */
  const konusmaAl = (id, kullanici) => {
    const k = st.konusmaId.get(id);
    if (!k || !tarafMi(k, kullanici)) throw notFound("Konuşma bulunamadı.");
    return { k, r: st.kiralama.get(k.rental_id) };
  };

  const yazmaDenetimi = (r, kullanici) => {
    const engel = servis.engelDurumu(kullanici, karsi(r, kullanici));
    if (engel === "by_me") throw new AppError(403, "BLOCKED", "Bu kişiyi engelledin. Mesaj yazmak için önce engeli kaldır.");
    if (engel === "by_other") throw new AppError(403, "BLOCKED", "Bu konuşmaya artık mesaj yazamazsın.");
    if (!yazilabilir(r)) throw new AppError(409, "CONVERSATION_CLOSED", "Bu kiralama kapandığı için konuşma yalnız okunabilir.");
  };

  const mesajDis = (m, kullanici, konusmaId) => ({
    id: m.id,
    mine: m.sender_id === kullanici,
    body: m.hidden_at ? null : m.body,
    redacted: m.redacted === 1,
    image: m.hidden_at || !m.image_path ? null : {
      src: `/api/conversations/${konusmaId}/images/${yolAnahtari(m.image_path)}`,
      thumb: `/api/conversations/${konusmaId}/images/${yolAnahtari(m.image_path)}?boyut=kucuk`,
      width: m.image_width,
      height: m.image_height,
    },
    hidden: Boolean(m.hidden_at),
    offer: teklifAl(m, kullanici),
    createdAt: m.created_at,
  });
  const teklifAl = (m, kullanici) => {
    const o = m.hidden_at ? null : st.mesajTeklifi.get(m.id);
    return o ? teklifDis(o, kullanici) : null;
  };

  /** Karşı tarafın profil fotoğrafı: yalnız konuşmanın iki tarafına açık uçtan gelir. */
  const avatarSrc = (yol, konusmaId) => {
    const a = yolAnahtari(yol);
    return a ? `/api/conversations/${konusmaId}/avatar?v=${a.slice(0, 8)}` : null;
  };

  const konusmaDis = (k, r, kullanici) => {
    const ilan = st.ilan.get(r.listing_id);
    const ozet = servis.kiralamaOzeti(r, kullanici, rolu(r, kullanici));
    const diger = st.ad.get(karsi(r, kullanici));
    const ben = st.ad.get(kullanici);
    const benimFoto = yolAnahtari(ben?.avatar_path);
    return {
      id: k.id,
      rental: { id: r.id, status: r.status, statusLabel: DURUM_ADLARI[r.status], ...asamaDis(r), start: r.start_date, end: r.end_date, role: rolu(r, kullanici) },
      listing: { id: ilan.id, title: ilan.title, dailyPriceKurus: ilan.daily_price_kurus, image: ilan.kapak ? gorselSrc(ilan.kapak, { kucuk: true }) : null },
      other: { name: ilkAd(diger?.display_name), role: rolu(r, kullanici) === "renter" ? "owner" : "renter", avatar: avatarSrc(diger?.avatar_path, k.id),
        // Açık oturumu son iki dakikada kullanılmış mı (engel varsa söylenmez)
        online: !ozet.conversation.blocked && Boolean(st.cevrimici.get(karsi(r, kullanici), nowIso(Date.now() - CEVRIMICI_MS))) },
      // Karşı tarafın okuduğu son mesaj: kendi mesajlarındaki okundu işareti
      readThrough: st.okuduguSon.get(k.id, karsi(r, kullanici))?.id ?? 0,
      me: { name: ilkAd(ben?.display_name), avatar: benimFoto ? `/api/me/avatar?boyut=kucuk&v=${benimFoto.slice(0, 8)}` : null },
      canWrite: ozet.conversation.canWrite,
      canOffer: ozet.conversation.canWrite && teklifeAcik(r),
      blocked: ozet.conversation.blocked,
      contactShared: ozet.conversation.contactShared,
    };
  };

  /** Alıcıya tek bildirim: okunmamış mesaj dizisi başına bir kez (dedupe_key ilk okunmamış mesaj). */
  const mesajBildir = (k, r, gonderen, simdi) => {
    const alici = karsi(r, gonderen);
    const ilk = st.ilkOkunmamis.get(k.id, gonderen, alici).id;
    if (!ilk) return;
    st.bildir.run(alici, "message.new",
      JSON.stringify({ rentalId: r.id, listingId: r.listing_id, conversationId: k.id }),
      `conversation:${k.id}:unread:${ilk}`, simdi);
  };

  const anahtarTekrari = (anahtar, kullanici, konusmaId) => {
    const m = st.anahtarla.get(anahtar);
    if (!m) return null;
    if (m.sender_id !== kullanici || m.conversation_id !== konusmaId) {
      throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Bu istek anahtarı başka bir mesaj için kullanıldı.");
    }
    return m;
  };

  /* ---------- Konuşmalar ---------- */
  app.get("/conversations", { preHandler: requireUser }, async (req) => {
    const ben = req.user.id;
    return {
      conversations: st.konusmalarim.all(ben).map((c) => {
        let son = c.son ? JSON.parse(c.son) : null;
        if (son && son.id <= c.temiz) son = null; // kullanıcı temizledi
        return {
          id: c.id,
          rental: { id: c.rental_id, status: c.status, statusLabel: DURUM_ADLARI[c.status], start: c.start_date, end: c.end_date },
          listing: { id: c.listing_id, title: c.title },
          other: { name: ilkAd(c.karsi_ad), role: c.renter_id === ben ? "owner" : "renter", avatar: avatarSrc(c.karsi_foto, c.id) },
          lastMessage: son ? {
            mine: son.sender === ben,
            preview: son.hidden ? null : son.body ? son.body.slice(0, ON_IZLEME) : null,
            image: Boolean(son.image) && !son.hidden,
            hidden: Boolean(son.hidden),
            at: son.at,
          } : null,
          unread: c.okunmamis,
        };
      }),
    };
  });

  app.get("/conversations/:id/avatar", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req, reply) => {
    const { r } = konusmaAl(Number(req.params.id), req.user.id);
    const a = yolAnahtari(st.ad.get(karsi(r, req.user.id))?.avatar_path);
    if (!a) throw notFound("Profil fotoğrafı yok.");
    return fotografGonder(reply, config.uploadDir, a, true, "private, max-age=300"); // adres sürümlüdür (?v=)
  });

  app.post("/rentals/:id/conversation", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const r = st.kiralama.get(Number(req.params.id));
    if (!tarafMi(r, req.user.id)) throw notFound("Kiralama bulunamadı.");
    const k = servis.konusmaAl(r.id);
    return { conversation: konusmaDis(k, r, req.user.id) };
  });

  app.get(
    "/conversations/:id",
    {
      preHandler: requireUser,
      schema: {
        params: KIMLIK,
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { before: { type: "string", pattern: KIMLIK_DESENI }, after: { type: "string", pattern: "^(0|[1-9][0-9]{0,15})$" } },
        },
      },
    },
    async (req) => {
      const ben = req.user.id;
      const { k, r } = konusmaAl(Number(req.params.id), ben);
      let satirlar;
      let dahaEski = false;
      if (req.query.after !== undefined) {
        satirlar = st.sonrakiler.all(k.id, Number(req.query.after), SAYFA);
      } else {
        satirlar = req.query.before ? st.oncekiler.all(k.id, Number(req.query.before), SAYFA + 1) : st.sonMesajlar.all(k.id, SAYFA + 1);
        dahaEski = satirlar.length > SAYFA;
        satirlar = satirlar.slice(0, SAYFA).reverse();
      }
      const temiz = st.temizNokta.get(k.id, ben)?.id ?? 0;
      if (temiz && satirlar.some((m) => m.id <= temiz)) dahaEski = false;
      satirlar = satirlar.filter((m) => m.id > temiz);
      const digerTaraf = karsi(r, ben);
      return {
        conversation: { ...konusmaDis(k, r, ben), clearedThrough: temiz },
        messages: satirlar.map((m) => mesajDis(m, ben, k.id)),
        hasOlder: dahaEski,
        // Tekliflerin son durumu: önceden yüklenmiş mesajdaki kart da güncellensin
        offers: st.teklifler.all(k.id).map((o) => teklifDis(o, ben)),
        // 2026-12-22: aynı kişiyle önceki konuşmalar (başka kiralamalar)
        related: req.query.after !== undefined || req.query.before ? [] : st.ayniKisi.all(ben, digerTaraf, k.id).map((x) => ({
          id: x.id,
          listing: { title: x.title },
          rental: { id: x.rental_id, status: x.status, statusLabel: DURUM_ADLARI[x.status], ...asamaDis(x), start: x.start_date, end: x.end_date },
          messageCount: x.adet,
          lastPreview: x.son ? x.son.slice(0, ON_IZLEME) : null,
          lastAt: x.last_message_at,
        })),
      };
    },
  );

  app.post(
    "/conversations/:id/messages",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 20, timeWindow: 60 * 1000, keyGenerator: (req) => `mesaj:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["body", "clientKey"],
          properties: { body: { type: "string", maxLength: 4000 }, clientKey: ISTEMCI_ANAHTARI },
        },
      },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const temiz = metinTemizle(req.body.body);
      if (temiz.length < 1 || temiz.length > 2000) {
        throw new AppError(400, "VALIDATION", "Mesaj 1–2000 karakter olmalı.", { body: "1–2000 karakter." });
      }
      // 2026-12-22: dış iletişim (telefon, e-posta, IBAN, bağlantı, başka uygulama) kiralama durumundan bağımsız engellenir
      const engel = iletisimEngeli(temiz);
      if (engel) {
        throw new AppError(422, "CONTACT_INFO_BLOCKED",
          `Güvenliğin için mesajlarda ${engel} paylaşılamaz. Teslim ve iadeyi BendeVar mesajlarından konuşun; telefon, e-posta, IBAN ve başka uygulamalar kullanılmaz.`,
          { body: "Telefon, e-posta, IBAN, bağlantı ya da başka uygulama adı yazma." });
      }
      return transaction(db, () => {
        const { k, r } = konusmaAl(Number(req.params.id), ben);
        const onceki = anahtarTekrari(req.body.clientKey, ben, k.id);
        if (onceki) return { message: mesajDis(onceki, ben, k.id), replay: true };
        yazmaDenetimi(r, ben);
        const simdiMs = Date.now();
        const simdi = nowIso(simdiMs);
        if (st.gunlukMesaj.get(ben, nowIso(simdiMs - 86400000)).n >= GUNLUK_MESAJ) {
          throw new AppError(429, "DAILY_LIMIT", "Bugün çok sayıda mesaj gönderdin. Yarın yeniden deneyebilirsin.");
        }
        // Kesinleşmeden iletişim bilgisi gizlenir; aslı saklanmaz.
        const { metin, gizlendi } = ACIK_ILETISIM.has(r.status) ? { metin: temiz, gizlendi: false } : iletisimGizle(temiz);
        if (st.tekrar.get(ben, k.id, metin, nowIso(simdiMs - TEKRAR_PENCERESI_DK * 60000))) {
          throw new AppError(409, "DUPLICATE_MESSAGE", "Aynı mesajı az önce gönderdin.");
        }
        const id = Number(st.mesajEkle.run(k.id, ben, req.body.clientKey, metin, gizlendi ? 1 : 0, null, null, null, simdi).lastInsertRowid);
        st.sonGuncelle.run(simdi, simdi, k.id);
        st.okundu.run(k.id, ben, id, simdi);
        mesajBildir(k, r, ben, simdi);
        return reply.code(201).send({ message: mesajDis(st.mesaj.get(id), ben, k.id), replay: false });
      });
    },
  );

  app.post(
    "/conversations/:id/images",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `mesaj-foto:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        querystring: { type: "object", additionalProperties: false, required: ["anahtar"], properties: { anahtar: ISTEMCI_ANAHTARI } },
      },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const anahtar = req.query.anahtar;
      // Dosyayı işlemeden önce: erişim, tekrar, engel, sınır
      {
        const { k, r } = konusmaAl(Number(req.params.id), ben);
        const onceki = anahtarTekrari(anahtar, ben, k.id);
        if (onceki) return { message: mesajDis(onceki, ben, k.id), replay: true };
        yazmaDenetimi(r, ben);
        if (st.gunlukFotograf.get(ben, k.id, nowIso(Date.now() - 86400000)).n >= GUNLUK_FOTOGRAF) {
          throw new AppError(429, "DAILY_LIMIT", `Bu konuşmaya bugün en çok ${GUNLUK_FOTOGRAF} fotoğraf gönderebilirsin.`);
        }
      }
      const foto = await fotografAl(req, config.uploadDir);
      try {
        return transaction(db, () => {
          const { k, r } = konusmaAl(Number(req.params.id), ben);
          const onceki = anahtarTekrari(anahtar, ben, k.id);
          if (onceki) {
            gorselDosyalariniSil(config.uploadDir, foto.yol);
            return { message: mesajDis(onceki, ben, k.id), replay: true };
          }
          yazmaDenetimi(r, ben);
          const simdi = nowIso();
          const id = Number(st.mesajEkle.run(k.id, ben, anahtar, null, 0, foto.yol, foto.width, foto.height, simdi).lastInsertRowid);
          st.sonGuncelle.run(simdi, simdi, k.id);
          st.okundu.run(k.id, ben, id, simdi);
          mesajBildir(k, r, ben, simdi);
          return reply.code(201).send({ message: mesajDis(st.mesaj.get(id), ben, k.id), replay: false });
        });
      } catch (hata) {
        gorselDosyalariniSil(config.uploadDir, foto.yol);
        throw hata;
      }
    },
  );

  app.get(
    "/conversations/:id/images/:anahtar",
    {
      preHandler: requireUser,
      schema: {
        params: {
          type: "object",
          required: ["id", "anahtar"],
          properties: { id: KIMLIK.properties.id, anahtar: { type: "string", pattern: "^[a-f0-9]{32}$" } },
        },
        querystring: { type: "object", properties: { boyut: { type: "string", enum: ["kucuk"] } } },
      },
    },
    async (req, reply) => {
      const { k } = konusmaAl(Number(req.params.id), req.user.id);
      const anahtar = req.params.anahtar;
      const m = ANAHTAR.test(anahtar) ? st.fotografBul.get(k.id, `yukleme/${anahtar}.webp`) : null;
      if (!m || m.hidden_at) throw notFound("Fotoğraf bulunamadı.");
      return fotografGonder(reply, config.uploadDir, anahtar, req.query?.boyut === "kucuk");
    },
  );

  app.post(
    "/conversations/:id/read",
    {
      preHandler: requireUser,
      schema: {
        params: KIMLIK,
        body: { type: "object", additionalProperties: false, properties: { lastMessageId: { type: "integer", minimum: 0, maximum: 1e15 } } },
      },
    },
    async (req) => {
      const ben = req.user.id;
      return transaction(db, () => {
        const { k } = konusmaAl(Number(req.params.id), ben);
        const enSon = st.sonMesajId.get(k.id).id;
        const okunan = Math.min(req.body?.lastMessageId ?? enSon, enSon);
        const simdi = nowIso();
        st.okundu.run(k.id, ben, okunan, simdi);
        if (okunan >= enSon) st.mesajBildirimleriniOku.run(simdi, ben, k.id);
        return { ok: true };
      });
    },
  );

  /* ---------- Teklifler (2026-12-23) ---------- */
  teklifUclari(app, {
    db, config, konusmaAl, yazmaDenetimi, anahtarTekrari,
    kimlik: KIMLIK,
    istemciAnahtari: ISTEMCI_ANAHTARI,
    mesajDis: (m, ben, konusmaId) => mesajDis(typeof m === "number" ? st.mesaj.get(m) : m, ben, konusmaId),
    /** Sunucunun yazdığı mesaj (teklif özeti, kabul); çağıranın işlemi içinde. Kimliği döner. */
    mesajYaz: (k, r, ben, clientKey, metin, simdi) => {
      if (st.gunlukMesaj.get(ben, nowIso(Date.parse(simdi) - 86400000)).n >= GUNLUK_MESAJ) {
        throw new AppError(429, "DAILY_LIMIT", "Bugün çok sayıda mesaj gönderdin. Yarın yeniden deneyebilirsin.");
      }
      const id = Number(st.mesajEkle.run(k.id, ben, clientKey, metin, 0, null, null, null, simdi).lastInsertRowid);
      st.sonGuncelle.run(simdi, simdi, k.id);
      st.okundu.run(k.id, ben, id, simdi);
      mesajBildir(k, r, ben, simdi);
      return id;
    },
  });

  /* ---------- Sohbeti temizle (2026-12-22) ----------
     Yalnız isteyenin görünümünden kalkar; mesajlar silinmez, karşı taraf görmeye devam eder. */
  app.post("/conversations/:id/clear", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const ben = req.user.id;
    return transaction(db, () => {
      const { k } = konusmaAl(Number(req.params.id), ben);
      const enSon = st.sonMesajId.get(k.id).id ?? 0;
      const simdi = nowIso();
      st.temizle.run(k.id, ben, enSon, simdi);
      if (enSon) { st.okundu.run(k.id, ben, enSon, simdi); st.mesajBildirimleriniOku.run(simdi, ben, k.id); }
      return { ok: true, clearedThrough: enSon };
    });
  });

  /* ---------- Engelleme ---------- */
  app.post("/conversations/:id/block", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const ben = req.user.id;
    return transaction(db, () => {
      const { k, r } = konusmaAl(Number(req.params.id), ben);
      const o = karsi(r, ben);
      if (st.engelle.run(ben, o, nowIso()).changes) {
        audit(db, { actorUserId: ben, action: "user.blocked", targetType: "user", targetId: o, metadata: { conversationId: k.id } });
      }
      return { conversation: konusmaDis(k, r, ben) };
    });
  });

  app.delete("/conversations/:id/block", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const ben = req.user.id;
    return transaction(db, () => {
      const { k, r } = konusmaAl(Number(req.params.id), ben);
      const o = karsi(r, ben);
      if (st.engelKaldir.run(ben, o).changes) {
        audit(db, { actorUserId: ben, action: "user.unblocked", targetType: "user", targetId: o });
      }
      return { conversation: konusmaDis(k, r, ben) };
    });
  });

  app.get("/me/blocks", { preHandler: requireUser }, async (req) => ({
    blocks: st.engellerim.all(req.user.id).map((b) => ({ id: b.id, name: ilkAd(b.display_name), createdAt: b.created_at })),
  }));

  app.delete("/me/blocks/:id", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    if (!st.engelSil.run(Number(req.params.id), req.user.id).changes) throw notFound("Engel bulunamadı.");
    audit(db, { actorUserId: req.user.id, action: "user.unblocked", targetType: "block", targetId: Number(req.params.id) });
    return { blocks: st.engellerim.all(req.user.id).map((b) => ({ id: b.id, name: ilkAd(b.display_name), createdAt: b.created_at })) };
  });

  /* ---------- Şikâyet ---------- */
  const NEDENLER = ["spam", "harassment", "scam", "off_platform_payment", "unsafe", "fake_review", "other"];
  app.post(
    "/reports",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 60 * 1000, keyGenerator: (req) => `sikayet:${req.user?.id ?? req.ip}` } },
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["targetType", "reason"],
          properties: {
            targetType: { type: "string", enum: ["user", "message", "review"] },
            rentalId: { type: "integer", minimum: 1, maximum: 1e15 },
            messageId: { type: "integer", minimum: 1, maximum: 1e15 },
            reviewId: { type: "integer", minimum: 1, maximum: 1e15 },
            reason: { type: "string", enum: NEDENLER },
            details: { type: "string", maxLength: 2000 },
          },
        },
      },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const b = req.body;
      const ayrinti = metinTemizle(b.details ?? "");
      if (ayrinti.length > 1000) throw new AppError(400, "VALIDATION", "Açıklama en çok 1000 karakter olabilir.", { details: "En çok 1000 karakter." });
      if (b.reason === "other" && ayrinti.length < 10) {
        throw new AppError(400, "VALIDATION", "\"Diğer\" seçtiysen ne olduğunu en az 10 karakterle anlat.", { details: "En az 10 karakter." });
      }
      return transaction(db, () => {
        let hedef; // { kullanici, kiralama, mesaj, yorum }
        if (b.targetType === "user") {
          const r = b.rentalId ? st.kiralama.get(b.rentalId) : null;
          if (!tarafMi(r, ben)) throw notFound("Kiralama bulunamadı.");
          hedef = { kullanici: karsi(r, ben), kiralama: r.id, mesaj: null, yorum: null };
        } else if (b.targetType === "message") {
          const m = b.messageId ? st.mesaj.get(b.messageId) : null;
          const k = m ? st.konusmaId.get(m.conversation_id) : null;
          if (!m || !tarafMi(k, ben) || m.sender_id === ben) throw notFound("Mesaj bulunamadı.");
          hedef = { kullanici: m.sender_id, kiralama: k.rental_id, mesaj: m.id, yorum: null };
        } else {
          const y = b.reviewId ? st.yorumId.get(b.reviewId) : null;
          if (!y || y.deleted_at || y.hidden_at || y.author_id === ben) throw notFound("Değerlendirme bulunamadı.");
          hedef = { kullanici: y.author_id, kiralama: y.rental_id, mesaj: null, yorum: y.id };
        }
        const var_ = st.acikSikayet.get(ben, b.targetType, hedef.kullanici, hedef.mesaj ?? 0, hedef.yorum ?? 0);
        if (var_) return { report: { id: var_.id, status: "open" }, replay: true };
        const simdi = nowIso();
        const id = Number(st.sikayetEkle.run(ben, b.targetType, hedef.kullanici, hedef.kiralama, hedef.mesaj, hedef.yorum,
          b.reason, ayrinti || null, simdi, simdi).lastInsertRowid);
        audit(db, { actorUserId: ben, action: "report.created", targetType: "report", targetId: id, metadata: { targetType: b.targetType, reason: b.reason } });
        return reply.code(201).send({ report: { id, status: "open" }, replay: false });
      });
    },
  );

  /* ---------- Değerlendirmeler ---------- */
  const yorumGovdesi = {
    type: "object",
    additionalProperties: false,
    properties: { rating: { type: "integer", minimum: 1, maximum: 5 }, body: { type: ["string", "null"], maxLength: 2000 } },
  };
  /** Yorum metni herkese açıktır: iletişim bilgisi her durumda gizlenir. */
  const yorumMetni = (v) => {
    if (v === null || v === undefined) return null;
    const t = metinTemizle(v);
    if (!t) return null;
    if (t.length < 10 || t.length > 1000) throw new AppError(400, "VALIDATION", "Yorum 10–1000 karakter olmalı ya da boş bırakılmalı.", { body: "10–1000 karakter." });
    if (uygunsuzMu(t)) throw new AppError(422, "CONTENT_NOT_ALLOWED", UYGUNSUZ_UYARISI, { body: UYGUNSUZ_UYARISI });
    return iletisimGizle(t).metin;
  };
  const yorumYanit = (r, ben) => ({ review: servis.kiralamaOzeti(r, ben, rolu(r, ben)).review });

  app.post(
    "/rentals/:id/review",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 1000, keyGenerator: (req) => `yorum:${req.user?.id ?? req.ip}` } },
      schema: { params: KIMLIK, body: { ...yorumGovdesi, required: ["rating"] } },
    },
    async (req, reply) => {
      const ben = req.user.id;
      const govde = yorumMetni(req.body.body);
      return transaction(db, () => {
        const r = st.kiralama.get(Number(req.params.id));
        if (!tarafMi(r, ben)) throw notFound("Kiralama bulunamadı.");
        if (st.yorum.get(r.id, ben)) throw new AppError(409, "ALREADY_REVIEWED", "Bu kiralama için değerlendirmeni zaten yazdın.");
        const son = servis.yorumSonu(r);
        if (son === null) throw new AppError(409, "NOT_REVIEWABLE", "Değerlendirme yalnız ödenmiş ve tamamlanmış kiralamada yazılabilir.");
        if (Date.now() >= son) throw new AppError(409, "REVIEW_WINDOW_CLOSED", "Bu kiralamanın değerlendirme süresi doldu.");
        const rol = rolu(r, ben);
        const simdi = nowIso();
        let id;
        try {
          id = Number(st.yorumEkle.run(r.id, ben, karsi(r, ben), rol === "renter" ? "renter_to_owner" : "owner_to_renter",
            req.body.rating, govde, simdi, simdi).lastInsertRowid);
        } catch (hata) {
          if (isConstraintError(hata)) throw new AppError(409, "NOT_REVIEWABLE", "Bu kiralama için değerlendirme yazılamaz.");
          throw hata;
        }
        st.bildir.run(karsi(r, ben), "review.received", JSON.stringify({ rentalId: r.id, listingId: r.listing_id, reviewId: id }), `review:${id}:received`, simdi);
        audit(db, { actorUserId: ben, action: "review.created", targetType: "review", targetId: id, metadata: { rentalId: r.id, rating: req.body.rating } });
        return reply.code(201).send(yorumYanit(r, ben));
      });
    },
  );

  app.patch(
    "/rentals/:id/review",
    { preHandler: requireUser, schema: { params: KIMLIK, body: { ...yorumGovdesi, minProperties: 1 } } },
    async (req) => {
      const ben = req.user.id;
      const yeniGovde = "body" in req.body ? yorumMetni(req.body.body) : undefined;
      return transaction(db, () => {
        const r = st.kiralama.get(Number(req.params.id));
        if (!tarafMi(r, ben)) throw notFound("Kiralama bulunamadı.");
        const y = st.yorum.get(r.id, ben);
        if (!y || y.deleted_at) throw notFound("Değerlendirme bulunamadı.");
        if (y.hidden_at) throw new AppError(409, "REVIEW_HIDDEN", "Bu değerlendirme ekip tarafından gizlendi; düzenlenemez.");
        if (Date.now() - Date.parse(y.created_at) >= DUZENLEME_SAATI * 3600000) {
          throw new AppError(409, "EDIT_WINDOW_CLOSED", `Değerlendirme yalnız yazıldıktan sonraki ${DUZENLEME_SAATI} saat içinde düzenlenebilir.`);
        }
        const simdi = nowIso();
        st.yorumDuzenle.run(req.body.rating ?? y.rating, yeniGovde === undefined ? y.body : yeniGovde, simdi, simdi, y.id);
        audit(db, { actorUserId: ben, action: "review.edited", targetType: "review", targetId: y.id });
        return yorumYanit(r, ben);
      });
    },
  );

  app.delete("/rentals/:id/review", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const ben = req.user.id;
    return transaction(db, () => {
      const r = st.kiralama.get(Number(req.params.id));
      if (!tarafMi(r, ben)) throw notFound("Kiralama bulunamadı.");
      const y = st.yorum.get(r.id, ben);
      if (!y || y.deleted_at) throw notFound("Değerlendirme bulunamadı.");
      const simdi = nowIso();
      st.yorumSil.run(simdi, simdi, y.id);
      audit(db, { actorUserId: ben, action: "review.deleted", targetType: "review", targetId: y.id });
      return yorumYanit(r, ben);
    });
  });

  app.get("/me/reviews", { preHandler: requireUser }, async (req) => {
    const ben = req.user.id;
    const simdiMs = Date.now();
    const dis = (y, kisi) => ({
      id: y.id,
      rentalId: y.rental_id,
      listingTitle: y.title,
      listingImage: y.kapak ? gorselSrc(y.kapak, { kucuk: true }) : null,
      person: ilkAd(y.display_name),
      avatar: y.konusma ? avatarSrc(y.avatar_path, y.konusma) : null,
      profileUrl: y.kisi_durum !== "active" ? null : y.konusma ? `profil.html?konusma=${y.konusma}` : kisi === "konu" ? `profil.html?yorum=${y.id}` : null,
      direction: y.direction,
      rating: y.rating,
      body: y.body,
      createdAt: y.created_at,
      editedAt: y.edited_at,
      ...(kisi === "yazar" ? { canEdit: servis.yorumDis(y, simdiMs).canEdit, hidden: y.hidden_at ? { reason: y.hidden_reason } : null } : {}),
    });
    const pencere = nowIso(simdiMs - 30 * 86400000);
    return {
      received: st.hakkimda.all(ben).map((y) => dis(y, "konu")),
      written: st.yazdiklarim.all(ben).map((y) => dis(y, "yazar")),
      pending: st.yorumBekleyen.all(ben, pencere).map((r) => ({
        rentalId: r.id,
        listingTitle: r.title,
        listingImage: r.kapak ? gorselSrc(r.kapak, { kucuk: true }) : null,
        person: ilkAd(st.ad.get(karsi(r, ben))?.display_name),
        role: rolu(r, ben),
        dueAt: nowIso(servis.yorumSonu(r)),
      })),
      summary: {
        asOwner: servis.ozet(ben, "renter_to_owner"),
        asRenter: servis.ozet(ben, "owner_to_renter"),
      },
    };
  });
}
