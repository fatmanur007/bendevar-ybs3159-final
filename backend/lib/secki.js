/* =====================================================================
   Kiralanabilir ilan seçkisi (backend/lib/secki.js) · 2026-12-25
   ---------------------------------------------------------------------
   Ana sayfadaki "Bugün müsait", galeri konseptleri, kiralama planı ve sezon
   kampanyaları aynı soruyu sorar: "Bu ilan bu günlerde gerçekten kiralanabilir mi?"
   Cevap yalnız burada hesaplanır ve kayıtlardan okunur:
   - ilan yayında, silinmemiş, sahibi etkin, Keşfet'te gizlenmemiş (galeri, sahnedeki eşyanın
     Keşfet'te karşılığı yoksa yayındaki öteki ilanlara da bakar: kesfetDisi);
   - kiralama sınırı açıksa eşya değeri ekipçe onaylı (onaysız ilana talep gönderilemez);
   - istenen günlerde onaylı/süren kiralama ya da sahibin kapattığı gün yok;
   - süre ilanın en az/en çok gün kuralına uyuyor;
   - giriş yapan kişinin kendi ilanı değil.
   Yalnız kamusal alanlar döner: adres, soyadı ve kiracı bilgisi yoktur.
   ===================================================================== */

import { kelimeler } from "./bolgeler.js";
import { gorselSrc } from "./gorsel.js";
import { eskiSluglar } from "./kesfet-kategori.js";
import { ENGELLEYEN } from "./kiralama-akis.js";
import { kiralamaSiniri } from "./kiralama-siniri.js";
import { sadakatOkuyucu } from "./sadakat.js";
import { bugunTR, gunEkle } from "./tarih.js";
import { nowIso } from "./util.js";

export const SERIT_GUN = 7;
const yuvarla1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

/** "hali yikama" gibi bir arama sözünün bütün kelimeleri başlıkta (ek almış hâliyle) geçiyor mu?
    Üç harf ve altı aynen aranır: "sup", "süpürge" ile eşleşmesin. */
function sozGecer(baslik, soz) {
  return kelimeler(soz).every((s) => baslik.some((k) => (s.length > 3 ? k.startsWith(s) : k === s)));
}

/** Eşleşme kuralı: { sozler, haric, altlar }. Başlık sözle ya da ilan alt kategoriyle tutar; hariç sözü olan ilan girmez. */
export function kuralaUyar(kural, ilan) {
  const k = kelimeler(ilan.title);
  if (kural.haric?.some((s) => sozGecer(k, s))) return false;
  return Boolean(kural.sozler?.some((s) => sozGecer(k, s)) || kural.altlar?.includes(ilan.own_slug));
}

const servisler = new WeakMap();
export function seckiServisi(db) {
  let s = servisler.get(db);
  if (!s) servisler.set(db, (s = kur(db)));
  return s;
}

function kur(db) {
  const sinir = kiralamaSiniri(db);
  const sadakat = sadakatOkuyucu(db);
  const st = {
    ilanlar: db.prepare(`
      SELECT l.id, l.title, l.brand, l.model, l.condition, l.daily_price_kurus, l.deposit_kurus, l.min_days, l.max_days,
             l.owner_id, l.public_district, l.public_neighborhood, d.display_order,
             EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id) AS gizli,
             c.slug AS own_slug, coalesce(pc.slug, c.slug) AS category_slug, coalesce(pc.name, c.name) AS category_name,
             p.display_name, CASE WHEN u.is_demo = 1 THEN NULL ELSE u.email_verified_at IS NOT NULL END AS eposta_onayli,
             (SELECT ev.value_kurus FROM listing_values ev WHERE ev.listing_id = l.id AND ev.status = 'approved') AS deger,
             (SELECT json_object('path', i.path, 'alt', i.alt_text, 'width', i.width, 'height', i.height) FROM listing_images i
               WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS gorsel,
             (SELECT json_object('n', count(*), 'ort', avg(rv.rating)) FROM reviews rv JOIN rentals rr ON rr.id = rv.rental_id
               WHERE rr.listing_id = l.id AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL) AS puan,
             (SELECT json_object('n', count(*), 'ort', avg(rv.rating)) FROM reviews rv JOIN rentals rr ON rr.id = rv.rental_id
               WHERE rr.owner_id = l.owner_id AND rv.direction = 'renter_to_owner' AND rv.deleted_at IS NULL AND rv.hidden_at IS NULL) AS sahip_puan,
             (SELECT count(*) FROM rentals r WHERE r.owner_id = l.owner_id AND r.status = 'completed') AS sahip_tamam
        FROM listings l
        JOIN categories c ON c.id = l.category_id AND c.is_active = 1
        LEFT JOIN categories pc ON pc.id = c.parent_id
        JOIN users u ON u.id = l.owner_id AND u.status = 'active'
        LEFT JOIN profiles p ON p.user_id = l.owner_id
        LEFT JOIN demo_catalog_items d ON d.listing_id = l.id
       WHERE l.status = 'published' AND l.deleted_at IS NULL
       ORDER BY coalesce(d.display_order, 9.5), l.id`),
    dolu: db.prepare(`
      SELECT b.listing_id AS id, b.start_date AS bas, b.end_date AS bit FROM availability_blocks b WHERE b.end_date > :bugun
      UNION ALL
      SELECT r.listing_id, r.start_date, r.end_date FROM rentals r WHERE ${ENGELLEYEN} AND r.end_date > :bugun
      ORDER BY 1, 2`),
  };

  /** Yayındaki ve talep gönderilebilen bütün ilanlar; her birinde dolu aralıkları (yalnız tarih). */
  function kiralanabilir({ kisi = null, bugun = bugunTR(), kesfetDisi = false } = {}) {
    const dolu = new Map();
    for (const a of st.dolu.all({ bugun, simdi: nowIso() })) {
      if (!dolu.has(a.id)) dolu.set(a.id, []);
      dolu.get(a.id).push(a);
    }
    const degerGerekli = sinir.politika().enabled;
    return st.ilanlar.all()
      .filter((l) => (kesfetDisi || !l.gizli) && l.owner_id !== kisi && l.daily_price_kurus && l.gorsel && (!degerGerekli || l.deger))
      .map((l) => ({ ...l, dolu: dolu.get(l.id) ?? [] }));
  }

  const bosMu = (l, bas, bit) => !l.dolu.some((a) => a.bas < bit && bas < a.bit);
  /** Seçilen günler için durum: uygun mu, değilse neden. Tarih yoksa null. */
  function durum(l, bas, bit, gun) {
    if (!bas) return null;
    if (gun < l.min_days) return { ok: false, reason: `En az ${l.min_days} gün kiralanır` };
    if (gun > l.max_days) return { ok: false, reason: `En çok ${l.max_days} gün kiralanır` };
    return bosMu(l, bas, bit) ? { ok: true, reason: null } : { ok: false, reason: "Bu günlerde dolu" };
  }

  /** Bugün teslim alınıp ilanın en kısa süresi kadar kiralanabilen ilanlar. */
  function bugunMusait({ kisi = null, bugun = bugunTR() } = {}) {
    return kiralanabilir({ kisi, bugun })
      .filter((l) => bosMu(l, bugun, gunEkle(bugun, l.min_days)))
      .map((l) => ({
        ...l,
        // Bugünden başlayan boşluğun ilk dolu günü; bir yıl içinde dolu gün yoksa null
        doluyaKadar: l.dolu.find((a) => a.bas > bugun)?.bas ?? null,
        serit: Array.from({ length: SERIT_GUN }, (_, i) => { const g = gunEkle(bugun, i); return { date: g, free: bosMu(l, g, gunEkle(g, 1)) }; }),
      }));
  }

  const alan = (l) => (l.public_neighborhood ? `${l.public_neighborhood}, ${l.public_district}` : l.public_district);
  /** Herkese gösterilebilen kart bilgisi. */
  function dis(l) {
    const g = JSON.parse(l.gorsel);
    const p = JSON.parse(l.puan);
    const sp = JSON.parse(l.sahip_puan);
    return {
      id: l.id, title: l.title, brand: l.brand, category: { slug: l.category_slug, name: l.category_name }, condition: l.condition,
      dailyPriceKurus: l.daily_price_kurus, depositKurus: l.deposit_kurus, minDays: l.min_days, maxDays: l.max_days,
      areaLabel: alan(l),
      image: { src: gorselSrc(g.path, { kucuk: true }), alt: g.alt, width: g.width, height: g.height },
      rating: { count: p.n, average: yuvarla1(p.ort) },
      owner: {
        firstName: (l.display_name ?? "").split(" ")[0] || null,
        rating: { count: sp.n, average: yuvarla1(sp.ort) },
        completedRentals: l.sahip_tamam,
        loyalty: sadakat([l.owner_id]).get(l.owner_id),
        emailVerified: l.eposta_onayli === null ? null : l.eposta_onayli === 1, // demo üyede doğrulama iddiası yok
      },
    };
  }

  const kategoride = (l, slug) => l.category_slug === slug || eskiSluglar([slug]).includes(l.own_slug);
  return { kiralanabilir, bugunMusait, durum, bosMu, dis, kategoride };
}
