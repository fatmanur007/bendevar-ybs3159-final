/* =====================================================================
   CRM › Müşteri segmentasyonu (crm-segment.js) — pazarlama
   Segmentler, RFM analizi ve risk (pasifleşme) analizi tek sayfada üç sekmedir. Kişi listesi yoktur; bütün değerler toplu sayıdır.
   ===================================================================== */

import { AD, D, aciklama, anaBag, api, bagDugme, bilgi, bolum, dugme, ek, el, gun, kutu, panel, sayi, sekmeler, sorgu, tablo, tl, yuzde } from "./crm-cekirdek.js";
import { pasiflesme, rfm, temasNotu } from "./crm-analitik.js";
import { isi } from "./crm-grafik.js";
import { kampanyaTasarla } from "./crm-kampanya.js";

export const segmentSekme = (s) => sekmeler("Müşteri segmentasyonu", [["#/segmentler", "Segmentler", "segment"], ["#/segmentler/rfm", "RFM analizi", "rfm"], ["#/segmentler/risk", "Risk analizi", "risk"]], s);

/** Segment ayrıntısı: üç kanalda erişilebilir kitle sunucudan okunur. */
export function segmentPaneli(s) {
  return panel(s.label, async () => {
    const kanal = await Promise.all(Object.entries(AD.kampanyaKanal).map(async ([k, ad]) => [ad, (await api.get("/api/admin/campaigns/audience" + sorgu({ segment: "all", channel: k, rfmSegment: s.code, audienceSource: "all" }))).audience]));
    return [
      el("p", { class: "buyuk-sayi" }, `${sayi(s.customers)} müşteri`), el("p", { class: "ikincil" }, `Kiralayanlar içindeki payı ${yuzde(s.share)}`),
      bilgi([["Ort. son kiralama", s.avgRecencyDays === null ? "—" : sayi(s.avgRecencyDays) + " gün önce"], ["Ort. sıklık", s.avgFrequency === null ? "—" : s.avgFrequency.toLocaleString("tr-TR") + " kiralama"], ["Ort. net harcama", tl(s.avgMonetaryKurus)], ["Pasifleşme sinyali", `${sayi(s.signal)} kişi`]]),
      el("div", { class: "not" }, el("strong", null, s.goal + ". "), s.strategy),
      bolum("Kanala göre erişilebilir kitle", tablo("Kanala göre kitle", [{ ad: "Kanal" }, { ad: "İzinli", sag: true }, { ad: "Kitle", sag: true }], kanal.map(([ad, a]) => [ad, sayi(a.reachable), sayi(a.segmentSize)]), { sik: true }), el("p", { class: "alan__ipucu" }, "İzinli: o kanala izin vermiş, çözülmemiş sorunu olmayan etkin hesap." + temasNotu(kanal[0][1]))),
      el("div", { class: "eylemler" }, D.oturum.can.editCampaigns ? dugme("Bu segmente kampanya hazırla", () => kampanyaTasarla(null, null, { rfmSegment: s.code }), { ana: true }) : null, bagDugme("RFM analizinde gör", D.alan.role === "marketing" ? "#/segmentler/rfm" : "/crm/pazarlama#/segmentler/rfm")),
    ];
  });
}
export function segmentHaritasi(l) {
  const enCok = Math.max(...l.map((s) => s.customers), 1);
  return el("div", { class: "harita", role: "group", "aria-label": "Müşteri segmentleri, büyüklüğe göre" }, ...[...l].filter((s) => s.customers).sort((a, b) => b.customers - a.customers).map((s) =>
    isi(el("button", { type: "button", onclick: () => segmentPaneli(s), "aria-label": `${s.label}: ${s.customers} müşteri, ${s.signal} pasifleşme sinyali` }, el("span", null, s.label), el("strong", null, sayi(s.customers)), el("small", null, s.signal ? `${sayi(s.signal)} sinyal` : yuzde(s.share))), s.customers, enCok)));
}

export async function segmentSayfasi({ q, p }) {
  if (p[0] === "rfm") return rfm(q);
  if (p[0] === "risk") return pasiflesme(q);
  const v = await api.get("/api/crm/workspace/marketing" + sorgu({ source: D.kaynak }));
  return {
    alt: `${gun(v.churn.asOf)} itibarıyla, son 365 gün`,
    icerik: [
      segmentSekme("segment"),
      kutu("Müşteriler hangi grupta?", segmentHaritasi(v.segments), { alt: `Koyu renk daha kalabalık grup. ${sayi(v.neverRented)} üye henüz kiralamadı.` }),
      kutu("Hedef ve yaklaşım", tablo("Müşteri segmentleri", [{ ad: "Segment" }, { ad: "Müşteri", sag: true }, { ad: "Pay", sag: true }, { ad: "Pasifleşme sinyali", sag: true }, { ad: "E-posta izinli", sag: true }, { ad: "Yaklaşım" }],
        v.segments.map((s) => [anaBag(s.label, () => segmentPaneli(s)), sayi(s.customers), yuzde(s.share), sayi(s.signal), `${sayi(s.audience.reachable)} / ${sayi(s.audience.segmentSize)}`, [el("strong", null, s.goal), ek(s.strategy)]])), { duz: true }),
      aciklama("Segmentler nasıl belirlenir?", el("p", null, "Her kiralayan, son kiralama günü, son 365 gündeki kiralama sayısı ve harcamasına göre puanlanır. Kişi listesi pazarlamaya açık değildir; kampanya kitlesi sayı olarak hesaplanır.")),
    ],
  };
}
