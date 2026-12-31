/* =====================================================================
   Deterministik demo tohumu (database/seed.js) · P04
   ---------------------------------------------------------------------
   - Yalnız development ve test ortamında çalışır; üretimde ya da üretime
     ait bir veri tabanında hata verip durur.
   - Sabit kimlik numaraları ve sabit zaman damgalarıyla aynı kayıtları
     üretir. Parola özetleri her çalıştırmada farklıdır (rastgele tuz);
     bu bilinçli bir güvenlik özelliğidir.
   - Bütün kişiler SENTETİK. E-postalar ayrılmış .test alan adında;
     adresler gerçek bir yeri göstermez, koordinat yoktur.
   - Üç parça: "temel" (P04: hesaplar, kategoriler, adresler),
     "katalog" (P05: ek demo üyeler, 27 demo ilan, kapalı günler) ve
     "alt-kategori" (P07: 12 alt kategori).
     Temeli yüklü bir veri tabanında yalnız eksik parça yüklenir.
   ===================================================================== */

import { getMeta, transaction } from "./database.js";
import { migrationStatus } from "./migrate.js";
import { hashPassword } from "../backend/lib/password.js";
import { audit, nowIso } from "../backend/lib/util.js";
import { DEMO_ILANLAR, DEMO_KAPALI_GUNLER, DEMO_UYELER } from "./demo-katalog.js";
import { bolgeBul } from "../backend/lib/bolgeler.js";

/** Yalnız yerel demo hesapları içindir. Üretimde tohum çalışmadığı için bu hesaplar orada var olamaz. */
export const DEMO_PAROLA = "galeri";
const T = "2026-12-01T09:00:00.000Z";

export const DEMO_KULLANICILAR = Object.freeze([
  { id: 1, email: "ayse@demo.bendevar.test", ad: "Ayşe (demo)", mahalle: "Paşabayır", roller: [] },
  { id: 2, email: "mert@demo.bendevar.test", ad: "Mert (demo)", mahalle: "Levent", roller: [] },
  { id: 3, email: "yonetici@demo.bendevar.test", ad: "Yönetici (demo)", mahalle: null, roller: ["admin"] },
  { id: 4, email: "operasyon@demo.bendevar.test", ad: "Operasyon (demo)", mahalle: null, roller: ["ops"] },
  { id: 5, email: "pazarlama@demo.bendevar.test", ad: "Pazarlama (demo)", mahalle: null, roller: ["marketing"] },
]);

const KATEGORILER = [
  { id: 1, slug: "ev-tamirat", ad: "Ev ve Tamirat", sira: 10 },
  { id: 2, slug: "kamp-outdoor", ad: "Kamp ve Outdoor", sira: 20 },
  { id: 3, slug: "teknoloji", ad: "Teknoloji", sira: 30 },
];

// P07: alt kategoriler (üst kategori kimliği → alt kategoriler). Sabit kimlikler: üst × 100 + sıra.
const ALT_KATEGORILER = [
  { id: 101, ust: 1, slug: "elektrikli-el-aletleri", ad: "Elektrikli el aletleri" },
  { id: 102, ust: 1, slug: "bahce-aletleri", ad: "Bahçe aletleri" },
  { id: 103, ust: 1, slug: "merdiven-iskele", ad: "Merdiven ve iskele" },
  { id: 104, ust: 1, slug: "temizlik-makineleri", ad: "Temizlik makineleri" },
  { id: 201, ust: 2, slug: "cadir-uyku", ad: "Çadır ve uyku" },
  { id: 202, ust: 2, slug: "kamp-mutfagi", ad: "Kamp mutfağı" },
  { id: 203, ust: 2, slug: "bisiklet-scooter", ad: "Bisiklet ve scooter" },
  { id: 204, ust: 2, slug: "su-sporlari", ad: "Su sporları" },
  { id: 301, ust: 3, slug: "fotograf-video", ad: "Fotoğraf ve video" },
  { id: 302, ust: 3, slug: "ses-muzik", ad: "Ses ve müzik" },
  { id: 303, ust: 3, slug: "projeksiyon-ekran", ad: "Projeksiyon ve ekran" },
  { id: 304, ust: 3, slug: "oyun-konsolu", ad: "Oyun konsolu" },
];

const ADRESLER = [
  { id: 1, kullanici: 1, etiket: "Ev", satir: "Demo Sokak No: 1 (sentetik adres)", mahalle: "Paşabayır" },
  { id: 2, kullanici: 2, etiket: "Ev", satir: "Örnek Cadde No: 2 (sentetik adres)", mahalle: "Levent" },
];

export function assertSeedAllowed(db, config) {
  if (config.isProduction) throw new Error("Tohum verisi üretimde çalıştırılamaz.");
  const ortam = getMeta(db, "environment");
  if (!ortam) throw new Error("Önce göçleri uygula: npm run db:migrate");
  if (ortam === "production" || ortam !== config.nodeEnv) {
    throw new Error(`Bu veri tabanı "${ortam}" ortamına ait; tohum yüklenmedi.`);
  }
  if (migrationStatus(db).pending.length) throw new Error("Bekleyen göç var: npm run db:migrate");
  const eksik = eksikParcalar(db);
  if (!eksik.length) throw new Error("Tohum zaten yüklü. Baştan kurmak için: npm run db:reset");
  return eksik;
}

function eksikParcalar(db) {
  const eksik = [];
  if (!getMeta(db, "seeded_at")) eksik.push("temel");
  if (!getMeta(db, "seeded_catalog_at")) eksik.push("katalog");
  if (!getMeta(db, "seeded_subcategories_at")) eksik.push("alt-kategori");
  return eksik;
}

export async function seed(db, config) {
  const parcalar = assertSeedAllowed(db, config);

  // Özetler işlem dışında hesaplanır (async). Her kullanıcıya ayrı tuz.
  const ozetler = new Map();
  if (parcalar.includes("temel")) for (const k of DEMO_KULLANICILAR) ozetler.set(k.id, await hashPassword(DEMO_PAROLA));
  if (parcalar.includes("katalog")) for (const k of DEMO_UYELER) ozetler.set(k.id, await hashPassword(DEMO_PAROLA));

  const sonuc = { parts: [], users: 0, categories: 0, addresses: 0, listings: 0, blocks: 0 };
  transaction(db, () => {
    const eksik = assertSeedAllowed(db, config); // yarış durumuna karşı işlem içinde yeniden
    if (eksik.includes("temel")) Object.assign(sonuc, temelYukle(db, ozetler));
    if (eksik.includes("katalog")) {
      const k = katalogYukle(db, ozetler);
      sonuc.users += k.users;
      sonuc.listings = k.listings;
      sonuc.blocks = k.blocks;
    }
    if (eksik.includes("alt-kategori")) sonuc.categories += altKategoriYukle(db);
    sonuc.parts = eksik;
  });
  return sonuc;
}

function temelYukle(db, ozetler) {
  const kat = db.prepare(
    "INSERT INTO categories (id, slug, name, parent_id, sort_order, is_active, created_at) VALUES (?, ?, ?, NULL, ?, 1, ?)",
  );
  for (const k of KATEGORILER) kat.run(k.id, k.slug, k.ad, k.sira, T);

  const kul = kullaniciEkleyici(db);
  const rol = db.prepare("INSERT INTO user_roles (user_id, role, granted_by, granted_at) VALUES (?, ?, NULL, ?)");
  for (const k of DEMO_KULLANICILAR) {
    kul(k.id, k.email, ozetler.get(k.id), k.ad, k.mahalle ? "Balıkesir" : null, k.mahalle ? "Bandırma" : null, k.mahalle);
    for (const r of k.roller) rol.run(k.id, r, T);
  }

  const adr = db.prepare(
    `INSERT INTO private_addresses (id, user_id, label, line1, line2, neighborhood, district, city, postal_code,
       latitude, longitude, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?, 'Bandırma', 'Balıkesir', NULL, NULL, NULL, 1, ?, ?)`,
  );
  for (const a of ADRESLER) adr.run(a.id, a.kullanici, a.etiket, a.satir, a.mahalle, T, T);

  const izin = db.prepare(
    "INSERT INTO consents (user_id, purpose, granted, document_version, source, created_at) VALUES (?, 'marketing_email', ?, NULL, 'seed', ?)",
  );
  izin.run(1, 1, T);
  izin.run(2, 0, T);

  db.prepare("INSERT INTO app_meta (key, value) VALUES ('seeded_at', ?)").run(nowIso());
  audit(db, { action: "seed.loaded", metadata: { part: "temel", users: DEMO_KULLANICILAR.length, categories: KATEGORILER.length } });
  return { users: DEMO_KULLANICILAR.length, categories: KATEGORILER.length, addresses: ADRESLER.length };
}

/** P07 parçası: alt kategoriler. Üst kategoriler "temel" parçada yüklüdür. */
function altKategoriYukle(db) {
  const kat = db.prepare(
    "INSERT INTO categories (id, slug, name, parent_id, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
  );
  for (const k of ALT_KATEGORILER) kat.run(k.id, k.slug, k.ad, k.ust, k.id % 100, T);
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('seeded_subcategories_at', ?)").run(nowIso());
  audit(db, { action: "seed.loaded", metadata: { part: "alt-kategori", categories: ALT_KATEGORILER.length } });
  return ALT_KATEGORILER.length;
}

function kullaniciEkleyici(db) {
  const kul = db.prepare(
    `INSERT INTO users (id, email, password_hash, email_verified_at, status, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', 1, ?, ?)`,
  );
  const pro = db.prepare(
    `INSERT INTO profiles (user_id, display_name, bio, city, district, neighborhood, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
  );
  return (id, email, ozet, ad, il, ilce, mahalle) => {
    const yeni = Number(kul.run(id, email, ozet, T, T, T).lastInsertRowid);
    pro.run(yeni, ad, il, ilce, mahalle, T, T);
    return yeni;
  };
}

function katalogYukle(db, ozetler) {
  if (!getMeta(db, "seeded_at")) throw new Error("Katalog için önce temel tohum gerekli.");
  // Yeni demo üyelerin numarası veri tabanına bırakılır: geliştirmede açılmış bir hesap 6 numarayı almış olabilir.
  // Boş veri tabanında sonuç yine 6–10'dur. İlanlar sahiplerine e-postayla eşlenir.
  const kul = kullaniciEkleyici(db);
  const numara = new Map([[1, 1], [2, 2]]);
  for (const u of DEMO_UYELER) {
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(u.email)) throw new Error(`${u.email} zaten var; npm run db:reset ile baştan kur.`);
    const b = bolgeBul(u.bolge);
    numara.set(u.id, kul(null, u.email, ozetler.get(u.id), u.ad, b.il, b.ilce, b.mahalle));
  }
  if (db.prepare("SELECT count(*) AS n FROM listings").get().n) throw new Error("Veri tabanında ilan var; demo katalog yalnız boş katalogla yüklenir.");

  const ilan = db.prepare(
    `INSERT INTO listings (id, owner_id, category_id, pickup_address_id, title, description, condition,
       daily_price_kurus, deposit_kurus, currency, min_days, max_days, delivery_pickup, delivery_by_owner,
       public_city, public_district, public_neighborhood, approx_lat, approx_lng, status, is_demo,
       published_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'TRY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  );
  const gorsel = db.prepare(
    `INSERT INTO listing_images (listing_id, path, alt_text, width, height, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const l of DEMO_ILANLAR) {
    ilan.run(
      l.id, numara.get(l.sahip), l.kategori, l.teslimAdresi, l.baslik, l.aciklama, l.kondisyon,
      l.gunlukKurus, l.depozitoKurus, l.minGun, l.maksGun, l.elden, l.getirir,
      l.il, l.ilce, l.mahalle, l.lat, l.lng, l.durum,
      l.durum === "draft" ? null : T, T, T,
    );
    gorsel.run(l.id, l.gorsel.yol, l.gorsel.alt, l.gorsel.en, l.gorsel.boy, 0, T);
    // P06: galeri için ikinci, açıkça etiketli kullanım görseli (konsept)
    gorsel.run(l.id, l.kullanimGorseli.yol, l.kullanimGorseli.alt, l.kullanimGorseli.en, l.kullanimGorseli.boy, 1, T);
  }

  const kapali = db.prepare(
    "INSERT INTO availability_blocks (listing_id, start_date, end_date, reason, note, created_at) VALUES (?, ?, ?, ?, 'Demo: sahibi bu günlerde vermiyor', ?)",
  );
  for (const [id, bas, bit, neden] of DEMO_KAPALI_GUNLER) kapali.run(id, bas, bit, neden, T);

  db.prepare("INSERT INTO app_meta (key, value) VALUES ('seeded_catalog_at', ?)").run(nowIso());
  audit(db, { action: "seed.loaded", metadata: { part: "katalog", users: DEMO_UYELER.length, listings: DEMO_ILANLAR.length } });
  return { users: DEMO_UYELER.length, listings: DEMO_ILANLAR.length, blocks: DEMO_KAPALI_GUNLER.length };
}
