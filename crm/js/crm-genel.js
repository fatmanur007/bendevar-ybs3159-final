/* CRM › Genel bakış (P16.5). Göstergeler ve iş listeleri seçili kaynaktan; kaynaklar hiçbir yerde karışmaz. */

import { AD, D, adres, an, api, bolum, bos, donemFiltresi, donemMetni, donemSorgusu, durum, ek, el, gecmisListesi, gun, kaynakEtiketi, kpiler, kutu, modul, sayi, sorgu, sure, tl, tlKisa, yuzde } from "./crm-cekirdek.js";
import { MAVI, YESIL, cubuklar, zamanGrafigi } from "./crm-grafik.js";
import { iletisimPaneli, talepPaneli } from "./crm-hizmet.js";
import { kiralamaAc } from "./crm-kira.js";

export function trendGrafigi(v) {
  const tik = modul("kiralamalar") ? (p) => D.git(adres("kiralamalar", { valid: 1, dateField: "completed", from: p.start, to: p.end, channel: v.period.channel === "all" ? undefined : v.period.channel })) : null;
  return zamanGrafigi({
    ad: "Net hacim ve komisyon", noktalar: v.series.points, tane: v.series.granularity, tik,
    paneller: [
      { ad: "Net kiralama hacmi (TL)", tur: "cizgi", boy: 130, eksen: tlKisa, bicim: tl, seriler: [{ ad: "Net hacim", al: (p) => p.netVolumeKurus, renk: YESIL }] },
      { ad: "Net komisyon geliri (TL)", tur: "cizgi", boy: 62, eksen: tlKisa, bicim: tl, seriler: [{ ad: "Komisyon", al: (p) => p.commissionKurus, renk: MAVI }] },
    ],
  });
}
export const kiralayanGrafigi = (v) => zamanGrafigi({
  ad: "Yeni ve mevcut kiralayanlar", noktalar: v.series.points, tane: v.series.granularity,
  paneller: [{ ad: "Kiralayan sayısı", tur: "yigin", boy: 206, eksen: sayi, bicim: sayi, seriler: [{ ad: "Mevcut", al: (p) => p.returningRenters, renk: YESIL }, { ad: "Yeni", al: (p) => p.newRenters, renk: MAVI }] }],
});

export const kiralamaSayisiGrafigi = (v) => zamanGrafigi({
  ad: "Geçerli kiralama sayısı", noktalar: v.series.points, tane: v.series.granularity,
  paneller: [{ ad: "Geçerli kiralama", tur: "yigin", boy: 206, eksen: sayi, bicim: sayi, seriler: [{ ad: "Geçerli kiralama", al: (p) => p.rentals, renk: YESIL }] }],
});

/** Grafik 5: geçerli kiralamaların net tutara göre dağılımı (sabit aralıklar, sunucu hesaplar). */
function tutarGrafigi(v) {
  const l = v.distributions.rentalAmount;
  const n = l.reduce((t, x) => t + x.rentals, 0);
  const ad = (x) => (x.maxTl === null ? `${sayi(x.minTl)} TL ve üstü` : x.minTl === 0 ? `${sayi(x.maxTl)} TL altı` : `${sayi(x.minTl)}–${sayi(x.maxTl)} TL`);
  return cubuklar(l.map((x) => ({ ad: ad(x), deger: x.rentals, metin: `${sayi(x.rentals)} (${yuzde(n ? Math.round((x.rentals * 1000) / n) / 10 : 0)})` })));
}

/** Grafik 4: dönemde açılan destek taleplerinin bugünkü durumu. */
function talepGrafigi(v, personel) {
  const l = v.distributions.ticketStatus.filter((x) => x.tickets > 0 || ["open", "in_progress", "resolved"].includes(x.status));
  const p = v.period;
  return cubuklar(l.map((x) => ({ ad: AD.talep[x.status], deger: x.tickets, metin: sayi(x.tickets), href: personel ? adres("hizmet/talepler", { status: x.status, from: p.start, to: p.end }) : undefined })));
}

/** KPI tanımları: kartların altında, kapalı başlar (ekranı kalabalıklaştırmaz). */
const TANIMLAR = [
  ["Net kiralama hacmi", "Brüt (gün × günlük ücret) − indirim − iade. Yalnız geçerli kiralamalar."],
  ["Net komisyon geliri", "Her kiralamanın kendi oranıyla platform payı (%10); iade edilen kısım düşülür."],
  ["Geçerli kiralama", "Tamamlanmış, ödemesi alınmış ve net tutarı sıfırdan büyük kiralama. İptal, ret ve tam iade girmez."],
  ["Aktif kiralayan", "Dönemde en az 1 geçerli kiralaması olan benzersiz kişi."],
  ["Yeni kiralayan", "Aktif kiralayanlardan, ilk geçerli kiralaması bu dönemde olan."],
  ["Aktif eşya sahibi", "Dönemde eşyası en az 1 geçerli kiralamada kullanılan benzersiz kişi. İlan açmış ama kiralanmamış sahip sayılmaz."],
  ["Ortalama kiralama tutarı", "Net kiralama hacmi ÷ geçerli kiralama."],
  ["Tekrar kiralama oranı", "Dönemde en az 2 geçerli kiralaması olan ÷ aktif kiralayan. Değişimi yüzde puanla gösterilir."],
  ["Açık destek talebi", "Dönemin son gününün sonunda çözülmemiş talepler (açık, inceleniyor, müşteriyi bekliyor)."],
  ["Ortalama çözüm süresi", "Dönemde çözülen taleplerde açılıştan çözüme geçen ortalama süre. Düşmesi iyidir."],
];
const tanimKutusu = () => el("details", { class: "kutu tanimlar" },
  el("summary", null, "Göstergeler nasıl hesaplanır?"),
  el("dl", null, ...TANIMLAR.flatMap(([a, b]) => [el("dt", null, a), el("dd", null, b)])),
  el("p", null, "Dönem: kiralama, tamamlandığı (eşyanın iade edildiği) güne göre sayılır; Türkiye saati. İade, kiralamanın tamamlandığı dönemden bir kez düşer. Karşılaştırma, hemen önceki eşit uzunluktaki dönemledir; veri kapsamının dışına taşıyorsa yapılmaz. Yeşil ok iyi yönü, kırmızı ok kötü yönü gösterir."));

export async function genel({ q }) {
  const personel = D.oturum.can.personel;
  const [v, o] = await Promise.all([api.get("/api/crm/dashboard" + donemSorgusu(q)), personel ? api.get("/api/crm/operations" + sorgu({ source: D.kaynak })) : null]);
  const m = v.metrics;
  const p = v.period;
  const kanal = p.channel !== "all" ? p.channel : undefined;
  const liste = (ekstra) => (personel ? adres("kiralamalar", { valid: 1, dateField: "completed", from: p.start, to: p.end, channel: kanal, ...ekstra }) : undefined);
  const bosMu = m.validRentals.value === 0;
  return {
    alt: donemMetni(v) + (v.dataset?.live ? `. Son kayıt hareketi: ${an(v.dataset.loadedAt)}` : ""),
    icerik: [
      donemFiltresi("genel/gostergeler", q),
      (() => {
        const t = Object.fromEntries(TANIMLAR);
        const k = kpiler([
          { ad: "Net kiralama hacmi", olcu: m.netVolumeKurus, bicim: tl, iyi: 1, onceki: true, href: personel ? adres("finans", { start: p.start, end: p.end, channel: kanal }) : undefined },
          { ad: "Net komisyon geliri", olcu: m.commissionKurus, bicim: tl, iyi: 1, onceki: true, href: personel ? adres("finans", { start: p.start, end: p.end, channel: kanal }) : undefined },
          { ad: "Geçerli kiralama", olcu: m.validRentals, bicim: sayi, iyi: 1, onceki: true, href: liste() },
          { ad: "Aktif kiralayan", olcu: m.activeRenters, bicim: sayi, iyi: 1, onceki: true, href: liste() },
          { ad: "Yeni kiralayan", olcu: m.newRenters, bicim: sayi, iyi: 1, onceki: true, href: liste() },
          { ad: "Aktif eşya sahibi", olcu: m.activeOwners, bicim: sayi, iyi: 1, onceki: true, href: liste() },
          { ad: "Ortalama kiralama tutarı", olcu: m.avgRentalKurus, bicim: tl, onceki: true, yok: "Geçerli kiralama yok" },
          { ad: "Tekrar kiralama oranı", olcu: m.repeatRate, bicim: yuzde, iyi: 1, puan: true, onceki: true, yok: "Aktif kiralayan yok" },
          { ad: "Açık destek talebi", olcu: m.openTickets, bicim: sayi, iyi: -1, onceki: true, href: personel ? adres("hizmet/talepler", { status: "unresolved" }) : undefined },
          { ad: "Ortalama çözüm süresi", olcu: m.avgResolutionHours, bicim: sure, iyi: -1, onceki: true, yok: "Dönemde çözülen talep yok" },
        ].map((x) => ({ ...x, tanim: t[x.ad] })), true);
        k.classList.add("kpiler--panel");
        return k;
      })(),
      tanimKutusu(),
      el("div", { class: "izgara izgara--esit" },
        kutu("Hacim ve komisyon", bosMu ? bosGrafik(v) : trendGrafigi(v), { sinif: "e7", alt: personel && !bosMu ? "Bir noktaya tıklayınca o dönemin kiralamaları açılır." : undefined }),
        kutu("Kiralama sayısı", bosMu ? bosGrafik(v) : kiralamaSayisiGrafigi(v), { sinif: "e5", alt: bosMu ? undefined : "Tamamlandığı güne göre geçerli kiralama." }),
        kutu("Yeni ve mevcut kiralayanlar", bosMu ? bosGrafik(v) : kiralayanGrafigi(v), { sinif: "e4", alt: bosMu ? undefined : "Yeni: ilk geçerli kiralaması o dilimde olan kişi." }),
        kutu("Kiralama tutarı dağılımı", bosMu ? bosGrafik(v) : tutarGrafigi(v), { sinif: "e4", alt: bosMu ? undefined : "Geçerli kiralamanın net tutarı. Parantezde dönemdeki payı." }),
        kutu("Destek talebi durumu", v.distributions.ticketStatus.some((x) => x.tickets) ? talepGrafigi(v, personel) : bos("Bu dönemde açılan talep yok", "Dönemi genişletmeyi dene."), { sinif: "e4", alt: "Dönemde açılan taleplerin bugünkü durumu." })),
      o ? operasyon(o) : null,
    ],
  };
}

const bosGrafik = () => bos("Bu dönemde geçerli kiralama yok", "Tamamlanan ve ödemesi alınan kiralama olunca grafik burada çizilir. Dönemi genişletmeyi dene.");

function operasyon(o) {
  const kiraAc = (id) => kiralamaAc({ id });
  const kiraSatiri = (r, tarih, alt) => el("li", null,
    el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => kiraAc(r.id) }, r.title), el("p", { class: "ek" }, `${r.reference}, ${r.renter?.name || "—"}`)),
    el("div", { class: "sag" }, gun(tarih, true), el("p", { class: "ek" }, alt || "")));
  const liste = (baslik, v, tarih, focus, bosMetin) => bolum(null,
    el("div", { class: "kutu__ust" }, el("h2", null, `${baslik} (${v.total})`), v.total ? el("a", { href: adres("kiralamalar", { focus }) }, "Tümü") : null),
    el("div", { class: "kutu__ic" }, v.rows.length ? el("ul", { class: "satirlar" }, ...v.rows.map((r) => kiraSatiri(r, r[tarih]))) : el("p", { class: "ikincil" }, bosMetin)));
  // İşi olmayan başlıklar ayrı ayrı boş kutu tutmaz; en altta tek satırda toplanır
  const bosIsler = [];
  const kart = (...x) => { if (!x[1].rows.length) { bosIsler.push(x[4]); return null; } const b = liste(...x); b.className = "kutu e4"; return b; };
  const sayac = (n, ad, href) => el("a", { class: "kpi", href }, el("span", { class: "kpi__ad" }, ad), el("span", { class: "kpi__deger" }, sayi(n)));
  const serit = el("div", { class: "kutu kpiler" },
    sayac(o.requests.today, "Bugünkü talep", adres("kiralamalar", { dateField: "created", from: o.today, to: o.today })),
    sayac(o.requests.week, "Son 7 gün talep", adres("kiralamalar", { dateField: "created", from: haftaBasi(o.today), to: o.today })),
    sayac(o.requests.waiting, "Onay bekleyen talep", adres("kiralamalar", { status: "pending" })),
    sayac(o.queues.listingsPendingReview, "İncelenecek ilan", adres("ilanlar", { status: "pending_review" })),
    sayac(o.queues.disputes, "Açık uyuşmazlık", "#/hizmet/uyusmazliklar"),
    sayac(o.queues.reports, "Açık şikâyet", "#/hizmet/sikayetler"));
  serit.style.setProperty("--n", 6);
  return [
    el("div", { class: "kutu__ust", style: "padding-inline:0" }, el("h2", null, "Bugünün işleri"), el("span", { class: "ikincil" }, `${gun(o.today)}. `, el("a", { href: "#/takvim" }, "Takvimi aç"))),
    serit,
    el("div", { class: "izgara izgara--esit" },
      // P18-D4: bugünün teslim ve iadeleri ile açık uyuşmazlıklar; mevcut kartlar aynen kalır
      o.todayPickups ? kart("Bugünkü teslimler", o.todayPickups, "start", "pickups", "Bugün teslim yok.") : null,
      o.todayReturns ? kart("Bugünkü iadeler", o.todayReturns, "end", "returns", "Bugün iade yok.") : null,
      kart("Yaklaşan teslimler", o.pickups, "start", "pickups", "Önümüzdeki 7 günde teslim yok."),
      kart("Yaklaşan iadeler", o.returns, "end", "returns", "Önümüzdeki 7 günde iade yok."),
      kart("Geciken iadeler", o.overdue, "end", "overdue", "Geciken iade yok."),
      kutu(`Öncelikli destek talepleri (${o.tickets.total})`, o.tickets.rows.length ? el("ul", { class: "satirlar" }, ...o.tickets.rows.map((t) => el("li", null,
        el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => talepAc(t) }, t.subject), el("p", { class: "ek" }, AD.sla[t.sla])), durum(t.priority, AD.oncelik[t.priority]))))
        : el("p", { class: "ikincil" }, "Açık talep yok."), { sinif: "e4", sag: el("a", { href: adres("hizmet/talepler", { status: "unresolved" }) }, "Tümü") }),
      kutu(`Çözüm bekleyen mesajlar (${o.contact.total})`, o.contact.rows.length ? el("ul", { class: "satirlar" }, ...o.contact.rows.map((x) => el("li", null,
        el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => iletisimPaneli(x.id, x.reference) }, x.name), el("p", { class: "ek" }, `${x.reference}, ${an(x.createdAt)}`)),
        el("span", { class: "etiketler" }, x.testRecord ? kaynakEtiketi("test") : null, durum(x.status, x.status === "new" ? "Yeni" : "İnceleniyor")))))
        : el("p", { class: "ikincil" }, "Bekleyen mesaj yok."), { sinif: "e4", sag: el("a", { href: "#/hizmet/mesajlar" }, "Tümü") }),
      kutu(`Açık uyuşmazlıklar (${o.disputes.total})`, o.disputes.rows.length ? el("ul", { class: "satirlar" }, ...o.disputes.rows.map((r) => kiraSatiri(r, r.end, "Uyuşmazlık açık")))
        : el("p", { class: "ikincil" }, "Açık uyuşmazlık yok."), { sinif: "e4", sag: el("a", { href: "#/hizmet/uyusmazliklar" }, "Tümü") }),
      kutu("Son hareketler", gecmisListesi(o.activity.slice(0, 5).map((x) => ({ metin: el(x.kind === "customer" ? "a" : "button", x.kind === "customer" ? { href: adres("musteriler/" + x.id) } : { class: "metin-dugme", type: "button", onclick: () => kiraAc(x.id) }, x.text), zaman: x.at, tur: x.kind === "rental" ? "rental" : "account" }))), { sinif: "e4" })),
    bosIsler.length ? el("p", { class: "bos-isler ikincil" }, bosIsler.join(" ")) : null,
  ];
}
const haftaBasi = (g) => window.BV.gunEkle(g, -6);
