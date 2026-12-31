/* =====================================================================
   Ekipman doğrulaması (backend/lib/ekipman.js) · 2026-12-25
   ---------------------------------------------------------------------
   Üç ayrı bilgi birbirine karıştırılmaz:
     beyan   — sahibin "İçinde neler var" listesi ve "pakette yok" sözü
     görsel  — sahibin parçayla eşleştirdiği fotoğraf
     karar   — ekibin o fotoğrafa bakıp verdiği karar
   "Doğrulandı" yalnız kararla oluşur; fotoğraf değişince düşer. Eksik fotoğraf "parça yok" demek değildir.
   ===================================================================== */

import { gorselSrc } from "./gorsel.js";
import { benzerMi, bulanikMi } from "./foto-denetim.js";
import { kelimeler } from "./bolgeler.js";
import { ESKI_KARSILIK, KESFET_KATEGORILERI } from "./kesfet-kategori.js";
import { kuralaUyar } from "./secki.js";

export const PARCA_DURUMLARI = Object.freeze({
  verified: "Doğrulandı",
  unverified: "Henüz doğrulanamadı",
  photo_needed: "Ek fotoğraf gerekli",
  mismatch: "Beyan ile görsel arasında uyumsuzluk bulunuyor",
  not_included: "Pakette yok",
});

const G = "Güç kablosu", S = "Şarj cihazı", SK = "Şarj kablosu", B = "Batarya";
/** Alt kategori → onsuz eşyanın kullanılamayacağı parçalar. Eşyanın kendisi hepsinde zorunludur. */
export const ZORUNLU = Object.freeze({
  "parti-ses": [G], "karaoke-dj": [G, "Mikrofon"], "parti-fotograf": ["Film paketi"], "parti-isik": [G],
  "kamp-cadir": ["Direk", "Kazık"], "kamp-sogutucu": ["Araç çakmak kablosu"], "kamp-enerji": ["Priz adaptörü"],
  "oyun-konsol": ["Oyun kolu", G, "HDMI kablosu"], "oyun-vr": ["Kumanda", SK], "oyun-direksiyon": ["Pedal seti", G], "sinema-projeksiyon": [G, "Kumanda"], "oyun-masa": ["Kural kitapçığı"],
  "temizlik-koltuk-hali": ["Koltuk başlığı"], "temizlik-buhar": ["Zemin başlığı"], "temizlik-supurge": ["Hortum"], "temizlik-basincli": ["Tabanca", "Hortum"], "temizlik-cam": [S],
  "foto-kamera": [B, S], "foto-objektif": ["Ön kapak", "Arka kapak"], "foto-aksiyon": [B, SK], "foto-ses": ["Alıcı", SK], "foto-isik": ["Ayak", G],
  "spor-bisiklet": ["Kilit"], "spor-su": ["Kürek", "Pompa"], "spor-kis": ["Bağlama"], "seyahat-arac": ["Anahtar"],
  "tasarim-dikis": ["Pedal", G], "tasarim-kesim": ["Kesim matı", G], "tasarim-3d": [G], "tasarim-cizim": ["Kalem"],
  "tamirat-delme": [B, S], "tamirat-olcum": [B], "tamirat-kesme": [G], "tamirat-boya": ["Hazne", G], "tamirat-bahce": [G],
});
const ANA = Object.freeze({ key: "esyanin-kendisi", label: "Eşyanın kendisi" });

/** Başlıktaki söz → beklenen Keşfet kategorisi. Yalnız açık sözler; emin olunmayan söz yazılmaz. */
const BASLIK_KATEGORI = Object.freeze({
  "tamirat-yenileme": ["matkap", "vidalama", "zimpara", "lazer terazi", "boya tabanca", "testere", "merdiven"],
  "kamp-piknik": ["cadir", "uyku tulum", "kamp masa", "kamp ocak", "guc istasyon"],
  "oyun-sinema": ["projeksiyon", "oyun konsol", "playstation", "xbox", "vr gozluk"],
  "ev-temizligi": ["koltuk yikama", "hali yikama", "buharli temizleyici", "basincli yikama", "supurge"],
  "foto-video": ["objektif", "aksiyon kamera", "vlog kamera", "gimbal", "drone"],
  "spor-deniz": ["bisiklet", "padel", "tenis raket", "kano", "snowboard"],
  "seyahat-tasima": ["valiz", "bavul", "portbagaj"],
  "tasarim-uretim": ["dikis makine", "3d yazici", "vinil kesim", "grafik tablet"],
  "parti-etkinlik": ["karaoke", "parti hoparlor"],
});

const adetsiz = (ad) => ad.replace(/\s*\(\d+ adet\)$/, "");
export const parcaAnahtari = (ad) => kelimeler(adetsiz(ad)).join("-").slice(0, 80);
/** "Şarj cihazı" ile "Şarj aleti", "2 batarya" ile "Batarya" aynı parçadır: ilk kelime tutuyorsa ve özel kelime de varsa. */
const AYNI = { cihazi: ["cihaz", "alet"], kablosu: ["kablo"], paketi: ["paket", "film"] };
export function parcaTutar(beyan, zorunlu) {
  const b = kelimeler(adetsiz(beyan));
  return kelimeler(zorunlu).every((z) => (AYNI[z] ?? [z]).some((s) => b.some((k) => k.startsWith(s) || (s.length > 4 && s.startsWith(k) && k.length > 3))));
}

/** Açıklamadaki "İçinde neler var:" listesi (routes/ilan.js › aciklamaBolumleri ile aynı biçim). */
export function beyanEdilenler(aciklama) {
  const p = (aciklama ?? "").split(/\n\s*\n/).map((x) => x.trim()).find((x) => x.startsWith("İçinde neler var:"));
  return p ? p.slice("İçinde neler var:".length).replace(/\.$/, "").split(";").map((x) => x.trim()).filter(Boolean) : [];
}

export function ekipmanServisi(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'listing_equipment'").get()) return null; // 0042 uygulanmadıysa özellik kapalıdır
  const st = {
    slug: db.prepare("SELECT c.slug, p.slug AS ust FROM categories c LEFT JOIN categories p ON p.id = c.parent_id WHERE c.id = ?"),
    satirlar: db.prepare("SELECT * FROM listing_equipment WHERE listing_id = ?"),
    fotolar: db.prepare(`SELECT i.id, i.path, i.alt_text, k.sharpness, k.dhash, k.editor FROM listing_images i LEFT JOIN listing_image_checks k ON k.image_id = i.id
                          WHERE i.listing_id = ? AND i.deleted_at IS NULL ORDER BY i.sort_order, i.id`),
    baskaIlan: db.prepare(`SELECT k.dhash, i.listing_id FROM listing_image_checks k JOIN listing_images i ON i.id = k.image_id AND i.deleted_at IS NULL
                             JOIN listings l ON l.id = i.listing_id AND l.deleted_at IS NULL WHERE i.listing_id <> ? ORDER BY k.image_id DESC LIMIT 20000`),
    olcumYaz: db.prepare("INSERT OR REPLACE INTO listing_image_checks (image_id, sharpness, dhash, editor, created_at) VALUES (?, ?, ?, ?, ?)"),
    beyanYaz: db.prepare(`INSERT INTO listing_equipment (listing_id, item_key, included, image_id, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (listing_id, item_key) DO UPDATE SET included = excluded.included, image_id = excluded.image_id, review_status = 'none', reviewed_image_id = NULL, reviewed_label = NULL,
        note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = excluded.updated_at
      WHERE listing_equipment.included <> excluded.included OR listing_equipment.image_id IS NOT excluded.image_id`),
    kararYaz: db.prepare(`INSERT INTO listing_equipment (listing_id, item_key, image_id, review_status, reviewed_image_id, reviewed_label, note, reviewed_by, reviewed_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (listing_id, item_key) DO UPDATE SET image_id = excluded.image_id, review_status = excluded.review_status, reviewed_image_id = excluded.reviewed_image_id, reviewed_label = excluded.reviewed_label,
        note = excluded.note, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at, updated_at = excluded.updated_at`),
  };

  /** İlanın parça listesi. Sıra: eşyanın kendisi, zorunlular, öteki beyanlar. */
  function durum(l) {
    const kat = l.category_id ? st.slug.get(l.category_id) : null;
    const fotolar = st.fotolar.all(l.id);
    const kayit = new Map(st.satirlar.all(l.id).map((r) => [r.item_key, r]));
    const beyan = beyanEdilenler(l.description);
    const kalemler = [{ ...ANA, mandatory: true, declared: true }];
    const eslesen = new Set();
    for (const z of ZORUNLU[kat?.slug] ?? []) {
      const b = beyan.find((x) => !eslesen.has(x) && parcaTutar(x, z));
      if (b) eslesen.add(b);
      kalemler.push({ key: b ? parcaAnahtari(b) : parcaAnahtari(z), label: b ?? z, mandatory: true, declared: Boolean(b) });
    }
    for (const b of beyan) if (!eslesen.has(b)) kalemler.push({ key: parcaAnahtari(b), label: b, mandatory: false, declared: true });
    const gorulen = new Set();
    const items = kalemler.filter((k) => k.key && !gorulen.has(k.key) && gorulen.add(k.key)).map((k) => {
      const r = kayit.get(k.key);
      const foto = fotolar.find((f) => f.id === r?.image_id) ?? (k.key === ANA.key ? fotolar[0] : null) ?? null; // eşyanın kendisi için seçim yoksa kapak
      const yok = !k.declared && r?.included === 0;
      const gecerli = r && r.review_status !== "none" && r.reviewed_label === k.label && (r.review_status !== "verified" || (foto && r.reviewed_image_id === foto.id));
      const bulanik = Boolean(foto && foto.sharpness !== null && bulanikMi(foto.sharpness));
      // Fotoğrafı eklenmemiş parça yalnız "henüz doğrulanamadı" görünür: ek fotoğraf isteğe bağlıdır. "Ek fotoğraf gerekli" bulanık karede ya da ekip isteyince yazar.
      const status = yok ? "not_included" : gecerli ? r.review_status : bulanik ? "photo_needed" : "unverified";
      return { ...k, status, statusLabel: PARCA_DURUMLARI[status], imageId: foto?.id ?? null, note: gecerli ? r.note : null, reviewedAt: gecerli ? r.reviewed_at : null, awaitsAnswer: !k.declared && !yok };
    });
    const zorunlu = items.filter((x) => x.mandatory && x.status !== "not_included");
    return {
      items,
      verifiedCount: items.filter((x) => x.status === "verified").length,
      declaredCount: items.filter((x) => x.declared).length,
      // Zorunlu parçaların hepsi doğrulanmadan ve bir uyumsuzluk varken ilan doğrulanmış sayılmaz
      complete: zorunlu.every((x) => x.status === "verified") && !items.some((x) => x.status === "mismatch"),
    };
  }

  /** Fotoğraf uyarıları. Kesin karar değildir; başka ilan bilgisi yalnız ekibe verilir. */
  function uyarilar(l, { ekip = false } = {}) {
    const fotolar = st.fotolar.all(l.id);
    const liste = [];
    fotolar.forEach((f, i) => {
      if (f.sharpness === null) return;
      if (bulanikMi(f.sharpness)) liste.push({ imageId: f.id, kind: "blurry", text: `${i + 1}. fotoğraf bulanık görünüyor. Daha net bir kare ekleyebilirsin.` });
      const ilk = fotolar.findIndex((o, j) => j < i && o.dhash && benzerMi(o.dhash, f.dhash));
      if (ilk >= 0) liste.push({ imageId: f.id, kind: "duplicate", text: `${i + 1}. fotoğraf, ${ilk + 1}. fotoğrafla neredeyse aynı. Başka bir açı daha çok iş görür.` });
      if (f.editor) liste.push({ imageId: f.id, kind: "edited", text: `${i + 1}. fotoğrafın dosyasında düzenleme programı izi var (${f.editor}). Eşyayı olduğu gibi gösteren fotoğraf kullan.` });
    });
    const kat = l.category_id ? st.slug.get(l.category_id) : null;
    const ust = kat && (KESFET_KATEGORILERI.some((k) => k.slug === (kat.ust ?? kat.slug)) ? (kat.ust ?? kat.slug) : ESKI_KARSILIK[kat.slug] ?? ESKI_KARSILIK[kat.ust]);
    if (ust && l.title) {
      const tutan = Object.keys(BASLIK_KATEGORI).filter((s) => kuralaUyar({ sozler: BASLIK_KATEGORI[s] }, l));
      if (tutan.length && !tutan.includes(ust)) liste.push({ imageId: null, kind: "category", text: `Başlık “${KESFET_KATEGORILERI.find((k) => k.slug === tutan[0]).ad}” kategorisine daha yakın görünüyor. Kategoriyi kontrol et.` });
    }
    if (ekip && fotolar.some((f) => f.dhash)) {
      const baska = st.baskaIlan.all(l.id);
      for (const [i, f] of fotolar.entries()) {
        if (!f.dhash) continue;
        const e = baska.find((o) => benzerMi(o.dhash, f.dhash));
        if (e) liste.push({ imageId: f.id, kind: "elsewhere", text: `${i + 1}. fotoğrafa çok benzeyen bir kare #${e.listing_id} numaralı ilanda da var. Kesin sonuç değildir; elle bak.` });
      }
    }
    return liste;
  }

  /** Kiracıya giden özet: uyumsuzluk çözülene kadar yalnız "henüz doğrulanamadı" görünür; not ve fotoğraf eşlemesi gitmez. */
  function kiraciyaOzet(l) {
    const d = durum(l);
    return {
      complete: d.complete, verifiedCount: d.verifiedCount,
      items: d.items.filter((x) => x.declared).map((x) => { const s = ["verified"].includes(x.status) ? x.status : "unverified"; return { key: x.key, label: x.label, status: s, statusLabel: PARCA_DURUMLARI[s] }; }),
      notIncluded: d.items.filter((x) => x.status === "not_included").map((x) => x.label),
    };
  }
  return { st, durum, uyarilar, kiraciyaOzet, fotolar: (id) => st.fotolar.all(id).map((f) => ({ id: f.id, src: gorselSrc(f.path, { kucuk: true }), full: gorselSrc(f.path), alt: f.alt_text, checked: f.sharpness !== null })) };
}
