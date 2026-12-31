/* =====================================================================
   İlan arama uçları (backend/routes/listings.js) · P05
   ---------------------------------------------------------------------
   GET /api/areas            semt listesi (öneri kutusu için, tek seferde)
   GET /api/favorites/counts ekrandaki ilanların favori sayıları (en çok 50)
   GET /api/listings         arama: metin, bölge/konum + yarıçap, kategori,
                             fiyat, tarih (müsaitlik), kondisyon, teslim,
                             sıralama, sayfa

   Gizlilik:
   - Yanıtta yalnız KAMUSAL alanlar var: semt adı ve 2 ondalığa yuvarlanmış
     koordinat. Teslim adresi (private_addresses) bu dosyada hiç sorgulanmaz.
   - Arama başlangıç noktası (cihaz konumu) sunucuda da 2 ondalığa
     yuvarlanır, saklanmaz ve günlüğe yazılmaz (app.js yalnız yolu yazar).
   - Uzaklık kuş uçuşudur, yol mesafesi değildir.

   Müsaitlik: [başlangıç, bitiş) yarı açık aralık. Onaylı/süren kiralama
   ya da sahibin kapattığı günlerle kesişen ilan elenir; kiralama süresi
   ilanın en az/en çok gün kuralına uymuyorsa da elenir. Tarih yoksa
   müsaitlik "bilinmiyor" döner, kesin müsaitlik iddia edilmez.
   ===================================================================== */

import { gorselSrc } from "../lib/gorsel.js";
import { BOLGELER, bolgeBul, disBolge, haritaNoktasi, kelimeler, kusUcusuKm, yuvarla2 } from "../lib/bolgeler.js";
import { eskiSluglar, kesfetKategorisi } from "../lib/kesfet-kategori.js";
import { degerlendir, kilitEtiketi, kiralamaSiniri } from "../lib/kiralama-siniri.js";
import { sadakatOkuyucu } from "../lib/sadakat.js";
import { authRequired, nowIso, validationError } from "../lib/util.js";
import { ENGELLEYEN } from "../lib/kiralama-akis.js";
import { bugunTR, gecerliTarih, gunFarki } from "../lib/tarih.js";

export const SAYFA_BOYUTU = 12;
const YARICAPLAR = new Set([1, 5, 10, 25]);
const KONDISYONLAR = ["new", "like_new", "good", "fair"];
const TESLIMLER = ["pickup", "owner"];
const SIRALAR = ["relevance", "price_asc", "price_desc", "distance"];
const EN_UZUN_ARALIK_GUN = 365;

export { bugunTR };

function liste(deger, izinli) {
  if (deger === undefined || deger === "") return [];
  return String(deger).split(",").map((x) => x.trim()).filter((x) => izinli.includes(x));
}

/** Sorgu dizgisini doğrular ve sade bir ölçüt nesnesine çevirir. Hatalar alan alan döner. */
export function olcutleriOku(q, { kategoriSluglari, bugun }) {
  const f = {};
  const o = {};
  const tekDeger = (k) => (Array.isArray(q[k]) ? q[k][0] : q[k]);

  const metin = tekDeger("q");
  o.q = typeof metin === "string" ? metin.trim().replace(/\s+/g, " ").slice(0, 60) : "";

  const alan = tekDeger("area");
  o.bolge = null;
  if (alan) {
    o.bolge = bolgeBul(alan);
    if (!o.bolge) f.area = "Bu semt listede yok.";
  }

  const lat = tekDeger("lat");
  const lng = tekDeger("lng");
  o.cihaz = null;
  if (lat !== undefined || lng !== undefined) {
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
      f.lat = "Konum geçersiz.";
    } else {
      o.cihaz = { lat: yuvarla2(la), lng: yuvarla2(ln) };
    }
  }

  const yaricap = tekDeger("radiusKm");
  o.yaricap = null;
  if (yaricap !== undefined && yaricap !== "") {
    const r = Number(yaricap);
    if (!YARICAPLAR.has(r)) f.radiusKm = "Yarıçap 1, 5, 10 ya da 25 km olabilir.";
    else o.yaricap = r;
  }

  o.kategoriler = liste(tekDeger("category"), kategoriSluglari);
  if (tekDeger("category") && !o.kategoriler.length) f.category = "Bu kategori yok.";

  for (const [anahtar, ad] of [["minPrice", "enAz"], ["maxPrice", "enCok"]]) {
    const v = tekDeger(anahtar);
    o[ad] = null;
    if (v === undefined || v === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100000) f[anahtar] = "Fiyat 0 ile 100.000 TL arasında tam sayı olmalı.";
    else o[ad] = n;
  }
  if (o.enAz !== null && o.enCok !== null && o.enAz > o.enCok) f.maxPrice = "En yüksek fiyat, en düşükten küçük olamaz.";

  const bas = tekDeger("start");
  const bit = tekDeger("end");
  o.bas = null;
  o.bit = null;
  if (bas || bit) {
    if (!bas || !bit) f[bas ? "end" : "start"] = "Alış ve iade tarihini birlikte seç.";
    else if (!gecerliTarih(bas)) f.start = "Alış tarihi geçersiz.";
    else if (!gecerliTarih(bit)) f.end = "İade tarihi geçersiz.";
    else if (bas < bugun) f.start = "Alış tarihi bugünden önce olamaz.";
    else if (bit <= bas) f.end = "İade, alıştan en az bir gün sonra olmalı.";
    else if (gunFarki(bas, bit) > EN_UZUN_ARALIK_GUN) f.end = "En çok 365 günlük aralık seçilebilir.";
    else {
      o.bas = bas;
      o.bit = bit;
    }
  }

  o.kondisyonlar = liste(tekDeger("condition"), KONDISYONLAR);
  if (tekDeger("condition") && !o.kondisyonlar.length) f.condition = "Kondisyon geçersiz.";
  o.teslimler = liste(tekDeger("delivery"), TESLIMLER);
  if (tekDeger("delivery") && !o.teslimler.length) f.delivery = "Teslim yöntemi geçersiz.";

  const sira = tekDeger("sort") || "relevance";
  o.sira = SIRALAR.includes(sira) ? sira : null;
  if (!o.sira) f.sort = "Sıralama geçersiz.";

  // Belirli ilanlar (favoriler görünümü): virgülle en çok 50 kimlik
  const ids = tekDeger("ids");
  o.kimlikler = null;
  if (ids !== undefined && ids !== "") {
    const parca = String(ids).split(",");
    const sayilar = parca.map(Number);
    if (parca.length > 50 || !sayilar.every((n) => Number.isInteger(n) && n > 0)) f.ids = "İlan listesi geçersiz.";
    else o.kimlikler = [...new Set(sayilar)];
  }

  const sayfa = tekDeger("page");
  o.sayfa = 1;
  if (sayfa !== undefined && sayfa !== "") {
    const n = Number(sayfa);
    if (!Number.isInteger(n) || n < 1 || n > 1000) f.page = "Sayfa geçersiz.";
    else o.sayfa = n;
  }

  // Başlangıç noktası: cihaz konumu, yoksa seçilen semtin merkezi
  o.baslangic = o.cihaz
    ? { type: "device", label: "Konumun", lat: o.cihaz.lat, lng: o.cihaz.lng }
    : o.bolge
      ? { type: "area", label: o.bolge.etiket, slug: o.bolge.slug, lat: o.bolge.lat, lng: o.bolge.lng }
      : null;
  if (o.yaricap && !o.baslangic) f.radiusKm = "Yarıçap için önce bir semt ya da konum seç.";
  if (o.sira === "distance" && !o.baslangic) f.sort = "Mesafeye göre sıralamak için önce bir semt ya da konum seç.";

  if (Object.keys(f).length) throw validationError(f);
  return o;
}

// Bir sorgu kelimesi bir ilan kelimesiyle aynı kökten mi? ("cadiri" ~ "cadir"; ana sayfadaki kuralla aynı)
function kokEslesir(s, k) {
  return k.startsWith(s) || (k.length >= 4 && s.startsWith(k));
}

/* ---------- Yazım hatasına dayanıklı eşleşme (2026-12-23) ----------
   Yalnız tam eşleşme HİÇ sonuç vermeyince denenir; bulunan sonuçlar sayfada "bunu mu demek istedin" diye
   açıkça belirtilir. Üç harften kısa kelimelerde denenmez. */

/** İki kelime arasındaki harf farkı (ekleme, silme, değiştirme, yan yana yer değiştirme). */
function harfFarki(a, b) {
  let eski2 = [];
  let eski = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const yeni = [i];
    for (let j = 1; j <= b.length; j++) {
      yeni[j] = Math.min(eski[j] + 1, yeni[j - 1] + 1, eski[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) yeni[j] = Math.min(yeni[j], eski2[j - 2] + 1);
    }
    eski2 = eski;
    eski = yeni;
  }
  return eski[b.length];
}
/** Kelime k'ya yeterince yakınsa farkı, değilse null. Yarım yazılmış kelime için k'nın başı da denenir. */
function yakinlikFarki(s, k) {
  if (s.length < 4 || k.length < 3) return null;
  const sinir = s.length >= 8 ? 2 : 1;
  const bas = k.length > s.length ? [k.slice(0, s.length), k.slice(0, s.length + 1)] : [];
  const fark = Math.min(...[k, ...bas].map((x) => harfFarki(s, x)));
  return fark <= sinir ? fark : null;
}
/** Sorgudaki her kelimeyi katalogdaki en yakın kelimeye çevirir; karşılığı olmayan kelime varsa null. */
function sorguDuzelt(sorgu, satirlar) {
  const sozluk = new Map(); // sade → katalogdaki yazılışı
  for (const r of satirlar) {
    for (const metin of [r.title, r.category_name, r.subcategory_name, r.search_terms, r.brand]) {
      for (const parca of String(metin ?? "").split(/[^\p{L}\p{N}]+/u)) {
        const [k] = kelimeler(parca);
        if (k && !sozluk.has(k)) sozluk.set(k, parca.toLocaleLowerCase("tr"));
      }
    }
  }
  let degisti = false;
  const sonuc = [];
  for (const s of sorgu) {
    let enIyi = null;
    for (const [k, yazilis] of sozluk) {
      if (kokEslesir(s, k)) { enIyi = { fark: 0, yazilis: k.startsWith(s) && k.length > s.length + 2 ? s : yazilis }; break; }
      const fark = yakinlikFarki(s, k);
      if (fark === null) continue;
      const tam = harfFarki(s, k); // eşit yakınlıkta en kısa, eksiz yazılış seçilir (çadır, "çadırı" değil)
      if (!enIyi || fark < enIyi.fark || (fark === enIyi.fark && tam < enIyi.tam)) enIyi = { fark, tam, yazilis };
    }
    if (!enIyi) return null;
    if (enIyi.fark) degisti = true;
    sonuc.push(enIyi.yazilis);
  }
  return degisti ? sonuc.join(" ") : null;
}
const dizinKelimeleri = (r) => kelimeler(`${r.title} ${r.brand ?? ""} ${r.model ?? ""} ${r.category_name} ${r.subcategory_name ?? ""} ${r.description.split("\n\n")[0]} ${r.public_district} ${r.public_neighborhood ?? ""} ${r.search_terms ?? ""}`);
const sorguyaUyar = (sorgu, r) => { const dizin = dizinKelimeleri(r); return sorgu.every((s) => dizin.some((k) => kokEslesir(s, k))); };
const BOS_OLCUT = { kimlikler: null, kategoriler: null, eskiler: "[]", enAz: null, enCok: null, kondisyonlar: null, elden: 0, getirir: 0, bas: null, bit: null, gun: null };

export async function listingRoutes(app, { ctx }) {
  const { db } = ctx;
  const sinir = kiralamaSiniri(db);

  // Aramada süzgeç üst kategoriyledir; alt kategorideki ilan üst kategorisiyle bulunur (P07).
  // Keşfet kategorisi istenirse önceki kategorilerdeki karşılıkları da gelir (lib/kesfet-kategori.js).
  const ustKategoriler = db.prepare("SELECT slug, name FROM categories WHERE is_active = 1 AND parent_id IS NULL");

  // Elle yazılmış ve sabit SQL: ölçütler parametre olarak bağlanır, kullanıcı girdisi SQL'e eklenmez.
  const adaylar = db.prepare(`
    SELECT l.id, l.title, l.description, l.condition, l.daily_price_kurus, l.deposit_kurus,
           l.min_days, l.max_days, l.delivery_pickup, l.delivery_by_owner,
           l.public_city, l.public_district, l.public_neighborhood, l.approx_lat, l.approx_lng,
           l.is_demo, l.published_at, l.brand, l.model, c.slug AS own_category_slug,
           d.display_order, d.search_terms, l.owner_id,
           (SELECT ev.value_kurus FROM listing_values ev WHERE ev.listing_id = l.id AND ev.status = 'approved') AS esya_degeri,
           coalesce(pc.slug, c.slug) AS category_slug, coalesce(pc.name, c.name) AS category_name,
           CASE WHEN pc.id IS NOT NULL THEN c.name END AS subcategory_name,
           (SELECT json_object('path', i.path, 'alt', i.alt_text, 'width', i.width, 'height', i.height)
              FROM listing_images i
             WHERE i.listing_id = l.id AND i.deleted_at IS NULL
             ORDER BY i.sort_order, i.id LIMIT 1) AS image,
           (SELECT count(*) FROM favorites fv WHERE fv.listing_id = l.id) AS favori_sayisi,
           (SELECT display_name FROM profiles WHERE user_id = l.owner_id) AS sahip_ad,
           (SELECT json_object('n', count(*), 'ort', avg(rv.rating)) FROM reviews rv JOIN rentals rr ON rr.id = rv.rental_id
             WHERE rr.listing_id = l.id AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL) AS puan
      FROM listings l
      JOIN categories c ON c.id = l.category_id AND c.is_active = 1
      LEFT JOIN categories pc ON pc.id = c.parent_id
      JOIN users u ON u.id = l.owner_id AND u.status = 'active'
      LEFT JOIN demo_catalog_items d ON d.listing_id = l.id
     WHERE l.status = 'published' AND l.deleted_at IS NULL
       -- Gizlenen ilan yalnız kimliğiyle istenince döner (hesaptaki favoriler)
       AND (:kimlikler IS NOT NULL OR NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id))
       AND (:kimlikler IS NULL OR l.id IN (SELECT value FROM json_each(:kimlikler)))
       AND (:kategoriler IS NULL OR coalesce(pc.slug, c.slug) IN (SELECT value FROM json_each(:kategoriler))
            OR c.slug IN (SELECT value FROM json_each(:eskiler)))
       AND (:enAz IS NULL OR l.daily_price_kurus >= :enAz * 100)
       AND (:enCok IS NULL OR l.daily_price_kurus <= :enCok * 100)
       AND (:kondisyonlar IS NULL OR l.condition IN (SELECT value FROM json_each(:kondisyonlar)))
       AND (:elden = 0 AND :getirir = 0 OR (:elden = 1 AND l.delivery_pickup = 1) OR (:getirir = 1 AND l.delivery_by_owner = 1))
       AND (:bas IS NULL OR (
             :gun BETWEEN l.min_days AND l.max_days
             AND NOT EXISTS (SELECT 1 FROM rentals r
                              WHERE r.listing_id = l.id AND ${ENGELLEYEN}
                                AND r.start_date < :bit AND :bas < r.end_date)
             AND NOT EXISTS (SELECT 1 FROM availability_blocks b
                              WHERE b.listing_id = l.id AND b.start_date < :bit AND :bas < b.end_date)))
     ORDER BY l.id`);

  // 2026-12-23: kartta "bugün müsait" ya da ilk boş gün, diğer fotoğraflar ve favori sayısı (yalnız görünen sayfa için)
  const st = {
    dolu: db.prepare(`SELECT b.start_date AS bas, b.end_date AS bit FROM availability_blocks b WHERE b.listing_id = :id AND b.end_date > :bugun
                      UNION ALL SELECT r.start_date, r.end_date FROM rentals r WHERE r.listing_id = :id AND ${ENGELLEYEN} AND r.end_date > :bugun ORDER BY 1`),
    gorseller: db.prepare("SELECT path FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id LIMIT 4"),
    favoriSayilari: db.prepare(`SELECT l.id, (SELECT count(*) FROM favorites f WHERE f.listing_id = l.id) AS n FROM listings l
                                 WHERE l.id IN (SELECT value FROM json_each(?)) AND l.status = 'published' AND l.deleted_at IS NULL`),
  };
  const sadakat = sadakatOkuyucu(db);
  /** Bugünden başlayarak kesintisiz dolu günleri atlar; ilk boş gün (YYYY-MM-DD). */
  function ilkBosGun(id, bugun) {
    let gun = bugun;
    for (const a of st.dolu.all({ id, bugun, simdi: nowIso() })) if (a.bas <= gun && gun < a.bit) gun = a.bit;
    return gun;
  }

  // Favori sayıları: açık sayfalar belirli aralıklarla yalnız ekrandaki ilanları sorar. Kimin eklediği dönmez.
  app.get("/favorites/counts", { config: { rateLimit: { max: 240, timeWindow: 60 * 1000 } } }, async (req, reply) => {
    const ham = String((Array.isArray(req.query?.ids) ? req.query.ids[0] : req.query?.ids) ?? "");
    const ids = ham.split(",").map(Number);
    if (!ham || ids.length > 50 || !ids.every((n) => Number.isInteger(n) && n > 0)) throw validationError({ ids: "İlan listesi geçersiz." });
    reply.header("cache-control", "no-store");
    return { counts: Object.fromEntries(st.favoriSayilari.all(JSON.stringify(ids)).map((r) => [r.id, r.n])) };
  });

  app.get("/areas", async (req, reply) => {
    reply.header("cache-control", "public, max-age=3600");
    return { areas: BOLGELER.map(disBolge), note: "Koordinatlar semt merkezinin yaklaşık konumudur." };
  });

  app.get(
    "/listings",
    { config: { rateLimit: { max: 240, timeWindow: 60 * 1000 } } },
    async (req) => {
      const kurulu = new Map(ustKategoriler.all().map((k) => [k.slug, k]));
      const o = olcutleriOku(req.query ?? {}, { kategoriSluglari: [...kurulu.keys()], bugun: bugunTR() });
      const olcut = {
        kimlikler: o.kimlikler ? JSON.stringify(o.kimlikler) : null,
        kategoriler: o.kategoriler.length ? JSON.stringify(o.kategoriler) : null,
        eskiler: JSON.stringify(eskiSluglar(o.kategoriler)),
        enAz: o.enAz,
        enCok: o.enCok,
        kondisyonlar: o.kondisyonlar.length ? JSON.stringify(o.kondisyonlar) : null,
        elden: o.teslimler.includes("pickup") ? 1 : 0,
        getirir: o.teslimler.includes("owner") ? 1 : 0,
        bas: o.bas,
        simdi: nowIso(),
        bit: o.bit,
        gun: o.bas ? gunFarki(o.bas, o.bit) : null,
      };
      // Kiralama sınırı: girişli üyede her ilanın durumu; istenirse yalnız kiralayabilecekleri. Karar yine sunucuda, talepte verilir.
      const kural = req.user ? sinir.ekran(req.user.id) : null;
      const sinirDurumu = (r) => (kural && r.owner_id !== req.user.id ? degerlendir(kural.kisi, r.esya_degeri, kural.politika) : null);
      const yalnizUygun = [].concat(req.query?.rentable ?? [])[0] === "1" && sinir.politika().enabled;
      if (yalnizUygun && !req.user) throw authRequired();
      const suzulmus = (liste) => (yalnizUygun ? liste.filter((r) => sinirDurumu(r)?.state === "open") : liste);
      const satirlar = suzulmus(adaylar.all(olcut));

      let sorgu = kelimeler(o.q);
      let duzeltme = null;
      if (sorgu.length && !satirlar.some((r) => sorguyaUyar(sorgu, r))) {
        // Düzeltme bütün yayındaki ilanlara bakar: süzgeç yüzünden boşsa kelime zaten doğrudur
        const tumu = adaylar.all({ ...BOS_OLCUT, simdi: nowIso() });
        if (!tumu.some((r) => sorguyaUyar(sorgu, r))) duzeltme = sorguDuzelt(sorgu, tumu);
        if (duzeltme) sorgu = kelimeler(duzeltme);
      }
      const suz = (liste) => liste.flatMap((r) => {
        let puan = 0;
        if (sorgu.length) {
          const baslik = kelimeler(r.title);
          if (!sorguyaUyar(sorgu, r)) return [];
          puan = sorgu.filter((s) => baslik.some((k) => kokEslesir(s, k))).length;
        }
        let uzaklik = null;
        if (o.baslangic && r.approx_lat !== null) {
          uzaklik = kusUcusuKm(o.baslangic.lat, o.baslangic.lng, r.approx_lat, r.approx_lng);
          if (o.yaricap && uzaklik > o.yaricap) return [];
        } else if (o.yaricap) {
          return []; // konumu olmayan ilan yarıçap aramasına giremez
        }
        return [{ r, puan, uzaklik }];
      });
      const sonuc = suz(satirlar);
      // Tarih seçiliyse: aynı ölçütlere uyan ama o günlerde dolu olan (ya da süre kuralına uymayan) ilan sayısı
      const uygunDegil = o.bas ? suz(suzulmus(adaylar.all({ ...olcut, bas: null, bit: null, gun: null }))).length - sonuc.length : 0;

      const fiyat = (a) => a.r.daily_price_kurus;
      const yakinlik = (a) => a.uzaklik ?? Number.POSITIVE_INFINITY;
      const esit = (x, y) => (x === y ? 0 : x - y); // iki konumsuz ilan: Infinity - Infinity = NaN olmasın
      /* Varsayılan sıra (G03, G04): aranan kelime başlıkta geçen önce; konum seçiliyse seçilen mahalle, sonra uzaklık;
         konum yoksa ve uzaklık eşitse favori sayısı çok olan, o da eşitse yeni yayınlanan. Mesafe sırasında da seçilen
         mahalle önce gelir; fiyat sırasına karışmaz. */
      const secilen = o.cihaz ? null : o.bolge?.mahalle ?? null;
      const mahallede = (a) => (secilen && a.r.public_neighborhood === secilen && a.r.public_district === o.bolge.ilce ? 0 : 1);
      const sirala = {
        relevance: (a, b) => b.puan - a.puan || mahallede(a) - mahallede(b) || esit(yakinlik(a), yakinlik(b)) ||
          b.r.favori_sayisi - a.r.favori_sayisi || (b.r.published_at ?? "").localeCompare(a.r.published_at ?? "") || b.r.id - a.r.id,
        price_asc: (a, b) => fiyat(a) - fiyat(b) || a.r.id - b.r.id,
        price_desc: (a, b) => fiyat(b) - fiyat(a) || a.r.id - b.r.id,
        distance: (a, b) => mahallede(a) - mahallede(b) || esit(yakinlik(a), yakinlik(b)) || a.r.id - b.r.id,
      }[o.sira];
      sonuc.sort(sirala);

      const toplam = sonuc.length;
      const sayfaSayisi = Math.max(1, Math.ceil(toplam / SAYFA_BOYUTU));
      const sayfa = sonuc.slice((o.sayfa - 1) * SAYFA_BOYUTU, o.sayfa * SAYFA_BOYUTU);

      const puanlar = sadakat(sayfa.map((x) => x.r.owner_id));
      return {
        items: sayfa.map(({ r, uzaklik }) => ({
          ...disIlan(r, uzaklik, Boolean(o.bas), kurulu),
          ownerLoyalty: puanlar.get(r.owner_id), // eşya sahibinin sadakat puanı; değerlendirme puanı değildir
          images: st.gorseller.all(r.id).map((g) => gorselSrc(g.path, { kucuk: true })),
          freeFrom: ilkBosGun(r.id, bugunTR()),
          lock: (() => { const d = sinirDurumu(r); return d && kilitEtiketi(d); })(),
        })),
        limits: kural && { limitKurus: kural.ozet.limitKurus, remainingKurus: kural.ozet.remainingKurus, identity: kural.ozet.identity, onlyRentable: yalnizUygun },
        total: toplam,
        page: o.sayfa,
        pageSize: SAYFA_BOYUTU,
        pageCount: sayfaSayisi,
        origin: o.baslangic,
        // Seçilen mahallenin kendi ilan sayısı: sıfırsa sayfa en yakın ilanları gösterdiğini söyler
        neighborhood: secilen ? { name: secilen, count: sonuc.filter((a) => mahallede(a) === 0).length } : null,
        radiusKm: o.yaricap,
        dates: o.bas ? { start: o.bas, end: o.bit, days: gunFarki(o.bas, o.bit), unavailable: uygunDegil } : null,
        correction: duzeltme && toplam ? duzeltme : null, // yazım düzeltilerek arandıysa kullanılan kelimeler
        distanceNote: o.baslangic ? "Uzaklıklar kuş uçuşudur; yol mesafesi değildir." : null,
      };
    },
  );

  // Arama kutusu önerileri: en çok 3 kategori ve 5 ilan. Yalnız kamusal alanlar döner; sorgu saklanmaz.
  app.get(
    "/search/suggest",
    { config: { rateLimit: { max: 240, timeWindow: 60 * 1000 } } },
    async (req) => {
      const q = String((Array.isArray(req.query?.q) ? req.query.q[0] : req.query?.q) ?? "").trim().slice(0, 60);
      let sorgu = kelimeler(q);
      if (!sorgu.length || sorgu.join("").length < 2) return { items: [], categories: [], correction: null };
      const kurulu = new Map(ustKategoriler.all().map((k) => [k.slug, k]));
      const tumu = adaylar.all({ ...BOS_OLCUT, simdi: nowIso() });
      let uyan = tumu.filter((r) => sorguyaUyar(sorgu, r));
      let duzeltme = null;
      if (!uyan.length) {
        duzeltme = sorguDuzelt(sorgu, tumu);
        if (duzeltme) { sorgu = kelimeler(duzeltme); uyan = tumu.filter((r) => sorguyaUyar(sorgu, r)); }
      }
      const baslikta = (r) => { const b = kelimeler(r.title); return sorgu.filter((s) => b.some((k) => kokEslesir(s, k))).length; };
      uyan = uyan.map((r) => ({ r, puan: baslikta(r) }))
        .sort((a, b) => b.puan - a.puan || (a.r.display_order ?? 1e6) - (b.r.display_order ?? 1e6) || a.r.id - b.r.id).map((x) => x.r);
      const sayim = new Map();
      for (const r of tumu) {
        const k = kesfetKategorisi(kurulu, r.own_category_slug, { slug: r.category_slug, name: r.category_name });
        sayim.set(k.slug, { ...k, count: (sayim.get(k.slug)?.count ?? 0) + 1 });
      }
      const kategoriler = [...sayim.values()].filter((k) => { const ad = kelimeler(k.name); return sorgu.every((s) => ad.some((x) => x.startsWith(s))); }).slice(0, 3);
      return {
        items: uyan.slice(0, 5).map((r) => {
          const g = r.image ? JSON.parse(r.image) : null;
          return { id: r.id, title: r.title, areaLabel: r.public_neighborhood ? `${r.public_neighborhood}, ${r.public_district}` : r.public_district,
                   dailyPriceKurus: r.daily_price_kurus, image: g ? gorselSrc(g.path, { kucuk: true }) : null, isDemo: r.is_demo === 1 };
        }),
        categories: kategoriler.map((k) => ({ slug: k.slug, name: k.name, count: k.count })),
        correction: duzeltme && uyan.length ? duzeltme : null,
      };
    },
  );
}

/** Kamusal ilan özeti. Sahip kimliği, teslim adresi ve hassas koordinat YOKTUR. */
function disIlan(r, uzaklik, tarihVar, kurulu) {
  const gorsel = r.image ? JSON.parse(r.image) : null;
  const paragraflar = r.description.split("\n\n");
  return {
    id: r.id,
    title: r.title,
    summary: paragraflar[0],
    description: r.description,
    category: kesfetKategorisi(kurulu, r.own_category_slug, { slug: r.category_slug, name: r.category_name }),
    subcategory: r.subcategory_name ?? null,
    brand: r.brand ?? null,
    model: r.model ?? null,
    favoriteCount: r.favori_sayisi,
    condition: r.condition,
    dailyPriceKurus: r.daily_price_kurus,
    depositKurus: r.deposit_kurus,
    currency: "TRY",
    minDays: r.min_days,
    maxDays: r.max_days,
    delivery: { pickup: r.delivery_pickup === 1, byOwner: r.delivery_by_owner === 1 },
    area: {
      city: r.public_city,
      district: r.public_district,
      neighborhood: r.public_neighborhood,
      label: r.public_neighborhood ? `${r.public_neighborhood}, ${r.public_district}` : r.public_district,
    },
    approx: r.approx_lat === null ? null : haritaNoktasi(r.public_district, r.public_neighborhood, r.id, { lat: r.approx_lat, lng: r.approx_lng }),
    distanceKm: uzaklik === null ? null : Math.round(uzaklik * 10) / 10,
    availability: tarihVar ? "available" : "unknown",
    image: gorsel ? { src: gorselSrc(gorsel.path, { kucuk: true }), alt: gorsel.alt, width: gorsel.width, height: gorsel.height } : null,
    isDemo: r.is_demo === 1,
    // 2026-12-22: kartta puan ve sahibin adı (yalnız ilk ad)
    rating: (() => { const p = r.puan ? JSON.parse(r.puan) : { n: 0 }; return { count: p.n, average: p.n ? Math.round(p.ort * 10) / 10 : null }; })(),
    ownerFirstName: String(r.sahip_ad ?? "").replace(/\s*\(demo\)\s*$/, "").split(" ")[0] || null,
  };
}

