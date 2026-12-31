/* =====================================================================
   İlan sayfası uçları (backend/routes/ilan.js) · P06
   ---------------------------------------------------------------------
   GET  /api/listings/:id           ilan ayrıntısı (kamusal alanlar)
   GET  /api/listings/:id/quote     seçilen tarihler için fiyat dökümü
   POST /api/listings/:id/reports   ilanı bildir (giriş + CSRF)
   GET  /api/listings/:id/owner     eşya sahibinin kamusal profili (2026-12-22; kullanıcı numarası yok)
   GET  /api/listings/:id/owner/avatar  sahibin profil fotoğrafı

   Durumlar: yayında → 200. Duraklatılmış / arşivlenmiş ya da sahibi
   askıdaki ilan → 410 LISTING_UNAVAILABLE. Taslak, kaldırılmış, silinmiş
   ya da hiç olmayan ilan → 404 (taslağın varlığı sızdırılmaz).

   Gizlilik: teslim adresi (private_addresses), sahibin e-postası ve
   kullanıcı numarası yanıtta YOKTUR. Konum yalnız semt adı + 2 ondalık.
   Takvimde yalnız kapalı aralıklar görünür; neden ya da kiracı bilgisi yok.
   ===================================================================== */

import { ekipmanServisi } from "../lib/ekipman.js";
import { gorselSrc } from "../lib/gorsel.js";
import { uyelikSql } from "../lib/iletisim.js";
import { kesfetKategorisi } from "../lib/kesfet-kategori.js";
import { haritaNoktasi, kusUcusuKm } from "../lib/bolgeler.js";
import { AppError, audit, notFound, nowIso } from "../lib/util.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { araliklariBirlestir, disFiyat, doluHatasi, fiyatDokumu, takvimSorgulari, tarihleriDenetle, tarihlerDolu } from "../lib/kiralama.js";
import { requireUser } from "../security.js";
import { yolAnahtari } from "../lib/gorsel.js";
import { fotografGonder } from "./iletisim.js";
import { asamaDis } from "../lib/kiralama-akis.js";
import { sadakatOkuyucu } from "../lib/sadakat.js";
import { degerlendir, kilitEtiketi, kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { yorumKonulari } from "../lib/yorum-analiz.js";

const KIMLIK = { type: "object", properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,15}$" } }, required: ["id"] };
const TAKVIM_GUN = 365;
const BILDIRIM_NEDENLERI = ["misleading", "prohibited", "unsafe", "wrong_category", "duplicate", "other"];

/** Hiç yayınlanmamış ya da yayından kaldırılmış: herkese "yok" (404). Duraklatılmış, arşivlenmiş, askıya alınmış: 410. */
export const GIZLI_DURUMLAR = ["draft", "pending_review", "rejected", "removed"];

export const yayinda = (l) => l.status === "published" && !l.deleted_at && l.owner_status === "active";

/** İlanı durumuna göre getirir ya da uygun hatayı fırlatır. */
export function ilanGetir(st, id) {
  const l = st.ilan.get(id);
  if (!l || l.deleted_at || GIZLI_DURUMLAR.includes(l.status) || l.owner_status === "deleted") throw notFound("Bu ilan bulunamadı.");
  if (!yayinda(l)) throw new AppError(410, "LISTING_UNAVAILABLE", "Bu ilan şu an kiralamaya açık değil.");
  return l;
}

export function ilanSorgulari(db) {
  return {
    ilan: db.prepare(`
      SELECT l.*, c.slug AS own_category_slug, coalesce(pc.slug, c.slug) AS category_slug, coalesce(pc.name, c.name) AS category_name,
             CASE WHEN pc.id IS NOT NULL THEN c.name END AS subcategory_name, u.status AS owner_status
        FROM listings l
        JOIN categories c ON c.id = l.category_id
        LEFT JOIN categories pc ON pc.id = c.parent_id
        JOIN users u ON u.id = l.owner_id
       WHERE l.id = ?`),
  };
}

/** Açıklamayı bölümlerine ayırır (demo ilanlarda "İçinde neler var:" ve "Güvenli kullanım:" paragrafları). */
export function aciklamaBolumleri(metin) {
  const sonuc = { about: [], contents: [], safety: null };
  for (const p of metin.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    if (p.startsWith("İçinde neler var:")) {
      sonuc.contents = p.slice("İçinde neler var:".length).replace(/\.$/, "").split(";").map((x) => x.trim()).filter(Boolean);
    } else if (p.startsWith("Güvenli kullanım:")) {
      sonuc.safety = p.slice("Güvenli kullanım:".length).trim();
    } else {
      sonuc.about.push(p);
    }
  }
  return sonuc;
}

const alanEtiketi = (mahalle, ilce) => (mahalle ? `${mahalle}, ${ilce}` : ilce);

export async function ilanDetayRoutes(app, { ctx }) {
  const { db, config } = ctx;
  const sinir = kiralamaSiniri(db);
  const ekipman = ekipmanServisi(db);
  const sadakat = sadakatOkuyucu(db);
  const st = {
    ...ilanSorgulari(db),
    ...takvimSorgulari(db),
    gorseller: db.prepare(`SELECT path, alt_text, width, height FROM listing_images
                            WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`),
    sahip: db.prepare(`SELECT p.display_name, p.district, p.neighborhood, p.avatar_path, ${uyelikSql("u")} AS created_at, u.is_demo,
                              (SELECT count(*) FROM listings x WHERE x.owner_id = u.id AND x.status = 'published' AND x.deleted_at IS NULL) AS yayinda
                         FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`),
    // Değerlendirmeler yalnız tamamlanmış kiralamalardan gelir (0004 tetikleyicisi). Uydurma yok.
    ilanYorumlari: db.prepare(`
      SELECT rv.id, rv.rating, rv.body, rv.is_demo, rv.created_at, rv.edited_at, p.display_name, p.avatar_path, au.status AS yazar_durum
        FROM reviews rv
        JOIN rentals r ON r.id = rv.rental_id
        LEFT JOIN users au ON au.id = rv.author_id
        LEFT JOIN profiles p ON p.user_id = rv.author_id
       WHERE r.listing_id = ? AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL
       ORDER BY rv.created_at DESC LIMIT 10`),
    ilanYorumOzeti: db.prepare(`
      SELECT count(*) AS n, avg(rv.rating) AS ort FROM reviews rv JOIN rentals r ON r.id = rv.rental_id
       WHERE r.listing_id = ? AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL`),
    sahipYorumSayisi: db.prepare(`SELECT count(*) AS n FROM reviews
                                   WHERE subject_user_id = ? AND direction = 'renter_to_owner' AND deleted_at IS NULL AND hidden_at IS NULL`),
    benzerler: db.prepare(`
      SELECT l.id, l.owner_id, l.title, l.daily_price_kurus, l.public_district, l.public_neighborhood, l.approx_lat, l.approx_lng, l.is_demo, l.brand,
             (SELECT display_name FROM profiles WHERE user_id = l.owner_id) AS sahip_ad,
             (SELECT count(*) FROM favorites f WHERE f.listing_id = l.id) AS favori_sayisi,
             (SELECT json_object('path', i.path, 'alt', i.alt_text, 'width', i.width, 'height', i.height)
                FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL
               ORDER BY i.sort_order, i.id LIMIT 1) AS image
        FROM listings l JOIN users u ON u.id = l.owner_id AND u.status = 'active'
        JOIN categories bc ON bc.id = l.category_id
       WHERE coalesce(bc.parent_id, bc.id) = (SELECT coalesce(parent_id, id) FROM categories WHERE id = ?) AND l.id <> ? AND l.status = 'published' AND l.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id)`),
    sinirAdaylari: db.prepare(`
      SELECT l.id, l.title, l.daily_price_kurus, l.public_district, l.public_neighborhood, v.value_kurus AS esya_degeri,
             (SELECT json_object('path', i.path, 'alt', i.alt_text) FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL
               ORDER BY i.sort_order, i.id LIMIT 1) AS image
        FROM listings l JOIN listing_values v ON v.listing_id = l.id AND v.status = 'approved'
        JOIN users u ON u.id = l.owner_id AND u.status = 'active' JOIN categories c ON c.id = l.category_id
       WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.id <> :ilan AND l.owner_id <> :kisi
         AND NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id)
       ORDER BY (l.category_id = :kategori) DESC,
                (coalesce(c.parent_id, c.id) = (SELECT coalesce(parent_id, id) FROM categories WHERE id = :kategori)) DESC, v.value_kurus DESC, l.id LIMIT 60`),
    ustKategoriler: db.prepare("SELECT slug, name FROM categories WHERE is_active = 1 AND parent_id IS NULL"),
    favoriSayisi: db.prepare("SELECT count(*) AS n FROM favorites WHERE listing_id = ?"),
    favori: db.prepare("SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?"),
    taleplerim: db.prepare(`SELECT * FROM rentals
                             WHERE listing_id = ? AND renter_id = ? AND status IN ('pending', 'approved', 'confirmed', 'in_progress')
                             ORDER BY start_date`),
    bildirimVar: db.prepare(`SELECT 1 FROM listing_reports WHERE listing_id = ? AND reporter_id = ? AND status IN ('open', 'reviewing')`),
    bildirimEkle: db.prepare(`INSERT INTO listing_reports (listing_id, reporter_id, reason, details, status, created_at, updated_at)
                              VALUES (?, ?, ?, ?, 'open', ?, ?)`),
  };

  /* ---------- Eşya sahibinin kamusal profili (2026-12-22) ----------
     Profil ilana bağlı açılır (/listings/:id/owner): kullanıcı numarası, e-posta ve adres yanıtta yok.
     Yalnız ad, semt, üyelik, doğrulama, seviye, yayındaki ilanlar ve yayımlanmış değerlendirmeler. */
  const pr = {
    profil: db.prepare(`SELECT u.id, ${uyelikSql("u")} AS created_at, u.email_verified_at, u.is_demo, p.display_name, p.bio, p.district, p.neighborhood, p.avatar_path
                          FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ? AND u.status = 'active'`),
    sayilar: db.prepare(`SELECT
        (SELECT count(*) FROM rentals WHERE owner_id = ?1 AND status = 'completed') AS verilen,
        (SELECT count(*) FROM rentals WHERE renter_id = ?1 AND status = 'completed') AS kiralanan,
        (SELECT count(*) FROM reviews WHERE author_id = ?1 AND deleted_at IS NULL) AS yazilan`),
    ilanlari: db.prepare(`
      SELECT l.id, l.title, l.daily_price_kurus, l.public_district, l.public_neighborhood, l.is_demo,
             (SELECT json_object('path', i.path, 'alt', i.alt_text, 'width', i.width, 'height', i.height)
                FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS image,
             (SELECT json_object('n', count(*), 'ort', avg(rv.rating)) FROM reviews rv JOIN rentals r ON r.id = rv.rental_id
               WHERE r.listing_id = l.id AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL) AS puan
        FROM listings l WHERE l.owner_id = ? AND l.status = 'published' AND l.deleted_at IS NULL ORDER BY l.published_at DESC LIMIT 24`),
    yorumlar: db.prepare(`
      SELECT rv.id, rv.rating, rv.body, rv.direction, rv.is_demo, rv.created_at, p.display_name, p.avatar_path, au.status AS yazar_durum, l.title
        FROM reviews rv JOIN rentals r ON r.id = rv.rental_id JOIN listings l ON l.id = r.listing_id
        LEFT JOIN users au ON au.id = rv.author_id
        LEFT JOIN profiles p ON p.user_id = rv.author_id
       WHERE rv.subject_user_id = ? AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL
       ORDER BY rv.created_at DESC LIMIT 30`),
    yorumOzet: db.prepare(`SELECT direction, count(*) AS n, avg(rating) AS ort FROM reviews
                            WHERE subject_user_id = ? AND deleted_at IS NULL AND hidden_at IS NULL GROUP BY direction`),
    konuYorumlari: db.prepare(`SELECT rating, body FROM reviews
                                WHERE subject_user_id = ? AND direction = ? AND body IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL
                                ORDER BY created_at DESC LIMIT 200`),
    // Yanıt süresi: karşı tarafın mesajından sonra sahibin ilk cevabına kadar geçen süre (son 180 gün).
    mesajlar: db.prepare(`
      SELECT m.conversation_id AS k, m.sender_id AS s, m.created_at AS t
        FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN rentals r ON r.id = c.rental_id
       WHERE ?1 IN (r.owner_id, r.renter_id) AND m.created_at > ?2
       ORDER BY m.conversation_id, m.id LIMIT 5000`),
  };
  // Değerlendirmeyi yazan kişi: profili değerlendirme numarasıyla açılır, kullanıcı numarası yanıtta yoktur
  const yazarSorgu = db.prepare("SELECT author_id FROM reviews WHERE id = ? AND deleted_at IS NULL AND hidden_at IS NULL");
  const yazarDis = (r) => (r.yazar_durum === "active"
    ? { url: `profil.html?yorum=${r.id}`, avatar: yolAnahtari(r.avatar_path) ? `/api/reviews/${r.id}/author/avatar?boyut=kucuk&v=${yolAnahtari(r.avatar_path).slice(0, 8)}` : null }
    : { url: null, avatar: null });
  const ilkAdi = (ad) => String(ad ?? "").replace(/\s*\(demo\)\s*$/, "").split(" ")[0] || "Bir komşu";
  const yuvarla1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

  function yanitIstatistigi(sahipId) {
    const sinir = new Date(Date.now() - 180 * 864e5).toISOString();
    const sureler = [];
    let sorulan = 0;
    let oncekiK = null;
    let bekleyen = null; // karşı tarafın cevapsız ilk mesajının zamanı
    for (const m of pr.mesajlar.all(sahipId, sinir)) {
      if (m.k !== oncekiK) { if (bekleyen) sorulan++; oncekiK = m.k; bekleyen = null; }
      if (m.s !== sahipId) { if (!bekleyen) bekleyen = m.t; }
      else if (bekleyen) { sorulan++; sureler.push((Date.parse(m.t) - Date.parse(bekleyen)) / 6e4); bekleyen = null; }
    }
    if (bekleyen) sorulan++;
    if (!sorulan) return null;
    sureler.sort((a, b) => a - b);
    const orta = sureler.length ? sureler[Math.floor(sureler.length / 2)] : null;
    return {
      responseRate: Math.round((sureler.length / sorulan) * 100),
      medianMinutes: orta === null ? null : Math.round(orta),
      sample: sorulan,
    };
  }

  /** Kamusal profil. adres: fotoğrafın sunulduğu yol; kişi numarası yanıta yazılmaz. */
  function kamuProfili(kisi, { ilanId = null, adres, yok }) {
    const p = pr.profil.get(kisi);
    if (!p) throw notFound(yok);
    const n = pr.sayilar.get(kisi);
    const puan = sadakat([kisi]).get(kisi);
    const ozet = Object.fromEntries(pr.yorumOzet.all(kisi).map((x) => [x.direction, x]));
    const sahipOlarak = ozet.renter_to_owner ?? { n: 0, ort: null };
    const kiraciOlarak = ozet.owner_to_renter ?? { n: 0, ort: null };
    const toplam = sahipOlarak.n + kiraciOlarak.n;
    const genelOrt = toplam ? ((sahipOlarak.ort ?? 0) * sahipOlarak.n + (kiraciOlarak.ort ?? 0) * kiraciOlarak.n) / toplam : null;
    return {
      owner: {
        listingId: ilanId,
        firstName: ilkAdi(p.display_name),
        bio: p.bio || null,
        avatar: p.avatar_path ? `${adres}/avatar?v=${yolAnahtari(p.avatar_path).slice(0, 8)}` : null,
        areaLabel: p.district ? alanEtiketi(p.neighborhood, p.district) : null,
        memberSince: p.created_at.slice(0, 7),
        emailVerified: p.is_demo === 1 ? null : Boolean(p.email_verified_at), // demo üyede doğrulama iddiası yok
        isDemo: p.is_demo === 1,
        level: puan.level,
        loyalty: puan,
        completedAsOwner: n.verilen,
        completedAsRenter: n.kiralanan,
        rating: { average: yuvarla1(genelOrt), count: toplam,
                  asOwner: { average: yuvarla1(sahipOlarak.ort), count: sahipOlarak.n },
                  asRenter: { average: yuvarla1(kiraciOlarak.ort), count: kiraciOlarak.n } },
        response: yanitIstatistigi(kisi),
        // Yorum metinlerinde anılan konular (backend/lib/yorum-analiz.js)
        topics: {
          asOwner: yorumKonulari(pr.konuYorumlari.all(kisi, "renter_to_owner"), "renter_to_owner"),
          asRenter: yorumKonulari(pr.konuYorumlari.all(kisi, "owner_to_renter"), "owner_to_renter"),
        },
      },
      listings: pr.ilanlari.all(kisi).map((x) => {
        const g = x.image ? JSON.parse(x.image) : null;
        const yp = JSON.parse(x.puan);
        return {
          id: x.id, title: x.title, dailyPriceKurus: x.daily_price_kurus,
          areaLabel: alanEtiketi(x.public_neighborhood, x.public_district),
          image: g ? { src: gorselSrc(g.path, { kucuk: true }), alt: g.alt, width: g.width, height: g.height } : null,
          rating: { count: yp.n, average: yuvarla1(yp.ort) },
          ownerFirstName: ilkAdi(p.display_name),
          ownerLoyalty: puan,
          isDemo: x.is_demo === 1,
        };
      }),
      reviews: pr.yorumlar.all(kisi).map((r) => ({
        id: r.id,
        author: ilkAdi(r.display_name),
        role: r.direction === "renter_to_owner" ? "renter" : "owner",
        rating: r.rating,
        body: r.body,
        listingTitle: r.title,
        createdAt: r.created_at.slice(0, 10),
        isDemo: r.is_demo === 1,
        profile: yazarDis(r),
      })),
    };
  }

  /* Mesajlaşma kiralama talebiyle açılır: bakan kişiyle arasında konuşma ya da kiralama varsa oraya bağlanır. */
  const ortakSohbet = db.prepare(`
    SELECT r.id AS kiralama, c.id AS konusma FROM rentals r LEFT JOIN conversations c ON c.rental_id = r.id
     WHERE (r.owner_id = ?1 AND r.renter_id = ?2) OR (r.owner_id = ?2 AND r.renter_id = ?1)
     ORDER BY c.id IS NULL, r.id DESC LIMIT 1`);
  function iletisimYolu(kisi, bakan) {
    if (!bakan) return { state: "guest", url: null };
    if (bakan.id === kisi) return { state: "self", url: "hesap.html#profil" };
    const o = ortakSohbet.get(kisi, bakan.id);
    if (!o) return { state: "none", url: null };
    return { state: "open", url: o.konusma ? `mesajlar.html?konusma=${o.konusma}` : `kiralama.html?id=${o.kiralama}` };
  }

  app.get("/listings/:id/owner", { schema: { params: KIMLIK } }, async (req) => {
    const l = ilanGetir(st, Number(req.params.id));
    return { ...kamuProfili(l.owner_id, { ilanId: l.id, adres: `/api/listings/${l.id}/owner`, yok: "Eşya sahibi bulunamadı." }), contact: iletisimYolu(l.owner_id, req.user) };
  });

  /* Mesajlaşılan kişinin profili: yalnız konuşmanın tarafı açar; gelen bilgi herkese açık profille aynıdır.
     Fotoğraf adresi /api/conversations/:id/avatar (backend/routes/iletisim.js). */
  const konusmaTaraf = db.prepare("SELECT r.owner_id, r.renter_id FROM conversations c JOIN rentals r ON r.id = c.rental_id WHERE c.id = ?");
  app.get("/conversations/:id/profile", { preHandler: requireUser, schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id), t = konusmaTaraf.get(id), ben = req.user.id;
    if (!t || (t.owner_id !== ben && t.renter_id !== ben)) throw notFound("Konuşma bulunamadı.");
    const kisi = t.owner_id === ben ? t.renter_id : t.owner_id;
    return { ...kamuProfili(kisi, { adres: `/api/conversations/${id}`, yok: "Bu kişinin hesabı artık açık değil." }), contact: { state: "open", url: `mesajlar.html?konusma=${id}` } };
  });

  /* Değerlendirmeyi yazanın profili: yalnız yayımlanmış değerlendirmenin, hesabı açık yazarı. Sahip profiliyle aynı kamusal alanlar. */
  function yazar(id) {
    const r = yazarSorgu.get(id);
    if (!r) throw notFound("Bu değerlendirme bulunamadı.");
    return r.author_id;
  }
  app.get("/reviews/:id/author", { schema: { params: KIMLIK } }, async (req) => {
    const id = Number(req.params.id);
    const kisi = yazar(id);
    return { ...kamuProfili(kisi, { adres: `/api/reviews/${id}/author`, yok: "Bu kişinin profili artık açık değil." }), contact: iletisimYolu(kisi, req.user) };
  });
  app.get("/reviews/:id/author/avatar", { schema: { params: KIMLIK } }, async (req, reply) => {
    const a = yolAnahtari(pr.profil.get(yazar(Number(req.params.id)))?.avatar_path);
    if (!a) throw notFound("Profil fotoğrafı yok.");
    return fotografGonder(reply, ctx.config.uploadDir, a, req.query?.boyut === "kucuk");
  });

  app.get("/listings/:id/owner/avatar", { schema: { params: KIMLIK } }, async (req, reply) => {
    const l = ilanGetir(st, Number(req.params.id));
    const a = yolAnahtari(pr.profil.get(l.owner_id)?.avatar_path);
    if (!a) throw notFound("Profil fotoğrafı yok.");
    return fotografGonder(reply, ctx.config.uploadDir, a, req.query?.boyut === "kucuk");
  });

  /** İlanın kiralama koşulu. Girişsizde yalnız kural; üyede kendi durumu, eksikleri ve kiralayabileceği alternatifler. */
  function sinirBilgisi(l, uye) {
    const p = sinir.politika();
    if (!p.enabled || uye?.id === l.owner_id) return null;
    const deger = sinir.deger(l.id);
    if (!uye) {
      const d = degerlendir({ points: 0, returns: 0, activeCount: 0, activeTotalKurus: 0, activeUnknown: 0 }, deger, p);
      return { state: d.state === "value" ? "value" : "guest", required: d.required, needsReview: d.needsReview };
    }
    const e = sinir.ekran(uye.id);
    const d = degerlendir(e.kisi, deger, p);
    const alternatif = d.state === "open" ? [] : st.sinirAdaylari.all({ ilan: l.id, kisi: uye.id, kategori: l.category_id })
      .filter((x) => degerlendir(e.kisi, x.esya_degeri, p).state === "open").slice(0, 3);
    return {
      ...d,
      label: kilitEtiketi(d),
      member: { points: e.kisi.points, returns: e.kisi.returns, identity: e.kisi.identity, activeCount: e.kisi.activeCount, activeTotalKurus: e.kisi.activeTotalKurus },
      alternatives: alternatif.map((x) => {
        const g = x.image ? JSON.parse(x.image) : null;
        return { id: x.id, title: x.title, dailyPriceKurus: x.daily_price_kurus, areaLabel: alanEtiketi(x.public_neighborhood, x.public_district),
                 image: g ? { src: gorselSrc(g.path, { kucuk: true }), alt: g.alt } : null };
      }),
    };
  }

  /* ---------- Ayrıntı ---------- */
  app.get("/listings/:id", { schema: { params: KIMLIK } }, async (req) => {
    const l = ilanGetir(st, Number(req.params.id));
    const bugun = bugunTR();
    const sahip = st.sahip.get(l.owner_id);
    const ozet = st.ilanYorumOzeti.get(l.id);
    const bolum = aciklamaBolumleri(l.description);

    const benzerler = st.benzerler
      .all(l.category_id, l.id)
      .map((b) => ({ b, d: l.approx_lat !== null && b.approx_lat !== null ? kusUcusuKm(l.approx_lat, l.approx_lng, b.approx_lat, b.approx_lng) : Infinity }))
      .sort((x, y) => x.d - y.d || x.b.id - y.b.id)
      .slice(0, 4);
    const puanlar = sadakat([l.owner_id, ...benzerler.map((x) => x.b.owner_id)]);
    const benzer = benzerler
      .map(({ b, d }) => {
        const g = b.image ? JSON.parse(b.image) : null;
        return {
          id: b.id,
          title: b.title,
          brand: b.brand ?? null,
          favoriteCount: b.favori_sayisi,
          dailyPriceKurus: b.daily_price_kurus,
          areaLabel: alanEtiketi(b.public_neighborhood, b.public_district),
          distanceKm: Number.isFinite(d) ? Math.round(d * 10) / 10 : null,
          image: g ? { src: gorselSrc(g.path, { kucuk: true }), alt: g.alt, width: g.width, height: g.height } : null,
          ownerFirstName: ilkAdi(b.sahip_ad),
          ownerLoyalty: puanlar.get(b.owner_id),
          isDemo: b.is_demo === 1,
        };
      });

    let viewer = null;
    if (req.user) {
      viewer = {
        isOwner: req.user.id === l.owner_id,
        favorite: Boolean(st.favori.get(req.user.id, l.id)),
        reported: Boolean(st.bildirimVar.get(l.id, req.user.id)),
        requests: st.taleplerim.all(l.id, req.user.id).map((r) => ({
          id: r.id, start: r.start_date, end: r.end_date, days: r.days, status: r.status, ...asamaDis(r), totalKurus: r.total_kurus, createdAt: r.created_at,
        })),
      };
    }

    return {
      listing: {
        id: l.id,
        title: l.title,
        category: kesfetKategorisi(new Map(st.ustKategoriler.all().map((k) => [k.slug, k])), l.own_category_slug, { slug: l.category_slug, name: l.category_name }),
        subcategory: l.subcategory_name ?? null,
        brand: l.brand,
        model: l.model,
        rules: l.rules,
        favoriteCount: st.favoriSayisi.get(l.id).n,
        condition: l.condition,
        about: bolum.about,
        contents: bolum.contents,
        equipment: ekipman?.kiraciyaOzet(l) ?? null,
        safety: bolum.safety,
        dailyPriceKurus: l.daily_price_kurus,
        depositKurus: l.deposit_kurus,
        currency: "TRY",
        minDays: l.min_days,
        maxDays: l.max_days,
        delivery: { pickup: l.delivery_pickup === 1, byOwner: l.delivery_by_owner === 1, radiusKm: l.delivery_radius_km },
        area: {
          city: l.public_city,
          district: l.public_district,
          neighborhood: l.public_neighborhood,
          label: alanEtiketi(l.public_neighborhood, l.public_district),
        },
        approx: l.approx_lat === null ? null : haritaNoktasi(l.public_district, l.public_neighborhood, l.id, { lat: l.approx_lat, lng: l.approx_lng }),
        images: st.gorseller.all(l.id).map((g) => ({ src: gorselSrc(g.path), alt: g.alt_text, width: g.width, height: g.height })),
        publishedAt: l.published_at,
        isDemo: l.is_demo === 1,
      },
      owner: sahip
        ? {
            displayName: sahip.display_name,
            areaLabel: sahip.district ? alanEtiketi(sahip.neighborhood, sahip.district) : null,
            memberSince: sahip.created_at.slice(0, 7),
            publishedListings: sahip.yayinda,
            reviewCount: st.sahipYorumSayisi.get(l.owner_id).n,
            loyalty: puanlar.get(l.owner_id),
            isDemo: sahip.is_demo === 1,
            avatar: sahip.avatar_path ? `/api/listings/${l.id}/owner/avatar?boyut=kucuk&v=${yolAnahtari(sahip.avatar_path).slice(0, 8)}` : null,
            profileUrl: `profil.html?ilan=${l.id}`,
          }
        : null,
      reviews: {
        count: ozet.n,
        average: ozet.n ? Math.round(ozet.ort * 10) / 10 : null,
        items: st.ilanYorumlari.all(l.id).map((r) => ({
          id: r.id, // P10: bildirmek için
          edited: Boolean(r.edited_at),
          author: r.display_name ? r.display_name.split(" ")[0] : "Bir kullanıcı",
          rating: r.rating,
          body: r.body,
          createdAt: r.created_at.slice(0, 10),
          isDemo: r.is_demo === 1,
          profile: yazarDis(r),
        })),
      },
      calendar: {
        from: bugun,
        to: gunEkle(bugun, TAKVIM_GUN),
        unavailable: araliklariBirlestir(st.kapali.all({ id: l.id, bas: bugun, bit: gunEkle(bugun, TAKVIM_GUN), simdi: nowIso() })),
      },
      similar: benzer,
      limit: sinirBilgisi(l, req.user),
      viewer,
    };
  });

  /* ---------- Fiyat dökümü ---------- */
  app.get(
    "/listings/:id/quote",
    { schema: { params: KIMLIK }, config: { rateLimit: { max: 240, timeWindow: 60 * 1000 } } },
    async (req) => {
      const l = ilanGetir(st, Number(req.params.id));
      const q = req.query ?? {};
      const bas = typeof q.start === "string" ? q.start : "";
      const bit = typeof q.end === "string" ? q.end : "";
      const gun = tarihleriDenetle(l, bas, bit, bugunTR());
      if (tarihlerDolu(st, l.id, bas, bit)) throw doluHatasi();
      return { start: bas, end: bit, quote: disFiyat(fiyatDokumu(l, gun, config.commissionRateBp)) };
    },
  );

  /* ---------- İlan bildir ---------- */
  app.post(
    "/listings/:id/reports",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 10, timeWindow: 60 * 60 * 1000, keyGenerator: (req) => `rapor:${req.user?.id ?? req.ip}` } },
      schema: {
        params: KIMLIK,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["reason"],
          properties: { reason: { type: "string", maxLength: 40 }, details: { type: ["string", "null"], maxLength: 2000 } },
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id);
      const l = st.ilan.get(id);
      // Duraklatılmış ilan da bildirilebilir; taslak ve kaldırılmış ilan yokmuş gibi davranır.
      if (!l || l.deleted_at || GIZLI_DURUMLAR.includes(l.status)) throw notFound("Bu ilan bulunamadı.");
      if (l.owner_id === req.user.id) throw new AppError(403, "OWN_LISTING", "Kendi ilanını bildiremezsin.");
      const f = {};
      if (!BILDIRIM_NEDENLERI.includes(req.body.reason)) f.reason = "Bir neden seç.";
      const ayrinti = typeof req.body.details === "string" ? req.body.details.trim().replace(/[ \t]+/g, " ") : "";
      if (ayrinti.length > 1000) f.details = "Açıklama en çok 1000 karakter olabilir.";
      if (req.body.reason === "other" && !ayrinti) f.details = "\"Başka bir sorun\" seçtiysen kısaca açıkla.";
      if (Object.keys(f).length) throw new AppError(400, "VALIDATION", "Bazı alanlar eksik ya da hatalı.", f);
      if (st.bildirimVar.get(id, req.user.id)) {
        throw new AppError(409, "ALREADY_REPORTED", "Bu ilanı zaten bildirdin. Bildirimin incelenmeyi bekliyor.");
      }
      const simdi = nowIso();
      const sonuc = st.bildirimEkle.run(id, req.user.id, req.body.reason, ayrinti || null, simdi, simdi);
      // Denetim kaydına açıklama metni yazılmaz
      audit(db, { actorUserId: req.user.id, action: "listing.reported", targetType: "listing", targetId: id, metadata: { reason: req.body.reason } });
      return reply.code(201).send({ report: { id: Number(sonuc.lastInsertRowid), status: "open" } });
    },
  );
}
