/* Plan hesabı (ai-app/src/plan.js) · P17
   Modelin yapmaması gereken işler burada, sunucuda ve sabit kurallarla yapılır: bütçeye uyan bileşimi seçmek ve boş gün bulmak.
   Girdi sitenin kendi uçlarından gelen fiyat ve takvimdir; burada yeni fiyat ya da müsaitlik kuralı YOKTUR. */

import { gunEkle, gunFarki } from "../../backend/lib/tarih.js";

/** Adayları isteğe göre sıralar. adil: fiyat ve uzaklık birlikte. */
export function sirala(adaylar, oncelik) {
  const enAz = Math.min(...adaylar.map((a) => a.toplam)) || 1;
  const puan = (a) => {
    const fiyat = a.toplam / enAz - 1, km = a.uzaklik ?? 15;
    if (oncelik === "ucuz") return fiyat * 10 + km / 100;
    if (oncelik === "yakin") return km + fiyat / 10;
    return fiyat + km / 10;
  };
  return adaylar.map((a) => ({ ...a, puan: puan(a) })).sort((x, y) => x.puan - y.puan || x.id - y.id);
}

/**
 * Kalem başına bir aday seçer; toplam bütçeyi aşmayan en iyi bileşimi bulur.
 * @param kalemler [{ gerekli, adaylar: [{ id, toplam, puan }] }] (en çok 6 kalem, kalem başına 4 aday)
 * @returns { secim: [id | null], toplam, butceYetti }
 */
export function bilesim(kalemler, butce) {
  let iyi = null, ucuz = null;
  const n = kalemler.length;
  (function dene(i, secim, toplam, puan, bedel) {
    if (i === n) {
      // Bütçeye sığmıyorsa önce en az eksik gerekli kalem, sonra en ucuz bileşim gösterilir
      if (!ucuz || bedel < ucuz.bedel || (bedel === ucuz.bedel && toplam < ucuz.toplam)) ucuz = { secim: [...secim], toplam, bedel };
      if ((!butce || toplam <= butce) && (!iyi || bedel + puan < iyi.deger)) iyi = { secim: [...secim], toplam, bedel, deger: bedel + puan };
      return;
    }
    const k = kalemler[i];
    for (const a of k.adaylar.slice(0, 4)) if (!secim.includes(a.id)) dene(i + 1, [...secim, a.id], toplam + a.toplam, puan + a.puan, bedel);
    dene(i + 1, [...secim, null], toplam, puan, bedel + (!k.adaylar.length ? 0 : k.gerekli ? 1e6 : 1e3));
  })(0, [], 0, 0, 0);
  // Gerekli bir kalem bütçe yüzünden düşüyorsa gerekli kalemlerin en ucuz bileşimi gösterilir ve aşıldığı söylenir
  if (iyi && iyi.bedel < 1e6) return { secim: iyi.secim, toplam: iyi.toplam, butceYetti: true };
  const gerekli = kalemler.map((k) => (k.gerekli ? k : { ...k, adaylar: [] }));
  if (gerekli.some((k, i) => k.adaylar.length !== kalemler[i].adaylar.length)) return { ...bilesim(gerekli, butce) };
  return { secim: ucuz.secim, toplam: ucuz.toplam, butceYetti: !butce || ucuz.toplam <= butce };
}

/** İstenen güne en yakın, aynı uzunlukta boş aralıklar. dolu: yarı açık [start, end) aralıkları. */
export function bosAraliklar({ dolu, istenen, gun, bugun, son, adet = 3, menzil = 45 }) {
  const uygun = (bas) => bas > bugun && (!son || gunEkle(bas, gun) <= son) && !dolu.some((d) => d.start < gunEkle(bas, gun) && bas < d.end);
  const bulunan = [];
  for (let i = 0; i <= menzil && bulunan.length < adet; i++) {
    for (const k of i ? [i, -i] : [0]) {
      const bas = gunEkle(istenen, k);
      if (bulunan.length < adet && uygun(bas) && bulunan.every((b) => Math.abs(gunFarki(b.start, bas)) >= gun)) bulunan.push({ start: bas, end: gunEkle(bas, gun) });
    }
  }
  return bulunan;
}

export function ortanca(sayilar) {
  const s = [...sayilar].sort((a, b) => a - b), o = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[o] : Math.round((s[o - 1] + s[o]) / 2)) : null;
}
