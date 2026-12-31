/* =====================================================================
   Keşfet demo kataloğu: 36 ilan, 9 kategori (database/demo-kesfet36.js)
   ---------------------------------------------------------------------
   Kullanım: DATABASE_PATH=… node database/demo-kesfet36.js
   Kaynak: database/kesfet36/ilanlar.json · görseller: website/assets/images/kesfet/
   - Aynı demoId ikinci kez eklenmez; yeniden çalıştırmak zararsızdır.
   - Önceki örnek katalog SİLİNMEZ, durumu değişmez: yalnız is_demo olan, sahibi demo olan
     ve başlığı + görseli demo-katalog.js ile birebir tutan ilan Keşfet'ten gizlenir.
   - Her ilan için ayrı, işaretli bir demo hesabı açılır; var olan hiçbir hesapla eşleştirilmez.
   - Depozito, kondisyon ve süre kaynakta yoktur: depozitosuz, "İyi", 1–30 gün örnek değerdir.
   Yol açıkça verilmelidir: varsayılan (asıl geliştirme) veri tabanına yazılmaz.
   ===================================================================== */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { BOLGELER, sadeMetin, yuvarla2 } from "../backend/lib/bolgeler.js";
import { KESFET_KATEGORILERI } from "../backend/lib/kesfet-kategori.js";
import { hashPassword } from "../backend/lib/password.js";
import { audit, nowIso } from "../backend/lib/util.js";
import { openDatabase, transaction } from "./database.js";
import { DEMO_ILANLAR } from "./demo-katalog.js";
import { DEMO_PAROLA } from "./seed.js";

const KOK = path.join(import.meta.dirname, "..", "website");
const T = "2026-12-01T09:00:00.000Z";

export const KESFET36 = Object.freeze(
  JSON.parse(readFileSync(path.join(import.meta.dirname, "kesfet36", "ilanlar.json"), "utf8")).sort((a, b) => a.displayOrder - b.displayOrder),
);

// Yalnız fotoğrafta görülen ve başlıkta yazanı anlatır; marka, ölçü ya da kapasite iddiası yoktur.
const ACIKLAMA = {
  "anlik-fotograf": "Doğum günü ya da küçük bir buluşmada anı fotoğrafı çekmek için bilek askılı, pembe anlık fotoğraf makinesi.",
  "kamp-cadiri": "Aileyle kamp için geniş girişli, pencereleri sineklikli bej çadır.",
  "oyun-konsolu": "Evde iki kişilik oyun akşamı için iki kollu oyun konsolu.",
  "koltuk-yikama": "Koltuk, halı ve minder lekeleri için hortumlu, çift hazneli yıkama makinesi.",
  "vlog-kamera": "Kendini çekerken kadrajı görebileceğin, yana açılan ekranlı kamera; boyun askısı üzerinde.",
  sup: "Sakin denizde gezinti için SUP tahtası ve kürek.",
  "buyuk-valiz": "Uzun yolculuklar için dört tekerlekli, çekme kollu, sert kabuklu büyük valiz.",
  "kesim-makinesi": "Etiket, sticker ve kâğıt işleri için masaüstü vinil kesim makinesi ve kesim altlığı.",
  matkap: "Raf, perde rayı ve mobilya montajı gibi ev işleri için çantasında akülü matkap ve uç seti.",
  "mini-projeksiyon": "Evde film gecesi için ayağı üzerinde açısı ayarlanan mini projeksiyon.",
  "parti-hoparloru": "Ev partisi ve küçük kutlamalar için ışıklı, taşınabilir hoparlör.",
  "dag-bisikleti": "Toprak yol ve patika gezileri için ön amortisörlü dağ bisikleti.",
  "guc-istasyonu": "Kampta ya da araçta küçük cihazları çalıştırmak için prizli ve USB çıkışlı güç istasyonu.",
  "grafik-tablet": "Dijital çizim ve fotoğraf rötuşu için ekranlı grafik tablet ve kalemi.",
  "kamp-vagonu": "Plaj, piknik ve kamp eşyasını tek seferde taşımak için katlanır, tekerlekli vagon.",
  "yaka-mikrofonu": "Röportaj ve video çekimi için şarj kutusunda iki kablosuz yaka mikrofonu, alıcısı ve rüzgâr tüyleri.",
  "lazer-terazi": "Raf, tablo ve fayans hizalamak için tripod üzerinde lazer terazi.",
  "buharli-temizleyici": "Sert zeminleri buharla temizlemek için hortumlu, zemin başlıklı makine.",
  "vr-gozlugu": "Sanal gerçeklik oyunlarını denemek için gözlük ve iki kumanda.",
  "piknik-seti": "Piknik ve kamp için katlanır masa ile iki sandalye.",
  "fotograf-yazicisi": "Telefondaki kareleri küçük baskılara dönüştürmek için taşınabilir fotoğraf yazıcısı.",
  "telefon-gimbali": "Yürürken daha sabit video çekmek için kendi ayağı üzerinde durabilen telefon gimbalı.",
  karaoke: "Evde şarkı akşamı için iki mikrofonlu, taşınabilir karaoke seti.",
  "basincli-yikama": "Balkon, avlu ve araç temizliği için hortumlu, tekerlekli basınçlı yıkama makinesi.",
  padel: "Kort için iki padel raketi ve üç top.",
  portbagaj: "Tatil yolunda ek bagaj alanı için araç üstüne takılan kapalı kutu. Aracının tavan barına uygunluğunu almadan önce sor.",
  zimpara: "Ahşap yüzeyleri boyaya hazırlamak için toz torbalı zımpara makinesi ve iki zımpara diski.",
  "aksiyon-kamerasi": "Deniz ve spor çekimleri için yüzer tutacağa takılı aksiyon kamerası.",
  "yaris-direksiyonu": "Yarış oyunları için masaya sabitlenen direksiyon ve pedal seti.",
  "dj-kontrol": "Evde miks denemek için iki kanallı DJ kontrol cihazı.",
  "arac-buzdolabi": "Yolda ve kampta yiyecek içeceği serin tutmak için taşınabilir araç buzdolabı.",
  "boya-tabancasi": "Duvar, çit ve mobilya boyamak için hazneli, elektrikli boya tabancası.",
  "seyahat-cantasi": "Kısa seyahatler için geniş açılan, çok bölmeli sırt çantası.",
  "dikis-makinesi": "Paça, perde ve küçük tadilat işleri için dijital ekranlı dikiş makinesi.",
  "katlanir-bisiklet": "Şehir içi kısa yollar için katlanınca az yer kaplayan bisiklet.",
  "islak-kuru-supurge": "Atölye, balkon ve tadilat sonrası temizlik için ıslak kuru süpürge.",
};

const mahalleler = new Map(BOLGELER.filter((b) => b.mahalle).map((b) => [sadeMetin(b.mahalle).replace(/ /g, ""), b]));
/** Kaynaktaki mahalleyi sitenin listesine bağlar ("Hacıyusuf" → "Hacı Yusuf"). */
const bolgeCoz = (ad) => mahalleler.get(sadeMetin(ad).replace(/ /g, "")) ?? null;
const kisaAd = (o) => o.demoId.replace(/^bv36-/, "");

/** Kaynak dosyayı ve görselleri denetler; hazır kayıtları döner. */
async function hazirla() {
  const kategori = new Map(KESFET_KATEGORILERI.map((k) => [k.ad, k.slug]));
  const kayitlar = [];
  for (const o of KESFET36) {
    const hata = (m) => new Error(`${o.demoId}: ${m}`);
    const yol = `assets/images/kesfet/${o.image.replace(/^ilanlar\//, "")}`;
    const bolge = bolgeCoz(o.neighborhood);
    if (o.isDemo !== true) throw hata("demo işareti yok");
    if (!kategori.has(o.category)) throw hata("kategori tanımsız");
    if (!bolge || bolge.ilce !== o.district) throw hata("mahalle listede yok");
    if (!ACIKLAMA[kisaAd(o)]) throw hata("açıklama yok");
    const m = await sharp(path.join(KOK, yol)).metadata();
    if (m.format !== "webp" || m.width !== o.width || m.height !== o.height || m.width * 3 !== m.height * 4) throw hata("görsel ölçüsü ya da biçimi tutmuyor");
    kayitlar.push({ ...o, yol, bolge, slug: kategori.get(o.category), aciklama: ACIKLAMA[kisaAd(o)] });
  }
  for (const alan of ["demoId", "image", "displayOrder"]) {
    if (new Set(KESFET36.map((o) => o[alan])).size !== KESFET36.length) throw new Error(`${alan} yineleniyor`);
  }
  return kayitlar;
}

/** @returns {{ kategori: number, ilan: number, hesap: number, gizlenen: number }} bu çalıştırmada EKLENENLER */
export async function kesfet36Ekle(db) {
  const kayitlar = await hazirla();
  const varMi = db.prepare("SELECT 1 FROM demo_catalog_items WHERE demo_id = ?");
  const ozetler = new Map();
  for (const o of kayitlar) if (!varMi.get(o.demoId)) ozetler.set(o.demoId, await hashPassword(DEMO_PAROLA));

  const st = {
    kategori: db.prepare("INSERT OR IGNORE INTO categories (slug, name, parent_id, sort_order, is_active, created_at) VALUES (?, ?, NULL, ?, 1, ?)"),
    kategoriNo: db.prepare("SELECT id FROM categories WHERE slug = ?"),
    hesapVar: db.prepare("SELECT 1 FROM users WHERE email = ?"),
    hesap: db.prepare("INSERT INTO users (email, password_hash, email_verified_at, status, is_demo, created_at, updated_at) VALUES (?, ?, ?, 'active', 1, ?, ?)"),
    profil: db.prepare("INSERT INTO profiles (user_id, display_name, bio, city, district, neighborhood, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)"),
    ilan: db.prepare(`INSERT INTO listings (owner_id, category_id, title, description, condition, daily_price_kurus, deposit_kurus, min_days, max_days,
                        delivery_pickup, delivery_by_owner, public_city, public_district, public_neighborhood, approx_lat, approx_lng,
                        status, is_demo, published_at, created_at, updated_at)
                      VALUES (?, ?, ?, ?, 'good', ?, 0, 1, 30, 1, 0, ?, ?, ?, ?, ?, 'published', 1, ?, ?, ?)`),
    gorsel: db.prepare("INSERT INTO listing_images (listing_id, path, alt_text, width, height, sort_order, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"),
    kayit: db.prepare("INSERT INTO demo_catalog_items (listing_id, demo_id, display_order, search_terms, created_at) VALUES (?, ?, ?, ?, ?)"),
    // Başlık, ilk görsel, demo işareti ve demo sahip birlikte tutmazsa ilana dokunulmaz
    gizle: db.prepare(`INSERT OR IGNORE INTO listing_explore_hidden (listing_id, reason, created_at)
                       SELECT l.id, 'onceki-demo-katalog', ?1 FROM listings l JOIN users u ON u.id = l.owner_id
                        WHERE l.id = ?2 AND l.is_demo = 1 AND u.is_demo = 1 AND l.title = ?3
                          AND (SELECT i.path FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.sort_order, i.id LIMIT 1) = ?4`),
  };

  const sonuc = { kategori: 0, ilan: 0, hesap: 0, gizlenen: 0 };
  transaction(db, () => {
    const simdi = nowIso();
    KESFET_KATEGORILERI.forEach((k, i) => { sonuc.kategori += Number(st.kategori.run(k.slug, k.ad, i + 1, T).changes); });
    for (const o of kayitlar) {
      if (varMi.get(o.demoId)) continue;
      const eposta = `kesfet36-${kisaAd(o)}@demo.bendevar.test`;
      if (st.hesapVar.get(eposta)) throw new Error(`${eposta} zaten var; hesap eşleştirilmedi, işlem geri alındı.`);
      const b = o.bolge;
      const sahip = Number(st.hesap.run(eposta, ozetler.get(o.demoId), T, T, T).lastInsertRowid);
      st.profil.run(sahip, `${o.ownerName} (demo)`, b.il, b.ilce, b.mahalle, T, T);
      const ilan = Number(st.ilan.run(sahip, st.kategoriNo.get(o.slug).id, o.title, o.aciklama, o.dailyPriceTRY * 100,
        b.il, b.ilce, b.mahalle, yuvarla2(b.lat), yuvarla2(b.lng), T, T, T).lastInsertRowid);
      st.gorsel.run(ilan, o.yol, `${o.title}, konsept ürün fotoğrafı.`, o.width, o.height, T);
      st.kayit.run(ilan, o.demoId, o.displayOrder, o.searchTerms ?? "", simdi);
      sonuc.hesap++;
      sonuc.ilan++;
    }
    for (const e of DEMO_ILANLAR) sonuc.gizlenen += Number(st.gizle.run(simdi, e.id, e.baslik, e.gorsel.yol).changes);
    if (Object.values(sonuc).some(Boolean)) audit(db, { action: "seed.loaded", metadata: { part: "kesfet36", ...sonuc } });
  });
  return sonuc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const vt = process.env.DATABASE_PATH;
  if (!vt || !existsSync(vt) || path.basename(vt) === "bendevar-dev.sqlite") {
    console.error("DATABASE_PATH açıkça verilmeli; asıl geliştirme veri tabanına yazılmaz.");
    process.exit(1);
  }
  const db = openDatabase(vt);
  try {
    const s = await kesfet36Ekle(db);
    console.log(`Eklenen: ${s.kategori} kategori, ${s.ilan} ilan, ${s.hesap} demo hesap · Keşfet'ten gizlenen eski demo ilan: ${s.gizlenen}`);
  } finally {
    db.close();
  }
}
