/* =====================================================================
   İlan moderasyonu (backend/lib/moderasyon.js) · P07
   ---------------------------------------------------------------------
   Yönetici onaylı yayın (2026-12-27):
   1. Eksik ya da geçersiz ilan gönderilemez (yayinEksikleri → 400, ilan taslak kalır).
   2. Eksiksiz yeni ilan her zaman pending_review olur; yönetici onaylamadan yayına çıkmaz.
      Metin kurallarına (metinKurallari) takılan ilanda nedenler de yazılır.
   3. Önceden onaylanmış ilan duraklatılıp açılırsa ya da düzenlenirse yalnız kurala
      takıldığında yeniden incelemeye gider.
   4. Yönetici kararı (onay / düzeltme isteği / ret / askıya alma / yeniden yayın) yönetim alanından gelir
      (backend/routes/yonetim.js · P11).
      Bu dosyadaki durumGecisi() o kararların da tek kapısıdır.

   NE YAPILIR, NE YAPILMAZ (arayüzde de aynen yazar):
   - Yapılır: başlık, marka, model, açıklama ve kurallarda TÜRKÇE ANAHTAR KELİME
     ve kalıp araması; iletişim bilgisi (telefon, e-posta, bağlantı, IBAN) araması;
     olağandışı yüksek günlük fiyat denetimi.
   - Yapılmaz: fotoğraf içeriği analizi, yapay zekâ ile sınıflandırma, kimlik ya da
     sahiplik doğrulaması, dış servis sorgusu. Bunlar çalışıyormuş gibi gösterilmez.
   Anahtar kelime listesi kısa ve bilinçli olarak temkinlidir: kurala takılmak ilanı
   REDDETMEZ, yalnız insan incelemesine gönderir. Yanlış alarm bir gecikmedir, ret değil.
   ===================================================================== */

import { sadeMetin } from "./bolgeler.js";

export const KURAL_SURUMU = "p07-2026-12";

/** Sahibe gösterilen durum adları (arayüz aynı adları kullanır). */
export const DURUM_ADLARI = Object.freeze({
  draft: "Taslak",
  pending_review: "Onay Bekliyor",
  published: "Yayında",
  rejected: "Reddedildi",
  paused: "Duraklatıldı",
  suspended: "Askıya alındı",
  archived: "Arşivlendi",
  removed: "Kaldırıldı",
});

/* "Düzeltme Bekliyor" ayrı bir veri tabanı durumu değildir: ilan rejected durumundadır ve son geçmiş
   kaydında bu kod vardır. Tek kaynak geçmiş kaydıdır; ayrıca bir işaret saklanmaz. */
export const DUZELTME_KODU = "changes_requested";
export const DUZELTME_ADI = "Düzeltme Bekliyor";
/** SQL: ilandan düzeltme istenmiş mi (0/1). l: listings tablosunun takma adı. */
export const duzeltmeSql = (l) => `(${l}.status = 'rejected' AND coalesce((SELECT ev.rule_codes FROM listing_status_events ev
  WHERE ev.listing_id = ${l}.id ORDER BY ev.id DESC LIMIT 1), '') = '["${DUZELTME_KODU}"]')`;
export const durumAdi = (durum, duzeltme) => (duzeltme ? DUZELTME_ADI : DURUM_ADLARI[durum]);
export const olayAdi = (e) => (e.to_status === "rejected" && e.rule_codes === `["${DUZELTME_KODU}"]` ? "Düzeltme istendi" : DURUM_ADLARI[e.to_status]);

/* Kalıplar sadeMetin() çıktısı üzerinde çalışır: küçük harf, Türkçe harfler sade
   (ı→i, ş→s, ğ→g, ü→u, ö→o, ç→c), noktalama → boşluk. Kelime sınırı: boşluk ya da uç. */
const kelime = (...liste) => new RegExp(`(?:^| )(?:${liste.join("|")})(?: |$)`);

const KURALLAR = [
  {
    kod: "weapon",
    ad: "Silah ya da mühimmat olabilecek ifade",
    kalip: kelime("silah\\w*", "tabanca\\w*", "tufek\\w*", "pompali", "mermi\\w*", "fisek\\w*", "kurusiki", "sarjor\\w*", "musta", "sustali", "kelebek bicak\\w*", "av tufeg\\w*"),
  },
  {
    kod: "explosive_hazard",
    ad: "Patlayıcı ya da tehlikeli madde olabilecek ifade",
    kalip: kelime("patlayici\\w*", "dinamit\\w*", "havai fisek\\w*", "zehir\\w*", "asit\\w*"),
  },
  {
    kod: "drug_medicine",
    ad: "Uyuşturucu ya da reçeteli ilaç olabilecek ifade",
    kalip: kelime("uyusturucu\\w*", "esrar\\w*", "kokain\\w*", "eroin\\w*", "receteli", "antidepresan\\w*", "steroid\\w*"),
  },
  {
    kod: "counterfeit",
    ad: "Sahte, çakma ya da replika ürün olabilecek ifade",
    kalip: kelime("replika\\w*", "cakma", "sahte", "imitasyon\\w*", "muadil marka"),
  },
  {
    kod: "documents_stolen",
    ad: "Kimlik belgesi ya da çalıntı eşya olabilecek ifade",
    kalip: kelime("kimlik karti\\w*", "pasaport\\w*", "ehliyet\\w*", "calinti\\w*", "faturasiz"),
  },
  {
    kod: "live_animal",
    ad: "Canlı hayvan olabilecek ifade",
    kalip: kelime("canli hayvan\\w*", "yavru kopek\\w*", "yavru kedi\\w*"),
  },
  {
    kod: "off_platform",
    ad: "Platform dışı ödeme ya da iletişim yönlendirmesi",
    kalip: kelime("whatsapp\\w*", "telegram\\w*", "iban\\w*", "kapora\\w*", "on odeme\\w*", "elden nakit", "havale ile"),
  },
];

// Ham metin üzerinde (sadeleştirmeden önce) aranan iletişim bilgisi kalıpları.
const TELEFON = /(?:\+?90[\s.-]?)?\(?0?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
const EPOSTA = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const BAGLANTI = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|com\.tr|io|me)\b/i;
const IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;

/** Günlük fiyat bu değerin üstündeyse (kuruş) insan incelemesine gider: 20.000 TL. */
export const OLAGANDISI_GUNLUK_FIYAT = 2_000_000;

/**
 * İlanın metin alanlarını kurallara göre tarar.
 * @returns {{ kodlar: string[], nedenler: string[] }} boşsa ilan "düşük riskli".
 */
export function metinKurallari(ilan) {
  const ham = [ilan.title, ilan.brand, ilan.model, ilan.description, ilan.rules].filter(Boolean).join("\n");
  const sade = sadeMetin(ham);
  const bulunan = [];
  for (const k of KURALLAR) if (k.kalip.test(sade)) bulunan.push(k);
  if (TELEFON.test(ham) || EPOSTA.test(ham) || BAGLANTI.test(ham) || IBAN.test(ham)) {
    bulunan.push({ kod: "contact_info", ad: "Metinde telefon, e-posta, bağlantı ya da IBAN olabilir" });
  }
  if (ilan.daily_price_kurus > OLAGANDISI_GUNLUK_FIYAT) {
    bulunan.push({ kod: "price_unusual", ad: "Günlük fiyat olağandışı yüksek (20.000 TL üstü)" });
  }
  return { kodlar: bulunan.map((k) => k.kod), nedenler: bulunan.map((k) => k.ad) };
}

export const DURUMLAR = Object.keys(DURUM_ADLARI);

/* Kim, hangi durumdan hangisine geçirebilir. Tablo dışı her geçiş 409 olur.
   "submit" yayın isteğidir: sonucu her zaman pending_review'dur. */
export const SAHIP_GECISLERI = Object.freeze({
  submit: ["draft", "rejected"],
  pause: ["published"],
  resume: ["paused"],
  archive: ["draft", "published", "paused", "rejected", "pending_review"],
  restore: ["archived"], // arşivden taslağa döner
  withdraw: ["pending_review"], // incelemeden çekip taslağa döner
});

export const YONETICI_GECISLERI = Object.freeze({
  approve: ["pending_review"],
  reject: ["pending_review"],
  request_changes: ["pending_review"],
  suspend: ["published", "paused", "pending_review"],
  reinstate: ["suspended"],
});

/** Sahip düzenleyebilir mi? Askıya alınmış, kaldırılmış ya da arşivdeki ilan düzenlenemez (arşiv önce taslağa döner). */
export const DUZENLENEBILIR = new Set(["draft", "pending_review", "published", "rejected", "paused"]);
