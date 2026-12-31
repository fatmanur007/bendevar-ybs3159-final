/* CRM › Operasyon: iade işlemleri ve talep analizi (crm-saha.js). Sayılar backend/routes/crm-kontrol.js uçlarından gelir. */

import { AD, D, aciklama, adres, an, anaBag, api, bos, donemAlanlari, durum, ek, filtre, gun, kpiler, kutu, para, sayfalar, sayi, sorgu, tablo, yuzde, el } from "./crm-cekirdek.js";
import { cubuklar } from "./crm-grafik.js";
import { egilimKutusu } from "./crm-gosterge.js";
import { kiralamaPaneli } from "./crm-kira.js";

/* =========================== İade işlemleri =========================== */
const NEDEN = { renter_cancel: "Kiracı iptali", renter_cancel_late: "Geç kiracı iptali", owner_cancel: "Sahip iptali", system_cancel: "Sistem ya da ekip iptali", late_payment: "Geç gelen ödeme", duplicate: "Mükerrer ödeme" };
const IADE = { pending: ["Bekliyor", "uyari"], succeeded: ["Tamamlandı", "iyi"], failed: ["Başarısız", "hata"] };
export async function iadeler({ q }) {
  const v = await api.get("/api/crm/refunds" + sorgu({ status: q.status, start: q.start, end: q.end, page: q.page }));
  const c = v.counts;
  const kart = (ad, k, x, alt) => ({ ad, olcu: { value: x.count }, bicim: sayi, alt: x.count ? para(x.amountKurus) : alt, href: adres("iadeler", { ...q, page: undefined, status: k }) });
  return {
    alt: `${sayi(v.total)} iade` + (v.isTest ? ". Ödemeler test simülasyonudur; gerçek para hareketi yok." : ""),
    icerik: [
      filtre("iadeler", q, [{ ad: "status", etiket: "Durum", secenek: Object.entries(IADE).map(([k, [ad]]) => [k, ad]) }, ...donemAlanlari(q, "start", "end", "İade tarihi")]),
      kpiler([kart("Bekleyen", "pending", c.pending, "Bekleyen iade yok"), kart("Başarısız", "failed", c.failed, "Başarısız iade yok"), kart("Tamamlanan", "succeeded", c.succeeded, "Tamamlanan iade yok")]),
      kutu(null, [tablo("İadeler", [{ ad: "Kiralama" }, { ad: "Kiracı" }, { ad: "Neden" }, { ad: "Durum" }, { ad: "Tutar", sag: true }, { ad: "Başladı" }, { ad: "Tamamlandı" }], v.rows.map((x) => [
        [anaBag(x.title, () => kiralamaPaneli(x.rentalId)), ek(`Kiralama #${x.rentalId}, iade #${x.id}`)], x.renter || "—", NEDEN[x.reason] || x.reason, [durum(x.status, ...IADE[x.status]), x.status !== "succeeded" && x.attempts > 1 ? ek(`${sayi(x.attempts)} deneme`) : null], para(x.amountKurus), an(x.createdAt), an(x.completedAt)]),
      { bos: bos("Bu süzgeçle iade yok", "Ödemesi alınmış bir kiralama iptal edilince iade burada görünür.") }), sayfalar(v, "iadeler", q)], { duz: true }),
      aciklama("İade nasıl işler?", el("p", null, "İadeyi, kiralamanın iptaliyle birlikte ödeme sistemi kendisi başlatır; başarısız olanı yeniden dener. Kesintili iade ve depozito kararları uyuşmazlık dosyasından yürür ve yönetici onayı ister.")),
    ],
  };
}

/* =========================== Talep analizi =========================== */
const GUN = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export async function talepAnalizi({ q }) {
  const v = await api.get("/api/crm/demand" + sorgu({ source: D.kaynak, start: q.start, end: q.end, category: q.category, channel: q.channel }));
  const t = v.totals;
  const bag = (x) => adres("kiralamalar", { from: q.start, to: q.end, category: q.category, channel: q.channel, ...x });
  const l = q.category ? v.categories.filter((x) => x.name === q.category) : v.categories;
  return {
    alt: v.period ? `${v.period.start ? gun(v.period.start) : "Başlangıç"} – ${gun(v.period.end || v.today)}` : "Bütün zamanlar",
    icerik: [
      filtre("talep", q, [...donemAlanlari(q, "start", "end", "Talep tarihi"), { ad: "category", etiket: "Kategori", secenek: v.categoryNames.map((c) => [c, c]) }, { ad: "channel", etiket: "Kanal", secenek: Object.entries(AD.kanal) }]),
      kpiler([
        { ad: "Kiralama talebi", olcu: { value: t.requests }, bicim: sayi, alt: `${sayi(t.ongoing)} tanesi sürüyor`, href: bag() },
        { ad: "Tamamlanan", olcu: { value: t.completed }, bicim: sayi, alt: t.requests ? `Taleplerin ${yuzde(Math.round((t.completed * 1000) / t.requests) / 10)} kadarı` : undefined, href: bag({ stage: "completed" }) },
        { ad: "Karşılanamayan", olcu: { value: t.rejected + t.expired }, bicim: sayi, alt: `${sayi(t.rejected)} ret, ${sayi(t.expired)} süre aşımı` },
        { ad: "Kayıp oranı", olcu: { value: t.lossRate }, bicim: yuzde, yok: "Talep yok", alt: "Karşılanamayan ÷ talep" },
      ]),
      el("div", { class: "gosterge-grafik" },
        egilimKutusu("talep", "Gelen ve karşılanamayan talepler", [["created", "Gelen"], ["lost", "Karşılanamayan"]], v, v.trend),
        kutu("Haftanın günleri", t.requests ? cubuklar(v.weekdays.map((x) => ({ ad: GUN[x.day], deger: x.requests, metin: sayi(x.requests) }))) : bos("Bu süzgeçle talep yok"))),
      kutu("Kategoriye göre talep ve ilan", tablo("Kategoriye göre talep", [{ ad: "Kategori" }, { ad: "Talep", sag: true }, { ad: "Tamamlanan", sag: true }, { ad: "Kayıp oranı", sag: true }, { ad: "Yayındaki ilan", sag: true }, { ad: "İlan başına talep", sag: true }], l.map((x) => [
        el("a", { class: "ana-bag", href: adres("talep", { ...q, category: x.name }) }, x.name), sayi(x.requests), sayi(x.completed), yuzde(x.lossRate), sayi(x.supply), x.perListing === null ? durum("none", "İlan yok", "hata") : x.perListing.toLocaleString("tr-TR")]), { bos: bos("Bu süzgeçle talep yok") }), { duz: true }),
      v.listings.length ? kutu("Talebi en çok kaçan eşyalar", tablo("Talebi kaçan eşyalar", [{ ad: "Eşya" }, { ad: "Talep", sag: true }, { ad: "Ret", sag: true }, { ad: "Süre aşımı", sag: true }, { ad: "Kayıp oranı", sag: true }], v.listings.map((x) => [[el("strong", null, x.title), ek(x.category)], sayi(x.requests), sayi(x.rejected), sayi(x.expired), yuzde(x.lossRate)])), { duz: true }) : null,
      aciklama("Nasıl hesaplanır?", el("p", null, "Karşılanamayan talep, sahibin reddettiği ya da yanıtsız kaldığı için süresi dolan taleptir; kiracının kendi iptali girmez. İlan sayısı bugün yayında olanlardır.")),
    ],
  };
}
