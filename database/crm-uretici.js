/* =====================================================================
   Sentetik CRM veri seti, sürüm 2 (database/crm-uretici.js) · P18-A
   ---------------------------------------------------------------------
   Sürüm 1 (analitik-demo.js) kiralamaları rastgele kişilere dağıtıyordu: talep sonucu tek bir
   "%7 iptal" zarıydı, sahibin reddi ile süresi dolan talep ayrılmıyordu, kayıt olan kişinin
   neden kayıt olduğu modellenmiyordu. Sürüm 2, her kişinin ve her talebin yaşam döngüsünü
   gün gün canlandırır; sonuç oranları sonradan düzeltilmez, davranış kurallarından çıkar.

   Davranış kuralları (PARAMETRE): belgesi docs/v2/p18-a-veri-raporu.md
     - Kayıt: lansman haftalarında yoğun, sonra büyüyen bir akış.
     - Niyet: kiralayanların çoğu bir ihtiyaçla kaydolur ve ilk hafta içinde talep açar; bir
       bölümü yalnız göz atar ve sonra (ya da hiç) gelir. Eşya sahiplerinin bir kısmı hiç kiralamaz.
     - Takvim: dolu günler sitede seçilemez; aynı eşya aynı günde iki kez verilmez.
     - Talep sonucu: sahip yanıt verir (onay ya da ret) ya da 24 saatte yanıt yoksa talep düşer.
       Onaydan sonra kiracı ya da sahip iptal edebilir. Reddedilen kişi çoğu zaman başka bir
       ilanı dener.
     - Deneyim: ret, süre dolumu ve iade, kişinin bir daha gelme olasılığını düşürür.
     - Destek: talepler olaylardan doğar (geç iade, hasar, eksik parça, teslim sorunu); ilk yanıt
       ve çözüm anları ayrı tutulur.
     - Kampanya: tıklayan kişinin yakın zamanda yeni bir ihtiyacı doğabilir.
   Gelecekteki olay yazılmaz: kesitten (31 Ekim) sonraki karar, iade ve yanıtlar kayıtta yoktur.
   Aynı tohum → aynı kayıtlar.
   ===================================================================== */

import { AD, DEMO_KAPSAM, KATALOG, SURE, prng } from "./analitik-demo.js";
import { gunEkle, gunFarki } from "../backend/lib/tarih.js";

export const URETICI_SURUMU = 2;

/** Davranış kuralları. Değerler sonuç hedefine göre sonradan ayarlanmaz; rapor bunları olduğu gibi yazar. */
export const PARAMETRE = Object.freeze({
  musteri: 800,
  lansmanPayi: 0.3,                        // ilk üç haftada kaydolan pay
  tur: [["Renter", 65], ["Both", 22], ["Owner", 13]],
  ihtiyaclaGelen: 0.72,                    // ilk talebini kayıttan sonraki 0–7 gün içinde açar
  gozAtanIlkTalepOrtGun: 75,               // diğerleri: üstel bekleme (kapsam dışına düşebilir)
  sinif: [["seyrek", 45, 75, 0.25], ["duzenli", 40, 30, 0.1], ["sik", 15, 12, 0.04]], // ad, pay, ort. ara gün, her kiralama sonrası bırakma
  kotuDeneyimBirakma: 0.2,                 // ret, süre dolumu ya da iade sonrası ek bırakma olasılığı
  rettenSonraYenidenDene: 0.65,
  sahipYanitMedyanSaat: 2.5,
  yavasSahipPayi: 0.1, yavasSahipYanitsizlik: 0.3, normalYanitsizlik: 0.015,
  seciciSahipPayi: 0.15, seciciRet: 0.22, normalRet: 0.035,
  kiraciIptal: 0.03, sahipIptal: 0.008,
  gecIade: 0.05, tamIade: 0.02, kismiIade: 0.04, indirim: 0.15, ikinciKalem: 0.1,
  kampanyaTiklamaEtkisi: 0.3,
});

const SAAT = 3600 * 1000;
const MEVSIM = {
  "Kamp ve açık hava": [0.3, 0.3, 0.6, 1.2, 2.2, 3, 3, 3, 2, 0.8, 0.4, 0.3],
  "Ev ve bakım": [1, 1, 2, 2, 1.8, 1, 1, 1, 1.2, 1.3, 1.3, 1.5],
  "El aletleri": [1, 1, 1.2, 1.3, 1.2, 1, 1, 1, 1.2, 1.3, 1.2, 1],
  Elektronik: [1.4, 1.4, 1, 1, 1, 1, 1, 1, 1, 1.1, 1.4, 2],
  "Taşıma ve etkinlik": [0.9, 1, 1, 1, 1.3, 1.8, 1.8, 2.2, 2, 1.1, 1, 1.8],
};
const KAMPANYA = [
  ["Bahar bakımı", "2026-03-15", "2026-04-15", "Email"], ["Komşu paylaşımı", "2026-04-20", "2026-05-20", "InApp"],
  ["Yaz kampı", "2026-06-01", "2026-07-15", "Email"], ["Hafta sonu keşfi", "2026-07-20", "2026-08-20", "SMS"],
  ["Fotoğraf deneyimi", "2026-08-25", "2026-09-25", "InApp"], ["Sonbahar hazırlığı", "2026-10-01", "2026-10-31", "Email"],
];
/** Destek önceliği → ilk yanıt hedefi (saat). Sitedeki hedeflerle aynı: yüksek 24, normal 48, düşük 72. */
export const ILK_YANIT_HEDEF_SAAT = Object.freeze({ High: 24, Medium: 48, Low: 72 });
const EKIP_YANIT_MEDYAN = { High: 3, Medium: 8, Low: 14 };

export function crmKayitlariUret(seed) {
  const P = PARAMETRE;
  const r = prng(seed);
  const tam = (a, b) => a + Math.floor(r() * (b - a + 1));
  const sec = (dizi) => dizi[Math.floor(r() * dizi.length)];
  const agirlikli = (sec2) => {
    let k = r() * sec2.reduce((x, s) => x + s[1], 0);
    for (const s of sec2) if ((k -= s[1]) < 0) return s;
    return sec2.at(-1);
  };
  const ustel = (ort) => -Math.log(1 - r()) * ort;
  const logNormal = (medyan, yayilim = 0.9) => medyan * Math.exp(yayilim * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
  const id = (on, n) => `${on}${String(n).padStart(4, "0")}`;
  const gunBasi = (gun) => Date.parse(`${gun}T00:00:00+03:00`);
  const an = (gun, saatA, saatB) => gunBasi(gun) + Math.floor((saatA + r() * (saatB - saatA)) * 60) * 60000;
  const iso = (ms) => new Date(ms).toISOString();
  const KAPSAM_GUN = gunFarki(DEMO_KAPSAM.bas, DEMO_KAPSAM.bit) + 1;
  const kesit = gunBasi(gunEkle(DEMO_KAPSAM.bit, 1)) - 1;

  /* ---------- Müşteriler ---------- */
  const musteriler = [];
  for (let i = 1; i <= P.musteri; i++) {
    const gunNo = r() < P.lansmanPayi ? tam(0, 20) : Math.floor(21 + (KAPSAM_GUN - 22) * Math.sqrt(r())); // büyüyen akış
    const gun = gunEkle(DEMO_KAPSAM.bas, gunNo);
    const kayit = an(gun, 8, 23);
    const tur = agirlikli(P.tur)[0];
    const sinif = agirlikli(P.sinif);
    const m = {
      customer_id: id("C", i), created_at: iso(kayit), customer_type: tur,
      acquisition_channel: agirlikli([["Social", 35], ["Search", 30], ["Referral", 20], ["Direct", 15]])[0],
      display_name: `${sec(AD)} (sentetik ${i})`, status: "Active",
      _kayit: kayit, _gun: gun, _sinif: sinif, _birakti: false, _sonOlay: kayit, _ihtiyac: [], _kampanyaIhtiyaci: [],
    };
    if (tur !== "Owner") {
      const ilk = r() < P.ihtiyaclaGelen ? kayit + tam(0, 7 * 24) * SAAT + tam(0, 59) * 60000 : kayit + ustel(P.gozAtanIlkTalepOrtGun) * 24 * SAAT;
      m._ihtiyac.push(ilk);
    }
    musteriler.push(m);
  }
  const musteriMap = new Map(musteriler.map((m) => [m.customer_id, m]));

  /* ---------- İlanlar ve sahipleri ---------- */
  const sahipler = musteriler.filter((m) => m.customer_type !== "Renter").sort((a, b) => a._kayit - b._kayit);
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
        condition: agirlikli([["New", 20], ["Good", 60], ["Fair", 20]])[0], created_at: iso(an(gun, 8, 12)), _acilis: an(gun, 8, 12),
      });
    }
  }
  // Sonradan katılan sahipler de ilan açar: arz zamanla büyür. Fiyatı sahip belirler (katalog fiyatının ±%15'i).
  const kurucu = new Set(ilanlar.map((p) => p.owner_customer_id));
  for (const s of sahipler) {
    if (kurucu.has(s.customer_id)) continue;
    const adet = s.customer_type === "Owner" ? (r() < 0.8 ? 1 : 0) + (r() < 0.3 ? 1 : 0) : r() < 0.45 ? 1 : 0;
    for (let k = 0; k < adet; k++) {
      const [cesit, kategori, tl] = sec(KATALOG);
      const acilis = s._kayit + tam(1, 14 * 24) * SAAT;
      if (acilis > kesit) continue;
      n += 1;
      ilanlar.push({
        product_id: id("P", n), owner_customer_id: s.customer_id, listing_name: `${cesit} · ${s.display_name.split(" ")[0]}`,
        variety: cesit, category: kategori, daily_price: Math.round((tl * (0.85 + r() * 0.3)) / 10) * 1000, active: r() < 0.94 ? 1 : 0,
        condition: agirlikli([["New", 20], ["Good", 60], ["Fair", 20]])[0], created_at: iso(acilis), _acilis: acilis,
      });
    }
  }
  // Sahibin karakteri: yanıt hızı ve seçicilik (ilanlarının hepsinde aynı)
  const sahipKarakter = new Map();
  for (const s of sahipler) sahipKarakter.set(s.customer_id, { yavas: r() < P.yavasSahipPayi, secici: r() < P.seciciSahipPayi });
  const kategoriler = Object.keys(SURE);

  /* ---------- İzinler ---------- */
  const izinler = [];
  for (const m of musteriler) {
    for (const [kanal, olasilik] of [["Email", 0.6], ["SMS", 0.35], ["InApp", 0.8]]) {
      if (r() >= olasilik) continue;
      izinler.push({ consent_id: id("CO", izinler.length + 1), customer_id: m.customer_id, channel: kanal, permission_status: "Granted", updated_at: m.created_at });
      if (r() < 0.12) {
        const geri = Math.min(m._kayit + tam(10, 200) * 86400000, kesit);
        izinler.push({ consent_id: id("CO", izinler.length + 1), customer_id: m.customer_id, channel: kanal, permission_status: "Revoked", updated_at: iso(geri) });
      }
    }
  }
  const izinVarMi = (musteri, kanal, anIso) => {
    let son = null;
    for (const z of izinler) if (z.customer_id === musteri && z.channel === kanal && z.updated_at <= anIso && (!son || z.updated_at > son.updated_at)) son = z;
    return son?.permission_status === "Granted";
  };

  /* ---------- Kampanya gönderimi ve tıklama (kiralamadan önce: tıklama yeni ihtiyaç doğurabilir) ---------- */
  const kampanyalar = KAMPANYA.map(([ad, bas, bit, kanal], i) => ({
    campaign_id: id("CA", i + 1), campaign_name: ad, start_date: bas, end_date: bit, channel: kanal,
    budget: tam(5, 30) * 100000, status: bit < DEMO_KAPSAM.bit ? "Ended" : "Active",
  }));
  const olaylar = [];
  const tiklamalar = [];
  for (const c of kampanyalar) {
    const gonderim = iso(an(c.start_date, 10, 11));
    for (const m of musteriler) {
      if (m.created_at > gonderim || !izinVarMi(m.customer_id, c.channel, gonderim) || r() > 0.35) continue;
      olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: gonderim, event_type: "Sent", related_rental_id: null });
      if (r() > 0.2) continue;
      const tik = Date.parse(gonderim) + tam(1, 72) * SAAT;
      olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: iso(tik), event_type: "Click", related_rental_id: null });
      tiklamalar.push({ c, m, tik });
      if (m.customer_type !== "Owner" && r() < P.kampanyaTiklamaEtkisi) m._kampanyaIhtiyaci.push(tik + tam(1, 10) * 24 * SAAT);
    }
  }

  /* ---------- Gün gün kiralama talepleri ---------- */
  const dolu = new Map(ilanlar.map((p) => [p.product_id, []]));
  const bosMu = (pid, a, b) => dolu.get(pid).every(([x, y]) => b <= x || a >= y);
  const kiralamalar = [];
  const kalemler = [];
  let bulunamayan = 0;
  const olayKaydi = []; // destek taleplerini doğuran olaylar

  const sonrakiIhtiyac = (m, simdi, kotu) => {
    if (m._birakti) return;
    const [, , araGun, birakma] = m._sinif;
    if (r() < birakma + (kotu ? P.kotuDeneyimBirakma : 0)) { m._birakti = true; return; }
    m._ihtiyac.push(simdi + Math.max(2, ustel(araGun)) * 24 * SAAT);
  };

  for (let g = 0; g < KAPSAM_GUN; g++) {
    const gun = gunEkle(DEMO_KAPSAM.bas, g);
    const bitisMs = gunBasi(gunEkle(gun, 1));
    const ay = Number(gun.slice(5, 7)) - 1;
    const bugun = [];
    for (const m of musteriler) {
      m._ihtiyac.sort((a, b) => a - b);
      while (m._ihtiyac.length && m._ihtiyac[0] < bitisMs) {
        const t = m._ihtiyac.shift();
        if (!m._birakti) bugun.push([Math.max(t, gunBasi(gun)), m]);
      }
      // Kampanyaya tıklayan kişi bırakmış olsa da yeniden gelebilir (geri kazanım)
      while (m._kampanyaIhtiyaci.length && m._kampanyaIhtiyaci[0] < bitisMs) {
        m._birakti = false;
        bugun.push([Math.max(m._kampanyaIhtiyaci.shift(), gunBasi(gun)), m]);
      }
    }
    bugun.sort((a, b) => a[0] - b[0] || a[1].customer_id.localeCompare(b[1].customer_id));

    for (const [t, m] of bugun) {
      const olusturma = Math.max(t, gunBasi(gun) + 8 * SAAT) + tam(0, 50) * 60000;
      if (olusturma > kesit) continue;
      // Kişi ihtiyacına göre kategori seçer (mevsim), sonra o türde boş bir ilan arar
      const kategori = agirlikli(kategoriler.map((k) => [k, MEVSIM[k][ay]]))[0];
      const turler = [...new Set(ilanlar.filter((p) => p.category === kategori).map((p) => p.variety))];
      const cesit = sec(turler);
      const [enAz, enCok] = SURE[kategori];
      const sure = tam(enAz, enCok) + (r() < 0.1 ? 1 : 0);
      let bas = gunEkle(gun, tam(olusturma - gunBasi(gun) >= 14 * SAAT ? 1 : 0, 6)); // öğleden sonra açılan talep en erken yarına
      if (r() < 0.45) { // hafta sonuna denk getir
        const hg = new Date(`${bas}T12:00:00Z`).getUTCDay();
        bas = gunEkle(bas, (5 - hg + 7) % 7);
      }
      if (bas < gun) bas = gun;
      const bit = gunEkle(bas, sure);
      const basMs = gunBasi(bas);
      const planBit = gunBasi(bit);
      const adaylar = ilanlar.filter((p) => p.variety === cesit && p.active && p.owner_customer_id !== m.customer_id && p._acilis <= olusturma && bosMu(p.product_id, basMs, planBit + 20 * SAAT));
      if (!adaylar.length) { bulunamayan += 1; sonrakiIhtiyac(m, olusturma, false); continue; } // takvimde boş yok: talep açılamaz
      const ilan = sec(adaylar);
      const sahip = ilan.owner_customer_id;
      const kar = sahipKarakter.get(sahip);

      // Sahibin yanıtı
      const yanitsiz = r() < (kar.yavas ? P.yavasSahipYanitsizlik : P.normalYanitsizlik);
      const yanitSure = Math.min(23.5, logNormal(kar.yavas ? P.sahipYanitMedyanSaat * 4 : P.sahipYanitMedyanSaat)) * SAAT;
      const karar = yanitsiz ? olusturma + 24 * SAAT : olusturma + yanitSure;
      let sonuc = yanitsiz ? "expired" : r() < (kar.secici ? P.seciciRet : P.normalRet) ? "rejected" : "approved";
      if (karar > basMs + 20 * SAAT && sonuc === "approved") sonuc = "expired"; // alış günü geçti: talep düşer

      let durum, iptalEden = null, tamamlanma = null, kapasiteBit = null, iadeAn = null;
      if (karar > kesit) { durum = "Pending"; sonuc = null; }
      else if (sonuc !== "approved") durum = "Cancelled";
      else if (r() < P.kiraciIptal + P.sahipIptal) {
        durum = "Cancelled";
        iptalEden = r() < P.kiraciIptal / (P.kiraciIptal + P.sahipIptal) ? "renter" : "owner";
        const iptalAn = karar + r() * Math.max(SAAT, basMs - karar);
        if (iptalAn > kesit) { durum = "Confirmed"; iptalEden = null; } else kapasiteBit = null;
      } else {
        const gec = r() < P.gecIade ? tam(1, 2) : 0;
        const donus = gunBasi(gunEkle(bit, gec)) + tam(10 * 60, 20 * 60) * 60000;
        kapasiteBit = Math.max(planBit, donus);
        if (basMs > kesit) durum = "Confirmed";
        else if (donus > kesit) durum = "InProgress";
        else { durum = "Completed"; tamamlanma = donus; }
        if (gec) olayKaydi.push({ tur: "LateReturn", anMs: planBit + 14 * SAAT, rid: null, kisi: sahip });
      }
      if (sonuc === "approved" && !iptalEden) dolu.get(ilan.product_id).push([basMs, kapasiteBit ?? planBit + 20 * SAAT]);

      const urunler = [ilan];
      if (sonuc === "approved" && r() < P.ikinciKalem) {
        const ek = ilanlar.find((p) => p.owner_customer_id === sahip && p.product_id !== ilan.product_id && p.active && p._acilis <= olusturma && bosMu(p.product_id, basMs, kapasiteBit ?? planBit));
        if (ek) { urunler.push(ek); if (!iptalEden) dolu.get(ek.product_id).push([basMs, kapasiteBit ?? planBit + 20 * SAAT]); }
      }
      const rid = id("R", kiralamalar.length + 1);
      for (const o of olayKaydi) if (o.rid === null) o.rid = rid;

      // İade: tam iade (teslimde sorun) ya da kısmi iade (eksik parça, hasar); kesitten sonra olan yazılmaz
      let iadeTuru = null;
      if (durum === "Completed") {
        const z = r();
        iadeTuru = z < P.tamIade ? "tam" : z < P.tamIade + P.kismiIade ? "kismi" : null;
        if (iadeTuru) {
          iadeAn = tamamlanma + tam(2, 72) * SAAT;
          olayKaydi.push({ tur: iadeTuru === "tam" ? "Delivery" : sec(["Damage", "MissingItem"]), anMs: tamamlanma - tam(1, 20) * SAAT, rid, kisi: m.customer_id, oncelik: "High" });
          if (iadeAn > kesit) { iadeAn = null; iadeTuru = null; }
        }
        if (!iadeTuru && r() < 0.015) olayKaydi.push({ tur: "Delivery", anMs: basMs + tam(9, 14) * SAAT, rid, kisi: m.customer_id });
        if (!iadeTuru && r() < 0.01) olayKaydi.push({ tur: "Payment", anMs: tamamlanma + tam(1, 48) * SAAT, rid, kisi: r() < 0.5 ? m.customer_id : sahip });
      }
      if (durum === "Completed" && iadeTuru === "tam") durum = "Refunded";
      if ((sonuc === "rejected" || sonuc === "expired") && r() < 0.05) olayKaydi.push({ tur: "General", anMs: karar + tam(1, 30) * SAAT, rid, kisi: m.customer_id });

      for (const p of urunler) {
        const brut = sure * p.daily_price;
        const indirim = r() < P.indirim ? Math.round((brut * tam(10, 20)) / 100 / 100) * 100 : 0;
        let iade = 0;
        if (iadeTuru === "tam") iade = brut - indirim;
        else if (iadeTuru === "kismi" && p === ilan) iade = Math.min(brut - indirim, Math.round(((brut - indirim) * tam(20, 50)) / 100 / 100) * 100);
        kalemler.push({ rental_item_id: id("RI", kalemler.length + 1), rental_id: rid, product_id: p.product_id, rental_days: sure, daily_price_at_rental: p.daily_price, discount_amount: indirim, refund_amount: iade });
      }
      const kanal = agirlikli([["Web", 60], ["App", 30], ["Referral", 10]])[0];
      kiralamalar.push({
        rental_id: rid, customer_id: m.customer_id, owner_customer_id: sahip, created_at: iso(olusturma), start_date: bas, end_date: bit,
        rental_status: durum, rental_channel: kanal, completed_at: tamamlanma ? iso(tamamlanma) : null, refunded_at: iadeAn ? iso(iadeAn) : null,
        decision: sonuc === null ? null : sonuc === "approved" ? "Approved" : sonuc === "rejected" ? "Rejected" : "Expired",
        decided_at: sonuc === null ? null : iso(karar), cancelled_by: iptalEden,
      });
      m._sonOlay = olusturma;

      // Kişinin sonraki adımı
      if (sonuc === "rejected" || sonuc === "expired") {
        if (r() < P.rettenSonraYenidenDene) m._ihtiyac.push(karar + tam(1, 20) * 60000 + 30 * 60000);
        else sonrakiIhtiyac(m, karar, true);
      } else if (durum !== "Pending") {
        sonrakiIhtiyac(m, Math.max(karar, kapasiteBit ?? planBit), Boolean(iadeTuru) || Boolean(iptalEden));
      }
    }
  }

  /* ---------- Kampanya dönüşümleri (kural, sürüm 1 ile aynı: tıklamadan sonra, kampanya bitişine kadar tamamlanan ilk geçerli kiralama) ---------- */
  const atfedilen = new Set();
  const gecerliler = kiralamalar.filter((k) => k.rental_status === "Completed");
  for (const { c, m, tik } of tiklamalar) {
    const k = gecerliler.find((x) => x.customer_id === m.customer_id && x.completed_at > iso(tik) && x.completed_at.slice(0, 10) <= c.end_date && !atfedilen.has(x.rental_id));
    if (!k) continue;
    atfedilen.add(k.rental_id);
    olaylar.push({ event_id: id("E", olaylar.length + 1), campaign_id: c.campaign_id, customer_id: m.customer_id, event_date: k.completed_at, event_type: "Conversion", related_rental_id: k.rental_id });
  }

  /* ---------- Destek talepleri: olaylardan ve genel sorulardan ---------- */
  for (let i = 0; i < 30; i++) {
    const m = sec(musteriler);
    olayKaydi.push({ tur: sec(["General", "Payment", "General"]), anMs: m._kayit + tam(1, 150) * 24 * SAAT, rid: null, kisi: m.customer_id, genel: true });
  }
  const talepler = [];
  for (const o of olayKaydi.filter((x) => x.anMs <= kesit - SAAT && (x.tur !== "LateReturn" || r() < 0.6)).sort((a, b) => a.anMs - b.anMs)) {
    const oncelik = o.oncelik ?? agirlikli([["Low", 30], ["Medium", 50], ["High", 20]])[0];
    const acilis = o.anMs + tam(0, 59) * 60000;
    const ilkYanit = acilis + Math.min(logNormal(EKIP_YANIT_MEDYAN[oncelik], 1) * (r() < 0.08 ? 4 : 1), 240) * SAAT;
    const cozum = ilkYanit + tam(1, 96) * SAAT;
    const durum = cozum <= kesit ? "Resolved" : ilkYanit <= kesit ? "InProgress" : "Open";
    talepler.push({
      ticket_id: id("T", talepler.length + 1), customer_id: o.kisi, related_rental_id: o.genel ? null : o.rid, created_at: iso(acilis),
      category: o.tur, priority: oncelik, status: durum, first_response_at: ilkYanit <= kesit ? iso(ilkYanit) : null, resolved_at: durum === "Resolved" ? iso(cozum) : null,
    });
  }

  const etkilesimler = [];
  for (let i = 1; i <= 200; i++) {
    const m = sec(musteriler);
    const t = Math.min(m._kayit + tam(0, 200) * 86400000, kesit);
    etkilesimler.push({ interaction_id: id("I", i), customer_id: m.customer_id, interaction_date: iso(t), channel: sec(["Email", "SMS", "InApp", "Web"]), interaction_type: sec(["Inquiry", "Help", "Feedback"]), notes: "Kurgusal etkileşim notu." });
  }

  // Uzun süredir sessiz ve bırakmış kişilerin bir kısmı hesabını dondurur
  for (const m of musteriler) if (m._birakti && kesit - m._sonOlay > 150 * 24 * SAAT && r() < 0.2) m.status = "Inactive";

  const temiz = (dizi) => dizi.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith("_"))));
  return {
    customers: temiz(musteriler), products: temiz(ilanlar), rentals: kiralamalar, rental_items: kalemler,
    interactions: etkilesimler, tickets: talepler, campaigns: kampanyalar, campaign_events: olaylar, consents: izinler,
    _bulunamayan: bulunamayan,
  };
}
