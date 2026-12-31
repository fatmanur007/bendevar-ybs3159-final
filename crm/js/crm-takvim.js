/* CRM › Takvim (P18-D1–D3). Teslim ve iade olayları ortak kiralama kayıtlarından gelir (/api/crm/calendar).
   Görünüm: gün, hafta, ay ya da seçilen tarih aralığı (liste). Adres: #/takvim?view=week&date=2026-12-21&…
   İptal edilen, reddedilen ve süresi dolan kayıtlar yalnız durum süzgeciyle seçilince "aktif değil" işaretiyle görünür. */

import { D, adres, api, bos, durum, ek, el, filtre, gun, kutu, sayi, sorgu } from "./crm-cekirdek.js";
import { KIRA, kiralamaAc } from "./crm-kira.js";

const TESLIM = { renter_pickup: "Kiracı gelip alır", owner_delivery: "Sahibi getirir", undecided: "Kararlaştırılmadı", unspecified: "Belirtilmemiş" };
const IADE = { renter_return: "Kiracı geri getirir", owner_collect: "Sahibi gelip alır", undecided: "Kararlaştırılmadı", unspecified: "Belirtilmemiş" };
const GORUNUM = [["day", "Gün"], ["week", "Hafta"], ["month", "Ay"], ["list", "Tarih aralığı"]];
const GUN_ADI = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const ekle = (g, n) => window.BV.gunEkle(g, n);
const haftaGunu = (g) => (new Date(g + "T00:00:00Z").getUTCDay() + 6) % 7; // Pazartesi 0
const saatB = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
const ayB = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Görünüme göre gösterilecek aralık ve önceki/sonraki çapa. */
function aralikHesapla(view, tarih, q) {
  if (view === "day") return { from: tarih, to: tarih, onceki: ekle(tarih, -1), sonraki: ekle(tarih, 1), baslik: gun(tarih) };
  if (view === "week") {
    const bas = ekle(tarih, -haftaGunu(tarih));
    return { from: bas, to: ekle(bas, 6), onceki: ekle(bas, -7), sonraki: ekle(bas, 7), baslik: `${gun(bas, true)} – ${gun(ekle(bas, 6))}` };
  }
  if (view === "month") {
    const ilk = tarih.slice(0, 8) + "01";
    const son = ekle(ekle(ilk, 32).slice(0, 8) + "01", -1);
    const oncekiAy = ekle(ilk, -1).slice(0, 8) + "01";
    return { from: ekle(ilk, -haftaGunu(ilk)), to: ekle(son, 6 - haftaGunu(son)), ilk, son, onceki: oncekiAy, sonraki: ekle(son, 1), baslik: ayB.format(new Date(ilk + "T00:00:00Z")) };
  }
  const from = q.from || tarih;
  const to = q.to || ekle(from, 13);
  return { from, to, liste: true, baslik: `${gun(from, true)} – ${gun(to)}` };
}

export async function takvim({ q }) {
  const yol = "takvim";
  const view = GORUNUM.some(([k]) => k === q.view) ? q.view : "week";
  const bugun = window.BV.bugun();
  const tarih = /^\d{4}-\d{2}-\d{2}$/.test(q.date || "") ? q.date : bugun;
  const a = aralikHesapla(view, tarih, q);
  const suz = { status: q.status, category: q.category, owner: q.owner, renter: q.renter, delivery: q.delivery, return: q.return };
  const v = await api.get("/api/crm/calendar" + sorgu({ source: D.kaynak, from: a.from, to: a.to, ...suz }));
  const git = (ek) => adres(yol, { ...q, ...ek });
  const s = v.summary;

  const ust = el("div", { class: "takvim-ust" },
    el("div", { class: "sekmeler takvim-gorunum", role: "group", "aria-label": "Görünüm" }, ...GORUNUM.map(([k, ad]) => el("a", { href: git({ view: k, from: k === "list" ? a.from : undefined, to: k === "list" ? a.to : undefined }), "aria-current": k === view ? "page" : null }, ad))),
    a.liste ? null : el("div", { class: "takvim-gezin" },
      el("a", { class: "dugme", href: git({ date: a.onceki }), "aria-label": "Önceki" }, "‹ Önceki"),
      el("a", { class: "dugme", href: git({ date: bugun }) }, "Bugün"),
      el("a", { class: "dugme", href: git({ date: a.sonraki }), "aria-label": "Sonraki" }, "Sonraki ›"),
      el("strong", { class: "takvim-baslik", "aria-live": "polite" }, a.baslik)));

  const suzgec = filtre(yol, q, [
    view === "list" ? { ad: "from", tur: "tarih", etiket: "Başlangıç", deger: a.from, max: a.to } : null,
    view === "list" ? { ad: "to", tur: "tarih", etiket: "Bitiş", deger: a.to, min: a.from } : null,
    { ad: "status", etiket: "Kiralama durumu", hepsi: "Aktif kiralamalar", secenek: Object.entries(KIRA) },
    { ad: "category", etiket: "Eşya kategorisi", secenek: v.categories.map((c) => [c, c]) },
    { ad: "owner", tur: "ara", etiket: "Eşya sahibi", ornek: "Ad ya da BV-M kodu" },
    { ad: "renter", tur: "ara", etiket: "Kiralayan müşteri", ornek: "Ad ya da BV-M kodu" },
    v.hasHandover ? { ad: "delivery", etiket: "Teslim türü", secenek: Object.entries(TESLIM) } : null,
    v.hasHandover ? { ad: "return", etiket: "İade türü", secenek: Object.entries(IADE) } : null,
  ]);

  const sayac = (n, ad, href, tur) => el(href ? "a" : "div", { class: "kpi" + (tur && n ? " kpi--" + tur : ""), href }, el("span", { class: "kpi__ad" }, ad), el("span", { class: "kpi__deger" }, sayi(n)));
  const serit = el("div", { class: "kutu kpiler" },
    sayac(s.upcomingPickups, "Yaklaşan teslim (7 gün)"), sayac(s.upcomingReturns, "Yaklaşan iade (7 gün)"),
    sayac(s.overdueReturns, "Geciken iade", null, "hata"), sayac(s.pending, "Onay bekleyen (tüm tarihler)", git({ status: "pending" })),
    sayac(s.confirmed, "Kesinleşmiş (tüm tarihler)", git({ status: "confirmed" })), sayac(s.rentals, "Bu aralıkta kiralama"));
  serit.style.setProperty("--n", 6);

  const notlar = el("div", { class: "takvim-notlar" },
    el("p", { class: "ikincil" }, `Bugün: ${gun(v.today)} (Türkiye saati). `
      + "Saati planlanmamış olay “gün boyu” görünür."),
    v.inactiveShown ? el("p", { class: "not not--uyari" }, `“${KIRA[v.statusFilter]}” kayıtları aktif kiralama değildir; yalnız bu süzgeçte gösterilir.`) : null,
    el("p", { class: v.conflicts.count ? "not not--hata" : "ikincil" }, v.conflicts.count
      ? `Dikkat: kesinleşmiş kiralamalarda ${v.conflicts.count} tarih çakışması bulundu (${v.conflicts.rentals.map((c) => c.references.join(" ile ")).join(", ")}).`
      : "Tarih çakışması denetimi: kesinleşmiş kiralamalarda aynı eşyaya çakışan kayıt yok."));

  const govde = !v.events.length ? kutu(null, bos("Bu aralıkta teslim ya da iade yok", Object.values(suz).some(Boolean) ? "Süzgeçleri gevşetmeyi ya da başka bir tarihe geçmeyi dene." : "Başka bir tarihe geçmeyi dene.", el("a", { class: "dugme", href: git({ date: bugun }) }, "Bugüne git")))
    : view === "month" ? ayGorunumu(v, a, bugun, git) : view === "week" ? haftaGorunumu(v, a, bugun) : listeGorunumu(v, view === "day");

  return {
    alt: `${a.baslik}, ${sayi(s.pickups)} teslim ve ${sayi(s.returns)} iade`,
    icerik: [ust, suzgec, serit, notlar, v.overdue.length ? gecikenKutusu(v) : null, govde, lejant()],
  };
}

/* ---------- Olay ---------- */
function olay(e, kisa) {
  const saat = e.at ? saatB.format(new Date(e.at)) : "Gün boyu";
  const tur = e.kind === "pickup" ? "Teslim" : "İade";
  const ac = () => kiralamaAc({ id: e.rentalId });
  const etiket = `${tur}, ${saat}: ${e.title}, ${KIRA[e.status]}${e.overdue ? ", iade gecikti" : ""}${e.active ? "" : ", aktif değil"}`;
  return el("button", { type: "button", class: `olay olay--${e.kind}` + (e.active ? "" : " olay--pasif") + (e.overdue ? " olay--gecikti" : ""), onclick: ac, "aria-label": etiket, title: etiket },
    el("span", { class: "olay__ust" }, el("span", { class: "olay__tur" }, e.kind === "pickup" ? "↗ Teslim" : "↙ İade"), el("span", { class: "olay__saat" }, kisa ? [e.at ? saat : null, e.overdue ? "İade gecikti" : KIRA[e.status] + (e.active ? "" : ", aktif değil")].filter(Boolean).join(", ") : saat)),
    el("span", { class: "olay__ad" }, e.title),
    kisa ? null : el("span", { class: "etiketler" }, durum(e.status, KIRA[e.status]), e.overdue ? durum("overdue", "İade gecikti") : null, e.upcoming ? durum("new", "Yaklaşıyor") : null, e.dispute === "open" ? durum("failed", "Uyuşmazlık") : null));
}

function gunGruplari(v) {
  const g = new Map();
  for (const e of v.events) { if (!g.has(e.day)) g.set(e.day, []); g.get(e.day).push(e); }
  return g;
}

// Telefonda tablo kart düzenine geçer (tablo--kart); hücre içeriği tek kapta durur ki etiket ile değer yan yana kalsın
const listeHucre = (ad, ...icerik) => el("td", { "data-ad": ad }, el("div", null, ...icerik));
function listeGorunumu(v, tekGun) {
  const g = gunGruplari(v);
  return kutu(null, el("div", { class: "takvim-liste" }, ...[...g].map(([gunu, l]) => el("section", { class: "takvim-gun" },
    tekGun ? null : el("h3", null, gun(gunu)),
    el("table", { class: "tablo tablo--sik tablo--kart" },
      el("caption", { class: "gizli" }, `${gun(gunu)} teslim ve iadeler`),
      el("thead", null, el("tr", null, ...["Saat", "Olay", "Eşya", "Kiralayan", "Eşya sahibi", "Durum", ...(v.hasHandover ? ["Teslim, iade türü"] : [])].map((x) => el("th", { scope: "col" }, x)))),
      el("tbody", null, ...l.map((e) => el("tr", null,
        listeHucre("Saat", e.at ? saatB.format(new Date(e.at)) : "Gün boyu"),
        listeHucre("Olay", e.kind === "pickup" ? "Teslim" : "İade"),
        listeHucre("Eşya", el("button", { class: "metin-dugme ana-bag", type: "button", onclick: () => kiralamaAc({ id: e.rentalId }) }, e.title), ek(e.reference + (e.categories.length ? ", " + e.categories.join(", ") : ""))),
        listeHucre("Kiralayan", e.renter ? el("a", { href: adres("musteriler/" + e.renter.id) }, e.renter.name) : "—"),
        listeHucre("Eşya sahibi", e.owner ? el("a", { href: adres("musteriler/" + e.owner.id) }, e.owner.name) : "—"),
        listeHucre("Durum", el("span", { class: "etiketler" }, durum(e.status, KIRA[e.status]), e.active ? null : durum("cancelled", "Aktif değil"), e.overdue ? durum("overdue", "İade gecikti") : null, e.upcoming ? durum("new", "Yaklaşıyor") : null)),
        ...(v.hasHandover ? [listeHucre("Teslim, iade türü", `${TESLIM[e.deliveryMethod]} / ${IADE[e.returnMethod]}`)] : []))))))))
  , { duz: true, sinif: "takvim-kap" });
}

function haftaGorunumu(v, a, bugun) {
  const g = gunGruplari(v);
  const gunler = [...Array(7)].map((_, i) => ekle(a.from, i));
  return kutu(null, el("div", { class: "takvim-hafta" }, ...gunler.map((x, i) => el("section", { class: "takvim-sutun" + (x === bugun ? " takvim-sutun--bugun" : "") + ((g.get(x) || []).length ? "" : " takvim-sutun--bos") },
    el("h3", null, el("span", null, GUN_ADI[i]), " ", gun(x, true), x === bugun ? el("span", { class: "gizli" }, " (bugün)") : null),
    ...(g.get(x) || []).map((e) => olay(e)),
    (g.get(x) || []).length ? null : el("p", { class: "ikincil" }, "Olay yok")))), { duz: true, sinif: "takvim-kap" });
}

function ayGorunumu(v, a, bugun, git) {
  const g = gunGruplari(v);
  const n = Math.round((Date.parse(a.to) - Date.parse(a.from)) / 86400000) + 1;
  const hucre = (x) => {
    const l = g.get(x) || [];
    const disarida = x < a.ilk || x > a.son;
    return el("div", { class: "takvim-hucre" + (disarida ? " takvim-hucre--dis" : "") + (x === bugun ? " takvim-hucre--bugun" : "") + (l.length ? "" : " takvim-hucre--bos"), role: "gridcell" },
      el("a", { class: "takvim-hucre__gun", href: git({ view: "day", date: x }), "aria-label": `${gun(x)}: ${l.length} olay` }, el("span", { class: "takvim-hucre__adgun" }, GUN_ADI[haftaGunu(x)] + " "), String(Number(x.slice(8)))),
      ...l.slice(0, 3).map((e) => olay(e, true)),
      l.length > 3 ? el("a", { class: "takvim-daha", href: git({ view: "day", date: x }) }, `+${l.length - 3} daha`) : null);
  };
  return kutu(null, el("div", { class: "takvim-ay", role: "grid", "aria-label": a.baslik },
    el("div", { class: "takvim-ay__bas", role: "row" }, ...GUN_ADI.map((x) => el("span", { role: "columnheader" }, x))),
    ...[...Array(n / 7)].map((_, h) => el("div", { class: "takvim-ay__satir", role: "row" }, ...[...Array(7)].map((__, i) => hucre(ekle(a.from, h * 7 + i)))))), { duz: true, sinif: "takvim-kap" });
}

function gecikenKutusu(v) {
  return kutu(`Geciken iadeler (${v.overdue.length})`, el("ul", { class: "satirlar" }, ...v.overdue.slice(0, 8).map((x) => el("li", null,
    el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => kiralamaAc({ id: x.rentalId }) }, x.title), el("p", { class: "ek" }, `${x.reference}, ${x.renter?.name || "—"}`)),
    el("div", { class: "sag" }, durum("overdue", `${x.daysLate} gün gecikti`), el("p", { class: "ek" }, "İade günü " + gun(x.end, true)))))),
  { alt: "Kirada görünen ve iade günü geçmiş kiralamalar (Bugünün işleri ekranıyla aynı kural)." });
}

const lejant = () => el("p", { class: "ikincil takvim-lejant" }, "↗ Teslim: alış günü. ↙ İade: dönüş günü. Renk kiralama durumunu gösterir; kesikli çerçeve aktif olmayan kaydı, kırmızı çerçeve geciken iadeyi belirtir. Bir olaya tıklayınca kiralamanın ayrıntısı açılır.");
