/* CRM › Pazarlama ve Analitik (P16.9–P16.11). Pazarlama rolü yalnız toplu sayı görür. */

import { analitikGostergeleri } from "./crm-gosterge.js";
import {
  AD, D, aciklama, adres, an, anaBag, api, aralik, ay, bagDugme, bilgi, bolum, bos, donemFiltresi, donemMetni, donemSorgusu, dugme, durum, ek, el, enAz, filtre, form, gun, gunEkle, bugun, islem, kpiler, kurusOku, kurusYaz, kutu, onayla, panel,
  panelYenile, para, sayi, sekmeler, sorgu, sure, tablo, tl, yuzde,
} from "./crm-cekirdek.js";
import { cubuklar, isi } from "./crm-grafik.js";
import { kampanyaMerkezi, kampanyaOnaylari, kampanyaSayfasi, kampanyaTakvimi, kampanyaTasarla, teklifler } from "./crm-kampanya.js";
import { segmentSekme } from "./crm-segment.js";

/* =========================== Analitik =========================== */
export async function analitik({ q, p }) {
  if (p[0] === "kohort") return kohort();
  const v = await api.get("/api/crm/analytics" + donemSorgusu(q));
  const egilimler = await analitikGostergeleri({ start: v.period.start, end: v.period.end, channel: q.channel });
  const m = v.metrics;
  const b = v.breakdown;
  const bag = (x) => (D.alan.modules.includes("kiralamalar") ? adres("kiralamalar", { valid: 1, dateField: "completed", from: v.period.start, to: v.period.end, channel: q.channel, ...x }) : undefined);
  const yok = () => bos("Bu dönemde geçerli kiralama yok");
  return {
    alt: donemMetni(v),
    icerik: [
      donemFiltresi("analitik", q),
      kpiler([
        { ad: "Ort. kiralama tutarı", olcu: m.avgRentalKurus, bicim: tl }, { ad: "Tekrar kiralama oranı", olcu: m.repeatRate, bicim: yuzde, alt: m.repeatRate.value === null ? undefined : `${sayi(m.activeRenters.value)} kişiden ${sayi(m.repeatRenters.value)} kişi, bu dönemde` },
        { ad: "Aktif kiralayan", olcu: m.activeRenters, bicim: sayi }, { ad: "Geçerli kiralama", olcu: m.validRentals, bicim: sayi },
      ], true),
      el("div", { class: "izgara izgara--esit" },
        kutu("Kategoriye göre net hacim", b.categories.length ? cubuklar(b.categories.map((x) => ({ ad: x.label, deger: x.netVolumeKurus, metin: tl(x.netVolumeKurus), href: bag({ category: x.key }) }))) : yok(), { sinif: "e6" }),
        kutu("En çok kiralama hacmi getiren ilanlar", b.topListings.length ? cubuklar(b.topListings.map((x) => ({ ad: x.label, deger: x.netVolumeKurus, metin: `${tl(x.netVolumeKurus)}, ${x.rentals} kiralama` }))) : yok(), { sinif: "e6" })),
      ...egilimler,
    ],
  };
}

/* ---------- RFM ---------- */
export async function rfm(q) {
  const yol = "segmentler/rfm";
  const v = await api.get("/api/crm/rfm" + sorgu({ source: D.kaynak, asOf: q.asOf, window: q.window }));
  const varsayilan = v.windowDays === v.defaultWindowDays; // müşteri listesi ve kampanya hedefi 365 günlük segmenti kullanır
  const ayr = el("div", { class: "secim", "aria-live": "polite" });
  const izgara = el("div", { class: "rfm", role: "group", "aria-label": "RFM matrisi" });
  const enCok = Math.max(...v.matrix.map((h) => h.customers));
  const R = { 5: "0–14 gün", 4: "15–30 gün", 3: "31–60 gün", 2: "61–120 gün", 1: "121+ gün" };
  const F = { 1: varsayilan ? "1 kez" : "0–1 kez", 2: "2 kez", 3: "3–4 kez", 4: "5–7 kez", 5: "8+ kez" };
  izgara.append(el("span", null, el("small", null, "Son kiralama / sıklık")), ...[1, 2, 3, 4, 5].map((f) => el("span", { class: "ust-eksen" }, el("b", null, "F" + f), el("small", null, F[f]))));
  const seg = (k) => v.segments.find((s) => s.code === k);
  const sec = (kod, hucre) => {
    const s = seg(kod);
    izgara.querySelectorAll("button").forEach((b) => { b.setAttribute("aria-pressed", String(hucre ? b.dataset.h === `${hucre.r}-${hucre.f}` : b.dataset.s === kod)); });
    const x = hucre || s;
    ayr.replaceChildren(
      el("div", null, el("h3", null, s.label), el("p", { class: "ikincil" }, hucre ? `R${hucre.r} F${hucre.f} hücresi` : `Segmentin tamamı, kiralayanlar içindeki payı ${yuzde(s.share)}`)),
      el("p", { class: "buyuk-sayi" }, sayi(x.customers) + " müşteri"),
      bilgi([["Ort. son kiralama", x.avgRecencyDays === null ? "—" : x.avgRecencyDays + " gün önce"], ["Ort. sıklık", x.avgFrequency === null ? "—" : x.avgFrequency.toLocaleString("tr-TR") + " kiralama"], ["Ort. net harcama", para(x.avgMonetaryKurus)], ["Toplam net harcama", tl(x.monetaryKurus)]]),
      el("div", { class: "not" }, el("strong", null, s.goal + ". "), s.strategy),
      el("div", { class: "eylemler" },
        varsayilan && D.oturum.can.editCampaigns ? dugme("Bu segmente kampanya hazırla", () => kampanyaTasarla(null, null, { rfmSegment: kod }), { ana: true }) : null),
      ...(varsayilan ? [] : [el("p", { class: "alan__ipucu" }, `Kampanya hedefi ${v.defaultWindowDays} günlük pencereyle belirlenir.`)]));
  };
  for (const r of [5, 4, 3, 2, 1]) {
    izgara.append(el("span", null, el("b", null, "R" + r), el("small", null, R[r])));
    for (const h of v.matrix.filter((x) => x.r === r)) izgara.append(isi(el("button", { type: "button", "data-h": `${h.r}-${h.f}`, "data-s": h.segment, "aria-pressed": "false", "aria-label": `R${h.r} F${h.f}, ${seg(h.segment).label}, ${h.customers} müşteri`, onclick: () => sec(h.segment, h) }, el("strong", null, sayi(h.customers)), el("span", null, seg(h.segment).label)), h.customers, enCok));
  }
  if (v.total) sec([...v.segments].sort((a, b) => b.customers - a.customers)[0].code);
  return {
    alt: `${sayi(v.total)} kiralayan, referans günü ${gun(v.asOf)}, son ${v.windowDays} gün`,
    icerik: [
      segmentSekme("rfm"),
      filtre(yol, q, [{ ad: "asOf", tur: "tarih", etiket: "Referans günü", deger: v.asOf, min: v.scope.start, max: v.scope.end },
        { ad: "window", etiket: "Gözlem penceresi", hepsi: false, deger: v.windowDays, secenek: v.windowOptions.map((g) => [String(g), `${g} gün` + (g === v.defaultWindowDays ? " (varsayılan)" : "")]) }]),
      v.total ? el("div", { class: "izgara" },
        kutu("Son kiralama ve sıklık matrisi", [izgara, el("p", { class: "alan__ipucu", style: "margin-top:10px" }, "Koyu hücrede daha çok müşteri var. Bir hücreye ya da segmente tıkla.")], { sinif: "e8" }), kutu("Seçim", ayr, { sinif: "e4" })) : kutu(null, bos("Puanlanacak kiralama yok", "Geçerli kiralaması olan müşteri oluşunca matris dolar.")),
      aciklama("RFM nasıl okunur?", el("p", null, `R son kiralamadan bu yana geçen gün, F kiralama sayısı, M harcamadır. Pencere F ve M'yi sınırlar: yalnız son ${v.windowDays} gündeki geçerli kiralamalar sayılır. R bütün geçmişe bakar; pencerede kiralaması olmayan kişi F1 ve M1 alır.`), el("p", null, `Hiç geçerli kiralaması olmayan ${sayi(v.neverRented)} müşteri matrise girmez. Segment geçmiş davranışı özetler; ayrılma tahmini değildir.`)),
    ],
  };
}

/* ---------- Kohort ---------- */
async function kohort() {
  const v = await api.get("/api/crm/cohorts" + sorgu({ source: D.kaynak }));
  const ayr = el("p", { class: "not", role: "status" }, "Bir hücreye tıklayınca kişi sayısı, payda ve oran burada yazar.");
  const dolu = v.cohorts.some((c) => c.size);
  const olcek = window.BVKart.donusOlcegi(v.cohorts.flatMap((c) => c.cells.slice(1).map((h) => h?.rate)));
  const t = el("table", { class: "kohort" }, el("caption", { class: "gizli" }, "Aylık kohort, geri dönüş oranları"),
    el("thead", null, el("tr", null, el("th", { scope: "col" }, "İlk kiralama"), el("th", { scope: "col" }, "Kişi"), ...Array.from({ length: v.maxOffset + 1 }, (_, i) => el("th", { scope: "col" }, "M" + i)))),
    el("tbody", null, ...v.cohorts.map((c) => el("tr", null, el("th", { scope: "row" }, ay(c.month)), el("td", { class: "buyukluk" }, sayi(c.size)),
      ...Array.from({ length: v.maxOffset + 1 }, (_, i) => {
        const h = c.cells[i];
        // P18-E1: gözlenmeyen ay görünür yazıyla; ekran okuyucu aynı metni okur
        if (!h) return el("td", { class: "kohort-yok" }, "Gözlenmedi");
        const oran = h.rate === null ? "hesaplanamıyor" : yuzde(h.rate);
        const b = el("button", { type: "button", class: h.partial ? "yarim-ay" : null, "aria-pressed": "false", "aria-label": `${ay(c.month)} kohortu, M${i}: ${c.size} kişiden ${h.customers} kişi, ${oran}${h.partial ? ", ay tamamlanmadı, geçici" : ""}`, onclick: () => {
          t.querySelectorAll("[aria-pressed=true]").forEach((x) => x.setAttribute("aria-pressed", "false"));
          b.setAttribute("aria-pressed", "true");
          ayr.textContent = `${ay(c.month)} kohortu, M${i} (${ay(h.month)}): ${c.size} kişiden ${h.customers} kişi kiraladı` + (h.rate === null ? "; kohort boş olduğu için oran hesaplanamıyor." : `, oran ${yuzde(h.rate)}.`) + (h.partial ? " Bu ayın verisi tamamlanmadı, sonuç geçicidir." : "");
        } }, el("span", { "aria-hidden": "true" }, (h.rate === null ? "—" : yuzde(h.rate)) + (h.partial ? "*" : "")), el("small", { "aria-hidden": "true" }, `${h.customers}/${c.size}`));
        const [zemin, yazi] = i && h.rate !== null ? olcek.renk(h.rate) : window.BVKart.DONUS_ILK;
        b.style.setProperty("--h", zemin);
        b.style.setProperty("--y", yazi);
        return el("td", null, b);
      })))));
  return {
    alt: `${gun(v.scope.start)} – ${gun(v.scope.end)}`,
    icerik: [kutu("Geri dönüş oranı", dolu ? [el("div", { class: "tablo-kap", tabindex: 0, role: "region", "aria-label": "Kohort tablosu" }, t), window.BVKart.donusAnahtari(olcek), el("div", { style: "margin-top:12px" }, ayr)] : bos("Kohort oluşmadı", "İlk geçerli kiralamayla birlikte ay satırları oluşur."),
      { alt: "İlk kiralamanın ayına göre, sonraki aylarda yeniden kiralayanların payı." }),
    aciklama("Tablo nasıl okunur?", el("p", null, "Satır, ilk geçerli kiralamanın ayıdır. M1, bir sonraki ay en az bir kez kiralayanların payıdır. Hücrede oran, altında kiralayan ve kohort kişi sayısı yazar. “Gözlenmedi” henüz yaşanmamış aydır; * ve çizgi tamamlanmamış ayı gösterir, oran geçicidir."))],
  };
}

/* ---------- P18-E3: Segment karşılaştırması (sınıf görevi) ---------- */
async function segmentKarsilastir(q) {
  const yol = "pazarlama/analiz/segment";
  if (!D.oturum.sources.synthetic) return { baslik: "Segment karşılaştırması", icerik: [analizSekme("segment"), kutu(null, bos("Karşılaştırılacak kampanya yok", "Sonucu kayıtlı bir kampanya olunca karşılaştırma yapılır."))] };
  const v = await api.get("/api/crm/analytics/segments" + sorgu({ campaign: q.campaign, offerCostKurus: q.cost }));
  if (!v.comparison) return { baslik: "Segment karşılaştırması", icerik: [analizSekme("segment"), kutu(null, bos("Kapsamda kampanya yok", "Kayıtların kapsamında başlamış bir kampanya olunca karşılaştırma yapılır."))] };
  const k = v.comparison;
  const maliyetGir = el("form", { class: "filtre", onsubmit: (e) => { e.preventDefault(); const t = e.target.elements.cost.value.trim(); const x = t === "" ? undefined : kurusOku(t); if (Number.isNaN(x)) { hata.textContent = "Tutarı sayı olarak yaz."; return; } D.git(adres(yol, { ...q, cost: x })); } },
    el("div", { class: "alan" }, el("label", { for: "f-cost" }, "Teklif başına maliyet (TL)"), el("input", { class: "girdi", id: "f-cost", name: "cost", inputmode: "decimal", maxlength: 12, value: q.cost === undefined ? "" : kurusYaz(Number(q.cost)), placeholder: "Girilmedi" })),
    el("div", { class: "eylemler" }, el("button", { class: "dugme", type: "submit" }, "Maliyeti uygula"), q.cost !== undefined ? el("a", { class: "dugme", href: adres(yol, { ...q, cost: undefined }) }, "Maliyeti kaldır") : null));
  const hata = el("p", { class: "alan__hata", role: "alert" });
  const grup = (g) => [sayi(g.customers), sayi(g.returned), g.rate === null ? "—" : [yuzde(g.rate), ek(`%95: ${yuzde(g.low)} – ${yuzde(g.high)}`)]];
  const fark = (s) => (s.differencePoints === null ? "Hesaplanamaz" : (s.differencePoints > 0 ? "+" : "") + s.differencePoints.toLocaleString("tr-TR") + " puan");
  const maliyet = (s) => (s.costPerReturnerKurus === null ? ["Hesaplanamaz", ek(s.costReason)] : [para(s.costPerReturnerKurus), ek(`${para(s.costKurus)} ÷ ${sayi(s.offered.returned)} kişi`)]);
  return {
    baslik: "Segment karşılaştırması", alt: `${v.campaign.name}, ${aralik(v.campaign.start, v.campaign.end)}`,
    icerik: [
      analizSekme("segment"),
      filtre(yol, q, [{ ad: "campaign", etiket: "Kampanya", hepsi: false, deger: v.campaign.id, temizle: false, secenek: v.campaigns.map((c) => [String(c.id), `${c.name} (${gun(c.start, true)})`]) }]),
      maliyetGir, hata,
      k.window.complete ? null : el("p", { class: "not" }, `30 günlük dönüş penceresi ${gun(k.window.end)} gününde bitiyor; veri kapsamı henüz oraya ulaşmadı. Oranlar geçicidir.`),
      kutu("Teklif alan ve almayan gruplar", tablo("Segment karşılaştırması", [{ ad: "Segment" }, { ad: "Grup" }, { ad: "Kişi", sag: true }, { ad: "30 günde dönen", sag: true }, { ad: "Dönüş oranı", sag: true }, { ad: "Fark", sag: true }, { ad: "Dönen başına maliyet", sag: true }],
        k.segments.flatMap((s) => [
          [[s.label, ek(`${sayi(s.members)} kişi, ${gun(k.asOf)} RFM`)], "Teklif alan", ...grup(s.offered), fark(s), maliyet(s)],
          [s.label, "Teklif almayan", ...grup(s.notOffered), "", "—"],
        ]), { kap: "tablo-kap--dar" }), { duz: true, ust: true, alt: `Segment, kampanya başlamadan bir gün önceki (${gun(k.asOf)}) 365 günlük RFM'dir. Dönüş: ${gun(k.window.start)} – ${gun(k.window.end)} arasında oluşturulan en az bir geçerli kiralama.` }),
      aciklama("Nasıl okunur?", el("ul", { class: "liste" },
        el("li", null, "Teklif alan: bu kampanyanın gönderimini, gönderim anında kanal izni varken alan segment üyesi. İzni olmadan gönderim kaydı olan " + sayi(k.segments.reduce((a, s) => a + s.excludedWithoutConsent, 0)) + " kişi iki gruba da alınmaz."),
        el("li", null, "Teklif almayan: aynı segmentte olup bu kampanyadan gönderim almamış kişi."),
        el("li", null, "Dönen başına maliyet = teklif başına maliyet × teklif alan kişi ÷ teklif alan gruptan dönen kişi. Maliyet girilmezse hesaplanamaz; planlanan bütçe harcama sayılmaz. Girilen maliyet kaydedilmez."),
        el("li", null, "Gruplar rastgele ayrılmadı. Fark kampanyanın etkisi değildir; yalnız iki grubun karşılaştırmasıdır. Kişi sayısı az olduğu için %95 aralıklar geniştir."))),
    ],
  };
}

/* ---------- P18-E4: Pasifleşme sinyali (kural, tahmin değil) ---------- */
const PASIF_AD = { within: "Beklenen aralıkta", late: "Gecikmiş", signal: "Pasifleşme sinyali", unmeasured: "Ölçülemiyor" };
export async function pasiflesme(q) {
  const yol = "segmentler/risk";
  const v = await api.get("/api/crm/analytics/churn" + sorgu({ source: D.kaynak, asOf: q.asOf }));
  const s = v.summary;
  const r = v.rule;
  const pay = (n) => ({ value: n, previous: null });
  return {
    alt: `${sayi(s.total)} kiralayan, referans günü ${gun(v.asOf)}`,
    icerik: [
      segmentSekme("risk"),
      filtre(yol, q, [{ ad: "asOf", tur: "tarih", etiket: "Referans günü", deger: v.asOf, min: v.scope.start, max: v.scope.end }]),
      kpiler([
        { ad: PASIF_AD.within, olcu: pay(s.within), bicim: sayi, alt: `${sayi(s.total)} kişiden` }, { ad: PASIF_AD.late, olcu: pay(s.late), bicim: sayi, alt: `${sayi(s.total)} kişiden` },
        { ad: PASIF_AD.signal, olcu: pay(s.signal), bicim: sayi, alt: `${sayi(s.total)} kişiden` }, { ad: PASIF_AD.unmeasured, olcu: pay(s.unmeasured), bicim: sayi, alt: "Beklenen aralık yok" },
      ]),
      el("div", { class: "izgara izgara--esit" },
        kutu("Sinyal hangi segmentte?", v.segments.some((x) => x.signal) ? cubuklar(v.segments.filter((x) => x.customers).sort((a, b) => b.signal - a.signal).map((x) => ({ ad: x.label, deger: x.signal, metin: `${sayi(x.signal)} / ${sayi(x.customers)}` }))) : bos("Sinyal veren kiralayan yok"), { sinif: "e6", alt: "Sinyal veren kişi / segmentteki kişi" }),
        kutu("Kategori aralıkları", tablo("Kategori aralıkları", [{ ad: "Kategori" }, { ad: "Gözlenen aralık", sag: true }, { ad: "Ortanca", sag: true }],
          v.categories.map((c) => [c.category, sayi(c.gaps), c.medianDays === null ? ["Ölçülemiyor", ek(`en az ${r.kategoriEnAzAralik} aralık gerekir`)] : c.medianDays.toLocaleString("tr-TR") + " gün"]), { bos: bos("Aralık yok", "Aynı kişinin en az iki geçerli kiralaması olunca aralık oluşur.") }),
          { sinif: "e6", duz: true, ust: true, alt: "Aynı kişinin iki kiralaması arasındaki gün." })),
      aciklama("Sinyal nasıl hesaplanır?", el("ul", { class: "liste" },
        el("li", null, `Bu bir tahmin değil, kuraldır: son kiralamadan bu yana geçen gün, kişinin beklenen aralığıyla karşılaştırılır. ${r.gec.toLocaleString("tr-TR")} katına kadar “beklenen aralıkta”, ${r.sinyal} katına kadar “gecikmiş”, fazlası “pasifleşme sinyali” sayılır.`),
        el("li", null, `Kişisel aralık: en az ${r.kisiselEnAz} geçerli kiralaması olan kişide ilk ve son kiralama arasındaki gün ÷ (kiralama − 1).`),
        el("li", null, `Kategori aralığı: daha az kiralaması olan kişide, son kiralamasının kategorisindeki ortanca aralık (en az ${r.kategoriEnAzAralik} gözlem).`),
        el("li", null, `Beklenen aralık en az ${r.enKisaAralik} gün alınır; çok sık kiralayanın birkaç günlük arası sinyal üretmez.`))),
    ],
  };
}

/* =========================== Pazarlama: kampanya yönetimi =========================== */
let segmentler = [];
export async function pazarlama({ q, p }) {
  if (p[0] === "analiz") return p[1] === "segment" ? segmentKarsilastir(q) : performans();
  if (p[0] === "takvim") return kampanyaTakvimi(q, mevsimFormu);
  if (p[0] === "onaylar") return kampanyaOnaylari();
  if (p[0] === "kampanya" && /^\d+$/.test(p[1] || "")) return kampanyaSayfasi(p[1]);
  return kampanyaMerkezi(q);
}
const analizSekme = (s) => sekmeler("Kampanya analizi", [["#/pazarlama/analiz", "Sonuçlar", "sonuc"], ["#/pazarlama/analiz/segment", "Segment karşılaştırması", "segment"]], s);

/* İleti planları: gerçek ileti gönderimi açılana kadar ekranlarda gösterilmez. Kayıtlar ve uçlar durur; aşağıdaki form ve panel o gün yeniden bağlanır. */
const kitle = (a) => (a ? `${sayi(a.reachable)} / ${sayi(a.segmentSize)}` : "—");
/** Çözülmemiş sorunu olan müşteri kitleden düşer; pazarlama nedenin ayrıntısını değil yalnız sayıyı görür. */
export const temasNotu = (a) => (a?.suppressed ? ` ${sayi(a.suppressed)} kişinin çözülmemiş sorunu var; sorun kapanana kadar temas önerilmez.` : "");
const hedef = (c) => c.rfmSegmentLabel || c.segmentLabel;

/** Asistanın kampanya önerisi → kuponlu kampanya formunun ön dolgusu. Kupon ve bütçeyi kişi belirler. */
export const taslaktan = (k) => ({ name: k.name, rfmSegment: k.rfmSegment ?? undefined, goal: (k.reason || "").slice(0, 200), message: (k.messageIdea || "").slice(0, 400) });
export function kampanyaFormu(c, on = {}) {
  panel(c ? "Kampanyayı düzenle" : "Kampanya oluştur", async () => {
    if (!segmentler.length) segmentler = (await api.get("/api/admin/campaigns")).segments;
    const k = c && c.status !== "draft";
    const x = c || { channel: "email", segment: "all", start: gunEkle(bugun(), 1), end: gunEkle(bugun(), 14), budgetKurus: 0, ...on };
    const onizleme = el("p", { class: "not", "aria-live": "polite" }, "Kitle hesaplanıyor…");
    const f = form({
      alanlar: [{ ad: "name", etiket: "Kampanya adı", deger: x.name, en: 120 },
        { ad: "channel", etiket: "Kanal", tur: "sec", deger: x.channel, kilitli: k, secenek: Object.entries(AD.kampanyaKanal) },
        [{ ad: "rfmSegment", etiket: "RFM segmenti", tur: "sec", deger: x.rfmSegment, kilitli: k, secenek: [["", "Seçilmedi"], ...D.oturum.segments.filter((s) => s.code !== "none").map((s) => [s.code, s.label])] }, { ad: "segment", etiket: "Ek koşul", tur: "sec", deger: x.segment, kilitli: k, secenek: segmentler.map((s) => [s.code, s.label]) }],
        [{ ad: "start", etiket: "Başlangıç", tur: "tarih", deger: x.start, kilitli: k }, { ad: "end", etiket: "Bitiş", tur: "tarih", deger: x.end }], { ad: "budget", etiket: "Planlanan bütçe (TL)", deger: kurusYaz(x.budgetKurus), inputmode: "decimal", en: 14, ipucu: "Plan tutarıdır, harcama kaydı değildir." }, { ad: "note", etiket: "Not", tur: "uzun", deger: x.note, en: 500 }],
      ara: onizleme, dugme: c ? "Değişiklikleri kaydet" : "Taslak olarak kaydet",
      dogrula: (v) => { const b = kurusOku(v.budget || "0"); return { ...enAz("name", 3, "Ad")(v), ...(Number.isNaN(b) ? { budget: "Tutarı sayı olarak yaz." } : {}), ...(v.end && (v.start || x.start) > v.end ? { end: "Bitiş başlangıçtan önce olamaz." } : {}) }; },
      gonder: async (v) => {
        const { budget, rfmSegment, ...b } = v;
        const g = { ...b, budgetKurus: kurusOku(budget || "0") || 0, ...(k ? {} : { rfmSegment: rfmSegment || null }) };
        if (c) await api.patch("/api/admin/campaigns/" + c.id, g);
        const id = c ? c.id : (await api.post("/api/admin/campaigns", g)).campaign.id;
        D.yenile();
        kampanyaPaneli(id);
        return c ? "Kampanya güncellendi." : "Taslak kaydedildi.";
      },
    });
    const say = async () => {
      const e = f.elements;
      try { const a = (await api.get("/api/admin/campaigns/audience" + sorgu({ segment: e.segment.value, channel: e.channel.value, rfmSegment: e.rfmSegment.value, audienceSource: "all" }))).audience; onizleme.textContent = `Kitlede ${sayi(a.segmentSize)} kişi var; ${sayi(a.reachable)} kişinin bu kanal için izni var. İzinsizler hariç tutulur.${temasNotu(a)}`; } catch (h) { onizleme.textContent = h.message; }
    };
    ["segment", "channel", "rfmSegment"].forEach((a) => f.elements[a].addEventListener("change", say));
    say();
    return f;
  });
}

const GECIS = { draft: [["active", "Etkinleştir"], ["archived", "Arşivle"]], active: [["ended", "Bitir"]], ended: [["archived", "Arşivle"]], archived: [] };
function kampanyaPaneli(id) {
  return panel("Kampanya", async () => {
    const [l, s] = await Promise.all([api.get("/api/admin/campaigns?audienceSource=all"), api.get(`/api/crm/campaigns/${id}/simulations`)]);
    const c = l.campaigns.find((x) => x.id === id);
    if (!c) throw new Error("Kampanya bulunamadı.");
    const yazar = l.canEdit && c.status !== "archived";
    return { baslik: c.name, icerik: [
      bilgi([["Durum", durum(c.status, c.statusLabel)], ["Kanal", c.channelLabel], ["Hedef kitle", hedef(c)], ["İzin denetimi", c.audience ? `${sayi(c.audience.segmentSize)} kişinin ${sayi(c.audience.reachable)} tanesi izinli.${temasNotu(c.audience)}` : "Arşivde hesaplanmaz"], ["Dönem", aralik(c.start, c.end)], ["Planlanan bütçe", para(c.budgetKurus)], ["Not", c.note || "—"], ["Oluşturan", c.createdBy || "—"]]),
      yazar ? el("div", { class: "eylemler" }, dugme("Düzenle", () => kampanyaFormu(c)), ...(GECIS[c.status] || []).map(([d, ad]) => (d === "archived"
        ? dugme(ad, () => onayla({ baslik: "Kampanya arşivlensin mi?", metin: "Arşivlenen kampanya bir daha değiştirilemez.", dugme: "Arşivle", tehlike: true, yap: async () => { await api.patch("/api/admin/campaigns/" + id, { status: d }); await panelYenile(); return "Kampanya arşivlendi."; } }), { tehlike: true })
        : islem(ad, () => api.patch("/api/admin/campaigns/" + id, { status: d }), "Kampanya durumu değişti."))), islem("Simülasyon çalıştır", () => api.post(`/api/crm/campaigns/${id}/simulations`), "Simülasyon kaydedildi. Hiç ileti gönderilmedi.", { ana: true })) : null,
      bolum("Performans tahmini", s.simulations.length ? s.simulations.map(simulasyon) : el("p", { class: "ikincil" }, "Henüz çalıştırılmadı.")),
    ] };
  });
}
function simulasyon(x) {
  const a = (o, b = sayi) => (o ? `${b(o.expected)} (${b(o.low)} – ${b(o.high)})` : "Hesaplanamıyor: bu kanalda geçmiş yok");
  return el("div", { class: "ileti" }, el("p", { class: "ikincil" }, `${an(x.createdAt)}, ${x.author || "Ekip"}. Tahmin: aynı kanaldaki ${x.basis.campaigns} geçmiş kampanyanın ${sayi(x.basis.reach)} kişilik geçmişinden, %95 aralıkla.`),
    bilgi([["İzinli kitle", `${sayi(x.permitted)} (izinsiz ${sayi(x.excludedWithoutConsent)})`], ["Etkileşim", a(x.engaged)], ["Kiralayan kişi", a(x.converting)], ["Net hacim", a(x.netVolumeKurus, tl)], x.commissionKurus === undefined ? null : ["Komisyon", a(x.commissionKurus, tl)], x.suppressed ? ["Temas önerilmeyen", `${sayi(x.suppressed)} kişi kitleden çıkarıldı`] : null, ["ROI", "Hesaplanmaz: gerçek harcama kaydı yok"]]));
}

/* Mevsim kampanyası: yalnız dönem ve açık/kapalı değişir. Ürünler yayındaki ilanlardan gelir, indirim tanımlanamaz. */
function mevsimFormu(s) {
  panel(s.title, async () => form({
    alanlar: [[{ ad: "start", etiket: "Başlangıç", tur: "tarih", deger: s.start }, { ad: "end", etiket: "Bitiş", tur: "tarih", deger: s.end }], { ad: "active", etiket: "Sitede", tur: "sec", deger: s.active ? "1" : "0", secenek: [["1", "Göster"], ["0", "Gizle"]] }],
    dugme: "Dönemi kaydet",
    dogrula: (d) => (!d.start ? { start: "Tarih seç." } : !d.end ? { end: "Tarih seç." } : d.end < d.start ? { end: "Bitiş başlangıçtan önce olamaz." } : {}),
    gonder: async (d) => { await api.patch("/api/admin/seasons/" + s.slug, { start: d.start, end: d.end, active: d.active === "1" }); D.yenile(); return "Dönem kaydedildi."; },
  }));
}

async function performans() {
  const [{ campaigns: kuponlu }, v] = await Promise.all([teklifler(), D.oturum.sources.synthetic ? api.get("/api/crm/campaigns/performance") : null]);
  const t = (a) => v.campaigns.reduce((x, c) => x + c[a], 0);
  const top = (al) => kuponlu.reduce((x, c) => x + al(c), 0);
  const l = kuponlu.filter((c) => c.assigned);
  return {
    alt: `${sayi(kuponlu.length)} kuponlu kampanya${v ? `, ${sayi(v.campaigns.length)} geçmiş kampanya` : ""}`,
    icerik: [
      analizSekme("sonuc"),
      kpiler([
        { ad: "Tanımlanan kupon", olcu: { value: top((c) => c.assigned) }, bicim: sayi, alt: `${sayi(top((c) => c.reached))} kişi gördü` },
        { ad: "Kullanılan kupon", olcu: { value: top((c) => c.budget.uses) }, bicim: sayi, alt: "İade edilenler hariç" },
        { ad: "İndirim maliyeti", olcu: { value: top((c) => c.budget.spentKurus) }, bicim: tl, alt: "Pazarlama bütçesinden" },
      ]),
      kutu("Kuponlu kampanyalar", l.length ? tablo("Kuponlu kampanyalar", [{ ad: "Kampanya" }, { ad: "Tanımlanan", sag: true }, { ad: "Gören", sag: true }, { ad: "Kullanan", sag: true }, { ad: "Kullanım oranı", sag: true }, { ad: "Maliyet", sag: true }], l.map((c) => [[anaBag(c.name, adres("pazarlama/kampanya/" + c.id)), ek(c.stageLabel)], sayi(c.assigned), sayi(c.reached), sayi(c.budget.uses), yuzde(Math.round((c.budget.uses * 1000) / c.assigned) / 10), tl(c.budget.spentKurus)])) : bos("Henüz kupon tanımlanmadı", "Kampanya onaylanıp başlayınca sonuçları burada görünür."), { duz: Boolean(l.length) }),
      !v ? null : el("div", { class: "izgara izgara--esit" },
        kutu("Geçmiş kampanyalarda dönüşüm oranı", cubuklar([...v.campaigns].sort((a, b) => (b.conversionRate ?? 0) - (a.conversionRate ?? 0)).map((c) => ({ ad: c.name, deger: c.conversionRate ?? 0, metin: `${yuzde(c.conversionRate)}, ${sayi(c.conversions)} kiralama` }))), { sinif: "e6" }),
        kutu("Geçmiş kampanyaların getirdiği net hacim", cubuklar([...v.campaigns].sort((a, b) => b.attributedNetKurus - a.attributedNetKurus).map((c) => ({ ad: c.name, deger: c.attributedNetKurus, metin: tl(c.attributedNetKurus) }))), { sinif: "e6" })),
      !v ? null : kutu("Geçmiş kampanya sonuçları", tablo("Kampanya sonuçları", [{ ad: "Kampanya" }, { ad: "Erişim", sag: true }, { ad: "Etkileşim", sag: true }, { ad: "Dönüşüm oranı", sag: true }, { ad: "Kiralama", sag: true }, { ad: "Net hacim", sag: true }, { ad: "Planlanan bütçe", sag: true }], v.campaigns.map((c) => [
        [el("strong", null, c.name), ek(`${AD.kampanyaKanal[c.channel]}, ${aralik(c.start, c.end)}`)], sayi(c.reach), `${yuzde(c.engagementRate)}`, `${yuzde(c.conversionRate)}`, sayi(c.conversions), tl(c.attributedNetKurus), para(c.plannedBudgetKurus)])), { duz: true }),
      !v ? null : aciklama("Geçmiş kampanyalar nasıl sayıldı?", bilgi([["Atıf kuralı", `Kiralama, öncesindeki en son tıklamanın kampanyasına yazılır; tıklama en çok ${v.attributionWindowDays} gün önce olmalı.`], ["Tek atıf", "Bir kiralama yalnız bir kampanyada sayılır."], ["Elenen dönüşüm", `Kaynaktaki ${sayi(t("sourceClaims"))} dönüşüm iddiasının ${sayi(t("rejectedClaims"))} tanesi kurala uymadı (örneğin kiralama tıklamadan önce başlamıştı).`], ["İzin", t("blockedWithoutConsent") ? `${sayi(t("blockedWithoutConsent"))} gönderimde izin yoktu; erişime sayılmadı.` : "Bütün gönderimlerde o anda geçerli izin var."], ["ROI", v.roiReason]])),
    ],
  };
}
