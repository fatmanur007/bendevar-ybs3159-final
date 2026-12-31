/* =====================================================================
   Modül göstergeleri (crm-gosterge.js): kart şeridi, günlük/aylık eğilim ve dağılım.
   Bütün sayılar GET /api/crm/indicators yanıtıdır, burada sayım yapılmaz. Kart tanımları: crm-kartlar.js
   ===================================================================== */
import { D, adres, api, el, hataKutusu, kpiler, kutu, sayi, sorgu, sure, tablo, tl, yuzde } from "./crm-cekirdek.js";
import { MAVI, YESIL, cubuklar, zamanGrafigi } from "./crm-grafik.js";

const { GRAFIK, genel, dagilim, kartlar, eksenNotu, ilkSiklik, bosNotu } = window.BVKart;
const BICIM = { tl, yuzde, sure, ondalik: (x) => x.toLocaleString("tr-TR") };
const YOL = { customers: "musteriler/liste", rentals: "kiralamalar", items: "ilanlar/esyalar", listings: "ilanlar", support: "hizmet/talepler" };
const secim = {}; // modül → "daily" | "monthly"; ekran yenilenince korunur
const al = (modul, q) => api.get("/api/crm/indicators" + sorgu({ module: modul, source: D.kaynak, ...q }));
const bosMetin = (metin = "Bu aralıkta kayıt yok.") => el("p", { class: "gosterge-bos" }, metin);

function serit(liste, ad, href) {
  const k = kpiler(liste.map((x) => ({ ad: x[0], olcu: { value: x[1] }, bicim: BICIM[x[4]] ?? sayi, alt: x[1] === null ? undefined : x[2] || " ", yok: "Ölçülecek kayıt yok", href: x[3] ? href(x[3]) : undefined })));
  k.style.setProperty("--n", liste.length > 7 ? Math.ceil(liste.length / 2) : liste.length); // sekiz ve üstü iki dengeli satır
  k.classList.add("kpiler--gosterge");
  k.setAttribute("role", "group");
  k.setAttribute("aria-label", ad);
  return k;
}
/** Göstergeler alınamazsa ekranın geri kalanı çalışır; yerinde neden ve yeniden dene düğmesi durur. */
const korumali = (is) => is().catch((h) => { if (h.status === 401) throw h; return [hataKutusu(h, () => D.yenile())]; });

export const genelSerit = (q) => korumali(async () => [serit(genel(await al("overview", { start: q.start, end: q.end })).filter((x) => x[1] !== undefined), "Genel göstergeler", (b) => b)]);

export function egilimKutusu(anahtar, baslik, seriler, y, trend, bicim = sayi) {
  const govde = el("div");
  const not = el("p", { class: "alan__ipucu" });
  const dugmeler = [["daily", "Günlük"], ["monthly", "Aylık"]].map(([k, ad]) => el("button", { type: "button", onclick: () => { secim[anahtar] = k; ciz(k); } }, ad));
  function ciz(k) {
    dugmeler.forEach((b, i) => b.setAttribute("aria-pressed", String((i ? "monthly" : "daily") === k)));
    const l = trend[k];
    not.textContent = eksenNotu(y, k);
    govde.replaceChildren(l.some((x) => seriler.some(([a]) => x[a] > 0)) ? zamanGrafigi({
      ad: baslik, tane: k === "daily" ? "day" : "month", noktalar: l.map((x) => ({ ...x, start: x.key, end: x.key })),
      paneller: [{ ad: bicim === sayi ? "Kayıt sayısı" : "Tutar", tur: seriler.length > 1 ? "cizgi" : "yigin", boy: 150, eksen: bicim === sayi ? sayi : (n) => (n >= 1e5 ? sayi(Math.round(n / 1e5)) + " bin" : sayi(n / 100)), bicim, seriler: seriler.map(([a, ad], i) => ({ ad, al: (p) => p[a], renk: i ? MAVI : YESIL })) }],
    }) : bosMetin(bosNotu(y, k)));
  }
  ciz(secim[anahtar] ?? ilkSiklik(y));
  return kutu(baslik, [govde, not], { sag: el("div", { class: "gosterge-sec", role: "group", "aria-label": "Sıklık" }, ...dugmeler) });
}
const enCok = (l) => kutu("En çok kiralanan eşyalar", l.length ? cubuklar(l.map((x) => ({ ad: `${x.title}, ${x.category}`, deger: x.rentals, metin: sayi(x.rentals) }))) : bosMetin());

/** Modül ekranının üstü: kartlar, eğilim ve dağılım. suz: uca giden süzgeç; tasi: karta tıklanınca listede korunacak süzgeç. */
export const modulGostergeleri = (modul, suz = {}, tasi = {}) => korumali(async () => {
  const y = await al(modul, suz);
  const href = (s) => adres(YOL[modul], { ...tasi, ...s });
  const g = dagilim(modul, y.data);
  return [
    serit(kartlar(modul, y), modul === "items" ? "Eşya göstergeleri" : "Göstergeler", href),
    el("div", { class: "gosterge-grafik" }, egilimKutusu(modul, ...GRAFIK[modul], y, y.data.trend),
      kutu(g.ad, g.satirlar.length ? cubuklar(g.satirlar.map((x) => ({ ad: x.ad, deger: x.n, metin: sayi(x.n), href: x.suz ? href(x.suz) : ["Belirtilmedi", "Diğer"].includes(x.ad) && modul !== "support" ? undefined : href({ category: x.ad }) }))) : bosMetin())),
    modul === "items" && y.data.top.length ? enCok(y.data.top) : null,
  ].filter(Boolean);
});

/** Analitik ekranının eğilimleri: kiralama, gelir, müşteri, ilan, destek; ardından eşya ve ilan performansı. */
export const analitikGostergeleri = (q) => korumali(async () => {
  const y = await al("analytics", q);
  const d = y.data;
  return [
    el("div", { class: "izgara izgara--esit" }, ...window.BVKart.analizler(y).filter((x) => x.k !== "support").map((x) => el("div", { class: "e6" }, egilimKutusu("analitik-" + x.k, x.ad, x.seriler, y, x.trend, BICIM[x.bicim]))), el("div", { class: "e6" }, enCok(d.topItems))),
    kutu("İlan performansı", [d.listingPerformance.length ? tablo("İlan performansı", [{ ad: "İlan" }, { ad: "Kategori" }, { ad: "Talep", sag: true }, { ad: "Tamamlanan", sag: true }, { ad: "İptal, ret, süre aşımı", sag: true }, { ad: "Tamamlanma oranı", sag: true }],
      d.listingPerformance.map((x) => [x.title, x.category, sayi(x.requests), sayi(x.completed), sayi(x.lost), x.completionRate === null ? "Henüz sonuç yok" : yuzde(x.completionRate)])) : bosMetin(),
    el("p", { class: "alan__ipucu" }, "Dönemde en çok talep alan ilanlar. Sitede ilan görüntülenmesi sayılmadığı için görüntülenme sıralaması yoktur.")]),
  ];
});
