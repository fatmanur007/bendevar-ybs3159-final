/* Keşfet'in dokuz kategorisi ve önceki kategorilerin karşılığı (backend/lib/kesfet-kategori.js) · 2026-12-23
   Önceki kategoriler veri tabanında durur: gerçek ilanlar ve kiralama raporları onlara bağlıdır.
   Bu eşleme yalnız Keşfet'te gösterimi ve süzmeyi belirler. */

export const KESFET_KATEGORILERI = Object.freeze([
  { slug: "parti-etkinlik", ad: "Parti ve etkinlik" },
  { slug: "kamp-piknik", ad: "Kamp ve piknik" },
  { slug: "oyun-sinema", ad: "Oyun ve sinema" },
  { slug: "ev-temizligi", ad: "Ev temizliği" },
  { slug: "foto-video", ad: "Fotoğraf ve video" },
  { slug: "spor-deniz", ad: "Spor ve deniz" },
  { slug: "seyahat-tasima", ad: "Seyahat ve taşıma" },
  { slug: "tasarim-uretim", ad: "Tasarım ve üretim" },
  { slug: "tamirat-yenileme", ad: "Tamirat ve yenileme" },
]);

/** İlan verirken seçilebilen alt kategoriler (Keşfet kategorisi → alt kategoriler). */
export const ALT_KATEGORILER = Object.freeze({
  "parti-etkinlik": [["parti-ses", "Hoparlör ve ses sistemi"], ["karaoke-dj", "Karaoke ve DJ ekipmanı"], ["parti-fotograf", "Anlık fotoğraf ve fotoğraf köşesi"], ["parti-isik", "Işık ve sahne"], ["parti-masa-sandalye", "Masa, sandalye ve gölgelik"], ["parti-sus", "Süsleme ve sunum"]],
  "kamp-piknik": [["kamp-cadir", "Çadır ve gölgelik"], ["kamp-uyku", "Uyku tulumu ve mat"], ["kamp-mobilya", "Masa ve sandalye"], ["kamp-ocak", "Ocak ve mutfak"], ["kamp-sogutucu", "Buzdolabı ve termos"], ["kamp-enerji", "Güç istasyonu ve aydınlatma"]],
  "oyun-sinema": [["oyun-konsol", "Oyun konsolu"], ["oyun-vr", "VR gözlüğü"], ["oyun-direksiyon", "Direksiyon ve oyun aksesuarı"], ["sinema-projeksiyon", "Projeksiyon ve perde"], ["oyun-masa", "Kutu ve masa oyunları"]],
  "ev-temizligi": [["temizlik-koltuk-hali", "Koltuk ve halı yıkama"], ["temizlik-buhar", "Buharlı temizleyici"], ["temizlik-supurge", "Süpürge"], ["temizlik-basincli", "Basınçlı yıkama"], ["temizlik-cam", "Cam temizliği"]],
  "foto-video": [["foto-kamera", "Fotoğraf makinesi ve kamera"], ["foto-objektif", "Objektif"], ["foto-aksiyon", "Aksiyon kamerası ve drone"], ["foto-ses", "Mikrofon ve ses kaydı"], ["foto-isik", "Işık ve fon"], ["foto-destek", "Tripod ve gimbal"]],
  "spor-deniz": [["spor-bisiklet", "Bisiklet ve scooter"], ["spor-su", "SUP, kano ve şnorkel"], ["spor-raket", "Tenis ve padel"], ["spor-kis", "Kayak ve snowboard"], ["spor-fitness", "Fitness ekipmanı"], ["spor-doga", "Tırmanış ve yürüyüş"]],
  "seyahat-tasima": [["seyahat-valiz", "Valiz ve bavul"], ["seyahat-canta", "Sırt çantası"], ["seyahat-arac", "Portbagaj ve araç aksesuarı"], ["seyahat-tasima-arabasi", "Taşıma arabası ve vagon"], ["seyahat-bebek", "Puset ve oto koltuğu"]],
  "tasarim-uretim": [["tasarim-dikis", "Dikiş ve nakış"], ["tasarim-kesim", "Kesim ve baskı makinesi"], ["tasarim-3d", "3D yazıcı"], ["tasarim-cizim", "Grafik tablet ve çizim"], ["tasarim-hobi", "Hobi ve el işi"]],
  "tamirat-yenileme": [["tamirat-delme", "Matkap ve vidalama"], ["tamirat-kesme", "Kesme ve zımpara"], ["tamirat-olcum", "Lazer terazi ve ölçüm"], ["tamirat-boya", "Boya ve duvar"], ["tamirat-merdiven", "Merdiven ve iskele"], ["tamirat-bahce", "Bahçe aletleri"], ["tamirat-el-aleti", "El aletleri ve takım çantası"]],
});

/** Önceki (üst ya da alt) kategori → Keşfet kategorisi. */
export const ESKI_KARSILIK = Object.freeze({
  "ev-tamirat": "tamirat-yenileme",
  "elektrikli-el-aletleri": "tamirat-yenileme",
  "bahce-aletleri": "tamirat-yenileme",
  "merdiven-iskele": "tamirat-yenileme",
  "temizlik-makineleri": "ev-temizligi",
  "kamp-outdoor": "kamp-piknik",
  "cadir-uyku": "kamp-piknik",
  "kamp-mutfagi": "kamp-piknik",
  "bisiklet-scooter": "spor-deniz",
  "su-sporlari": "spor-deniz",
  teknoloji: "foto-video",
  "fotograf-video": "foto-video",
  "ses-muzik": "parti-etkinlik",
  "projeksiyon-ekran": "oyun-sinema",
  "oyun-konsolu": "oyun-sinema",
});

/** İstenen Keşfet kategorilerine karşılık gelen önceki kategori slug'ları. */
export const eskiSluglar = (istenen) => Object.keys(ESKI_KARSILIK).filter((s) => istenen.includes(ESKI_KARSILIK[s]));

/** İlanın Keşfet'te gösterilecek kategorisi. Yeni kategoriler kurulu değilse ilanın kendi kategorisi kalır. */
export function kesfetKategorisi(kurulu, slug, yedek) {
  const hedef = kurulu.get(ESKI_KARSILIK[slug]);
  return hedef ? { slug: hedef.slug, name: hedef.name } : yedek;
}
