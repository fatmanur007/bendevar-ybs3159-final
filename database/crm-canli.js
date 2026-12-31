/* =====================================================================
   Sentetik CRM verisinin günlük devamı (database/crm-canli.js)
   ---------------------------------------------------------------------
   Referans ders verisi 31 Ekim 2026'da biter ve göstergeler o günde donar. Bu modül 1 Kasım'dan bugüne
   kurgusal müşteri, ilan, kiralama, talep ve kampanya kaydı üretir; saat ilerledikçe kayıtlar ilerler.

   - Ocak–Ekim göstergeleri DEĞİŞMEZ. O dönemden açık kalan kiralama ve talepler sonraki günlerde kapanır.
   - Her gün kendi tohumundan ve yalnız önceki günlerden türetilir: geçmiş bir gün sonradan değişmez,
     boş bir veri tabanında aynı kayıtlar yeniden oluşur.
   - Gelecekteki olay yazılmaz: iade saati gelmemiş kiralama "sürüyor" görünür ve gelire girmez.
   - Yalnız crm_* tablolarına yazar. Yalnız development ortamında çalışır (config.syntheticLive).
   - Sürüm 2 kuralları (crm-uretici.js ile aynı): ihtiyaçla kaydolan kişi ilk hafta talep açar; sahip onaylar,
     reddeder ya da 24 saatte yanıt vermez; onaydan sonra kiracı ya da sahip iptal edebilir; reddedilen kişi
     çoğu zaman başka bir ilanı dener. Destek talebinde ilk yanıt anı ayrı yazılır.
   ===================================================================== */

import { AD, DEMO_KAPSAM, DEMO_KOMISYON_YUZDE, DEMO_SEED, KATALOG, SURE, prng } from "./analitik-demo.js";
import { PARAMETRE } from "./crm-uretici.js";
import { transaction } from "./database.js";
import { bugunTR, gunEkle, gunFarki } from "../backend/lib/tarih.js";

const SAAT = 3600 * 1000;
export const DEVAM_ILK_GUN = gunEkle(DEMO_KAPSAM.bit, 1);
const gunBasi = (gun) => Date.parse(`${gun}T00:00:00+03:00`);
const SINIR = new Date(gunBasi(DEVAM_ILK_GUN)).toISOString();
const iso = (ms) => new Date(ms).toISOString();
const no = (on, n) => `${on}${String(n).padStart(4, "0")}`;

const GUNLUK_TALEP = 9; // mevcut müşterilerin talepleri; yeni kaydolanların ilk talepleri ayrıca gelir
/** Sahibin karakteri, kimliğinden türetilir (durum tutmadan her gün aynı): yavaş yanıt veren ve seçici sahipler. */
const ozet = (ref) => { let h = 2166136261; for (const ch of ref) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
const sahipKarakteri = (ref) => ({ yavas: ozet(ref) % 100 < PARAMETRE.yavasSahipPayi * 100, secici: (ozet(ref) >>> 8) % 100 < PARAMETRE.seciciSahipPayi * 100 });
const HAFTA = [0.9, 0.7, 0.75, 0.85, 1.05, 1.4, 1.35]; // pazar … cumartesi
/** Kategori ağırlığı, ay sırasıyla (ocak … aralık). */
const MEVSIM = {
  "Kamp ve açık hava": [0.3, 0.3, 0.6, 1.2, 2.2, 3, 3, 3, 2, 0.8, 0.4, 0.3],
  "Ev ve bakım": [1, 1, 2, 2, 1.8, 1, 1, 1, 1.2, 1.3, 1.3, 1.5],
  "El aletleri": [1, 1, 1.2, 1.3, 1.2, 1, 1, 1, 1.2, 1.3, 1.2, 1],
  Elektronik: [1.4, 1.4, 1, 1, 1, 1, 1, 1, 1, 1.1, 1.4, 2],
  "Taşıma ve etkinlik": [0.9, 1, 1, 1, 1.3, 1.8, 1.8, 2.2, 2, 1.1, 1, 1.8],
};
/** Her ayın 5'inde başlayan, 25 gün süren kampanya (ocak … aralık). */
const KAMPANYA = ["Yeni yıl düzeni", "Kış sonu bakımı", "Bahar bakımı", "Komşu paylaşımı", "Açık hava sezonu", "Yaz kampı", "Hafta sonu keşfi", "Tatil hazırlığı", "Okul dönemi", "Sonbahar hazırlığı", "Kışa hazırlık", "Yılbaşı buluşmaları"];
const KANALLAR = ["email", "in_app", "sms"];

/* =========================== Üretim =========================== */

/** Referans verinin devam için gereken özeti. Devam kayıtlarından etkilenmez: yalnız sınırdan önceki kayıtlar okunur. */
function temelOku(db, ds) {
  const al = (sql) => db.prepare(sql).all(ds, SINIR);
  return {
    musteriler: al(`SELECT c.external_ref AS ref, c.customer_kind AS tur, c.status AS durum,
                           (SELECT count(*) FROM crm_syn_rentals r WHERE r.renter_customer_id = c.id AND r.created_at < ?2) AS kira
                      FROM crm_customers c WHERE c.dataset_id = ?1 AND c.created_at < ?2 ORDER BY c.external_ref`),
    ilanlar: al(`SELECT l.external_ref AS ref, o.external_ref AS sahip, l.category AS kategori, l.daily_price_kurus AS fiyat, l.is_active AS acik,
                        (SELECT count(*) FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id WHERE i.listing_id = l.id AND r.created_at < ?2) AS kira
                   FROM crm_syn_listings l JOIN crm_customers o ON o.id = l.owner_customer_id WHERE l.dataset_id = ?1 AND l.created_at < ?2 ORDER BY l.external_ref`),
    suren: al(`SELECT r.external_ref AS ref, r.end_date AS bitis, r.start_date AS bas, r.created_at AS an, CASE WHEN r.decided_at >= ?2 THEN NULL ELSE r.decision END AS karar, (SELECT group_concat(l.external_ref) FROM crm_syn_rental_items i JOIN crm_syn_listings l ON l.id = i.listing_id WHERE i.rental_id = r.id) AS ilanlar
                 FROM crm_syn_rentals r WHERE r.dataset_id = ?1 AND r.created_at < ?2 AND (r.status <> 'cancelled' OR r.decided_at >= ?2)
                  AND (r.completed_at IS NULL OR r.completed_at >= ?2) ORDER BY r.external_ref`), // kesitteki hâl: sonraki adımların yazdığı karar okunmaz
    acikTalep: al(`SELECT external_ref AS ref FROM crm_syn_tickets WHERE dataset_id = ?1 AND created_at < ?2 AND (resolved_at IS NULL OR resolved_at >= ?2) ORDER BY external_ref`),
    izinler: al(`SELECT c.external_ref AS kisi, z.channel AS kanal, z.granted AS acik FROM crm_syn_consents z JOIN crm_customers c ON c.id = z.customer_id WHERE z.dataset_id = ?1 AND z.created_at < ?2 ORDER BY z.created_at, z.external_ref`),
    sayi: {
      kiralama: al("SELECT count(*) AS n FROM crm_syn_rentals WHERE dataset_id = ?1 AND created_at < ?2")[0].n,
      kalem: db.prepare("SELECT count(*) AS n FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id WHERE r.dataset_id = ? AND r.created_at < ?").get(ds, SINIR).n,
      talep: al("SELECT count(*) AS n FROM crm_syn_tickets WHERE dataset_id = ?1 AND created_at < ?2")[0].n,
      etkilesim: al("SELECT count(*) AS n FROM crm_syn_interactions WHERE dataset_id = ?1 AND created_at < ?2")[0].n,
      izin: al("SELECT count(*) AS n FROM crm_syn_consents WHERE dataset_id = ?1 AND created_at < ?2")[0].n,
      kampanya: db.prepare("SELECT count(*) AS n FROM crm_syn_campaigns WHERE dataset_id = ? AND start_date < ?").get(ds, DEVAM_ILK_GUN).n,
    },
  };
}

/** 1 Kasım'dan `sonGun` dahil, her kaydın bütün yaşam döngüsüyle (gelecek anlar dahil; yazarken kesilir). */
export function devamUret(temel, sonGun) {
  const musteriler = temel.musteriler.map((m) => ({ ...m, agirlik: 0.15 + m.kira ** 0.7 }));
  const ilanlar = temel.ilanlar.map((l) => ({ ...l, populer: 1 + l.kira ** 0.5 }));
  const sayac = { ...temel.sayi };
  const izin = new Map();
  for (const z of temel.izinler) izin.set(`${z.kisi}|${z.kanal}`, Boolean(z.acik));
  const dolu = new Map(); // ilan → [[bas, bit], …]
  const doldur = (ref, bas, bit) => { if (!dolu.has(ref)) dolu.set(ref, []); dolu.get(ref).push([bas, bit]); };
  const bosMu = (ref, bas, bit) => (dolu.get(ref) ?? []).every(([a, b]) => bit <= a || bas >= b);
  const c = { musteri: [], ilan: [], kiralama: [], talep: [], etkilesim: [], izin: [], kampanya: [], tiklama: [], gonderim: [], temelKira: [], temelTalep: [] };
  const bekleyen = []; // [an, müşteri ref]: yeni kaydolanın ilk talebi ya da reddedilen kişinin yeniden denemesi

  // Referans dönemden açık kalanlar kapanır
  const r0 = prng(DEMO_SEED);
  for (const k of temel.suren) {
    // Kesitten sonra kapanır: geç iade edilen kiralama da Ekim'e geri yazılmaz (Ocak–Ekim değişmez)
    const iade = Math.max(gunBasi(k.bitis), gunBasi(DEVAM_ILK_GUN)) + (10 + r0() * 10) * SAAT;
    if (k.karar === null) {
      // Kesitte sahibin kararını bekleyen talep: karar kesitten SONRA verilir, geriye tarih atılmaz.
      // Sahip 1 Kasım sabahı (01–06) yanıt verir; alış gününün başından 20 saat geçmişse ya da 24 saat dolmuşsa talep düşer.
      const kararAn = gunBasi(DEVAM_ILK_GUN) + (1 + r0() * 5) * SAAT;
      const sonAn = Math.min(Date.parse(k.an) + 24 * SAAT, gunBasi(k.bas) + 20 * SAAT);
      if (kararAn > sonAn) {
        c.temelKira.push({ ref: k.ref, dus: Math.max(sonAn, gunBasi(DEVAM_ILK_GUN)) });
        continue;
      }
      c.temelKira.push({ ref: k.ref, iade, kararAn });
    } else c.temelKira.push({ ref: k.ref, iade });
    for (const l of k.ilanlar.split(",")) doldur(l, gunBasi(DEMO_KAPSAM.bit), Math.max(iade, gunBasi(k.bitis)));
  }
  for (const t of temel.acikTalep) c.temelTalep.push({ ref: t.ref, cozum: gunBasi(DEVAM_ILK_GUN) + (10 + r0() * 25 * 24) * SAAT });

  for (let gun = DEVAM_ILK_GUN; gun <= sonGun; gun = gunEkle(gun, 1)) {
    const sira = gunFarki(DEVAM_ILK_GUN, gun);
    const r = prng(DEMO_SEED + (sira + 1) * 7919);
    const tam = (a, b) => a + Math.floor(r() * (b - a + 1));
    const sec = (dizi) => dizi[Math.floor(r() * dizi.length)];
    const agirlikli = (dizi, w) => {
      let k = r() * dizi.reduce((t, x) => t + w(x), 0);
      for (const x of dizi) if ((k -= w(x)) < 0) return x;
      return dizi.at(-1);
    };
    const adet = (beklenen) => Math.floor(beklenen) + (r() < beklenen % 1 ? 1 : 0);
    const an = (a, b) => gunBasi(gun) + Math.floor((a + r() * (b - a)) * 60) * 60000;
    const saatler = (n, a, b) => Array.from({ length: n }, () => an(a, b)).sort((x, y) => x - y);
    const ay = Number(gun.slice(5, 7)) - 1;

    // Yeni müşteriler ve izinleri
    for (const t of saatler(adet(2.2), 8, 22)) {
      const tur = agirlikli([["renter", 70], ["both", 20], ["owner", 10]], (x) => x[1])[0];
      const ref = no("C", musteriler.length + 1);
      const m = { ref, tur, durum: "active", kira: 0, agirlik: 1 };
      musteriler.push(m);
      if (tur !== "owner" && r() < PARAMETRE.ihtiyaclaGelen) bekleyen.push([t + tam(0, 7 * 24) * SAAT + tam(0, 59) * 60000, ref]);
      c.musteri.push({ ref, an: t, ad: `${sec(AD)} (sentetik ${musteriler.length})`, tur, kanal: agirlikli([["social", 35], ["search", 30], ["referral", 20], ["direct", 15]], (x) => x[1])[0] });
      for (const [kanal, p] of [["email", 0.6], ["sms", 0.35], ["in_app", 0.8]]) {
        if (r() >= p) continue;
        izin.set(`${ref}|${kanal}`, true);
        c.izin.push({ ref: no("CO", ++sayac.izin), kisi: ref, kanal, an: t });
      }
      if (tur !== "renter" && r() < 0.6) {
        const [cesit, kategori, tl] = sec(KATALOG);
        const l = { ref: no("P", ilanlar.length + 1), sahip: ref, kategori, fiyat: tl * 100, acik: 1, kira: 0, populer: 2 };
        ilanlar.push(l);
        c.ilan.push({ ...l, an: t + tam(10, 90) * 60000, cesit, baslik: `${cesit} · ${c.musteri.at(-1).ad.split(" ")[0]}`, kondisyon: agirlikli([["new", 20], ["good", 60], ["fair", 20]], (x) => x[1])[0] });
      }
    }

    // Kiralama talepleri
    const haftaGunu = new Date(`${gun}T12:00:00Z`).getUTCDay();
    const buyume = 1 + Math.min(sira, 365) * 0.0008;
    const kiracilar = musteriler.filter((m) => m.tur !== "owner" && m.durum === "active");
    const acikIlan = ilanlar.filter((l) => l.acik);
    const gunSonu = gunBasi(gunEkle(gun, 1));
    const istekler = saatler(adet(GUNLUK_TALEP * HAFTA[haftaGunu] * buyume * (0.8 + r() * 0.4)), 8, 22).map((t) => [t, null]);
    bekleyen.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
    while (bekleyen.length && bekleyen[0][0] < gunSonu) {
      const [t, ref] = bekleyen.shift();
      istekler.push([Math.max(t, gunBasi(gun) + 8 * SAAT), ref]);
    }
    istekler.sort((a, b) => a[0] - b[0]);
    for (const [t, kimin] of istekler) {
      for (let deneme = 0; deneme < 12; deneme++) {
        const kiraci = kimin ? musteriler.find((m) => m.ref === kimin) : agirlikli(kiracilar, (m) => m.agirlik);
        if (!kiraci || kiraci.durum !== "active") break;
        const ilan = agirlikli(acikIlan, (l) => l.populer * MEVSIM[l.kategori][ay]);
        if (ilan.sahip === kiraci.ref) continue;
        const bas = gunEkle(gun, tam(t > gunBasi(gun) + 14 * SAAT ? 1 : 0, 6));
        const [enAz, enCok] = SURE[ilan.kategori];
        const gunSayisi = tam(enAz, enCok) + (r() < 0.1 ? 1 : 0);
        const bit = gunEkle(bas, gunSayisi);
        const iade = gunBasi(gunEkle(bit, r() < PARAMETRE.gecIade ? 1 : 0)) + Math.floor((10 + r() * 10) * 60) * 60000;
        if (!bosMu(ilan.ref, gunBasi(bas), iade)) continue;
        // Sahibin yanıtı: onay, ret ya da 24 saatte yanıt yok (talep düşer)
        const kar = sahipKarakteri(ilan.sahip);
        const yanitsiz = r() < (kar.yavas ? PARAMETRE.yavasSahipYanitsizlik : PARAMETRE.normalYanitsizlik);
        const karar = yanitsiz ? t + 24 * SAAT : t + Math.min(23.5, PARAMETRE.sahipYanitMedyanSaat * (kar.yavas ? 4 : 1) * Math.exp(0.9 * (r() * 2 - 1) * 1.5)) * SAAT;
        let sonuc = yanitsiz ? "expired" : r() < (kar.secici ? PARAMETRE.seciciRet : PARAMETRE.normalRet) ? "rejected" : "approved";
        if (sonuc === "approved" && karar > gunBasi(bas) + 20 * SAAT) sonuc = "expired";
        const iptalEden = sonuc !== "approved" ? null : r() < PARAMETRE.kiraciIptal ? "renter" : r() < PARAMETRE.sahipIptal ? "owner" : null;
        const iptal = sonuc !== "approved" || iptalEden !== null;
        const teslim = Math.max(gunBasi(bas) + tam(9 * 60, 13 * 60) * 60000, karar + 30 * 60000);
        const iptalAn = iptalEden ? karar + r() * Math.max(SAAT, teslim - karar - SAAT) : sonuc !== "approved" ? karar : null;
        const brut = gunSayisi * ilan.fiyat;
        const indirim = r() < PARAMETRE.indirim ? Math.round((brut * tam(10, 20)) / 10000) * 100 : 0;
        const z = r();
        const geriOdeme = iptal ? 0 : z < PARAMETRE.tamIade ? brut - indirim : z < PARAMETRE.tamIade + PARAMETRE.kismiIade ? Math.round(((brut - indirim) * tam(20, 50)) / 10000) * 100 : 0;
        if (!iptal) doldur(ilan.ref, gunBasi(bas), iade);
        if (!iptal) kiraci.kira += 1;
        kiraci.agirlik = 0.15 + kiraci.kira ** 0.7;
        c.kiralama.push({
          ref: no("R", ++sayac.kiralama), kalem: no("RI", ++sayac.kalem), an: t, karar, sonuc, iptalEden, iptalAn, iptal, kiraci: kiraci.ref, sahip: ilan.sahip, ilan: ilan.ref, fiyat: ilan.fiyat, bas, bit, gun: gunSayisi,
          teslim, iade, indirim, geriOdeme, tamIade: geriOdeme > 0 && z < PARAMETRE.tamIade,
          geriOdemeAn: geriOdeme ? iade + tam(2, 48) * SAAT : null, kanal: agirlikli([["web", 55], ["app", 35], ["referral", 10]], (x) => x[1])[0],
        });
        // Reddedilen ya da yanıt alamayan kişi çoğu zaman kısa süre sonra başka bir ilanı dener
        if (sonuc !== "approved" && r() < PARAMETRE.rettenSonraYenidenDene) bekleyen.push([karar + tam(30, 50) * 60000, kiraci.ref]);
        break;
      }
    }

    // Destek talepleri (çoğu son günlerde başlayan bir kiralamayla ilgili) ve iletişim kayıtları
    for (const t of saatler(adet(0.9), 9, 21)) {
      const yakin = c.kiralama.filter((k) => !k.iptal && k.teslim <= t && k.teslim > t - 8 * 24 * SAAT);
      const k = yakin.length && r() < 0.75 ? sec(yakin) : null;
      // İlk yanıt: öncelik başına ekip medyanı (yüksek 3, normal 8, düşük 14 saat), %8 uzun kuyruk; çözüm ilk yanıttan 1–96 saat sonra
      const oncelik = agirlikli([["low", 30], ["normal", 50], ["high", 20]], (x) => x[1])[0];
      const ele = t + Math.min(240, { high: 3, normal: 8, low: 14 }[oncelik] * Math.exp((r() * 2 - 1) * 1.2) * (r() < 0.08 ? 4 : 1)) * SAAT;
      c.talep.push({
        ref: no("T", ++sayac.talep), an: t, kisi: k ? (r() < 0.75 ? k.kiraci : k.sahip) : sec(musteriler.filter((m) => m.ref <= no("C", temel.musteriler.length))).ref, kiralama: k?.ref ?? null,
        konu: k ? sec(["Teslim", "Geç iade", "Hasar", "Eksik parça", "Ödeme"]) : sec(["Genel", "Ödeme", "Genel"]),
        oncelik, ele, cozum: ele + tam(1, 96) * SAAT,
      });
    }
    for (const t of saatler(adet(0.7), 9, 21)) c.etkilesim.push({ ref: no("I", ++sayac.etkilesim), an: t, kisi: sec(musteriler.slice(0, temel.musteriler.length)).ref, kanal: sec(["email", "sms", "in_app", "web"]), tur: sec(["inquiry", "help", "feedback"]) });

    // Ayın 5'i: kampanya açılır, izinli kitlenin bir bölümüne gönderim kaydı
    if (gun.endsWith("-05")) {
      const kanal = KANALLAR[sira % 3];
      const k = { ref: no("CA", ++sayac.kampanya), ad: KAMPANYA[ay], kanal, bas: gun, bit: gunEkle(gun, 25), butce: tam(5, 30) * 100000 };
      c.kampanya.push(k);
      const t = an(10, 11);
      for (const m of musteriler) {
        if (!izin.get(`${m.ref}|${kanal}`) || c.musteri.some((x) => x.ref === m.ref && x.an > t) || r() > 0.35) continue;
        c.gonderim.push({ kampanya: k.ref, kisi: m.ref, an: t });
        if (r() <= 0.2) c.tiklama.push({ kampanya: k.ref, kisi: m.ref, an: t + tam(60, 72 * 60) * 60000, bitis: gunBasi(gunEkle(k.bit, 1)) });
      }
    }
  }
  return c;
}

/* =========================== Yazma =========================== */

const bellek = new WeakMap(); // db → { anahtar, devam, sonMs }

/**
 * Veri setini `simdi` anına getirir. Değişen satır sayısını döner; değişiklik yoksa hiçbir şey yazmaz.
 * En çok 20 saniyede bir çalışır (CRM'in yenileme aralığı).
 */
export function sentetikIlerlet(db, config, simdi = new Date()) {
  if (!config.syntheticLive || db.isTransaction) return 0;
  const ms = simdi.getTime();
  const onceki = bellek.get(db);
  if (onceki && ms >= onceki.sonMs && ms - onceki.sonMs < 20000) return 0;
  const ds = db.prepare("SELECT * FROM crm_datasets WHERE is_reference = 1").get();
  const bugun = bugunTR(simdi);
  if (!ds || bugun < DEVAM_ILK_GUN || bugun < ds.scope_end) return 0; // saat geri alınmışsa veri geri sarılmaz
  const anahtar = `${ds.id}|${ds.content_sha256}|${bugun}`;
  const devam = onceki?.anahtar === anahtar ? onceki.devam : devamUret(temelOku(db, ds.id), bugun);
  const n = transaction(db, () => yaz(db, ds, devam, ms, bugun));
  bellek.set(db, { anahtar, devam, sonMs: ms });
  return n;
}

function yaz(db, ds, c, ms, bugun) {
  let degisen = 0;
  const calistir = (sorgu, ...p) => { const n = Number(sorgu.run(...p).changes); degisen += n; return n; };
  const harita = (tablo) => new Map(db.prepare(`SELECT external_ref AS ref, id FROM ${tablo} WHERE dataset_id = ?`).all(ds.id).map((x) => [x.ref, x.id]));
  const olan = (l) => l.filter((x) => x.an <= ms);
  /** Eksik satırları ekler, haritayı tamamlar. */
  const ekle = (tablo, ids, satirlar, cevir) => {
    let sorgu;
    for (const s of satirlar) {
      if (ids.has(s.ref)) continue;
      const x = { dataset_id: ds.id, external_ref: s.ref, ...cevir(s) };
      const alan = Object.keys(x);
      sorgu ??= db.prepare(`INSERT INTO ${tablo} (${alan.join(", ")}) VALUES (${alan.map(() => "?").join(", ")})`);
      ids.set(s.ref, Number(sorgu.run(...alan.map((a) => x[a])).lastInsertRowid));
      degisen += 1;
    }
    return ids;
  };

  const kisi = ekle("crm_customers", harita("crm_customers"), olan(c.musteri), (m) => ({ source: "synthetic", display_name: m.ad, customer_kind: m.tur, acquisition_channel: m.kanal, status: "active", created_at: iso(m.an), updated_at: iso(m.an) }));
  const ilan = ekle("crm_syn_listings", harita("crm_syn_listings"), olan(c.ilan), (l) => ({ owner_customer_id: kisi.get(l.sahip), title: l.baslik, variety: l.cesit, category: l.kategori, daily_price_kurus: l.fiyat, condition: l.kondisyon, is_active: 1, created_at: iso(l.an) }));
  ekle("crm_syn_consents", harita("crm_syn_consents"), olan(c.izin), (z) => ({ customer_id: kisi.get(z.kisi), channel: z.kanal, granted: 1, created_at: iso(z.an) }));
  ekle("crm_syn_interactions", harita("crm_syn_interactions"), olan(c.etkilesim), (e) => ({ customer_id: kisi.get(e.kisi), channel: e.kanal, kind: e.tur, created_at: iso(e.an) }));

  // Kiralama: şu ana kadar yaşanan kısmı. Geri ödeme, kendi anından önce tutarı düşürmez.
  const durum = (k) => {
    if (ms < k.karar) return "pending";
    if (k.iptal && ms >= k.iptalAn) return "cancelled";
    if (ms < k.teslim) return "confirmed";
    if (ms < k.iade) return "in_progress";
    return k.tamIade && ms >= k.geriOdemeAn ? "refunded" : "completed";
  };
  const kiralar = olan(c.kiralama);
  const kira = harita("crm_syn_rentals");
  const yeni = new Set(kiralar.filter((k) => !kira.has(k.ref)).map((k) => k.ref));
  const bitti = (k) => (!k.iptal && ms >= k.iade ? iso(k.iade) : null);
  const karar = (k) => (ms >= k.karar ? [k.sonuc ?? "approved", iso(k.karar)] : [null, null]);
  const iptalEden = (k) => (k.iptalEden && ms >= k.iptalAn ? k.iptalEden : null);
  const iadeEdildi = (k) => (k.geriOdemeAn && ms >= k.geriOdemeAn ? iso(k.geriOdemeAn) : null);
  ekle("crm_syn_rentals", kira, kiralar, (k) => ({ renter_customer_id: kisi.get(k.kiraci), owner_customer_id: kisi.get(k.sahip), channel: k.kanal, status: durum(k), start_date: k.bas, end_date: k.bit, created_at: iso(k.an), completed_at: bitti(k), refunded_at: iadeEdildi(k), decision: karar(k)[0], decided_at: karar(k)[1], cancelled_by: iptalEden(k) }));
  const kalemEkle = db.prepare("INSERT INTO crm_syn_rental_items (rental_id, listing_id, external_ref, days, daily_price_kurus, discount_kurus, refund_kurus, commission_bp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const kiraGuncelle = db.prepare(`UPDATE crm_syn_rentals SET status = ?1, completed_at = ?2, refunded_at = ?3, decision = ?5, decided_at = ?6, cancelled_by = ?7
                                    WHERE id = ?4 AND (status IS NOT ?1 OR completed_at IS NOT ?2 OR refunded_at IS NOT ?3 OR decision IS NOT ?5 OR decided_at IS NOT ?6 OR cancelled_by IS NOT ?7)`);
  const temelKapat = db.prepare(`UPDATE crm_syn_rentals SET status = 'completed', completed_at = ?1
                                   WHERE id = ?2 AND (status IS NOT 'completed' OR completed_at IS NOT ?1)`);
  const temelOnay = db.prepare(`UPDATE crm_syn_rentals SET status = 'confirmed', decision = 'approved', decided_at = ?1
                                  WHERE id = ?2 AND decision IS NULL`);
  const temelDus = db.prepare(`UPDATE crm_syn_rentals SET status = 'cancelled', decision = 'expired', decided_at = ?1
                                 WHERE id = ?2 AND (status IS NOT 'cancelled' OR decision IS NOT 'expired' OR decided_at IS NOT ?1)`);
  const kalemGuncelle = db.prepare("UPDATE crm_syn_rental_items SET refund_kurus = ?1 WHERE rental_id = ?2 AND refund_kurus <> ?1");
  for (const k of kiralar) {
    const id = kira.get(k.ref);
    const geri = iadeEdildi(k) ? k.geriOdeme : 0;
    if (yeni.has(k.ref)) kalemEkle.run(id, ilan.get(k.ilan), k.kalem, k.gun, k.fiyat, k.indirim, geri, DEMO_KOMISYON_YUZDE * 100);
    else if (calistir(kiraGuncelle, durum(k), bitti(k), iadeEdildi(k), id, ...karar(k), iptalEden(k))) calistir(kalemGuncelle, geri, id);
  }
  for (const k of c.temelKira) {
    if (k.dus) { if (ms >= k.dus) calistir(temelDus, iso(k.dus), kira.get(k.ref)); continue; }
    if (k.kararAn && ms >= k.kararAn) calistir(temelOnay, iso(k.kararAn), kira.get(k.ref));
    if (ms >= k.iade) calistir(temelKapat, iso(k.iade), kira.get(k.ref));
  }

  // Destek talepleri
  const tDurum = (t) => (ms >= t.cozum ? "resolved" : ms >= t.ele ? "in_progress" : "open");
  const tCozum = (t) => (ms >= t.cozum ? iso(t.cozum) : null);
  const tYanit = (t) => (ms >= t.ele ? iso(t.ele) : null);
  const talep = ekle("crm_syn_tickets", harita("crm_syn_tickets"), olan(c.talep), (t) => ({ customer_id: kisi.get(t.kisi), rental_id: t.kiralama ? kira.get(t.kiralama) : null, category: t.konu, priority: t.oncelik, status: tDurum(t), created_at: iso(t.an), resolved_at: tCozum(t), first_response_at: tYanit(t) }));
  const talepGuncelle = db.prepare("UPDATE crm_syn_tickets SET status = ?1, resolved_at = ?2, first_response_at = ?4 WHERE id = ?3 AND (status IS NOT ?1 OR resolved_at IS NOT ?2 OR first_response_at IS NOT ?4)");
  const temelCoz = db.prepare("UPDATE crm_syn_tickets SET status = 'resolved', resolved_at = ?1, first_response_at = coalesce(first_response_at, ?1) WHERE id = ?2 AND (status IS NOT 'resolved' OR resolved_at IS NOT ?1)");
  for (const t of olan(c.talep)) calistir(talepGuncelle, tDurum(t), tCozum(t), talep.get(t.ref), tYanit(t));
  for (const t of c.temelTalep) if (ms >= t.cozum) calistir(temelCoz, iso(t.cozum), talep.get(t.ref));

  // Kampanyalar ve olayları. Dönüşüm: tıklamadan sonra iadesi tamamlanan ilk geçerli kiralama.
  const kampanya = ekle("crm_syn_campaigns", harita("crm_syn_campaigns"), c.kampanya, (k) => ({ name: k.ad, channel: k.kanal, start_date: k.bas, end_date: k.bit, budget_kurus: k.butce, status: "active" }));
  calistir(db.prepare("UPDATE crm_syn_campaigns SET status = 'ended' WHERE dataset_id = ? AND status = 'active' AND end_date < ?"), ds.id, bugun);
  const olayEkle = db.prepare("INSERT INTO crm_syn_campaign_events (campaign_id, customer_id, external_ref, kind, rental_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (campaign_id, external_ref) DO NOTHING");
  for (const g of olan(c.gonderim)) calistir(olayEkle, kampanya.get(g.kampanya), kisi.get(g.kisi), `S-${g.kisi}`, "sent", null, iso(g.an));
  for (const t of olan(c.tiklama)) {
    calistir(olayEkle, kampanya.get(t.kampanya), kisi.get(t.kisi), `K-${t.kisi}`, "click", null, iso(t.an));
    const k = c.kiralama.filter((x) => x.kiraci === t.kisi && !x.iptal && !x.tamIade && x.an > t.an && x.iade < t.bitis).sort((a, b) => a.iade - b.iade)[0];
    if (k && k.iade <= ms) calistir(olayEkle, kampanya.get(t.kampanya), kisi.get(t.kisi), `D-${t.kisi}`, "conversion", kira.get(k.ref), iso(k.iade));
  }

  if (degisen || ds.scope_end !== bugun) db.prepare("UPDATE crm_datasets SET scope_end = ?, loaded_at = ? WHERE id = ?").run(bugun, iso(ms), ds.id);
  return degisen;
}
