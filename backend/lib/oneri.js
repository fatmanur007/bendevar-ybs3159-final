/* =====================================================================
   Ücret ve depozito önerisi (backend/lib/oneri.js) · 2026-12-25
   ---------------------------------------------------------------------
   Yalnız bu sitedeki kayıtlar kullanılır; dışarıdan piyasa fiyatı alınmaz, sayı uydurulmaz.
   İlan ücretleri ile gerçekleşmiş kiralamalar ayrı ayrı verilir, hiçbir yerde karıştırılmaz.
   Veri yetmiyorsa öneri de yoktur. Son karar ilan sahibinindir; hiçbir alan kendiliğinden dolmaz.
   ===================================================================== */

import { kelimeler } from "./bolgeler.js";
import { beyanEdilenler } from "./ekipman.js";
import { gorselSrc } from "./gorsel.js";
import { ESKI_KARSILIK, KESFET_KATEGORILERI } from "./kesfet-kategori.js";

export const EN_AZ_BENZER = 3;
const EN_AZ_GERCEK = 5; // bundan az tamamlanmış kiralama tek tek kişileri ele verebilir ve ortalama sayılmaz
const EN_AZ_TALEP = 10;
const EN_AZ_HASAR = 10;
const EN_AZ_ORAN = 4;
export const YAS = Object.freeze({ "0-1": "1 yıldan yeni", "1-3": "1–3 yıl", "3-5": "3–5 yıl", "5+": "5 yıldan eski" });
const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };

/** Depozito oranları (eşya değerinin yüzdesi): düşük, dengeli, yüksek. Bu bir BendeVar kuralıdır, hasar istatistiği değildir. */
const ORAN = Object.freeze({ hassas: [15, 25, 40], olagan: [10, 20, 35] });
const HASSAS = Object.freeze(["foto-video", "oyun-sinema"]);
const UZUN_GUN = 14;
const UZUN_EK = 5;
const DEPOZITO_TAVAN_YUZDE = 50;
const DEPOZITO_TAVAN = 100_000_000;

const GENEL_SOZ = new Set(["seti", "takimi", "tam", "yeni", "buyuk", "kucuk", "kisilik", "icin", "ile", "adet", "parca", "ince", "uzun", "hafif", "sarjli", "elektrikli", "tasinabilir", "katlanir", "profesyonel"]);
const sozler = (m) => kelimeler(m ?? "").filter((x) => x.length > 3 && !GENEL_SOZ.has(x));
const ayniKok = (a, b) => { const n = Math.min(a.length, b.length); return a.slice(0, n) === b.slice(0, n) && Math.abs(a.length - b.length) < 4; };
const esit = (a, b) => Boolean(a && b) && kelimeler(a).join(" ") === kelimeler(b).join(" ");
const yuvarla = (kurus, adim) => Math.max(adim, Math.round(kurus / adim) * adim);
/** Sıralı dizide doğrusal ara değerli yüzdelik. */
export function yuzdelik(dizi, p) {
  const s = [...dizi].sort((a, b) => a - b);
  const k = (s.length - 1) * p;
  const alt = Math.floor(k);
  return s[alt] + (s[Math.min(alt + 1, s.length - 1)] - s[alt]) * (k - alt);
}
export const guvenDuzeyi = (n, dagilim) => {
  const d = Math.max(0, (n >= 15 ? 2 : n >= 6 ? 1 : 0) - (dagilim > 4 ? 1 : 0));
  return [{ key: "low", label: "Sınırlı" }, { key: "medium", label: "Orta" }, { key: "high", label: "Yüksek" }][d];
};
const kesfetSlug = (own, ust) => [ust, own].find((s) => KESFET_KATEGORILERI.some((k) => k.slug === s)) ?? ESKI_KARSILIK[own] ?? ESKI_KARSILIK[ust] ?? null;

export function oneriServisi(db) {
  const ayrinti = Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'listing_details'").get());
  const yayinda = db.prepare(`
    SELECT l.id, l.title, l.brand, l.model, l.description, l.condition, l.daily_price_kurus, l.deposit_kurus, l.public_district, c.slug AS own_slug, p.slug AS ust_slug,
           (SELECT v.value_kurus FROM listing_values v WHERE v.listing_id = l.id AND v.status = 'approved') AS deger, ${ayrinti ? "(SELECT d.age_band FROM listing_details d WHERE d.listing_id = l.id)" : "NULL"} AS yas,
           (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id LIMIT 1) AS kapak
      FROM listings l JOIN users u ON u.id = l.owner_id AND u.status = 'active' LEFT JOIN categories c ON c.id = l.category_id LEFT JOIN categories p ON p.id = c.parent_id
     WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.id <> ? AND l.owner_id <> ? AND l.daily_price_kurus > 0
       AND NOT EXISTS (SELECT 1 FROM listing_explore_hidden h WHERE h.listing_id = l.id)`);
  const slug = db.prepare("SELECT c.slug AS own, p.slug AS ust FROM categories c LEFT JOIN categories p ON p.id = c.parent_id WHERE c.id = ?");
  const kiralamalar = db.prepare(`SELECT r.listing_id, r.status, r.daily_price_kurus, r.created_at, l.public_district, c.slug AS own_slug, p.slug AS ust_slug,
           EXISTS (SELECT 1 FROM damage_reports d WHERE d.rental_id = r.id AND d.status <> 'withdrawn') AS hasar
      FROM rentals r JOIN listings l ON l.id = r.listing_id LEFT JOIN categories c ON c.id = l.category_id LEFT JOIN categories p ON p.id = c.parent_id
     WHERE r.created_at >= ?`);

  /** Benzer: aynı Keşfet kategorisi ve (aynı marka+model ya da başlıkta ortak ayırt edici söz). Kategori tek başına yetmez. */
  function benzerleriBul(l, kategori) {
    const s = sozler(l.title);
    const havuz = yayinda.all(l.id, l.owner_id).filter((x) => kesfetSlug(x.own_slug, x.ust_slug) === kategori);
    let liste = havuz.filter((x) => (esit(x.brand, l.brand) && esit(x.model, l.model)) || s.some((a) => sozler(x.title).some((b) => ayniKok(a, b))));
    const olcutler = [];
    // Daraltma yalnız geriye yeterli ilan kalıyorsa yapılır
    const daralt = (ad, uyar) => {
      const d = liste.filter(uyar);
      if (d.length >= EN_AZ_BENZER && d.length < liste.length) { liste = d; olcutler.push(ad); }
    };
    if (l.brand && l.model) daralt("aynı marka ve model", (x) => esit(x.brand, l.brand) && esit(x.model, l.model));
    if (l.condition) daralt(`durumu “${KONDISYON[l.condition]}”`, (x) => x.condition === l.condition);
    if (l.yas) daralt(`yaşı ${YAS[l.yas]}`, (x) => x.yas === l.yas);
    if (l.public_district) daralt(`${l.public_district} içinde`, (x) => x.public_district === l.public_district);
    return { havuz, liste, olcutler };
  }

  function ucret(l, deger, kategori, b, kira) {
    const { havuz, liste, olcutler } = b;
    const f = liste.map((x) => x.daily_price_kurus);
    const parca = beyanEdilenler(l.description).length;
    const reasons = [];
    let taban = null;
    let method = "none";
    let guven = null;
    if (liste.length >= EN_AZ_BENZER) {
      method = "similar";
      taban = [0.25, 0.5, 0.75].map((p) => yuzdelik(f, p));
      guven = guvenDuzeyi(f.length, Math.max(...f) / Math.min(...f));
      reasons.push(`Yayındaki ${f.length} benzer ilanın günlük ücretine bakıldı${olcutler.length ? ` (${olcutler.join(", ")})` : ""}.`, "Hızlı Kiralama alt çeyrek, Dengeli Fiyat orta değer, Premium Fiyat üst çeyrektir.");
      const p = yuzdelik(liste.map((x) => beyanEdilenler(x.description).length), 0.5);
      if (parca && p) reasons.push(parca > p ? `Pakette ${parca} parça var; benzer ilanların çoğunda daha az. Üst seçenekleri düşünebilirsin.` : parca < p ? `Pakette ${parca} parça var; benzer ilanların çoğunda daha fazla. Alt seçenekler daha uygun olabilir.` : `Paketteki parça sayısı (${parca}) benzer ilanlarla aynı düzeyde.`);
    } else if (deger) {
      const oran = havuz.filter((x) => x.deger).map((x) => x.daily_price_kurus / x.deger);
      if (oran.length >= EN_AZ_ORAN) {
        method = "value";
        taban = [0.25, 0.5, 0.75].map((p) => yuzdelik(oran, p) * deger);
        guven = guvenDuzeyi(0, 1);
        reasons.push(`Yeterli benzer ilan yok. Aynı kategoride değeri onaylı ${oran.length} ilanın ücret/değer oranı, yazdığın değere uygulandı.`);
      }
    }
    const SECENEK = [["fast", "Hızlı Kiralama", "Benzerlerinin çoğundan düşük bir ücret."], ["balanced", "Dengeli Fiyat", "Benzer ilanların ortasında."], ["premium", "Premium Fiyat", "Durumu ve donanımı iyi eşya için üst aralık."]];
    const gorulen = new Set();
    // Ücretler birbirine çok yakınsa aynı tutar iki adla gösterilmez; dengeli olan kalır
    const options = !taban ? [] : [1, 0, 2].map((i) => ({ key: SECENEK[i][0], label: SECENEK[i][1], hint: SECENEK[i][2], dailyPriceKurus: yuvarla(taban[i], 500), i }))
      .filter((o) => !gorulen.has(o.dailyPriceKurus) && gorulen.add(o.dailyPriceKurus)).sort((a, b2) => a.i - b2.i).map(({ i, ...o }) => o);
    const gercek = kira.filter((r) => r.status === "completed" && liste.some((x) => x.id === r.listing_id)).map((r) => r.daily_price_kurus);
    const talep = kira.filter((r) => kesfetSlug(r.own_slug, r.ust_slug) === kategori && (!l.public_district || r.public_district === l.public_district)).length;
    return {
      method, options, reasons,
      similarCount: liste.length,
      range: liste.length >= EN_AZ_BENZER ? { minKurus: Math.min(...f), maxKurus: Math.max(...f) } : null,
      // Yalnız bilgi: aynı kategori aynı tür eşya demek değildir, öneri sayılmaz
      categoryRange: !options.length && havuz.length >= EN_AZ_BENZER ? { count: havuz.length, minKurus: Math.min(...havuz.map((x) => x.daily_price_kurus)), maxKurus: Math.max(...havuz.map((x) => x.daily_price_kurus)) } : null,
      confidence: guven,
      sufficiency: options.length ? (method === "value" ? "Benzer ilan az; değer oranıyla tahmin edildi" : `${liste.length} benzer ilan bulundu`) : `Yetersiz: ${liste.length} benzer ilan var, en az ${EN_AZ_BENZER} gerekiyor`,
      similar: liste.slice(0, 6).map((x) => ({ id: x.id, title: x.title, condition: x.condition, dailyPriceKurus: x.daily_price_kurus, image: x.kapak ? gorselSrc(x.kapak, { kucuk: true }) : null })),
      realised: gercek.length >= EN_AZ_GERCEK ? { count: gercek.length, medianKurus: Math.round(yuzdelik(gercek, 0.5)) } : null,
      demand: talep >= EN_AZ_TALEP ? { requests: talep, days: 365, area: l.public_district ?? null } : null,
    };
  }

  function depozito(l, deger, degerOnayli, kategori, b, kira) {
    const hassas = HASSAS.includes(kategori);
    const uzun = l.max_days > UZUN_GUN;
    const benzer = b.liste.map((x) => x.deposit_kurus).filter((x) => x > 0);
    const reasons = [];
    let tutar = null;
    let method = "none";
    const tavan = deger ? Math.min(DEPOZITO_TAVAN, Math.floor((deger * DEPOZITO_TAVAN_YUZDE) / 100)) : DEPOZITO_TAVAN;
    if (deger) {
      method = "value";
      const oran = ORAN[hassas ? "hassas" : "olagan"].map((o) => o + (uzun ? UZUN_EK : 0));
      tutar = oran.map((o) => (deger * o) / 100);
      reasons.push(`${degerOnayli ? "Onaylanan" : "Yazdığın"} eşya değerinin %${oran[0]}, %${oran[1]} ve %${oran[2]} kadarı.`);
      reasons.push(hassas ? "Hassas elektronik için BendeVar'ın oranları biraz daha yüksektir. Bu bir kuraldır, hasar istatistiği değildir." : "Oranlar BendeVar'ın genel kuralıdır, hasar istatistiği değildir.");
      if (uzun) reasons.push(`İlanın ${UZUN_GUN} günden uzun kiralanabildiği için oranlara ${UZUN_EK} puan eklendi.`);
      if (benzer.length >= EN_AZ_BENZER) reasons.push(`Benzer ${benzer.length} ilanın depozitosu ortada ${Math.round(yuzdelik(benzer, 0.5) / 100).toLocaleString("tr-TR")} TL.`);
    } else if (benzer.length >= EN_AZ_BENZER) {
      method = "similar";
      tutar = [0.25, 0.5, 0.75].map((p) => yuzdelik(benzer, p));
      reasons.push(`Depozito isteyen ${benzer.length} benzer ilanın alt çeyreği, ortası ve üst çeyreği.`);
    }
    const parca = beyanEdilenler(l.description).length;
    if (tutar && parca > 3) reasons.push(`Pakette ${parca} ayrı parça var. Teslimde ve iadede hepsini birlikte sayın.`);
    const bitmis = kira.filter((r) => r.status === "completed" && kesfetSlug(r.own_slug, r.ust_slug) === kategori);
    const AD = [["low", "Düşük Depozito", "Kiracının kartında az tutar bloke olur; hasarda karşılığı da sınırlıdır."], ["balanced", "Dengeli Depozito", "İki tarafı da gözeten orta tutar."], ["high", "Yüksek Güvence", "Pahalı ya da kolay zarar gören eşya için. Bazı kiracılar bu tutarı bloke ettirmek istemeyebilir."]];
    const gorulen = new Set();
    return {
      method, reasons,
      options: !tutar ? [] : tutar.map((t, i) => ({ key: AD[i][0], label: AD[i][1], hint: AD[i][2], depositKurus: Math.min(yuvarla(t, deger && deger < 100_000 ? 500 : 5000), Math.floor(tavan / 100) * 100) }))
        .filter((o) => o.depositKurus > 0 && !gorulen.has(o.depositKurus) && gorulen.add(o.depositKurus)),
      needsValue: !deger && method === "none",
      similarCount: benzer.length,
      damage: bitmis.length >= EN_AZ_HASAR ? { completed: bitmis.length, reported: bitmis.filter((r) => r.hasar).length } : null,
    };
  }

  /** l: listings satırı. deger: formda yazan ya da kayıtlı eşya değeri (kuruş). */
  function hesapla(l, { deger = null, degerOnayli = false, yas = null, simdi = Date.now() } = {}) {
    const s = l.category_id ? slug.get(l.category_id) : null;
    const kategori = s ? kesfetSlug(s.own, s.ust) : null;
    const kisi = { ...l, title: l.title ?? "", yas };
    const b = kategori ? benzerleriBul(kisi, kategori) : { havuz: [], liste: [], olcutler: [] };
    const kira = kategori ? kiralamalar.all(new Date(simdi - 365 * 86_400_000).toISOString()) : [];
    return { price: ucret(kisi, deger, kategori, b, kira), deposit: depozito(kisi, deger, degerOnayli, kategori, b, kira) };
  }
  return { hesapla };
}
