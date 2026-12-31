/* Asistan araçları (ai-app/src/araclar.js) · P17
   Modelin çağırabildiği TEK şeyler. Hiçbiri kiralama, ödeme, iptal ya da kampanya KAYDETMEZ.
   İş kuralı burada yeniden yazılmaz: her araç sitenin kendi ucunu, isteği yapan kişinin oturumuyla çağırır
   (al). Yetki, müsaitlik ve fiyat bu yüzden siteyle birebir aynıdır. Modele yalnız izin listesindeki alanlar gider. */

import { RFM_SEGMENTLER } from "../../backend/lib/crm-metrik.js";
import { bolgeBul, bolgeEslestir } from "../../backend/lib/bolgeler.js";
import { ASAMA_ADLARI as ASAMA } from "../../backend/lib/kiralama-akis.js";
import { bugunTR, gecerliTarih, gunEkle, gunFarki } from "../../backend/lib/tarih.js";
import { aracEkrani, konular, konuYolu } from "./crm-rehber.js";
import { kisiselGizle } from "./koruma.js";
import { bilesim, bosAraliklar, ortanca, sirala } from "./plan.js";

const para = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const tl = (k) => (k === null || k === undefined ? "hesaplanamadı" : para.format(k / 100) + " TL");
const sayi = (n) => (n === null || n === undefined ? "hesaplanamadı" : para.format(n));
const kisa = (s, n) => {
  const t = kisiselGizle(String(s ?? "")).replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
const TARIH = { type: "string", description: "YYYY-AA-GG" };
const KONDISYON = { new: "yeni", like_new: "yeni gibi", good: "iyi", fair: "kullanılmış" };

/* ---------- Bildirimler (modele giden şema) ---------- */
const ILAN_IDLER = { type: "array", items: { type: "integer" }, description: "Araç sonucundaki ilan numaraları" };
const musteri = [
  {
    name: "plan_kur",
    description: "Bir ihtiyacı (kamp, film gecesi, tadilat…) kalemlere bölüp hepsini birden arar; müsaitliğe, fiyata ve bütçeye göre en uygun bileşimi SUNUCU seçer. Birden çok ürün gerektiğinde ya da plan değiştiğinde bunu kullan.",
    parameters: {
      type: "object", required: ["baslik", "kalemler"],
      properties: {
        baslik: { type: "string", description: "Planın kısa adı. Örnek: İki kişilik hafta sonu kampı" },
        kalemler: {
          type: "array", description: "1-6 ürün türü",
          items: {
            type: "object", required: ["aranan", "neden"],
            properties: {
              aranan: { type: "string", description: "Somut eşya adı, bir iki kelime. Örnek: çadır" },
              neden: { type: "string", description: "Kullanıcıya gösterilir: bu işte ne işe yarar, 3-8 kelime. Örnek: Ateş başında rahat oturmak için" },
              gerekli: { type: "boolean", description: "Olmazsa olmazsa true, rahatlık içinse false" },
            },
          },
        },
        alis: TARIH, iade: TARIH,
        semt: { type: "string", description: "Semt ya da ilçe adı" },
        toplam_butce_tl: { type: "integer", description: "Kullanıcının söylediği toplam bütçe" },
        oncelik: { type: "string", enum: ["dengeli", "ucuz", "yakin"] },
      },
    },
  },
  {
    name: "ilan_ara",
    description: "Tek bir ürün türünü arar; fiyat, depozito, uzaklık ve verilen günlerdeki müsaitlik sunucudan gelir.",
    parameters: {
      type: "object", required: ["aranan"],
      properties: {
        aranan: { type: "string", description: "Ürün türü, bir iki kelime. Örnek: çadır, matkap, projeksiyon" },
        alis: TARIH, iade: TARIH,
        semt: { type: "string", description: "Mahalle ya da ilçe adı. Örnek: Paşabayır, Bandırma" },
        en_cok_gunluk_tl: { type: "integer", description: "Kullanıcı GÜNLÜK üst fiyat verdiyse" },
        toplam_butce_tl: { type: "integer", description: "Kullanıcının söylediği toplam bütçe" },
        siralama: { type: "string", enum: ["ilgili", "ucuz", "yakin"] },
      },
    },
  },
  {
    name: "ilan_ayrinti",
    description: "Bir ilanın içeriği, kuralları, güvenlik notu ve verilen günlerin fiyat dökümü.",
    parameters: { type: "object", required: ["ilan_id"], properties: { ilan_id: { type: "integer" }, alis: TARIH, iade: TARIH } },
  },
  {
    name: "ilan_karsilastir",
    description: "İki ya da üç ilanı fiyat, depozito, durum, teslim ve içerik açısından yan yana getirir; tablo ekranda görünür.",
    parameters: { type: "object", required: ["ilan_idler"], properties: { ilan_idler: ILAN_IDLER, alis: TARIH, iade: TARIH } },
  },
  {
    name: "bos_gun_bul",
    description: "Bir ilanın, istenen güne en yakın boş aralıklarını bulur. İstenen günler doluysa ya da kullanıcı ne zaman boş olduğunu sorduğunda kullan.",
    parameters: { type: "object", required: ["ilan_id"], properties: { ilan_id: { type: "integer" }, yaklasik_alis: TARIH, gun_sayisi: { type: "integer", description: "Kaç günlük" } } },
  },
  {
    name: "hesabim",
    description: "Giriş yapan kişinin kendi kiralamaları (durum, son yanıt zamanı, sıradaki adım) ve kiraya verdiği ilanların özeti. Yalnız kullanıcı kendi kiralamasını, talebini ya da ilanını sorduğunda kullan.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "fiyat_rehberi",
    description: "Eşyasını kiraya verecek kişi için benzer ilanların günlük fiyat ve depozito aralığını verir.",
    parameters: { type: "object", required: ["aranan"], properties: { aranan: { type: "string", description: "Eşya türü, bir iki kelime" } } },
  },
  {
    name: "kiralama_hazirla",
    description: "Seçilen bir ya da birkaç ilan için aynı günlere işlem özeti hazırlar. Talep GÖNDERMEZ; kullanıcı ekrandaki düğmeyle onaylar.",
    parameters: { type: "object", required: ["ilan_idler", "alis", "iade"], properties: { ilan_idler: ILAN_IDLER, alis: TARIH, iade: TARIH } },
  },
];
const donem = { baslangic: { ...TARIH, description: "Dönem başı, YYYY-AA-GG. Verilmezse varsayılan dönem" }, bitis: TARIH };
const personel = [
  { name: "donem_ozeti", description: "Seçili veri kaynağında dönemin CRM göstergeleri ve önceki döneme göre değişim.", parameters: { type: "object", properties: donem } },
  { name: "dagilim", description: "Dönemin kategori dağılımı, ortalama kiralama tutarı ve dönemsel tekrar oranı.", parameters: { type: "object", properties: donem } },
  { name: "rfm_ozeti", description: "RFM segmentleri: kişi sayısı, pay, ortalama sıklık ve önerilen yaklaşım.", parameters: { type: "object", properties: {} } },
  { name: "hizmet_ozeti", description: "Açık destek talepleri, ilk yanıt hedefi, bekleyen mesaj, şikâyet ve uyuşmazlık sayıları.", parameters: { type: "object", properties: {} } },
  {
    name: "kampanya_taslagi",
    description: "Bir RFM segmenti için kampanya taslağı önerir ve izinli kitle sayısını sunucudan alır. KAYDETMEZ, göndermez.",
    parameters: {
      type: "object", required: ["rfm_segment", "kanal", "ad", "gerekce", "mesaj_onerisi"],
      properties: {
        rfm_segment: { type: "string", enum: RFM_SEGMENTLER.map((s) => s.code), description: RFM_SEGMENTLER.map((s) => `${s.code}: ${s.label}`).join(", ") },
        kanal: { type: "string", enum: ["email", "sms", "in_app"] },
        ad: { type: "string" },
        gerekce: { type: "string" },
        mesaj_onerisi: { type: "string", description: "Müşteriye yazılacak kısa metin; fiyat, indirim ya da vaat içermez" },
      },
    },
  },
];
/* Tek kayıt, liste, kampanya, finans ve kullanım rehberi. Kişi adı, iletişim bilgisi, başlık ve gerekçe metni modele gitmez. */
const EK_ARAC = {
  kiralama_bak: { name: "kiralama_bak", description: "Numarası bilinen tek bir kiralamanın durumu, günleri, tutarı, ödemesi, depozitosu ve izin verilen sonraki durumları.", parameters: { type: "object", required: ["kiralama_no"], properties: { kiralama_no: { type: "integer", description: "Kiralama numarası, ör. 125" } } } },
  kiralama_listesi: {
    name: "kiralama_listesi", description: "Aşamaya ya da odağa göre kiralama sayısı ve ilk kayıtlar: geciken iadeler, yaklaşan teslimler, onay bekleyenler gibi.",
    parameters: { type: "object", properties: { asama: { type: "string", enum: Object.keys(ASAMA), description: Object.entries(ASAMA).map(([k, v]) => `${k}: ${v}`).join(", ") }, odak: { type: "string", enum: ["overdue", "pickups", "returns"], description: "overdue: iadesi geciken, pickups: 7 gün içinde teslim edilecek, returns: 7 gün içinde iade edilecek" } } },
  },
  kampanya_durumu: { name: "kampanya_durumu", description: "Kuponlu kampanyaların durumu: onay bekleyenler, sürenler, bütçe, tanımlanan ve kullanılan kupon.", parameters: { type: "object", properties: {} } },
  finans_ozeti: { name: "finans_ozeti", description: "Dönemin finans özeti: brüt, indirim, iade, net hacim, komisyon, sahip payı ve defter mutabakatı.", parameters: { type: "object", properties: donem } },
};
const rehberAraci = (roller) => { const l = konular(roller); return {
  name: "crm_rehberi", description: "CRM'in nasıl kullanıldığını ve göstergelerin ne anlama geldiğini anlatan rehberden bir konu. 'Nasıl yapılır', 'nerede', 'ne demek' sorularında kullan.",
  parameters: { type: "object", required: ["konu"], properties: { konu: { type: "string", enum: l.map((k) => k.kod), description: l.map((k) => `${k.kod}: ${k.ad}`).join(", ") } } },
}; };
/* Rolün çalışma alanı özeti: yalnız o rolün ucu okunur. Uç yetkiyi sunucuda yeniden denetler. */
const OZET_ARACI = {
  yonetici_ozeti: { name: "yonetici_ozeti", description: "Yönetici için genel durum: bekleyen kararlar, kritik uyarılar, mutabakat durumu, departman ölçüleri.", parameters: { type: "object", properties: donem } },
  pazarlama_ozeti: { name: "pazarlama_ozeti", description: "Pazarlama özeti: kazanım, pasifleşme sinyali, kohort dönüşü, kazanım kanalı, mevsim dönemleri, erişilebilir segmentler.", parameters: { type: "object", properties: donem } },
  operasyon_ozeti: { name: "operasyon_ozeti", description: "Operasyon özeti: bugünün teslim ve iadeleri, gecikenler, destek hedefi riskleri, görev kuyrukları ve kural tabanlı öncelik sırası.", parameters: { type: "object", properties: {} } },
};
/** Rol → kullanabildiği araçlar. Listede olmayan araç modele bildirilmez, adı uydurulsa da çalışmaz. */
const ROL_ARACLARI = {
  admin: ["donem_ozeti", "dagilim", "rfm_ozeti", "hizmet_ozeti", "kampanya_taslagi", "yonetici_ozeti", "kiralama_bak", "kiralama_listesi", "kampanya_durumu", "finans_ozeti"],
  ops: ["donem_ozeti", "hizmet_ozeti", "operasyon_ozeti", "kiralama_bak", "kiralama_listesi"],
  marketing: ["donem_ozeti", "dagilim", "rfm_ozeti", "kampanya_taslagi", "pazarlama_ozeti", "kampanya_durumu"],
};
export function personelAraclari(roller) {
  const adlar = new Set(roller.flatMap((r) => ROL_ARACLARI[r] ?? []));
  return adlar.size ? [...[...personel, ...Object.values(OZET_ARACI), ...Object.values(EK_ARAC)].filter((a) => adlar.has(a.name)), rehberAraci(roller)] : [];
}
export const bildirimler = { customer: musteri, staff: personel };

/* ---------- Çalıştırma ----------
   b: { al(yol) → { durum, veri }, taslakAc(ilan, alis, iade), kaynak, seciliSemt, tercih, gorulen, mesajSayilari, adim(metin) → bitti(metin, oldu) }
   o: bu yanıtın ekran çıktısı (gruplar, plan, taslaklar, karsilastirma, bosGunler, hesap, fiyat, giris, kampanya, kanit).
      Ekran bu SUNUCU verisini gösterir, modelin metnini değil. */

const hataMetni = (r) => Object.values(r.veri?.error?.fields ?? {})[0] ?? r.veri?.error?.message ?? "Bilgi alınamadı.";

function gunDenetle(a) {
  if (!a.alis && !a.iade) return null;
  return gecerliTarih(a.alis) && gecerliTarih(a.iade) && a.alis < a.iade ? null : "Alış ve iade tarihi birlikte, YYYY-AA-GG biçiminde ve iade alıştan sonra olmalı.";
}

const ADAY = 6; // arama başına fiyatı alınan ilan
const ekranIlan = ({ l, toplam }) => ({
  id: l.id, title: l.title, area: l.area.label, distanceKm: l.distanceKm, dailyPriceKurus: l.dailyPriceKurus, depositKurus: l.depositKurus, totalKurus: toplam,
  available: l.availability === "available", minDays: l.minDays, maxDays: l.maxDays, image: l.image, isDemo: l.isDemo,
  condition: KONDISYON[l.condition] ?? null, delivery: teslim(l),
});
const teslim = (l) => [l.delivery.pickup && "elden teslim", l.delivery.byOwner && "sahibi getirebilir"].filter(Boolean).join(", ");
const modelIlan = ({ l, toplam }) => ({
  numara: l.id, baslik: kisa(l.title, 80), kategori: l.category.name, semt: l.area.label,
  uzaklik: l.distanceKm === null ? "bilinmiyor" : `${para.format(l.distanceKm)} km`,
  gunluk: tl(l.dailyPriceKurus), depozito: tl(l.depositKurus), ...(toplam !== null ? { toplam_kira: tl(toplam) } : {}),
  musait: l.availability === "available" ? "evet" : "tarih seçilince belli olur", en_az_gun: l.minDays, en_cok_gun: l.maxDays, durum: KONDISYON[l.condition] ?? l.condition, teslim: teslim(l),
});

/** Ortak ölçütler: modelin verdiği değer, yoksa kullanıcının ekranda seçtiği. */
function olcut(a, b) {
  const t = b.tercih ?? {};
  const secili = !a.alis && !a.iade && t.start ? { alis: t.start, iade: t.end } : { alis: a.alis, iade: a.iade };
  const sorun = gunDenetle(secili);
  if (sorun) return { hata: sorun };
  const semt = a.semt ? bolgeEslestir(String(a.semt)) : b.seciliSemt ? bolgeBul(b.seciliSemt) : null;
  if (a.semt && !semt) return { hata: `"${kisa(a.semt, 40)}" semt listesinde yok. Yakın bir semt ya da ilçe sor.` };
  // Bütçe yalnız kullanıcının kendi yazdığı ya da ekranda seçtiği bir sayıysa kullanılır
  const butce = Number.isInteger(a.toplam_butce_tl) && b.mesajSayilari.has(a.toplam_butce_tl) ? a.toplam_butce_tl : t.budgetTl ?? null;
  return { ...secili, semt, butce, gun: secili.alis ? gunFarki(secili.alis, secili.iade) : null };
}
function planaYaz(o, c) {
  Object.assign(o.plan, {
    ...(c.alis ? { start: c.alis, end: c.iade, days: c.gun } : {}), ...(c.semt ? { area: c.semt.etiket } : {}), ...(c.butce ? { budgetKurus: c.butce * 100 } : {}),
  });
}
async function arama(b, c, aranan, { enCok, sira, tarihsiz = false } = {}) {
  const tarihli = c.alis && !tarihsiz;
  const p = new URLSearchParams({ q: aranan, sort: sira ?? (c.semt ? "distance" : "relevance") });
  if (c.semt) p.set("area", c.semt.slug);
  if (tarihli) { p.set("start", c.alis); p.set("end", c.iade); }
  if (Number.isInteger(enCok) && enCok > 0) p.set("maxPrice", String(enCok));
  const r = await b.al("/api/listings?" + p);
  if (r.durum !== 200) return { hata: hataMetni(r) };
  const ilanlar = await Promise.all(r.veri.items.slice(0, ADAY).map(async (l) => {
    const t = tarihli ? await b.al(`/api/listings/${l.id}/quote?start=${c.alis}&end=${c.iade}`) : null;
    return { l, toplam: t?.durum === 200 ? t.veri.quote.totalKurus : null };
  }));
  for (const x of ilanlar) b.gorulen.set(x.l.id, ekranIlan(x));
  return { toplam: r.veri.total, ilanlar };
}
/** "kamp sandalyesi" bulunamazsa son kelimeyle ("sandalyesi") bir kez daha. */
async function genisArama(b, c, aranan, ek) {
  const r = await arama(b, c, aranan, ek);
  const son = aranan.split(/\s+/).at(-1);
  return !r.hata && !r.toplam && son !== aranan && son.length > 3 ? arama(b, c, son, ek) : r;
}

/** İlanın istenen güne en yakın boş aralıkları; her biri sitenin fiyat ucuyla doğrulanır. */
async function bosGunler(b, id, istenen, gun, adet = 3) {
  const d = await b.al(`/api/listings/${id}`);
  if (d.durum !== 200) return { hata: hataMetni(d) };
  const l = d.veri.listing;
  const n = Math.min(Math.max(gun || l.minDays, l.minDays), l.maxDays);
  const bugun = bugunTR();
  const adaylar = bosAraliklar({ dolu: d.veri.calendar.unavailable, istenen: istenen && istenen > bugun ? istenen : gunEkle(bugun, 1), gun: n, bugun, son: d.veri.calendar.to, adet });
  const pencereler = [];
  for (const x of adaylar) {
    const q = await b.al(`/api/listings/${id}/quote?start=${x.start}&end=${x.end}`);
    if (q.durum === 200) pencereler.push({ ...x, days: q.veri.quote.days, totalKurus: q.veri.quote.totalKurus });
  }
  return { l, gun: n, pencereler };
}

async function planKur(a, b, o) {
  const c = olcut(a, b);
  if (c.hata) return c;
  const goren = new Set();
  const istenen = (Array.isArray(a.kalemler) ? a.kalemler : []).map((k) => ({ ad: kisa(k?.aranan, 40), neden: kisa(k?.neden, 80), gerekli: k?.gerekli !== false }))
    .filter((k) => k.ad && !goren.has(k.ad.toLocaleLowerCase("tr")) && goren.add(k.ad.toLocaleLowerCase("tr"))).slice(0, 6);
  if (!istenen.length) return { hata: "Planda en az bir ürün türü olmalı." };
  const oncelik = ["ucuz", "yakin"].includes(a.oncelik) ? a.oncelik : "dengeli";
  const bas = kisa(a.baslik, 60);
  const kalemler = await Promise.all(istenen.map(async (k) => {
    const buyuk = k.ad.charAt(0).toLocaleUpperCase("tr") + k.ad.slice(1);
    const bitti = b.adim(`${buyuk} aranıyor`);
    const r = await genisArama(b, c, k.ad, { sira: oncelik === "ucuz" ? "price_asc" : undefined });
    if (r.hata) { bitti(`${buyuk}: bakılamadı`, false); return { ...k, ilanlar: [], toplam: 0 }; }
    if (r.toplam) { bitti(`${buyuk}: ${r.toplam} ${c.alis ? "müsait" : "yayında"} ilan`); return { ...k, ...r }; }
    if (!c.alis) { bitti(`${buyuk}: BendeVar'da ilan yok`, false); return { ...k, ...r }; }
    // Bu günlerde yok: ilan hiç mi yok, yoksa yalnız dolu mu?
    const h = await genisArama(b, c, k.ad, { tarihsiz: true });
    const ilk = h.ilanlar?.[0];
    const bos = ilk ? await bosGunler(b, ilk.l.id, c.alis, c.gun, 1) : null;
    const p = bos?.pencereler?.[0];
    bitti(p ? `${buyuk}: bu günlerde dolu, en yakın boş gün bulundu` : `${buyuk}: ${ilk ? "bu günlerde dolu" : "BendeVar'da ilan yok"}`, false);
    return { ...k, ...r, baska: p ? { id: ilk.l.id, title: ilk.l.title, ...p } : null };
  }));
  for (const k of kalemler) {
    k.adaylar = sirala(k.ilanlar.filter((x) => c.alis ? x.toplam !== null : true).map((x) => ({ id: x.l.id, toplam: x.toplam ?? x.l.dailyPriceKurus, uzaklik: x.l.distanceKm, x })), oncelik);
  }
  const s = bilesim(kalemler, c.alis && c.butce ? c.butce * 100 : null);
  if (c.alis) b.adim("Bileşim hesaplanıyor")(c.butce ? (s.butceYetti ? "Bütçene uyan bileşim seçildi" : "Bütçeye sığan tam bileşim yok, en ucuzu seçildi") : "En uygun bileşim seçildi", s.butceYetti);
  planaYaz(o, c);
  Object.assign(o.plan, { title: bas || "Planın", priority: oncelik, fits: s.butceYetti });
  o.gruplar = kalemler.map((k, i) => ({
    label: k.ad, reason: k.neden, required: k.gerekli, total: k.toplam, start: c.alis ?? null, end: c.iade ?? null, selectedId: s.secim[i], planned: true,
    // Seçilen önce gelir; kullanıcı ötekilerle değiştirebilir
    items: k.adaylar.slice(0, 4).sort((x, y) => (y.id === s.secim[i]) - (x.id === s.secim[i])).map((y) => ekranIlan(y.x)), alternative: k.baska ?? null,
  }));
  return {
    plan: o.plan.title, konum: c.semt?.etiket ?? "semt verilmedi", gunler: c.alis ? `${c.alis} – ${c.iade} (${c.gun} gün)` : "tarih verilmedi; müsaitlik ve toplam bilinmiyor",
    ...(c.alis ? { secilenlerin_toplam_kirasi: tl(s.toplam), depozito_toplami: tl(kalemler.reduce((t, k, i) => t + (k.adaylar.find((x) => x.id === s.secim[i])?.x.l.depositKurus ?? 0), 0)) } : {}),
    ...(c.butce ? { butce: `${sayi(c.butce)} TL`, ...(c.alis ? { butceye_gore: s.butceYetti ? `${tl(c.butce * 100 - s.toplam)} kalıyor` : `${tl(Math.max(0, s.toplam - c.butce * 100))} aşıyor` } : {}) } : {}),
    kalemler: kalemler.map((k, i) => {
      const y = k.adaylar.find((x) => x.id === s.secim[i]);
      return {
        urun: k.ad, gerekli: k.gerekli ? "evet" : "hayır", ...(y ? { secilen: modelIlan(y.x), diger_secenek: k.adaylar.length - 1, diger_numaralar: k.adaylar.filter((x) => x !== y).slice(0, 2).map((x) => x.id) } : { secilen: null, neden: k.adaylar.length ? "bütçe için çıkarıldı" : "bu ölçütlerle uygun ilan yok" }),
        ...(k.baska ? { en_yakin_bos_gun: `${k.baska.title}: ${k.baska.start} – ${k.baska.end}, ${tl(k.baska.totalKurus)}` } : {}),
      };
    }),
  };
}

async function ilanAra(a, b, o) {
  const c = olcut(a, b);
  if (c.hata) return c;
  const aranan = String(a.aranan ?? "").trim().slice(0, 60);
  if (!aranan) return { hata: "Aranacak ürün türü boş." };
  const bitti = b.adim(`"${kisa(aranan, 40)}" aranıyor`);
  const r = await genisArama(b, c, aranan, { enCok: a.en_cok_gunluk_tl, sira: a.siralama === "ucuz" ? "price_asc" : undefined });
  if (r.hata) { bitti("Arama yapılamadı", false); return r; }
  bitti(r.toplam ? `"${kisa(aranan, 40)}": ${r.toplam} ${c.alis ? "müsait" : "yayında"} ilan` : `"${kisa(aranan, 40)}": uygun ilan yok`, r.toplam > 0);
  planaYaz(o, c);
  const items = r.ilanlar.map(ekranIlan);
  o.gruplar.push({ label: kisa(aranan, 60), reason: null, required: true, total: r.toplam, start: c.alis ?? null, end: c.iade ?? null, selectedId: null, planned: false, items, alternative: null });
  return {
    bulunan: r.toplam, gunler: c.alis ? `${c.alis} – ${c.iade} (${c.gun} gün)` : "tarih verilmedi, müsaitlik bilinmiyor", konum: c.semt?.etiket ?? "semt verilmedi",
    ...(r.toplam === 0 && c.alis ? { not: "Bu günlerde müsait ilan yok ya da kiralama süresi ilan kuralına uymuyor." } : {}),
    ilanlar: r.ilanlar.map(modelIlan),
  };
}

const gecersizId = (n) => !Number.isInteger(n) || n < 1;
async function ilanAyrinti(a, b) {
  const sorun = gunDenetle(a);
  if (sorun) return { hata: sorun };
  if (gecersizId(a.ilan_id)) return { hata: "İlan numarası geçersiz." };
  const bitti = b.adim("İlan inceleniyor");
  const r = await b.al(`/api/listings/${a.ilan_id}`);
  if (r.durum !== 200) { bitti("İlan bulunamadı", false); return { hata: hataMetni(r) }; }
  const l = r.veri.listing;
  bitti(`${kisa(l.title, 50)} incelendi`);
  if (!b.gorulen.has(l.id)) b.gorulen.set(l.id, { id: l.id, title: l.title });
  const t = a.alis ? await b.al(`/api/listings/${l.id}/quote?start=${a.alis}&end=${a.iade}`) : null;
  const gunler = a.alis ? `${a.alis} – ${a.iade}` : null;
  return {
    numara: l.id, baslik: kisa(l.title, 80), semt: l.area.label, gunluk: tl(l.dailyPriceKurus), depozito: tl(l.depositKurus),
    en_az_gun: l.minDays, en_cok_gun: l.maxDays, durum: KONDISYON[l.condition] ?? l.condition, teslim: teslim(l),
    degerlendirme: r.veri.reviews.count ? `${r.veri.reviews.count} değerlendirme, ortalama ${sayi(r.veri.reviews.average)}` : "henüz yok",
    aciklama_sahibinden: kisa([l.about ?? l.description ?? ""].flat().join(" "), 500),
    icindekiler_sahibinden: kisa([l.contents ?? ""].flat().join(", "), 300),
    kurallar_sahibinden: kisa([l.rules ?? ""].flat().join(" "), 300),
    guvenlik_sahibinden: kisa(l.safety, 300),
    ...(!t ? {} : t.durum === 200
      ? { gunler, gun: t.veri.quote.days, toplam_kira: tl(t.veri.quote.totalKurus), musait: "evet" }
      : { gunler, musait: "hayır", neden: hataMetni(t) }),
  };
}

const idler = (a) => [...new Set([a.ilan_idler ?? a.ilan_id].flat())];
async function ilanKarsilastir(a, b, o) {
  const liste = idler(a).slice(0, 3);
  if (liste.length < 2 || liste.some(gecersizId)) return { hata: "Karşılaştırma için iki ya da üç ilan numarası gerekli." };
  const c = olcut({ alis: a.alis, iade: a.iade }, b);
  if (c.hata) return c;
  const bitti = b.adim("İlanlar karşılaştırılıyor");
  const v = (await Promise.all(liste.map(async (id) => {
    const [d, q] = await Promise.all([b.al(`/api/listings/${id}`), c.alis ? b.al(`/api/listings/${id}/quote?start=${c.alis}&end=${c.iade}`) : null]);
    return d.durum === 200 ? { l: d.veri.listing, r: d.veri.reviews, toplam: q?.durum === 200 ? q.veri.quote.totalKurus : null, dolu: Boolean(q) && q.durum !== 200 } : null;
  }))).filter(Boolean);
  if (v.length < 2) { bitti("Karşılaştırılamadı", false); return { hata: "İlanlardan biri artık yayında değil." }; }
  bitti(`${v.length} ilan karşılaştırıldı`);
  planaYaz(o, c);
  o.karsilastirma = { start: c.alis ?? null, end: c.iade ?? null, items: v.map(({ l, r, toplam, dolu }) => ({
    id: l.id, title: l.title, image: l.images[0] ? { src: l.images[0].src, alt: l.images[0].alt } : null, area: l.area.label, distanceKm: b.gorulen.get(l.id)?.distanceKm ?? null,
    dailyPriceKurus: l.dailyPriceKurus, depositKurus: l.depositKurus, totalKurus: toplam, unavailable: dolu, minDays: l.minDays, maxDays: l.maxDays,
    condition: KONDISYON[l.condition] ?? null, delivery: teslim(l), contents: [l.contents ?? []].flat().slice(0, 6), reviews: r.count ? { count: r.count, average: r.average } : null,
  })) };
  for (const { l } of v) if (!b.gorulen.has(l.id)) b.gorulen.set(l.id, { id: l.id, title: l.title });
  return { gunler: c.alis ? `${c.alis} – ${c.iade}` : "tarih verilmedi", ilanlar: v.map(({ l, r, toplam, dolu }) => ({
    numara: l.id, baslik: kisa(l.title, 80), semt: l.area.label, gunluk: tl(l.dailyPriceKurus), depozito: tl(l.depositKurus), ...(toplam !== null ? { toplam_kira: tl(toplam) } : dolu ? { musait: "hayır" } : {}),
    durum: KONDISYON[l.condition] ?? l.condition, teslim: teslim(l), icindekiler_sahibinden: kisa([l.contents ?? ""].flat().join(", "), 200), degerlendirme: r.count ? `${sayi(r.average)} (${r.count})` : "henüz yok",
  })) };
}

async function bosGunBul(a, b, o) {
  if (gecersizId(a.ilan_id)) return { hata: "İlan numarası geçersiz." };
  if (a.yaklasik_alis && !gecerliTarih(a.yaklasik_alis)) return { hata: "Tarih YYYY-AA-GG biçiminde olmalı." };
  const bitti = b.adim("Takvime bakılıyor");
  const t = b.tercih ?? {};
  const r = await bosGunler(b, a.ilan_id, a.yaklasik_alis ?? t.start, Number.isInteger(a.gun_sayisi) ? a.gun_sayisi : t.start ? gunFarki(t.start, t.end) : null);
  if (r.hata) { bitti("Takvime bakılamadı", false); return r; }
  bitti(r.pencereler.length ? `${r.pencereler.length} boş aralık bulundu` : "Yakın günlerde boşluk yok", r.pencereler.length > 0);
  if (!b.gorulen.has(r.l.id)) b.gorulen.set(r.l.id, { id: r.l.id, title: r.l.title });
  if (r.pencereler.length) o.bosGunler = { listingId: r.l.id, title: r.l.title, windows: r.pencereler };
  return { ilan: kisa(r.l.title, 80), kac_gunluk: r.gun, ilan_kurali: `${r.l.minDays}-${r.l.maxDays} gün`, bos_araliklar: r.pencereler.map((p) => `${p.start} – ${p.end}: ${tl(p.totalKurus)}`) };
}

async function hesabim(a, b, o) {
  const bitti = b.adim("Kiralamalarına bakılıyor");
  const [k, s] = await Promise.all([b.al("/api/me/rentals"), b.al("/api/owner/summary")]);
  if (k.durum === 401) { o.giris = true; bitti("Giriş gerekiyor", false); return { durum: "giris_gerekli", aciklama: "Kiralamaları görmek için giriş yapılmalı. Ekranda giriş düğmesi var." }; }
  if (k.durum !== 200) { bitti("Bakılamadı", false); return { hata: hataMetni(k) }; }
  const liste = k.veri.rentals.slice(0, 5);
  bitti(k.veri.rentals.length ? `${k.veri.rentals.length} kiralama bulundu` : "Kiralama kaydın yok");
  o.hesap = {
    rentals: liste.map((r) => ({ id: r.id, title: r.listing.title, image: r.listing.image, area: r.listing.areaLabel, start: r.start, end: r.end, status: r.status, statusLabel: r.statusLabel, paymentLabel: r.paymentLabel, totalKurus: r.totalKurus, canWithdraw: r.canWithdraw })),
    owner: s.durum === 200 && Object.keys(s.veri.listings).length ? { published: s.veri.listings.published ?? 0, pendingRequests: s.veri.pendingRequests, activeRentals: s.veri.activeRentals } : null,
  };
  // Karşı tarafın adı, adres ve mesajlar modele gitmez
  return {
    kiraladiklarim: liste.map((r) => ({
      kiralama_no: r.id, esya: kisa(r.listing.title, 80), gunler: `${r.start} – ${r.end}`, durum: r.statusLabel, odeme: r.paymentLabel, toplam_kira: tl(r.totalKurus), depozito: tl(r.depositKurus),
      ...(r.responseDueAt ? { sahibin_son_yanit_zamani: r.responseDueAt.slice(0, 16).replace("T", " ") + " UTC" } : {}), ...(r.canWithdraw ? { not: "Talep, kiralama sayfasından ücretsiz geri çekilebilir." } : {}),
    })),
    ...(o.hesap.owner ? { kiraya_verdiklerim: { yayindaki_ilan: o.hesap.owner.published, bekleyen_talep: o.hesap.owner.pendingRequests, suren_kiralama: o.hesap.owner.activeRentals } } : {}),
  };
}

async function fiyatRehberi(a, b, o) {
  const aranan = String(a.aranan ?? "").trim().slice(0, 60);
  if (!aranan) return { hata: "Eşya türü boş." };
  const bitti = b.adim("Benzer ilanların fiyatlarına bakılıyor");
  const r = await b.al("/api/listings?" + new URLSearchParams({ q: aranan }));
  if (r.durum !== 200 || !r.veri.items.length) { bitti("Benzer ilan bulunamadı", false); return { bulunan: 0, aciklama: "Yayında benzer ilan yok; dayanaklı bir fiyat söylenemez." }; }
  const f = r.veri.items.map((l) => l.dailyPriceKurus), d = r.veri.items.map((l) => l.depositKurus);
  bitti(`${f.length} benzer ilan karşılaştırıldı`);
  o.fiyat = { label: kisa(aranan, 60), count: f.length, minKurus: Math.min(...f), medianKurus: ortanca(f), maxKurus: Math.max(...f), medianDepositKurus: ortanca(d) };
  return { benzer_ilan: f.length, en_dusuk_gunluk: tl(o.fiyat.minKurus), ortanca_gunluk: tl(o.fiyat.medianKurus), en_yuksek_gunluk: tl(o.fiyat.maxKurus), ortanca_depozito: tl(o.fiyat.medianDepositKurus), not: f.length < 3 ? "Az sayıda örnek; yalnız fikir verir." : "Yayındaki ilanların istediği fiyatlar; gerçekleşen kiralama fiyatı değildir." };
}

async function kiralamaHazirla(a, b, o) {
  const liste = idler(a).slice(0, 6);
  if (!liste.length || liste.some(gecersizId) || !a.alis || gunDenetle(a)) return { durum: "eksik", aciklama: "İlan numarası, alış ve iade günü gerekli." };
  const bitti = b.adim("Müsaitlik ve fiyat son kez denetleniyor");
  const hazir = [], olmayan = [];
  for (const id of liste) {
    const s = await b.taslakAc(id, a.alis, a.iade);
    if (s.giris) {
      o.giris = true;
      bitti("Talep için giriş gerekiyor", false);
      return { durum: "giris_gerekli", aciklama: "Özet HAZIRLANMADI: önce giriş yapılmalı. Ekranda giriş düğmesi gösteriliyor." };
    }
    if (s.hata) olmayan.push({ numara: id, ilan: b.gorulen.get(id)?.title ?? `İlan ${id}`, neden: s.hata });
    else { if (!b.gorulen.has(id)) b.gorulen.set(id, { id, title: s.taslak.title }); hazir.push(s.taslak); }
  }
  bitti(hazir.length ? `${hazir.length} eşya için özet hazır` : "Özet hazırlanamadı", hazir.length > 0);
  if (!hazir.length) return { durum: "olmadi", aciklama: olmayan.map((x) => x.neden).join(" ") };
  o.taslaklar = hazir;
  const toplam = (f) => tl(hazir.reduce((t, x) => t + f(x.quote), 0));
  return {
    durum: "hazir", aciklama: "Özet ekranda. Talep HENÜZ gönderilmedi; kullanıcı düğmeyle onaylamalı.", ilanlar: hazir.map((t) => kisa(t.title, 80)),
    gunler: `${a.alis} – ${a.iade}`, toplam_kira: toplam((q) => q.totalKurus), depozito: toplam((q) => q.depositKurus), ...(olmayan.length ? { hazirlanamayan: olmayan } : {}),
  };
}

/* ---------- Yönetici: yalnız toplu değerler, hazır biçimlenmiş ---------- */
const GOSTERGE = {
  netVolumeKurus: ["Net kiralama hacmi", tl], commissionKurus: ["Net komisyon geliri", tl], validRentals: ["Geçerli kiralama", sayi],
  activeRenters: ["Aktif kiralayan", sayi], newRenters: ["Yeni kiralayan", sayi], openTickets: ["Dönem sonunda açık destek talebi", sayi],
  avgRentalKurus: ["Ortalama kiralama tutarı", tl], repeatRate: ["Dönemsel tekrar oranı", (v) => (v === null || v === undefined ? "hesaplanamadı" : `%${sayi(v)}`)],
  repeatRenters: ["Tekrar kiralayan", sayi],
};
const degisim = (p) => (p === null || p === undefined ? null : p === 0 ? "değişmedi" : `%${sayi(Math.abs(p))} ${p > 0 ? "artış" : "azalış"}`);
const gostergeler = (m) => Object.entries(m).filter(([k]) => GOSTERGE[k]).map(([k, x]) => ({
  ad: GOSTERGE[k][0], deger: GOSTERGE[k][1](x.value), onceki_donem: GOSTERGE[k][1](x.previous), degisim: degisim(x.changePct),
}));
const KAYNAK = { web: "web kayıtları (yerel demo ve test işlemleri)", synthetic: "sentetik ders verisi", all: "bütün CRM kayıtları" };
const crmHata = (r) => ({ hata: r.durum === 403 ? "Bu bilgi senin rolüne kapalı." : hataMetni(r) });
const donemSorgusu = (a, b) => {
  const p = new URLSearchParams({ source: b.kaynak });
  if (a.baslangic) p.set("start", String(a.baslangic).slice(0, 10));
  if (a.bitis) p.set("end", String(a.bitis).slice(0, 10));
  return p;
};
const donemMetni = (v) => ({
  kaynak: KAYNAK[v.source], donem: `${v.period.start} – ${v.period.end}`,
  onceki: v.previousPeriod ? `${v.previousPeriod.start} – ${v.previousPeriod.end}` : "önceki dönem verisi yok", veri_kapsami: `${v.scope.start} – ${v.scope.end}`,
});

async function donemOzeti(a, b, o) {
  const r = await b.al("/api/crm/dashboard?" + donemSorgusu(a, b));
  if (r.durum !== 200) return crmHata(r);
  const s = { ...donemMetni(r.veri), gostergeler: gostergeler(r.veri.metrics) };
  if (!o.kanit.some((k) => k.kind === "metrics")) o.kanit.push({ kind: "metrics", title: "Dönem göstergeleri", period: r.veri.period, rows: s.gostergeler.map((g) => [g.ad, g.deger, g.degisim ?? "—"]) });
  return s;
}
async function dagilim(a, b, o) {
  const r = await b.al("/api/crm/analytics?" + donemSorgusu(a, b));
  if (r.durum !== 200) return crmHata(r);
  const kategoriler = (r.veri.breakdown.categories ?? []).slice(0, 6).map((k) => ({ ad: k.label, net_hacim: tl(k.netVolumeKurus) }));
  const s = { ...donemMetni(r.veri), gostergeler: gostergeler(r.veri.metrics), kategoriler };
  if (!o.kanit.some((k) => k.kind === "metrics")) o.kanit.push({ kind: "metrics", title: "Dönem göstergeleri", period: r.veri.period, rows: s.gostergeler.map((g) => [g.ad, g.deger, g.degisim ?? "—"]) });
  o.kanit.push({ kind: "bars", title: "Kategoriye göre net hacim", period: r.veri.period, rows: kategoriler.map((k) => [k.ad, k.net_hacim, "—"]), values: (r.veri.breakdown.categories ?? []).slice(0, 6).map((k) => Math.max(0, k.netVolumeKurus)) });
  return s;
}
async function rfmOzeti(a, b, o) {
  const r = await b.al(`/api/crm/rfm?source=${b.kaynak}`);
  if (r.durum !== 200) return crmHata(r);
  const v = r.veri;
  const segmentler = v.segments.map((s) => ({
    kod: s.code, ad: s.label, musteri: `${sayi(s.customers)} kişi`, pay: s.share === null ? "hesaplanamadı" : `%${sayi(s.share)}`, ortalama_siklik: sayi(s.avgFrequency),
    ortalama_son_kiralama: s.avgRecencyDays === null ? "yok" : `${sayi(s.avgRecencyDays)} gün önce`, yaklasim: s.strategy, hedef: s.goal,
  }));
  o.kanit.push({ kind: "bars", title: "RFM segmentleri", asOf: v.asOf, rows: segmentler.map((s) => [s.ad, s.musteri, s.pay]), values: v.segments.map((s) => s.customers) });
  return { kaynak: KAYNAK[v.source], referans_gunu: v.asOf, kiralayan: `${sayi(v.total)} kişi`, hic_kiralamayan: `${sayi(v.neverRented)} kişi`, segmentler };
}

const KONU = { rental: "Kiralama", payment: "Ödeme ve iade", damage: "Hasar ve kesinti", safety: "Güvenlik", listing: "İlan", account: "Hesap", other: "Diğer" };
const ONCELIK = { urgent: "acil", high: "yüksek", normal: "normal", low: "düşük" };
const SLA = { met: "hedefte yanıtlandı", missed: "hedef kaçırıldı", overdue: "yanıt gecikti", waiting: "yanıt bekliyor", unmeasured: "ölçülmedi" };
async function hizmetOzeti(a, b, o) {
  const kay = b.kaynak === "all" ? "all" : "web"; // ders verisinde ileti, şikâyet ve uyuşmazlık kaydı yok
  const [h, t, i] = await Promise.all([b.al(`/api/crm/service?source=${kay}`), b.al(`/api/crm/service/tickets?source=${kay}&status=unresolved`), b.al(`/api/crm/operations?source=${kay}`)]);
  const kotu = [h, t, i].find((r) => r.durum !== 200);
  if (kotu) return crmHata(kotu);
  // Başlık ve ad kullanıcı metnidir, kişisel veri taşıyabilir: modele GİTMEZ
  const oncelikli = t.veri.tickets.slice(0, 8).map((x) => ({ no: x.reference ?? `#${x.id}`, konu: KONU[x.category] ?? "Diğer", oncelik: ONCELIK[x.priority], ilk_yanit: SLA[x.sla], acilis: x.createdAt.slice(0, 10) }));
  o.kanit.push({ kind: "table", title: "Açık destek talepleri", href: "#/hizmet", rows: oncelikli.map((x) => [`${x.no} ${x.konu}`, x.oncelik, x.ilk_yanit]) });
  return {
    kaynak: kay === "all" ? KAYNAK.all : KAYNAK.web + "; iş listeleri her zaman web kayıtlarındandır", acik_talep: t.veri.total,
    ilk_yanit_hedefi: h.veri.sla.rate === null ? "hesaplanamadı" : `%${sayi(h.veri.sla.rate)} hedefte`, geciken_ilk_yanit: h.veri.sla.overdue,
    bekleyen_iletisim_mesaji: i.veri.contact.total, acik_uyusmazlik: i.veri.queues.disputes, acik_sikayet: i.veri.queues.reports,
    incelenecek_ilan: i.veri.queues.listingsPendingReview, geciken_iade: i.veri.overdue.total, oncelikli,
  };
}
async function kampanyaTaslagi(a, b, o) {
  const seg = RFM_SEGMENTLER.find((s) => s.code === a.rfm_segment);
  if (!seg || !["email", "sms", "in_app"].includes(a.kanal)) return { hata: "Segment ya da kanal geçersiz." };
  const r = await b.al(`/api/admin/campaigns/audience?segment=all&channel=${a.kanal}&rfmSegment=${seg.code}&audienceSource=${b.kaynak}`);
  if (r.durum !== 200) return crmHata(r);
  const k = r.veri.audience;
  if (!k) return { hata: "Bu veri kaynağında kitle hesaplanamadı." };
  o.kampanya = {
    name: kisa(a.ad, 100) || `${seg.label} için hatırlatma`, channel: a.kanal, rfmSegment: seg.code, rfmSegmentLabel: seg.label, segment: "all",
    audienceSource: b.kaynak, reason: kisa(a.gerekce, 300), messageIdea: kisa(a.mesaj_onerisi, 400), audience: k,
  };
  return { durum: "öneri hazır, kaydedilmedi", kaynak: KAYNAK[b.kaynak], segment: seg.label, kitle: `${sayi(k.segmentSize)} kişi`, izinli: `${sayi(k.reachable)} kişi`, yaklasim: seg.strategy };
}

/* ---------- Çalışma alanı özetleri. Başlık, ad ve gerekçe kullanıcı metnidir: modele gitmez. ---------- */
async function yoneticiOzeti(a, b, o) {
  const r = await b.al("/api/crm/workspace/executive?" + donemSorgusu(a, b));
  if (r.durum !== 200) return crmHata(r);
  const v = r.veri, d = v.departments;
  const kararlar = v.decisions.map((x) => ({ kiralama: `#${x.rentalId}`, talep_edilen: x.claimKurus === null ? "teklif yok" : tl(x.claimKurus), operasyon_onerisi: tl(x.recommendedKurus), bekliyor: x.since.slice(0, 10) }));
  o.kanit.push({ kind: "metrics", title: "Departman durumu", period: v.period, rows: [["Geciken iade", sayi(d.operations.overdueReturns), "Şu an"], ["Hedefi aşan talep", sayi(d.operations.slaBreached), "Şu an"], ["Karar bekleyen dosya", sayi(kararlar.length), "Şu an"], ["Mutabakat", v.reconciliation.matched ? "Uyuşuyor" : `${sayi(v.reconciliation.differences)} fark`, "Şu an"]] });
  return { ...donemMetni(v), gostergeler: gostergeler(v.metrics), karar_bekleyen: kararlar, uyarilar: v.alerts.map((x) => `${x.area}: ${x.text}`), acik_uyusmazlik: sayi(v.disputes.open),
    mutabakat: v.reconciliation.matched ? "uyuşuyor" : `${sayi(v.reconciliation.differences)} fark var`, tamamlanamayan_iade: sayi(v.reconciliation.failedRefunds), etkin_kampanya: sayi(d.marketing.activeCampaigns) };
}
async function pazarlamaOzeti(a, b, o) {
  const r = await b.al("/api/crm/workspace/marketing?" + donemSorgusu(a, b));
  if (r.durum !== 200) return crmHata(r);
  const v = r.veri;
  o.kanit.push({ kind: "bars", title: "Pasifleşme sinyali olan segmentler", asOf: v.churn.asOf, rows: v.segments.filter((s) => s.signal).map((s) => [s.label, `${sayi(s.signal)} kişi`, "—"]), values: v.segments.filter((s) => s.signal).map((s) => s.signal) });
  return { ...donemMetni(v), gostergeler: gostergeler(v.metrics), pasiflesme_sinyali: `${sayi(v.churn.signal)} kişi`, ilk_ay_donusu: v.cohort.average === null ? "hesaplanamadı" : `%${sayi(v.cohort.average)}`,
    segmentler: v.segments.map((s) => ({ ad: s.label, musteri: sayi(s.customers), sinyal: sayi(s.signal), eposta_izinli: sayi(s.audience.reachable) })), kazanim_kanallari: v.channels.map((k) => `${k.label}: ${sayi(k.customers)}`),
    mevsim: v.seasons.filter((s) => ["active", "upcoming"].includes(s.status)).map((s) => `${s.title}: ${s.start} – ${s.end}`), temas_disi: `${sayi(v.contactPolicy.suppressed)} kişi: ${v.contactPolicy.reason}`, gonderim: "yok; kampanya iletisi gönderilmez" };
}
async function operasyonOzeti(a, b, o) {
  const r = await b.al(`/api/crm/workspace/operations?source=${b.kaynak}`);
  if (r.durum !== 200) return crmHata(r);
  const v = r.veri;
  o.kanit.push({ kind: "metrics", title: "Bugünün işleri", asOf: v.today, rows: [["Bugünkü teslim", sayi(v.todayPickups.total), "Şu an"], ["Bugünkü iade", sayi(v.todayReturns.total), "Şu an"], ["Geciken iade", sayi(v.overdue.total), "Şu an"], ["Hedefi aşan talep", sayi(v.tickets.breached), "Şu an"]] });
  return { kaynak: KAYNAK[v.source], gun: v.today, bugunku_teslim: sayi(v.todayPickups.total), bugunku_iade: sayi(v.todayReturns.total), geciken_iade: sayi(v.overdue.total), en_uzun_gecikme_gun: v.overdue.rows[0]?.daysLate ?? 0,
    onay_bekleyen: sayi(v.pending.total), tarih_cakismasi: sayi(v.conflicts.length), hedefi_asan_talep: sayi(v.tickets.breached), hedefi_yaklasan_talep: sayi(v.tickets.approaching), atanmamis_gorev: sayi(v.tasks.unassigned),
    incelenecek_ilan: sayi(v.listings.pendingReview), kontrol_bekleyen_parca: sayi(v.parts.items), acik_sikayet: sayi(v.complaints), uyusmazlik_dosyalari: v.disputes.map((x) => `#${x.rentalId}: ${x.stateLabel}`), oncelik_sirasi: v.priorities.items.map((x) => x.title) };
}

/* ---------- Kiralama, kampanya, finans ve rehber ---------- */
const GUNU = (t) => (t ? String(t).slice(0, 10) : null);
async function kiralamaBak(a, b, o) {
  if (gecersizId(a.kiralama_no)) return { hata: "Kiralama numarası geçersiz." };
  const r = await b.al(`/api/crm/rentals/${a.kiralama_no}`);
  if (r.durum === 404) return { hata: `#${a.kiralama_no} numaralı kiralama bulunamadı.` };
  if (r.durum !== 200) return crmHata(r);
  const x = r.veri.rental, d = r.veri.detail;
  const sonraki = (r.veri.transitions ?? []).filter((t) => t.allowed && ASAMA[t.to]).map((t) => ASAMA[t.to]);
  o.kayit = true;
  o.kanit.push({ kind: "metrics", title: `Kiralama #${x.id}: ${kisa(x.title, 80)}`, rows: [
    ["Durum", ASAMA[x.stage] ?? x.statusLabel, x.dispute === "open" ? "Uyuşmazlık açık" : ""], ["Günler", `${x.start} – ${x.end}`, x.days ? `${sayi(x.days)} gün` : ""],
    ["Kira toplamı", tl(x.totalKurus), x.paymentLabel ?? ""], ...(x.depositKurus ? [["Depozito", tl(x.depositKurus), d?.deposit?.statusLabel ?? ""]] : []),
  ] });
  if (!r.veri.readOnly) o.baglar.push({ label: `Kiralama #${x.id} kaydını aç`, kind: "rental", id: x.id });
  return {
    kiralama: `#${x.id}`, kategori: d?.category ?? "belirsiz", durum: ASAMA[x.stage] ?? x.statusLabel, alis: x.start, iade: x.end, bugun: b.bugun, talep_tarihi: GUNU(x.createdAt), tamamlanma: GUNU(x.completedAt) ?? "tamamlanmadı",
    kira_toplami: tl(x.totalKurus), odeme: x.paymentLabel ?? "bilgi yok", depozito: x.depositKurus ? `${tl(x.depositKurus)}, ${d?.deposit?.statusLabel ?? "durumu bilinmiyor"}` : "yok",
    uyusmazlik: { open: "açık", resolved: "karara bağlandı" }[x.dispute] ?? "yok", ...(d?.refund ? { iade_odemesi: tl(d.refund.amountKurus) } : {}),
    izin_verilen_sonraki_durumlar: sonraki.length ? sonraki : "yok", ...(r.veri.readOnly ? { not: "Örnek kayıt, değiştirilemez." } : {}),
  };
}
async function kiralamaListesi(a, b, o) {
  const p = new URLSearchParams({ source: b.kaynak });
  if (Object.hasOwn(ASAMA, a.asama ?? "")) p.set("stage", a.asama);
  if (["overdue", "pickups", "returns"].includes(a.odak)) { p.set("focus", a.odak); p.set("sort", a.odak === "pickups" ? "start" : "end"); p.set("dir", "asc"); }
  if (!p.has("stage") && !p.has("focus")) return { hata: "Aşama ya da odak seçilmeli." };
  const r = await b.al("/api/crm/rentals?" + p);
  if (r.durum !== 200) return crmHata(r);
  const ad = [{ overdue: "İadesi geciken", pickups: "7 gün içinde teslim", returns: "7 gün içinde iade" }[a.odak], ASAMA[p.get("stage")]].filter(Boolean).join(", ");
  const l = r.veri.rentals.slice(0, 8);
  o.kayit = true;
  if (l.length) o.kanit.push({ kind: "table", title: `${ad}: ${sayi(r.veri.total)} kiralama`, columns: ["Kiralama", "Günler", "Kira"], rows: l.map((x) => [`#${x.id} ${kisa(x.title, 60)}`, `${x.start} – ${x.end}`, tl(x.totalKurus)]) });
  return { kaynak: KAYNAK[b.kaynak], secim: ad, bugun: b.bugun, toplam: `${sayi(r.veri.total)} kiralama`, ilk_kayitlar: l.map((x) => ({ kiralama: `#${x.id}`, durum: ASAMA[x.stage] ?? x.statusLabel, alis: x.start, iade: x.end, kira: tl(x.totalKurus), ...(x.dispute === "open" ? { uyusmazlik: "açık" } : {}) })) };
}
const BITMIS = ["completed", "archived"];
async function kampanyaDurumu(a, b, o) {
  const r = await b.al("/api/crm/campaigns/offers");
  if (r.durum !== 200) return crmHata(r);
  const l = r.veri.campaigns, n = (s) => l.filter((c) => c.stage === s).length;
  const sira = ["pending", "active", "paused", "planned", "rejected", "draft"];
  const acik = l.filter((c) => !BITMIS.includes(c.stage)).sort((x, y) => sira.indexOf(x.stage) - sira.indexOf(y.stage)).slice(0, 8);
  o.kayit = true;
  o.kanit.push({ kind: "metrics", title: "Kampanyalar", rows: [["Onay bekleyen", sayi(n("pending")), "Şu an"], ["Aktif", sayi(n("active")), "Şu an"], ["Tanımlanan kupon", sayi(l.reduce((t, c) => t + c.assigned, 0)), "Bütün kampanyalar"], ["Kullanılan kupon", sayi(l.reduce((t, c) => t + c.budget.uses, 0)), "Bütün kampanyalar"]] });
  return {
    onay_bekleyen: sayi(n("pending")), aktif: sayi(n("active")), duraklatilan: sayi(n("paused")), taslak: sayi(n("draft")), tamamlanan: sayi(n("completed")),
    kampanyalar: acik.map((c) => ({ ad: kisa(c.name, 80), durum: c.stageLabel, segment: c.rfmSegmentLabel, baslangic: c.start, bitis: c.end, istenen_butce: tl(c.budget.requestedKurus),
      ...(c.budget.approvedKurus === null ? {} : { onayli_butce: tl(c.budget.approvedKurus), harcanan: tl(c.budget.spentKurus), kalan: tl(c.budget.remainingKurus), butce_bitti: c.budget.exhausted ? "evet" : "hayır" }),
      tanimlanan_kupon: sayi(c.assigned), goren_kisi: sayi(c.reached), kullanilan: sayi(c.budget.uses) })),
    not: "Kampanya müşterinin hesabında görünür; e-posta ya da SMS gönderilmez.",
  };
}
async function finansOzeti(a, b, o) {
  const r = await b.al("/api/crm/finance?" + donemSorgusu(a, b));
  if (r.durum !== 200) return crmHata(r);
  const v = r.veri;
  const AD = { grossKurus: "Brüt hacim", discountKurus: "İndirim", refundKurus: "İade", netVolumeKurus: "Net kiralama hacmi", commissionKurus: "Net komisyon geliri", ownerEarningKurus: "Eşya sahiplerinin payı" };
  const satir = Object.entries(AD).filter(([k]) => v.metrics[k]).map(([k, ad]) => ({ ad, deger: tl(v.metrics[k].value), onceki_donem: tl(v.metrics[k].previous), degisim: degisim(v.metrics[k].changePct) }));
  const m = v.reconciliation;
  o.kanit.push({ kind: "metrics", title: "Finans özeti", period: v.period, rows: [...satir.map((x) => [x.ad, x.deger, x.degisim ?? "—"]), ...(m ? [["Mutabakat", m.matched ? "Uyuşuyor" : `${sayi(m.differenceTotal)} fark`, "Şu an"]] : [])] });
  return { ...donemMetni(v), kalemler: satir, mutabakat: !m ? "bu kaynakta yok" : m.matched ? "ödeme defteriyle uyuşuyor" : `${sayi(m.differenceTotal)} kayıtta fark var`,
    donemde_yapilan_iade: `${sayi(v.refunds.occurredInPeriod.count)} iade, ${tl(v.refunds.occurredInPeriod.amountKurus)}`, not: "Depozito gelir değildir ve bu kalemlere girmez." };
}
async function crmRehberi(a, b, o) {
  const k = konular(b.roller).find((x) => x.kod === a.konu);
  if (!k) return { hata: "Bu konu rehberde yok ya da rolüne kapalı." };
  o.baglar.push(konuYolu(k, b.roller));
  return { konu: k.ad, anlatim: k.metin };
}

const ISLEV = {
  customer: { plan_kur: planKur, ilan_ara: ilanAra, ilan_ayrinti: ilanAyrinti, ilan_karsilastir: ilanKarsilastir, bos_gun_bul: bosGunBul, hesabim, fiyat_rehberi: fiyatRehberi, kiralama_hazirla: kiralamaHazirla },
  staff: { donem_ozeti: donemOzeti, dagilim, rfm_ozeti: rfmOzeti, hizmet_ozeti: hizmetOzeti, kampanya_taslagi: kampanyaTaslagi, yonetici_ozeti: yoneticiOzeti, pazarlama_ozeti: pazarlamaOzeti, operasyon_ozeti: operasyonOzeti,
    kiralama_bak: kiralamaBak, kiralama_listesi: kiralamaListesi, kampanya_durumu: kampanyaDurumu, finans_ozeti: finansOzeti, crm_rehberi: crmRehberi },
};

const PERSONEL_ADIM = {
  donem_ozeti: ["Dönem göstergeleri okunuyor", "Dönem göstergeleri"], dagilim: ["Dağılıma bakılıyor", "Kategori ve tekrar dağılımı"], rfm_ozeti: ["RFM segmentleri okunuyor", "RFM segmentleri"],
  hizmet_ozeti: ["Destek ve iş kuyruklarına bakılıyor", "Destek ve iş kuyrukları"], kampanya_taslagi: ["İzinli kitle hesaplanıyor", "Kampanya kitlesi"],
  yonetici_ozeti: ["Kararlar ve uyarılar okunuyor", "Genel durum"], pazarlama_ozeti: ["Pazarlama özeti okunuyor", "Pazarlama özeti"], operasyon_ozeti: ["Bugünün işlerine bakılıyor", "Operasyon özeti"],
  kiralama_bak: ["Kiralama kaydına bakılıyor", "Kiralama kaydı"], kiralama_listesi: ["Kiralamalar taranıyor", "Kiralama listesi"], kampanya_durumu: ["Kampanyalar okunuyor", "Kampanya durumu"],
  finans_ozeti: ["Finans kayıtları okunuyor", "Finans özeti"], crm_rehberi: ["Rehbere bakılıyor", "CRM rehberi"],
};

/** Modelin istediği aracı çalıştırır. Kipte olmayan araç adı (uydurma ya da yönetici aracı) çalışmaz. */
/** Aracı vardır ama kişinin rolüne açık değildir. */
export const rolDisi = (ad, araclar) => Object.hasOwn(ISLEV.staff, ad) && !araclar.some((a) => a.name === ad);

export async function aracCalistir(mod, ad, arg, b, o) {
  const f = Object.hasOwn(ISLEV[mod], ad) ? ISLEV[mod][ad] : null;
  if (!f) return { hata: "Böyle bir araç yok." };
  const a = arg && typeof arg === "object" && !Array.isArray(arg) ? arg : {};
  if (mod === "customer") return f(a, b, o);
  const bitti = b.adim(PERSONEL_ADIM[ad][0]);
  const v = await f(a, b, o);
  bitti(v.hata ? `${PERSONEL_ADIM[ad][1]}: ${v.hata}` : PERSONEL_ADIM[ad][1], !v.hata);
  const yol = v.hata ? null : aracEkrani(ad, b.roller);
  if (yol) o.baglar.push(yol);
  return v;
}
