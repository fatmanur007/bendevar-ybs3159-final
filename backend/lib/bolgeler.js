/* =====================================================================
   Semt listesi ve yakınlık hesabı (backend/lib/bolgeler.js) · P05
   ---------------------------------------------------------------------
   - Arama kutusundaki semt önerileri bu listeden gelir; dış adres servisi
     yoktur. (OpenStreetMap'in Nominatim servisi "yazdıkça öneri" kullanımını
     kurallarında yasaklıyor.)
   - Koordinatlar ilçe ya da mahallenin YAKLAŞIK merkezidir: elle girildi,
     2 ondalık (~1 km) hassasiyette, resmî bir veri setiyle doğrulanmadı.
     Yayından önce resmî mahalle listesi ve sınır verisiyle değiştirilmeli
     (docs/v2/p05-arama.md › Bilinen sınırlar).
   - Burada kişisel veri yoktur: yalnız kamusal yer adları.
   ===================================================================== */

/** Türkçe büyük/küçük harf ve aksanlardan bağımsız karşılaştırma için sadeleştirir. */
export function sadeMetin(metin) {
  return String(metin ?? "")
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (h) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" })[h])
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function kelimeler(metin) {
  return sadeMetin(metin).split(" ").filter(Boolean);
}

const IL = "Balıkesir";
const ILCE = "Bandırma";
// Hizmet alanı (2026-12-22, kullanıcı kararı): Bandırma ve merkez mahalleleri.
// Koordinatlar: her mahallenin Türkçe Vikipedi sayfasındaki konum (ör. tr.wikipedia.org/wiki/Paşabayır,_Bandırma),
// 4 ondalık. Mahalle merkezinin yaklaşık noktasıdır, sınır verisi değildir; resmî kaynakla doğrulanmadı.
const MERKEZ = [40.3542, 27.9725];
const MAHALLELER = [
  ["100. Yıl", 40.3413, 27.9978], ["17 Eylül", 40.3465, 27.9794], ["600 Evler", 40.3246, 27.9825], ["Ayyıldız", 40.353, 27.941],
  ["Bentbaşı", 40.3502, 27.9711], ["Çalışkanlar", 40.3557, 27.9304], ["Çınarlı", 40.3546, 27.9822], ["Dere", 40.3517, 27.9692],
  ["Günaydın", 40.3545, 27.9739], ["Hacı Yusuf", 40.3595, 27.9794], ["Haydar Çavuş", 40.3532, 27.9707], ["İhsaniye", 40.3493, 27.9862],
  ["Kayacık", 40.3467, 28.0064], ["Levent", 40.3591, 27.9956], ["Paşabayır", 40.3477, 27.9657], ["Paşakent", 40.3454, 27.9509],
  ["Paşakonak", 40.3407, 27.9597], ["Paşamescit", 40.3561, 27.9765], ["Sunullah", 40.3462, 27.9719], ["Yenimahalle", 40.344, 27.9403],
];

// [ilçe, mahalle | null, enlem, boylam]  — mahalle null ise kayıt ilçenin kendisidir.
const HAM = [[ILCE, null, ...MERKEZ], ...MAHALLELER.map(([m, lat, lng]) => [ILCE, m, lat, lng])];

// Eski (İstanbul) bölge adresleri: önceki kayıtlarda ve testlerde geçen slug'lar Bandırma karşılığına çözülür.
// Öneri listesinde ve serbest metin eşleştirmede görünmezler.
const ESKI_HAM = [
  ["Kadıköy", null], ["Kadıköy", "Caferağa"], ["Kadıköy", "Moda"], ["Kadıköy", "Fenerbahçe"], ["Kadıköy", "Göztepe"],
  ["Kadıköy", "Kozyatağı"], ["Kadıköy", "Acıbadem"], ["Üsküdar", null], ["Üsküdar", "Kuzguncuk"], ["Üsküdar", "Altunizade"],
  ["Ataşehir", null], ["Maltepe", null], ["Beşiktaş", null], ["Beşiktaş", "Ortaköy"], ["Beşiktaş", "Levent"], ["Beşiktaş", "Etiler"],
  ["Şişli", null], ["Şişli", "Teşvikiye"], ["Şişli", "Mecidiyeköy"], ["Beyoğlu", null], ["Beyoğlu", "Cihangir"], ["Fatih", "Balat"],
  ["Sarıyer", null], ["Sarıyer", "Emirgan"], ["Sarıyer", "Tarabya"], ["Bakırköy", null], ["Bakırköy", "Ataköy"], ["Bakırköy", "Yeşilköy"],
];

function slugYap(...parcalar) {
  return parcalar.filter(Boolean).map((p) => sadeMetin(p).replace(/ /g, "-")).join("-");
}

export const BOLGELER = Object.freeze(
  HAM.map(([ilce, mahalle, lat, lng]) =>
    Object.freeze({
      slug: slugYap(ilce, mahalle),
      tur: mahalle ? "mahalle" : "ilce",
      ad: mahalle ?? ilce,
      etiket: mahalle ? `${mahalle}, ${ilce}` : `${ilce} (ilçe)`,
      il: IL,
      ilce,
      mahalle,
      lat,
      lng,
      arama: sadeMetin(`${mahalle ?? ""} ${ilce}`),
    }),
  ),
);

const SLUG_DIZINI = new Map(BOLGELER.map((b) => [b.slug, b]));
{
  const mahalleler = BOLGELER.filter((b) => b.mahalle);
  let n = 0;
  for (const [ilce, mahalle] of ESKI_HAM) {
    const slug = slugYap(ilce, mahalle);
    if (!SLUG_DIZINI.has(slug)) SLUG_DIZINI.set(slug, mahalle ? mahalleler[n++ % mahalleler.length] : BOLGELER[0]);
  }
}

export function bolgeBul(slug) {
  return typeof slug === "string" ? (SLUG_DIZINI.get(slug) ?? null) : null;
}

/** Serbest metni (ör. ana sayfadaki "semtin" alanı) en iyi eşleşen bölgeye çevirir; yoksa null. */
export function bolgeEslestir(metin) {
  // "Haydarçavuş", "HAYDAR ÇAVUŞ MAH." ve "haydar cavus, bandırma" aynı yerdir
  const hepsi = sadeMetin(metin).split(" ").filter(Boolean);
  const s = (hepsi.filter((k) => !YER_EKI.has(k)).join("") || (hepsi.includes("bandirma") ? "bandirma" : ""));
  if (s.length < 2) return null;
  const ad = (b) => sadeMetin(b.ad).replace(/ /g, "");
  const tam = BOLGELER.find((b) => ad(b) === s) ?? BOLGELER.find((b) => ad(b).startsWith(s));
  if (tam || s.length < 2) return tam ?? null;
  const adresten = adrestenBolge(hepsi);
  if (adresten || s.length < 5) return adresten;
  // Yazım yanlışı: beş harften uzunda bir, sekizden uzunda iki harf farkı; iki mahalle eşit yakınsa seçilmez
  const sirali = BOLGELER.map((b) => ({ b, fark: harfFarki(s, ad(b)) })).sort((x, y) => x.fark - y.fark);
  return sirali[0].fark <= (s.length >= 8 ? 2 : 1) && sirali[1].fark > sirali[0].fark ? sirali[0].b : null;
}

/** Tam adresin içindeki mahalle ("Levent Mah. Atatürk Cad. No: 5, Bandırma"). "Mah." yazılan ad önceliklidir,
    sokak ve cadde adı mahalle sayılmaz; başka il ya da ilçe geçen adres eşleşmez. js/arama.js aynı kuralı kullanır. */
function adrestenBolge(k) {
  if (k.length < 2 || k.some((x) => BASKA_YER.has(x))) return null;
  let en = null;
  for (const b of BOLGELER) {
    if (!b.mahalle) continue;
    const ad = sadeMetin(b.ad).replace(/ /g, "");
    for (let i = 0; i < k.length; i++) for (let n = 1; n <= 3 && i + n <= k.length; n++) {
      const parca = k.slice(i, i + n).join(""), sonra = k[i + n] ?? "";
      const tam = parca === ad;
      if ((!tam && (ad.length < 7 || harfFarki(parca, ad) > 1)) || YOL_EKI.test(sonra)) continue;
      const puan = (/^(?:mah|mh|mahalle|mahallesi)$/.test(sonra) ? 4 : 2) + (tam ? 1 : 0);
      if (!en || puan > en.puan || (puan === en.puan && i < en.i)) en = { b, puan, i };
    }
  }
  return en?.b ?? (k.includes("bandirma") ? BOLGELER.find((b) => !b.mahalle) : null);
}
const YOL_EKI = /^(?:sk|sok|sokak|sokagi|cd|cad|cadde|caddesi|blv|bulvar|bulvari|apt|apartmani|sitesi)$/;
const BASKA_YER = new Set(("adana adiyaman afyonkarahisar agri aksaray amasya ankara antalya ardahan artvin aydin bartin batman bayburt bilecik bingol bitlis bolu burdur bursa canakkale cankiri corum denizli diyarbakir duzce edirne elazig erzincan erzurum eskisehir gaziantep giresun gumushane hakkari hatay igdir isparta istanbul izmir kahramanmaras karabuk karaman kars kastamonu kayseri kilis kirikkale kirklareli kirsehir kocaeli konya kutahya malatya manisa mardin mersin mugla mus nevsehir nigde ordu osmaniye rize sakarya samsun sanliurfa siirt sinop sirnak sivas tekirdag tokat trabzon tunceli usak van yalova yozgat zonguldak"
  + " edremit ayvalik erdek gonen burhaniye bigadic susurluk manyas marmara karesi altieylul sindirgi dursunbey havran ivrindi kepsut savastepe balya gomec").split(" "));
const YER_EKI = new Set(["mah", "mh", "mahalle", "mahallesi", "ilcesi", "ilce", "bandirma", "balikesir", "cevresi"]);
/** İki yazım arasındaki en az harf değişikliği (ekleme, silme, değiştirme). */
export function harfFarki(a, b) {
  let onceki = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const satir = [i];
    for (let j = 1; j <= b.length; j++) satir[j] = Math.min(onceki[j] + 1, satir[j - 1] + 1, onceki[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    onceki = satir;
  }
  return onceki[b.length];
}

/** Kamusal bölge kaydı: API'de dönen biçim. */
export function disBolge(b) {
  return { slug: b.slug, type: b.tur, name: b.ad, label: b.etiket, city: b.il, district: b.ilce, neighborhood: b.mahalle, lat: b.lat, lng: b.lng };
}

/** İki nokta arası kuş uçuşu uzaklık (km), haversine. Yol mesafesi DEĞİLDİR. */
export function kusUcusuKm(lat1, lng1, lat2, lng2) {
  const R = 6371.0088;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Konumu ~1 km hassasiyete yuvarlar (2 ondalık). Arama başlangıç noktası hiçbir zaman daha hassas tutulmaz. */
export function yuvarla2(x) {
  return Math.round(x * 100) / 100;
}

/** 2026-12-22: Haritadaki iğne için mahalle merkezi (kamusal yer bilgisi). Kayıtlı konum 2 ondalık kalır;
 *  aynı mahalledeki ilanlar üst üste binmesin diye ilan numarasına bağlı küçük (~80 m) bir kayma eklenir. */
export function haritaNoktasi(ilce, mahalle, ilanId, yedek) {
  const b = mahalle ? BOLGELER.find((x) => x.ilce === ilce && x.mahalle === mahalle) : null;
  if (!b) return yedek;
  const aci = ((Number(ilanId) || 0) * 137.5) * (Math.PI / 180);
  const r = ilanId ? 0.0007 : 0;
  return { lat: Math.round((b.lat + r * Math.sin(aci)) * 1e4) / 1e4, lng: Math.round((b.lng + r * Math.cos(aci)) * 1e4) / 1e4 };
}
