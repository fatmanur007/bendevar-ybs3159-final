/* =====================================================================
   Demo ilanları zenginleştirme (database/demo-zengin.js) · 2026-12-23
   ---------------------------------------------------------------------
   Kullanım: DATABASE_PATH=… node database/demo-zengin.js
   - Alt kategoriler, marka ve model, uzun açıklama, yakın plan fotoğraflar, dolu günler,
     demo üyelerin demo ilanlara favorileri (gerçek üyenin favorisine dokunmaz).
   - Yalnız is_demo olan ve sahibi demo olan ilana yazar. Gerçek ilana, kiralamaya, favoriye ve
     değerlendirmeye dokunmaz. Sahibinin değiştirdiği marka ya da açıklama korunur.
   - Yeniden çalıştırmak zararsızdır; hiçbir kayıt silinmez.
   Dolu günler kiralama kaydı değildir (availability_blocks): CRM ve kazanç sayıları değişmez.
   Yol açıkça verilmelidir: varsayılan (asıl geliştirme) veri tabanına yazılmaz.
   ===================================================================== */
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ALT_KATEGORILER } from "../backend/lib/kesfet-kategori.js";
import { BOLGELER, yuvarla2 } from "../backend/lib/bolgeler.js";
import { bugunTR, gunEkle } from "../backend/lib/tarih.js";
import { audit, nowIso } from "../backend/lib/util.js";
import { openDatabase, transaction } from "./database.js";
import { DEMO_ILANLAR } from "./demo-katalog.js";
import { ESKI_ZENGIN, KESFET_ZENGIN } from "./demo-zengin-veri.js";

const UFUK = 150; // dolu günler bugünden sonraki kaç güne yayılır
const MAHALLELER = BOLGELER.filter((b) => b.mahalle);
const EK = { genislik: 960, yukseklik: 720 };

export const uzunAciklama = (z) => [...z.hakkinda, `İçinde neler var: ${z.icinde.join("; ")}.`, `Güvenli kullanım: ${z.guvenli}`].join("\n\n");

/** İlana özgü, tekrarlanabilir dolu aralıklar [bas, son). Her üç ilandan biri bugünü de kapsar. */
export function doluAraliklar(sira, bugun) {
  let gun = [-1, 2, 5, 9, 1, 12][sira % 6];
  const sonuc = [];
  for (let n = 0; gun < UFUK; n++) {
    const sure = 2 + ((sira * 3 + n * 5) % 5);
    sonuc.push([gunEkle(bugun, Math.max(0, gun)), gunEkle(bugun, gun + sure)]);
    gun += sure + 5 + ((sira * 7 + n * 4) % 11);
  }
  return sonuc.filter(([a, b]) => b > a);
}

/** @returns {{ altKategori: number, marka: number, aciklama: number, gorsel: number, dolu: number, favori: number, semt: number, ad: number, profil: number }} */
export function demoZenginlestir(db, { bugun = bugunTR() } = {}) {
  const st = {
    ust: db.prepare("SELECT id FROM categories WHERE slug = ? AND parent_id IS NULL"),
    alt: db.prepare("INSERT OR IGNORE INTO categories (slug, name, parent_id, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)"),
    kesfet: db.prepare(`SELECT l.id, d.demo_id FROM demo_catalog_items d JOIN listings l ON l.id = d.listing_id JOIN users u ON u.id = l.owner_id
                         WHERE l.is_demo = 1 AND u.is_demo = 1 AND l.deleted_at IS NULL ORDER BY d.display_order`),
    eski: db.prepare("SELECT l.id FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.id = ? AND l.title = ? AND l.is_demo = 1 AND u.is_demo = 1 AND l.deleted_at IS NULL"),
    marka: db.prepare("UPDATE listings SET brand = ?, model = ? WHERE id = ? AND brand IS NULL AND model IS NULL"),
    // Yalnız tohumun tek paragraflık özgün metni uzatılır; sonradan yazılan açıklama ezilmez
    aciklama: db.prepare("UPDATE listings SET description = ? WHERE id = ? AND description = ?"),
    aciklamaTam: db.prepare("UPDATE listings SET description = ? WHERE id = ? AND description = ?"),
    // Eski katalog İstanbul semtleriyle gelmişti; hizmet bölgesi Bandırma olduğu için görünen semt de oraya taşınır
    semt: db.prepare("UPDATE listings SET public_city = ?, public_district = ?, public_neighborhood = ?, approx_lat = ?, approx_lng = ? WHERE id = ? AND public_city = 'İstanbul'"),
    kapak: db.prepare("SELECT path, sort_order FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id"),
    gorsel: db.prepare("INSERT INTO listing_images (listing_id, path, alt_text, width, height, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    kaydir: db.prepare("UPDATE listing_images SET sort_order = sort_order + 2 WHERE listing_id = ? AND sort_order > 0 AND deleted_at IS NULL"),
    baslik: db.prepare("SELECT title FROM listings WHERE id = ?"),
    blokVar: db.prepare("SELECT count(*) AS n FROM availability_blocks WHERE listing_id = ? AND end_date > ?"),
    cakisma: db.prepare(`SELECT 1 FROM availability_blocks WHERE listing_id = ?1 AND start_date < ?3 AND ?2 < end_date
                         UNION ALL SELECT 1 FROM rentals WHERE listing_id = ?1 AND status IN ('pending', 'approved', 'confirmed', 'in_progress') AND start_date < ?3 AND ?2 < end_date`),
    blok: db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, note, created_at) VALUES (?, ?, ?, 'owner_block', NULL, ?)"),
    uyeler: db.prepare("SELECT id FROM users WHERE is_demo = 1 AND status = 'active' ORDER BY id"),
    favoriVar: db.prepare("SELECT 1 FROM favorites f JOIN listings l ON l.id = f.listing_id AND l.is_demo = 1 WHERE f.user_id = ? LIMIT 1"),
    favoriEkle: db.prepare("INSERT OR IGNORE INTO favorites (user_id, listing_id, created_at) SELECT ?, id, ? FROM listings WHERE id = ? AND owner_id <> ?"),
    ad: db.prepare("UPDATE profiles SET display_name = trim(replace(display_name, '(demo)', '')) WHERE display_name LIKE '%(demo)%' AND user_id IN (SELECT id FROM users WHERE is_demo = 1)"),
    // Demo üyenin profil semti de İstanbul'dan, en çok ilanının olduğu semte taşınır (ilanı yoksa sırayla bir Bandırma mahallesine)
    profiller: db.prepare("SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.is_demo = 1 AND p.city = 'İstanbul' ORDER BY p.user_id"),
    ilanYeri: db.prepare(`SELECT public_city AS il, public_district AS ilce, public_neighborhood AS mahalle FROM listings WHERE owner_id = ? AND is_demo = 1 AND deleted_at IS NULL AND public_neighborhood IS NOT NULL
                           GROUP BY 1, 2, 3 ORDER BY count(*) DESC, min(id) LIMIT 1`),
    profilYeri: db.prepare("UPDATE profiles SET city = ?, district = ?, neighborhood = ? WHERE user_id = ? AND city = 'İstanbul'"),
  };
  const sonuc = { altKategori: 0, marka: 0, aciklama: 0, gorsel: 0, dolu: 0, favori: 0, semt: 0, ad: 0, profil: 0 };
  transaction(db, () => {
    const simdi = nowIso();
    for (const [ust, altlar] of Object.entries(ALT_KATEGORILER)) {
      const u = st.ust.get(ust);
      if (!u) continue; // Keşfet kategorileri kurulu değil
      altlar.forEach(([slug, ad], i) => { sonuc.altKategori += Number(st.alt.run(slug, ad, u.id, i + 1, simdi).changes); });
    }
    const isle = (id, z, sira) => {
      sonuc.marka += Number(st.marka.run(z.marka, z.model, id).changes);
      if (z.hakkinda) sonuc.aciklama += Number(st.aciklama.run(uzunAciklama(z), id, z.hakkinda[0]).changes);
      const g = st.kapak.all(id);
      if (g.length && g[0].path.startsWith("assets/") && !g.some((x) => /-[23]\.webp$/.test(x.path))) {
        st.kaydir.run(id);
        const baslik = st.baslik.get(id).title;
        z.kareler.forEach(([, , , ne], i) => {
          st.gorsel.run(id, g[0].path.replace(/\.webp$/, `-${i + 2}.webp`), `${baslik}, yakın plan: ${ne}.`, EK.genislik, EK.yukseklik, g[0].sort_order + i + 1, simdi);
          sonuc.gorsel++;
        });
      }
      if (st.blokVar.get(id, bugun).n < 3) {
        for (const [a, b] of doluAraliklar(sira, bugun)) {
          if (st.cakisma.get(id, a, b)) continue;
          st.blok.run(id, a, b, simdi);
          sonuc.dolu++;
        }
      }
    };
    st.kesfet.all().forEach((l, i) => { const z = KESFET_ZENGIN[l.demo_id.replace(/^bv36-/, "")]; if (z) isle(l.id, z, i); });
    DEMO_ILANLAR.forEach((e, i) => {
      const z = ESKI_ZENGIN[path.basename(e.gorsel.yol, ".webp")];
      if (!z || !st.eski.get(e.id, e.baslik)) return;
      isle(e.id, z, i + 3);
      const [ilk, ...gerisi] = e.aciklama.split("\n\n");
      sonuc.aciklama += Number(st.aciklamaTam.run([ilk, z.ek, ...gerisi].join("\n\n"), e.id, e.aciklama).changes);
      const m = MAHALLELER[(i * 5) % MAHALLELER.length];
      sonuc.semt += Number(st.semt.run(m.il, m.ilce, m.mahalle, yuvarla2(m.lat), yuvarla2(m.lng), e.id).changes);
    });
    // Her demo üye 3–8 ilanı favoriler; ilk sıradaki ilanlar daha çok seçilir. Favorisi olan üye atlanır.
    const ilanlar = [...st.kesfet.all().map((l) => l.id), ...DEMO_ILANLAR.filter((e) => st.eski.get(e.id, e.baslik)).map((e) => e.id)];
    if (ilanlar.length) st.uyeler.all().forEach((u, i) => {
      if (st.favoriVar.get(u.id)) return;
      for (let n = 0; n < 3 + (i * 5) % 6; n++) {
        const x = ((i * 31 + n * 47) % 97) / 97;
        sonuc.favori += Number(st.favoriEkle.run(u.id, simdi, ilanlar[Math.floor(x ** 1.7 * ilanlar.length)], u.id).changes);
      }
    });
    sonuc.ad = Number(st.ad.run().changes);
    st.profiller.all().forEach((p, i) => {
      const y = st.ilanYeri.get(p.id) || MAHALLELER[(i * 3) % MAHALLELER.length];
      sonuc.profil += Number(st.profilYeri.run(y.il, y.ilce, y.mahalle, p.id).changes);
    });
    if (Object.values(sonuc).some(Boolean)) audit(db, { action: "seed.loaded", metadata: { part: "zengin", ...sonuc } });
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
    console.log("Eklenen:", JSON.stringify(demoZenginlestir(db)));
  } finally {
    db.close();
  }
}
