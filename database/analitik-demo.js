/* =====================================================================
   Sentetik analitik veri seti (database/analitik-demo.js) · P11
   ---------------------------------------------------------------------
   Ders 11 CRM belgesindeki dokuz varlık, iş kuralları (BR01–BR10) ve
   sabit seed (20261207) ile deterministik üretim. AYRI bir SQLite
   dosyasına yazılır (uygulama veri tabanıyla aynı klasör,
   analitik-demo.sqlite); uygulamanın kullanıcı, ilan ya da kiralama
   tablolarına hiçbir satır yazmaz. Üretimde açılmaz.

   Her kayıt kurgusaldır: gerçek kişi, telefon, e-posta ya da adres yok.
   Ders 11'de komisyon %10'dur (BendeVar 2.0'ın %12'si değil); bu veri seti
   Ders 11 kuralını kullanır ve yönetim panelinde açıkça etiketlenir.

   Komut satırı:  node database/analitik-demo.js [dosya]   (yeniden üretir)
   ===================================================================== */

import { createHash } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { gunEkle, gunFarki } from "../backend/lib/tarih.js";

export const DEMO_SEED = 20261207;
export const DEMO_KAPSAM = Object.freeze({ bas: "2026-01-01", bit: "2026-10-31" });
export const DEMO_KOMISYON_YUZDE = 10;
export const DEMO_DOSYA_ADI = "analitik-demo.sqlite";
const HEDEF = Object.freeze({ musteri: 800, ilan: 100, kiralama: 2500, etkilesim: 200, talep: 120, kampanya: 6 });

/** Satır komisyonu: roundHalfUp(net × %10), kuruş. */
export const satirKomisyonu = (netKurus) => Math.floor((netKurus * DEMO_KOMISYON_YUZDE + 50) / 100);

const SEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE customers (
  customer_id TEXT PRIMARY KEY, created_at TEXT NOT NULL,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('Renter', 'Owner', 'Both')),
  acquisition_channel TEXT NOT NULL CHECK (acquisition_channel IN ('Social', 'Search', 'Referral', 'Direct')),
  display_name TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive'))
) STRICT;
CREATE TABLE products (
  product_id TEXT PRIMARY KEY, owner_customer_id TEXT NOT NULL REFERENCES customers (customer_id),
  listing_name TEXT NOT NULL, variety TEXT NOT NULL, category TEXT NOT NULL,
  daily_price INTEGER NOT NULL CHECK (daily_price > 0), active INTEGER NOT NULL CHECK (active IN (0, 1)),
  condition TEXT NOT NULL CHECK (condition IN ('New', 'Good', 'Fair')), created_at TEXT NOT NULL
) STRICT;
CREATE TABLE rentals (
  rental_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers (customer_id),
  owner_customer_id TEXT NOT NULL REFERENCES customers (customer_id), created_at TEXT NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  rental_status TEXT NOT NULL CHECK (rental_status IN ('Pending', 'Confirmed', 'InProgress', 'Completed', 'Cancelled', 'Refunded')),
  rental_channel TEXT NOT NULL CHECK (rental_channel IN ('Web', 'App', 'Referral')),
  completed_at TEXT, refunded_at TEXT,
  CHECK (customer_id <> owner_customer_id), CHECK (end_date > start_date)
) STRICT;
CREATE TABLE rental_items (
  rental_item_id TEXT PRIMARY KEY, rental_id TEXT NOT NULL REFERENCES rentals (rental_id),
  product_id TEXT NOT NULL REFERENCES products (product_id), rental_days INTEGER NOT NULL CHECK (rental_days >= 1),
  daily_price_at_rental INTEGER NOT NULL CHECK (daily_price_at_rental > 0),
  discount_amount INTEGER NOT NULL CHECK (discount_amount >= 0), refund_amount INTEGER NOT NULL CHECK (refund_amount >= 0),
  UNIQUE (rental_id, product_id)
) STRICT;
CREATE TABLE interactions (
  interaction_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers (customer_id),
  interaction_date TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('Email', 'SMS', 'InApp', 'Web')),
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('Inquiry', 'Help', 'Feedback')), notes TEXT NOT NULL
) STRICT;
CREATE TABLE tickets (
  ticket_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers (customer_id),
  related_rental_id TEXT REFERENCES rentals (rental_id), created_at TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Delivery', 'LateReturn', 'Damage', 'MissingItem', 'Payment', 'General')),
  priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High')),
  status TEXT NOT NULL CHECK (status IN ('Open', 'InProgress', 'Resolved')), resolved_at TEXT
) STRICT;
CREATE TABLE campaigns (
  campaign_id TEXT PRIMARY KEY, campaign_name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('Email', 'SMS', 'InApp')), budget INTEGER NOT NULL CHECK (budget >= 0),
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Active', 'Ended', 'Archived'))
) STRICT;
CREATE TABLE campaign_events (
  event_id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns (campaign_id),
  customer_id TEXT NOT NULL REFERENCES customers (customer_id), event_date TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('Sent', 'Click', 'Conversion')),
  related_rental_id TEXT REFERENCES rentals (rental_id),
  CHECK ((event_type = 'Conversion') = (related_rental_id IS NOT NULL))
) STRICT;
CREATE TABLE consents (
  consent_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers (customer_id),
  channel TEXT NOT NULL CHECK (channel IN ('Email', 'SMS', 'InApp')),
  permission_status TEXT NOT NULL CHECK (permission_status IN ('Granted', 'Revoked')), updated_at TEXT NOT NULL,
  UNIQUE (customer_id, channel, updated_at)
) STRICT;
`;

export const KATALOG = [
  ["Akülü matkap", "El aletleri", 180], ["Darbeli matkap", "El aletleri", 220], ["Şarjlı vidalama", "El aletleri", 150],
  ["Dekupaj testere", "El aletleri", 190], ["Avuç taşlama", "El aletleri", 170], ["Katlanır merdiven", "Ev ve bakım", 120],
  ["Halı yıkama makinesi", "Ev ve bakım", 350], ["Basınçlı yıkama makinesi", "Ev ve bakım", 300], ["Elektrikli süpürge", "Ev ve bakım", 180],
  ["Dikiş makinesi", "Ev ve bakım", 250], ["4 kişilik çadır", "Kamp ve açık hava", 280], ["Uyku tulumu", "Kamp ve açık hava", 100],
  ["Katlanır kamp sandalyesi", "Kamp ve açık hava", 60], ["Kamp masası", "Kamp ve açık hava", 90], ["Şişme yatak", "Kamp ve açık hava", 140],
  ["Taşınabilir projeksiyon", "Elektronik", 450], ["Fotoğraf tripodu", "Elektronik", 110], ["Ring light", "Elektronik", 100],
  ["Taşınabilir hoparlör", "Elektronik", 220], ["Katlanır el arabası", "Taşıma ve etkinlik", 130],
];
export const SURE = { "El aletleri": [1, 2], "Kamp ve açık hava": [2, 4], Elektronik: [1, 3], "Ev ve bakım": [1, 2], "Taşıma ve etkinlik": [1, 3] };
export const AD = ["Deniz", "Ece", "Kaan", "Selin", "Burak", "Mert", "Ayşe", "Can", "Zeynep", "Emre", "Elif", "Onur", "Derya", "Kerem", "İpek", "Umut"];

/** mulberry32: küçük, deterministik PRNG. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Kayıtları bellekte üretir (dosyaya yazmadan). Aynı seed → aynı çıktı. */
export function demoKayitlariUret(seed = DEMO_SEED) {
  const r = prng(seed);
  const tam = (a, b) => a + Math.floor(r() * (b - a + 1));
  const sec = (dizi) => dizi[Math.floor(r() * dizi.length)];
  const agirlikli = (secenekler) => {
    const t = secenekler.reduce((x, [, w]) => x + w, 0);
    let k = r() * t;
    for (const [v, w] of secenekler) if ((k -= w) < 0) return v;
    return secenekler.at(-1)[0];
  };
  const id = (on, n) => `${on}${String(n).padStart(4, "0")}`;
  const zaman = (gun, saatBas = 9, saatBit = 21) =>
    new Date(Date.parse(`${gun}T${String(tam(saatBas, saatBit)).padStart(2, "0")}:${String(tam(0, 59)).padStart(2, "0")}:00+03:00`)).toISOString();
  const KAPSAM_GUN = gunFarki(DEMO_KAPSAM.bas, DEMO_KAPSAM.bit) + 1;
  const kesitSonuMs = Date.parse(`${gunEkle(DEMO_KAPSAM.bit, 1)}T00:00:00+03:00`) - 1;

  // Müşteriler: çoğu erken kayıt, sonra kademeli
  const musteriler = [];
  for (let i = 1; i <= HEDEF.musteri; i++) {
    const tip = agirlikli([["Renter", 70], ["Both", 20], ["Owner", 10]]);
    const gun = r() < 0.55 ? gunEkle(DEMO_KAPSAM.bas, tam(0, 20)) : gunEkle(DEMO_KAPSAM.bas, tam(21, KAPSAM_GUN - 30));
    musteriler.push({
      customer_id: id("C", i), created_at: zaman(gun), customer_type: tip,
      acquisition_channel: agirlikli([["Social", 35], ["Search", 30], ["Referral", 20], ["Direct", 15]]),
      display_name: `${sec(AD)} (sentetik ${i})`, status: r() < 0.04 ? "Inactive" : "Active",
      _gun: gun, _aktiflik: agirlikli([[0, 18], [1, 30], [3, 32], [8, 20]]),
    });
  }
  const sahipler = musteriler.filter((m) => m.customer_type !== "Renter").sort((a, b) => a._gun.localeCompare(b._gun));
  const kiracilar = musteriler.filter((m) => m.customer_type !== "Owner" && m._aktiflik > 0);

  // İlanlar: tür başına 5 fiziksel eşya; sahibin kaydı ilandan önce
  const ilanlar = [];
  let n = 0;
  for (const [cesit, kategori, tl] of KATALOG) {
    for (let k = 0; k < 5; k++) {
      n += 1;
      const sahip = sahipler[(n * 7 + k * 3) % Math.min(sahipler.length, 140)];
      const gun = gunEkle(sahip._gun, tam(0, n <= 70 ? 10 : 60));
      ilanlar.push({
        product_id: id("P", n), owner_customer_id: sahip.customer_id, listing_name: `${cesit} · ${sahip.display_name.split(" ")[0]} ${k + 1}`,
        variety: cesit, category: kategori, daily_price: tl * 100, active: r() < 0.94 ? 1 : 0,
        condition: agirlikli([["New", 20], ["Good", 60], ["Fair", 20]]), created_at: zaman(gun, 8, 12),
        _gun: gun, _populer: agirlikli([[1, 40], [2, 35], [4, 25]]),
      });
    }
  }

  // Mevsim: mayıs–eylül kamp; ilkbahar ev/bakım; yaz sonu etkinlik
  const mevsim = (kategori, ay) => {
    if (kategori === "Kamp ve açık hava") return ay >= 5 && ay <= 9 ? 3 : 0.6;
    if (kategori === "Ev ve bakım") return ay >= 3 && ay <= 5 ? 2 : 1;
    if (kategori === "Taşıma ve etkinlik") return ay >= 8 && ay <= 9 ? 2.5 : 1;
    return 1;
  };

  // Kapasite: ilan başına dolu aralıklar [bas, bitMs] (Pending/Cancelled bağlamaz)
  const dolu = new Map(ilanlar.map((p) => [p.product_id, []]));
  const bosMu = (pid, basMs, bitMs) => dolu.get(pid).every(([a, b]) => bitMs <= a || basMs >= b);

  const kiralamalar = [];
  const kalemler = [];
  let deneme = 0;
  while (kiralamalar.length < HEDEF.kiralama && deneme < HEDEF.kiralama * 12) {
    deneme += 1;
    const kiraci = agirlikli(kiracilar.map((m) => [m, m._aktiflik]));
    const basGun = gunEkle(DEMO_KAPSAM.bas, tam(3, KAPSAM_GUN - 1));
    const tarih = new Date(`${basGun}T12:00:00Z`);
    const haftaGunu = tarih.getUTCDay();
    if ((haftaGunu === 5 || haftaGunu === 6 ? 1 : 0.55) < r()) continue; // cuma–cumartesi daha olası
    const ay = tarih.getUTCMonth() + 1;
    const urun = agirlikli(ilanlar.map((p) => [p, p._populer * mevsim(p.category, ay) * (p.active ? 1 : 0.2)]));
    if (urun.owner_customer_id === kiraci.customer_id) continue;
    const olusturmaGun = gunEkle(basGun, -tam(0, 6));
    if (olusturmaGun < kiraci._gun || olusturmaGun < urun._gun || olusturmaGun < DEMO_KAPSAM.bas) continue;
    const [enAz, enCok] = SURE[urun.category];
    const gun = tam(enAz, enCok) + (r() < 0.1 ? 1 : 0);
    const bitGun = gunEkle(basGun, gun);
    const basMs = Date.parse(`${basGun}T00:00:00+03:00`);
    const planBitMs = Date.parse(`${bitGun}T00:00:00+03:00`);

    // Durum: iptal %7; bitiş kesiti aşarsa sürüyor; aksi tamamlandı (%3 tam iade)
    let durum;
    if (r() < 0.07) durum = "Cancelled";
    else if (planBitMs > kesitSonuMs) durum = "InProgress";
    else durum = r() < 0.03 ? "Refunded" : "Completed";
    let completedAt = null;
    let kapasiteBit = planBitMs;
    if (durum === "Completed" || durum === "Refunded") {
      const gec = r() < 0.05 ? tam(1, 2) : 0;
      const donus = Date.parse(`${gunEkle(bitGun, gec)}T${String(tam(10, 20)).padStart(2, "0")}:00:00+03:00`);
      completedAt = new Date(Math.min(donus, kesitSonuMs)).toISOString();
      kapasiteBit = Math.max(planBitMs, Date.parse(completedAt));
    } else if (durum === "InProgress") {
      kapasiteBit = Math.max(planBitMs, kesitSonuMs);
    }
    const urunler = [urun];
    if (r() < 0.1) {
      const ek = ilanlar.find((p) => p.owner_customer_id === urun.owner_customer_id && p.product_id !== urun.product_id && p._gun <= olusturmaGun && p.active);
      if (ek) urunler.push(ek);
    }
    if (durum !== "Cancelled" && !urunler.every((p) => bosMu(p.product_id, basMs, kapasiteBit))) continue;
    if (durum !== "Cancelled") for (const p of urunler) dolu.get(p.product_id).push([basMs, kapasiteBit]);

    const no = kiralamalar.length + 1;
    const rid = id("R", no);
    let iadeVar = false;
    for (const p of urunler) {
      const brut = gun * p.daily_price;
      const indirim = r() < 0.15 ? Math.round((brut * tam(10, 20)) / 100 / 100) * 100 : 0;
      let iade = 0;
      if (durum === "Refunded") iade = brut - indirim;
      else if (durum === "Completed" && r() < 0.04) iade = Math.min(brut - indirim, Math.round(((brut - indirim) * tam(20, 50)) / 100 / 100) * 100);
      if (iade > 0) iadeVar = true;
      kalemler.push({ rental_item_id: id("RI", kalemler.length + 1), rental_id: rid, product_id: p.product_id, rental_days: gun,
                      daily_price_at_rental: p.daily_price, discount_amount: indirim, refund_amount: iade });
    }
    const refundedAt = iadeVar ? new Date(Math.min(Date.parse(completedAt) + tam(2, 72) * 3600 * 1000, kesitSonuMs)).toISOString() : null;
    kiralamalar.push({
      rental_id: rid, customer_id: kiraci.customer_id, owner_customer_id: urun.owner_customer_id,
      created_at: zaman(olusturmaGun, 8, 20 > 0 ? 20 : 20), start_date: basGun, end_date: bitGun, rental_status: durum,
      rental_channel: agirlikli([["Web", 60], ["App", 30], ["Referral", 10]]), completed_at: completedAt, refunded_at: refundedAt,
    });
  }
  // CreatedAt ≤ StartDate (aynı gün içinde saat sonra olabilir; gün kuralı)
  for (const k of kiralamalar) if (k.created_at > `${k.start_date}T21:00:00.000Z` && k.created_at.slice(0, 10) > k.start_date) k.created_at = `${k.start_date}T05:00:00.000Z`;

  const musteriMap = new Map(musteriler.map((m) => [m.customer_id, m]));
  const kesitIso = new Date(kesitSonuMs).toISOString();

  // Destek talepleri: %70 bir kiralamaya bağlı (kiracı ya da sahip)
  const KATEGORI = ["Delivery", "LateReturn", "Damage", "MissingItem", "Payment", "General"];
  const talepler = [];
  const tamamlananlar = kiralamalar.filter((k) => k.rental_status !== "Cancelled");
  for (let i = 1; i <= HEDEF.talep; i++) {
    let musteri, iliskili = null, enErken;
    if (r() < 0.7) {
      const k = sec(tamamlananlar);
      iliskili = k.rental_id;
      musteri = r() < 0.75 ? k.customer_id : k.owner_customer_id;
      enErken = Date.parse(`${k.start_date}T09:00:00+03:00`);
    } else {
      musteri = sec(musteriler).customer_id;
      enErken = Date.parse(musteriMap.get(musteri).created_at);
    }
    const acilis = Math.min(enErken + tam(0, 20 * 24) * 3600 * 1000, kesitSonuMs - 3600 * 1000);
    const durum = acilis > kesitSonuMs - 5 * 86400000 ? sec(["Open", "InProgress", "Resolved"]) : agirlikli([["Resolved", 85], ["Open", 8], ["InProgress", 7]]);
    const cozum = durum === "Resolved" ? new Date(Math.min(acilis + tam(1, 96) * 3600 * 1000, kesitSonuMs)).toISOString() : null;
    talepler.push({
      ticket_id: id("T", i), customer_id: musteri, related_rental_id: iliskili, created_at: new Date(acilis).toISOString(),
      category: iliskili ? sec(KATEGORI.slice(0, 5)) : sec(["General", "Payment", "General"]),
      priority: agirlikli([["Low", 30], ["Medium", 50], ["High", 20]]), status: durum, resolved_at: cozum,
    });
  }

  const etkilesimler = [];
  for (let i = 1; i <= HEDEF.etkilesim; i++) {
    const m = sec(musteriler);
    const t = Math.min(Date.parse(m.created_at) + tam(0, 200) * 86400000, kesitSonuMs);
    etkilesimler.push({ interaction_id: id("I", i), customer_id: m.customer_id, interaction_date: new Date(t).toISOString(),
      channel: sec(["Email", "SMS", "InApp", "Web"]), interaction_type: sec(["Inquiry", "Help", "Feedback"]), notes: "Kurgusal etkileşim notu." });
  }

  // İzinler: kayıtta karar; bir kısmı sonradan geri alınır
  const izinler = [];
  for (const m of musteriler) {
    for (const [kanal, olasilik] of [["Email", 0.6], ["SMS", 0.35], ["InApp", 0.8]]) {
      if (r() >= olasilik) continue;
      izinler.push({ consent_id: id("CO", izinler.length + 1), customer_id: m.customer_id, channel: kanal, permission_status: "Granted", updated_at: m.created_at });
      if (r() < 0.12) {
        const geri = Math.min(Date.parse(m.created_at) + tam(10, 200) * 86400000, kesitSonuMs);
        izinler.push({ consent_id: id("CO", izinler.length + 1), customer_id: m.customer_id, channel: kanal, permission_status: "Revoked", updated_at: new Date(geri).toISOString() });
      }
    }
  }
  const izinVarMi = (musteri, kanal, anIso) => {
    let son = null;
    for (const z of izinler) if (z.customer_id === musteri && z.channel === kanal && z.updated_at <= anIso && (!son || z.updated_at > son.updated_at)) son = z;
    return son?.permission_status === "Granted";
  };

  const KAMPANYA = [
    ["Bahar bakımı", "2026-03-15", "2026-04-15", "Email"], ["Komşu paylaşımı", "2026-04-20", "2026-05-20", "InApp"],
    ["Yaz kampı", "2026-06-01", "2026-07-15", "Email"], ["Hafta sonu keşfi", "2026-07-20", "2026-08-20", "SMS"],
    ["Fotoğraf deneyimi", "2026-08-25", "2026-09-25", "InApp"], ["Sonbahar hazırlığı", "2026-10-01", "2026-10-31", "Email"],
  ];
  const kampanyalar = KAMPANYA.map(([ad, bas, bit, kanal], i) => ({
    campaign_id: id("CA", i + 1), campaign_name: ad, start_date: bas, end_date: bit, channel: kanal,
    budget: tam(5, 30) * 100000, status: bit < DEMO_KAPSAM.bit ? "Ended" : "Active",
  }));
  const olaylar = [];
  const atfedilen = new Set();
  const gecerliKiralamalar = kiralamalar.filter((k) => k.rental_status === "Completed");
  for (const c of kampanyalar) {
    const gonderim = zaman(c.start_date, 10, 11);
    for (const m of musteriler) {
      if (m.created_at > gonderim || !izinVarMi(m.customer_id, c.channel, gonderim) || r() > 0.35) continue;
      olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: gonderim, event_type: "Sent", related_rental_id: null });
      if (r() > 0.2) continue;
      const tik = new Date(Date.parse(gonderim) + tam(1, 72) * 3600 * 1000).toISOString();
      olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: tik, event_type: "Click", related_rental_id: null });
      const k = gecerliKiralamalar.find((x) => x.customer_id === m.customer_id && x.completed_at > tik && x.completed_at.slice(0, 10) <= c.end_date && !atfedilen.has(x.rental_id));
      if (!k) continue;
      atfedilen.add(k.rental_id);
      olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: k.completed_at, event_type: "Conversion", related_rental_id: k.rental_id });
    }
  }

  const temiz = (dizi) => dizi.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith("_"))));
  return {
    customers: temiz(musteriler), products: temiz(ilanlar), rentals: kiralamalar, rental_items: kalemler,
    interactions: etkilesimler, tickets: talepler, campaigns: kampanyalar, campaign_events: olaylar, consents: izinler,
    _kesit: kesitIso, _deneme: deneme,
  };
}

const TABLOLAR = ["customers", "products", "rentals", "rental_items", "interactions", "tickets", "campaigns", "campaign_events", "consents"];

/** Kayıtların kanonik özeti: aynı seed iki üretimde aynı olmalı (DQ12). */
export function icerikOzeti(kayitlar) {
  const h = createHash("sha256");
  for (const t of TABLOLAR) h.update(t).update(JSON.stringify(kayitlar[t]));
  return h.digest("hex");
}

/** Veri setini dosyaya (yeniden) yazar. */
export function demoDosyasiUret(dosya, seed = DEMO_SEED) {
  if (existsSync(dosya)) for (const ek of ["", "-wal", "-shm"]) rmSync(dosya + ek, { force: true });
  const kayitlar = demoKayitlariUret(seed);
  const db = new DatabaseSync(dosya, { enableForeignKeyConstraints: true });
  try {
    db.exec(SEMA);
    db.exec("BEGIN");
    for (const t of TABLOLAR) {
      const satirlar = kayitlar[t];
      if (!satirlar.length) continue;
      const alanlar = Object.keys(satirlar[0]);
      const ekle = db.prepare(`INSERT INTO ${t} (${alanlar.join(", ")}) VALUES (${alanlar.map(() => "?").join(", ")})`);
      for (const s of satirlar) ekle.run(...alanlar.map((a) => s[a]));
    }
    const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
    meta.run("seed", String(seed));
    meta.run("scope_start", DEMO_KAPSAM.bas);
    meta.run("scope_end", DEMO_KAPSAM.bit);
    meta.run("commission_pct", String(DEMO_KOMISYON_YUZDE));
    meta.run("content_sha256", icerikOzeti(kayitlar));
    meta.run("attempts", String(kayitlar._deneme));
    db.exec("COMMIT");
  } finally {
    db.close();
  }
  return dosya;
}

/** Dosya yoksa üretir, salt okunur açar. */
export function demoAc(dosya) {
  if (!existsSync(dosya)) demoDosyasiUret(dosya);
  return new DatabaseSync(dosya, { readOnly: true });
}

/** Demo veri setini analitik olgu biçimine çevirir (backend/lib/analitik.js). */
export function demoOlgular(db) {
  const kalemler = db.prepare(`
    SELECT ri.rental_id, ri.product_id, ri.rental_days * ri.daily_price_at_rental - ri.discount_amount - ri.refund_amount AS net,
           p.category, p.listing_name
      FROM rental_items ri JOIN products p ON p.product_id = ri.product_id ORDER BY ri.rental_item_id`).all();
  const kalemMap = new Map();
  for (const k of kalemler) {
    const dizi = kalemMap.get(k.rental_id) ?? [];
    dizi.push({ category: k.category, listingId: Number(k.product_id.slice(1)), listingTitle: `${k.product_id} · ${k.listing_name}`,
                netKurus: k.net, commissionKurus: satirKomisyonu(k.net) });
    kalemMap.set(k.rental_id, dizi);
  }
  const kanal = { Web: "web", App: "app", Referral: "referral" };
  const kiralamalar = db.prepare(`SELECT * FROM rentals WHERE rental_status IN ('Completed', 'Refunded') ORDER BY rental_id`).all().map((r) => {
    const k = kalemMap.get(r.rental_id) ?? [];
    const net = k.reduce((t, x) => t + x.netKurus, 0);
    return {
      id: Number(r.rental_id.slice(1)), renterId: r.customer_id, ownerId: r.owner_customer_id, completedAt: r.completed_at,
      channel: kanal[r.rental_channel], netKurus: net, commissionKurus: k.reduce((t, x) => t + x.commissionKurus, 0),
      gecerli: r.rental_status === "Completed" && net > 0, kalemler: k,
    };
  });
  const talepler = db.prepare(`SELECT t.*, r.rental_channel FROM tickets t LEFT JOIN rentals r ON r.rental_id = t.related_rental_id ORDER BY t.ticket_id`).all()
    .map((t) => ({ id: Number(t.ticket_id.slice(1)), createdAt: t.created_at, resolvedAt: t.resolved_at, channel: t.rental_channel ? kanal[t.rental_channel] : null }));
  return { kiralamalar, talepler };
}

/** Ders 11'in 18 veri kalitesi testi (DQ12 testte iki üretim karşılaştırılarak doğrulanır; burada içerik özeti gösterilir). */
export function veriKalitesi(db) {
  const meta = Object.fromEntries(db.prepare("SELECT key, value FROM meta").all().map((x) => [x.key, x.value]));
  const kesit = new Date(Date.parse(`${gunEkle(meta.scope_end, 1)}T00:00:00+03:00`) - 1).toISOString();
  const bas = new Date(Date.parse(`${meta.scope_start}T00:00:00+03:00`)).toISOString();
  const say = (sql, ...p) => db.prepare(sql).get(...p).n;
  const ornek = (sql, ...p) => db.prepare(`${sql} LIMIT 5`).all(...p).map((x) => Object.values(x)[0]);
  const test = (kod, ad, incelenen, hataSql, ...p) => {
    const hata = say(`SELECT count(*) AS n FROM (${hataSql})`, ...p);
    return { code: kod, name: ad, pass: hata === 0, checked: incelenen, errors: hata, samples: hata ? ornek(hataSql, ...p) : [] };
  };
  const n = (t) => say(`SELECT count(*) AS n FROM ${t}`);
  const NET = "(ri.rental_days * ri.daily_price_at_rental - ri.discount_amount - ri.refund_amount)";
  const sonuc = [
    test("DQ01", "PK tekilliği", n("customers") + n("rentals"), "SELECT customer_id FROM customers GROUP BY customer_id HAVING count(*) > 1"),
    test("DQ02", "Zorunlu alanlar ve koşullu NULL", n("rentals"),
      "SELECT rental_id FROM rentals WHERE (rental_status IN ('Completed', 'Refunded')) <> (completed_at IS NOT NULL)"),
    { code: "DQ03", name: "FK bütünlüğü", ...(() => { const h = db.prepare("PRAGMA foreign_key_check").all(); return { pass: h.length === 0, checked: n("rental_items") + n("rentals"), errors: h.length, samples: h.slice(0, 5).map((x) => `${x.table}#${x.rowid}`) }; })() },
    test("DQ04", "Tarih aralıkları ve kesit", n("rentals"),
      "SELECT rental_id FROM rentals WHERE start_date < ? OR start_date > ? OR (completed_at IS NOT NULL AND (completed_at > ? OR substr(completed_at, 1, 10) < date(end_date, '-1 day'))) OR (refunded_at IS NOT NULL AND refunded_at < completed_at)",
      meta.scope_start, meta.scope_end, kesit),
    test("DQ05", "Her kiralamada en az bir kalem", n("rentals"),
      "SELECT r.rental_id FROM rentals r WHERE NOT EXISTS (SELECT 1 FROM rental_items ri WHERE ri.rental_id = r.rental_id)"),
    test("DQ06", "Miktar ve fiyat", n("rental_items"),
      `SELECT ri.rental_item_id FROM rental_items ri JOIN rentals r ON r.rental_id = ri.rental_id
        WHERE ri.rental_days <> julianday(r.end_date) - julianday(r.start_date) OR ri.daily_price_at_rental <= 0
           OR ri.discount_amount >= ri.rental_days * ri.daily_price_at_rental OR ri.refund_amount > ri.rental_days * ri.daily_price_at_rental - ri.discount_amount`),
    test("DQ07", "İptal ve iade gelir dışında", n("rentals"),
      `SELECT r.rental_id FROM rentals r WHERE (r.rental_status = 'Cancelled' AND (r.completed_at IS NOT NULL OR EXISTS (SELECT 1 FROM rental_items ri WHERE ri.rental_id = r.rental_id AND ri.refund_amount > 0)))
           OR (r.rental_status = 'Refunded' AND (SELECT sum(${NET}) FROM rental_items ri WHERE ri.rental_id = r.rental_id) <> 0)`),
    test("DQ08", "Destek ilişkisi", n("tickets"),
      `SELECT t.ticket_id FROM tickets t LEFT JOIN rentals r ON r.rental_id = t.related_rental_id
        WHERE (t.related_rental_id IS NOT NULL AND t.customer_id NOT IN (r.customer_id, r.owner_customer_id))
           OR (t.status = 'Resolved') <> (t.resolved_at IS NOT NULL) OR t.resolved_at < t.created_at`),
    test("DQ09", "Kampanya dönüşümü", n("campaign_events"),
      `SELECT e.event_id FROM campaign_events e LEFT JOIN rentals r ON r.rental_id = e.related_rental_id
        WHERE e.event_type = 'Conversion' AND (r.customer_id IS NOT e.customer_id OR r.rental_status <> 'Completed' OR r.completed_at <> e.event_date)
        UNION ALL SELECT related_rental_id FROM campaign_events WHERE event_type = 'Conversion' GROUP BY related_rental_id HAVING count(*) > 1`),
    test("DQ10", "Kayıt ve ilk işlem sırası", n("rentals"),
      `SELECT r.rental_id FROM rentals r JOIN customers k ON k.customer_id = r.customer_id JOIN customers s ON s.customer_id = r.owner_customer_id
        WHERE substr(r.created_at, 1, 10) < substr(k.created_at, 1, 10) OR substr(r.created_at, 1, 10) < substr(s.created_at, 1, 10)
           OR EXISTS (SELECT 1 FROM rental_items ri JOIN products p ON p.product_id = ri.product_id WHERE ri.rental_id = r.rental_id AND substr(p.created_at, 1, 10) > substr(r.created_at, 1, 10))`),
    test("DQ11", "Mükerrer iş kaydı", n("rental_items") + n("consents"),
      "SELECT rental_id FROM rental_items GROUP BY rental_id, product_id HAVING count(*) > 1 UNION ALL SELECT customer_id FROM consents GROUP BY customer_id, channel, updated_at HAVING count(*) > 1"),
    { code: "DQ12", name: "Deterministik üretim", pass: true, checked: 1, errors: 0, samples: [], note: `seed ${meta.seed} · içerik özeti ${meta.content_sha256.slice(0, 12)}… (iki üretim testte karşılaştırılır)` },
    { code: "DQ13", name: "Katalog ve hacim", ...(() => {
      const sapma = [];
      if (n("customers") !== HEDEF.musteri) sapma.push(`müşteri ${n("customers")}`);
      if (n("products") !== HEDEF.ilan) sapma.push(`ilan ${n("products")}`);
      if (n("rentals") < 2450 || n("rentals") > 2550) sapma.push(`kiralama ${n("rentals")}`);
      if (n("tickets") !== HEDEF.talep) sapma.push(`talep ${n("tickets")}`);
      if (n("interactions") !== HEDEF.etkilesim) sapma.push(`etkileşim ${n("interactions")}`);
      if (n("campaigns") !== HEDEF.kampanya) sapma.push(`kampanya ${n("campaigns")}`);
      return { pass: sapma.length === 0, checked: 6, errors: sapma.length, samples: sapma, note: `${n("customers")} müşteri, ${n("products")} ilan, ${n("rentals")} kiralama, ${n("tickets")} talep, ${n("interactions")} etkileşim, ${n("campaigns")} kampanya` };
    })() },
    test("DQ14", "Kapasite çakışması yok", n("rental_items"),
      `SELECT a.rental_item_id FROM rental_items a JOIN rentals ra ON ra.rental_id = a.rental_id
         JOIN rental_items b ON b.product_id = a.product_id AND b.rental_item_id > a.rental_item_id JOIN rentals rb ON rb.rental_id = b.rental_id
        WHERE ra.rental_status NOT IN ('Pending', 'Cancelled') AND rb.rental_status NOT IN ('Pending', 'Cancelled')
          AND ra.start_date < max(rb.end_date, coalesce(substr(rb.completed_at, 1, 10), rb.end_date)) AND rb.start_date < max(ra.end_date, coalesce(substr(ra.completed_at, 1, 10), ra.end_date))`),
    test("DQ15", "Rol ve sahiplik", n("rentals"),
      `SELECT r.rental_id FROM rentals r JOIN customers k ON k.customer_id = r.customer_id JOIN customers s ON s.customer_id = r.owner_customer_id
        WHERE k.customer_type = 'Owner' OR s.customer_type = 'Renter' OR r.customer_id = r.owner_customer_id
           OR EXISTS (SELECT 1 FROM rental_items ri JOIN products p ON p.product_id = ri.product_id WHERE ri.rental_id = r.rental_id AND p.owner_customer_id <> r.owner_customer_id)`),
    test("DQ16", "Durum yaşam döngüsü", n("rentals"),
      `SELECT r.rental_id FROM rentals r WHERE (r.rental_status = 'Completed' AND (SELECT sum(${NET}) FROM rental_items ri WHERE ri.rental_id = r.rental_id) <= 0)
           OR ((r.refunded_at IS NOT NULL) <> EXISTS (SELECT 1 FROM rental_items ri WHERE ri.rental_id = r.rental_id AND ri.refund_amount > 0))`),
    { code: "DQ17", name: "Komisyon mutabakatı", ...(() => {
      // Bağımsız toplam: SQL'de satır bazlı half-up, JS'de olgu katmanı
      const sql = say(`SELECT coalesce(sum((${NET} * ${DEMO_KOMISYON_YUZDE} + 50) / 100), 0) AS n FROM rental_items ri JOIN rentals r ON r.rental_id = ri.rental_id WHERE r.rental_status = 'Completed'`);
      const js = demoOlgular(db).kiralamalar.filter((k) => k.gecerli).reduce((t, k) => t + k.commissionKurus, 0);
      return { pass: sql === js, checked: say("SELECT count(*) AS n FROM rentals WHERE rental_status = 'Completed'"), errors: sql === js ? 0 : 1, samples: sql === js ? [] : [`SQL ${sql} ≠ JS ${js}`] };
    })() },
    test("DQ18", "İzin uygunluğu", n("campaign_events"),
      `SELECT e.event_id FROM campaign_events e JOIN campaigns c ON c.campaign_id = e.campaign_id
        WHERE e.event_type = 'Sent' AND coalesce((SELECT z.permission_status FROM consents z WHERE z.customer_id = e.customer_id AND z.channel = c.channel AND z.updated_at <= e.event_date ORDER BY z.updated_at DESC LIMIT 1), 'None') <> 'Granted'
        UNION ALL SELECT e.event_id FROM campaign_events e WHERE e.event_type <> 'Sent'
          AND NOT EXISTS (SELECT 1 FROM campaign_events s WHERE s.campaign_id = e.campaign_id AND s.customer_id = e.customer_id AND s.event_type = 'Sent' AND s.event_date <= e.event_date)`),
  ];
  void bas;
  return { meta, tests: sonuc };
}

/* Komut satırı: node database/analitik-demo.js [dosya] */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hedef = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "data", DEMO_DOSYA_ADI);
  demoDosyasiUret(hedef);
  const db = new DatabaseSync(hedef, { readOnly: true });
  const k = veriKalitesi(db);
  db.close();
  console.log(`Sentetik analitik veri seti yazıldı: ${hedef}`);
  for (const t of k.tests) console.log(`${t.pass ? "PASS" : "FAIL"} ${t.code} ${t.name}${t.errors ? ` (${t.errors} hata: ${t.samples.join(", ")})` : ""}`);
}
