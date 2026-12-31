/* =====================================================================
   Beş mevsim kampanyası (backend/lib/sezon.js) · 2026-12-25
   Ad, kısa anlatım ve eşya grupları burada; tarihler seasonal_campaigns tablosunda (CRM › Pazarlama › Mevsim).
   Kampanya indirim değildir: fiyatı ilan sahibi belirler, burada hiçbir fiyat değişmez.
   ===================================================================== */

import { IHTIYAC as N } from "./konsept.js";

const g = "assets/images/galeri/";
const k = "assets/images/kesfet/";
const grup = (name, ...kurallar) => Object.freeze({ name, kurallar });
const ORGANIZASYON = { sozler: ["karaoke", "dj", "parti"], altlar: ["karaoke-dj", "parti-sus", "parti-fotograf"], haric: ["hoparlor"] };

export const SEZONLAR = Object.freeze({
  "yeni-yil": { title: "Yeni Yıla Hazır Ol", season: "Yılbaşı", line: "Ev kalabalık olacak. Perdeyi, müziği ve ışığı o geceye kirala.", image: k + "etkinlik/parti-hoparloru.webp",
    groups: [grup("Projeksiyon", N.projeksiyon, N.perde), grup("Ses sistemi", N.ses), grup("Organizasyon ekipmanı", ORGANIZASYON), grup("Aydınlatma", N.isik)] },
  "ramazan-bayrami": { title: "Bayramda Evler Hazır", season: "Ramazan Bayramı", line: "Misafir gelmeden evi hazırla: masa, sandalye ve derin temizlik.", image: k + "temizlik/koltuk-yikama.webp",
    groups: [grup("Masa ve sandalye", N.oturma), grup("Misafir ağırlama", { sozler: ["semaver", "cay makine", "kahve makine", "servis", "sisme yatak", "misafir yatak"] }), grup("Ev temizliği", N.koltukYikama, N.buharli, N.supurge), grup("Organizasyon ekipmanı", ORGANIZASYON)] },
  bahar: { title: "Bahçene Bahar Gelsin", season: "İlkbahar", line: "Kıştan kalanı yıka, çimi biç, bahçeyi yeniden kur.", image: k + "temizlik/basincli-yikama.webp",
    groups: [grup("Bahçe bakımı", N.bahceBakim), grup("Çim biçme", N.cim), grup("Basınçlı yıkama", N.basincli), grup("Bahçe düzenleme", N.tasima, N.merdiven)] },
  mezuniyet: { title: "Mezuniyet Anı Senin", season: "Mezuniyet", line: "Kepler havadayken net çıksın: kamera, tripod ve ışık.", image: g + "gal04-fotograf.webp",
    groups: [grup("Fotoğraf makinesi", N.kamera, N.aniFoto), grup("Tripod", N.tripod), grup("Aydınlatma", N.cekimIsigi), grup("Video çekimi", N.video)] },
  yaz: { title: "Doğaya Kaçış", season: "Yaz", line: "Çadırı, sandalyeyi ve soğuk içeceği yükle; yol seni beklesin.", image: g + "gal02-kamp.webp",
    groups: [grup("Kamp çadırı", N.cadir), grup("Sandalye ve masa", N.oturma), grup("Taşınabilir soğutucu", N.sogutucu), grup("Kamp aydınlatması", N.enerji)] },
});

/** Tarihe göre durum. Başlamamış kampanya hiçbir yerde "şu an" diye gösterilmez. */
export function sezonDurumu(r, bugun) {
  if (!r.is_active) return "off";
  return bugun < r.start_date ? "upcoming" : bugun > r.end_date ? "ended" : "active";
}
