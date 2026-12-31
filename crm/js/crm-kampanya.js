/* =====================================================================
   CRM kampanya merkezi (crm-kampanya.js)
   Segment kampanyaları: liste, tasarım formu (canlı kitle ve müşteri önizlemesi), onay işlemleri, sonuç ekranı,
   takvim, onaylar, kupon sorgusu ve finans özeti. Kurallar ve yetkiler sunucudadır; buradaki düğmeler yalnız kolaylıktır.
   ===================================================================== */

import { D, aciklama, adres, an, api, aralik, bilgi, bolum, bos, dugme, durum, ek, el, enAz, filtre, form, gecmisListesi, gun, gunAn, gunEkle, bugun, islem, kpiler, kurusOku, kurusYaz, kutu, onayla, panel, para, sayi, sekmeler, sorgu, tablo, tl, yuzde } from "./crm-cekirdek.js";
import { zamanGrafigi } from "./crm-grafik.js";
import { kiralamaPaneli } from "./crm-kira.js"; // karşılıklı bağ yalnız tıklamada kullanılır

const YOL = "/api/crm/campaigns/offers";
const TON = { draft: undefined, pending: "uyari", rejected: "hata", planned: "bilgi", active: "iyi", paused: "uyari", completed: "bilgi", archived: undefined };
const asama = (c) => durum(c.stage, c.stageLabel, TON[c.stage] || "yok");
const Kart = () => window.BVKampanya;
const sayfa = (id) => adres("pazarlama/kampanya/" + id);
export const kampanyaAc = (id) => D.git(sayfa(id));
export const teklifler = () => api.get(YOL);
const merkezSekme = (s) => sekmeler("Kampanya görünümü", [["#/pazarlama", "Liste", "liste"], ["#/pazarlama/takvim", "Takvim", "takvim"]], s);

/** Bütçe çubuğu: kullanılan, ödeme bekleyen ve kalan. */
function butceCubugu(c, buyuk) {
  const b = c.budget;
  const ust = b.approvedKurus ?? b.requestedKurus;
  const oran = (k) => (ust ? Math.min(100, (k * 100) / ust) : 0);
  const cizgi = el("div", { class: "kmp-butce__iz", role: "img", "aria-label": `Bütçenin ${yuzde(Math.round(oran(b.spentKurus)))} kadarı kullanıldı` });
  for (const [sinif, k] of [["dolu", b.spentKurus], ["ayrilan", b.reservedKurus]]) if (k) { const i = el("i", { class: sinif }); i.style.width = oran(k) + "%"; cizgi.append(i); }
  return el("div", { class: "kmp-butce" + (buyuk ? " kmp-butce--buyuk" : "") },
    el("p", null, b.approvedKurus === null ? el("span", null, "İstenen bütçe ", el("b", null, para(b.requestedKurus))) : el("span", null, el("b", null, para(b.spentKurus)), ` / ${para(b.approvedKurus)}`),
      el("span", null, b.approvedKurus === null ? `en çok ${sayi(b.requestedUses)} kullanım` : `${sayi(b.uses)} / ${sayi(b.approvedUses)} kullanım`)), cizgi);
}
const kitleMetni = (c) => (c.audience ? `${sayi(c.audience.reachable)} uygun müşteri` : `${sayi(c.assigned)} kupon tanımlandı`);
/** Hoş geldin kuponu: formu hazır değerlerle açar; her alan değiştirilebilir ve yönetici onayı gerekir. */
const HOS_GELDIN = { name: "Hoş geldin kuponu", goal: "Yeni kayıt olanları ilk kiralamaya teşvik etmek", rfmSegment: "signup", headline: "Aramıza hoş geldin!", message: "İlk kiralamana özel indirim kuponun hazır. Ödeme adımında seçerek kullanabilirsin.", couponKurus: 10000, minSpendKurus: 35000 };
const hedefMetni = (c) => [c.rfmSegmentLabel, c.city, c.minRentals ? `en az ${sayi(c.minRentals)} kiralama` : null].filter(Boolean).join(", ");

function kampanyaKarti(c) {
  return el("li", null, el("a", { class: "kmp-kart", href: sayfa(c.id) },
    el("div", { class: "kmp-kart__bant kpn--" + c.theme }, Kart().gorsel(c.theme), el("strong", null, para(c.couponKurus)), el("span", null, `${para(c.minSpendKurus)} ve üzeri`)),
    el("div", { class: "kmp-kart__ic" },
      el("div", { class: "kmp-kart__ust" }, el("h2", null, c.name), asama(c)),
      el("p", { class: "ikincil" }, c.goal),
      el("dl", { class: "kmp-kart__bilgi" }, el("div", null, el("dt", null, "Hedef kitle"), el("dd", null, hedefMetni(c), ek(kitleMetni(c)))), el("div", null, el("dt", null, "Süre"), el("dd", null, aralik(c.start, c.end), ek(`kupon ${sayi(c.validityDays)} gün geçerli`)))),
      butceCubugu(c))));
}

/* =========================== Liste =========================== */
const ONCE = ["pending", "active", "paused", "planned", "rejected", "draft", "completed", "archived"];
export async function kampanyaMerkezi(q) {
  const v = await api.get(YOL);
  const stage = q.stage || (q.status === "draft" ? "draft" : "");
  const liste = v.campaigns.filter((c) => (stage ? c.stage === stage : c.stage !== "archived")).sort((a, b) => ONCE.indexOf(a.stage) - ONCE.indexOf(b.stage) || a.id - b.id);
  const say = (s) => v.campaigns.filter((c) => c.stage === s).length;
  const top = (al) => v.campaigns.reduce((t, c) => t + al(c), 0);
  return {
    alt: "Müşteri grubuna özel kuponlar. Yönetici onayından sonra uygun müşterinin hesabında görünür.",
    icerik: [
      merkezSekme("liste"),
      kpiler([
        { ad: "Aktif kampanya", olcu: { value: say("active") }, bicim: sayi, alt: say("planned") ? `${sayi(say("planned"))} tanesi planlandı` : "Şu an sürenler", href: adres("pazarlama", { stage: "active" }) },
        { ad: "Onay bekleyen", olcu: { value: say("pending") }, bicim: sayi, alt: v.canApprove ? "Kararını bekliyor" : "Yöneticinin kararını bekliyor", href: "#/pazarlama/onaylar" },
        { ad: "Tanımlanan kupon", olcu: { value: top((c) => c.assigned) }, bicim: sayi, alt: `${sayi(top((c) => c.reached))} kişi gördü` },
        { ad: "Kullanılan kupon", olcu: { value: top((c) => c.budget.uses) }, bicim: sayi, alt: "İade edilenler hariç" },
        { ad: "İndirim maliyeti", olcu: { value: top((c) => c.budget.spentKurus) }, bicim: tl, alt: "Pazarlama bütçesinden" },
      ]),
      filtre("pazarlama", { stage }, [{ ad: "stage", etiket: "Durum", hepsi: "Arşiv dışındakiler", secenek: v.options.stages.map((s) => [s.code, s.label]) }], [dugme("Kupon sorgula", () => kuponSorgu(D.oturum.can.personel ? kiralamaPaneli : null)), v.canEdit ? dugme("Hoş geldin kuponu", () => kampanyaTasarla(null, v, HOS_GELDIN)) : null, v.canEdit ? dugme("Kampanya oluştur", () => kampanyaTasarla(null, v), { ana: true, simge: "arti" }) : null]),
      liste.length ? el("ul", { class: "kmp-liste" }, ...liste.map(kampanyaKarti))
        : kutu(null, bos(stage ? "Bu durumda kampanya yok" : "Kampanya yok", v.canEdit ? "Müşteri grubunu ve kuponu seçerek yeni bir kampanya hazırla." : "Kampanyaları pazarlama ekibi hazırlar, sen onaylarsın.")),
    ],
  };
}

/* =========================== Onaylar =========================== */
export async function kampanyaOnaylari() {
  const v = await teklifler();
  const l = v.campaigns.filter((c) => c.stage === "pending");
  const karar = v.campaigns.filter((c) => c.approvedAt || c.stage === "rejected").sort((a, b) => String(b.approvedAt || b.submittedAt || "").localeCompare(String(a.approvedAt || a.submittedAt || ""))).slice(0, 10);
  return {
    alt: `${sayi(l.length)} kampanya onay bekliyor. ${v.canApprove ? "Kararı kampanyanın sayfasında verirsin." : "Kararı yönetici verir."}`,
    icerik: [
      l.length ? el("ul", { class: "kmp-liste" }, ...l.map(kampanyaKarti)) : kutu(null, bos("Onay bekleyen kampanya yok", "Pazarlama ekibi bir kampanyayı onaya gönderince burada görünür.")),
      karar.length ? kutu("Son kararlar", tablo("Son kararlar", [{ ad: "Kampanya" }, { ad: "Durum" }, { ad: "Onaylanan bütçe", sag: true }, { ad: "Karar" }], karar.map((c) => [el("a", { class: "ana-bag", href: sayfa(c.id) }, c.name), asama(c), c.budget.approvedKurus === null ? "—" : para(c.budget.approvedKurus), c.approvedAt ? [c.approvedBy || "Yönetici", ek(an(c.approvedAt))] : c.decisionNote || "—"])), { duz: true }) : null,
    ],
  };
}

/* =========================== Takvim: kampanyalar ve mevsim dönemleri =========================== */
const MEVSIM = { active: ["Sürüyor", "iyi"], upcoming: ["Yaklaşan", "bilgi"], ended: ["Dönemi geçti", undefined], off: ["Kapalı", undefined] };
const ayBasi = (g, n) => { const d = new Date(g.slice(0, 7) + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const ayAdi = new Intl.DateTimeFormat("tr-TR", { month: "short", year: "2-digit", timeZone: "UTC" });
const AY_SAYISI = 6;
export async function kampanyaTakvimi(q, mevsimAc) {
  const [v, m] = await Promise.all([teklifler(), api.get("/api/admin/seasons")]);
  const ilk = /^\d{4}-\d{2}$/.test(q.ay || "") ? q.ay + "-01" : ayBasi(bugun(), -1);
  const son = ayBasi(ilk, AY_SAYISI);
  const gunNo = (g) => Date.parse(g + "T00:00:00Z") / 864e5;
  const uzunluk = gunNo(son) - gunNo(ilk);
  const yer = (g) => Math.max(0, Math.min(100, ((gunNo(g) - gunNo(ilk)) / uzunluk) * 100));
  const satir = (ad, x, etiket, tur) => {
    const cubuk = el("span", { class: "kmp-tkv__cubuk kmp-tkv__cubuk--" + tur, title: aralik(x.start, x.end) });
    const sol = yer(x.start);
    cubuk.style.left = sol + "%";
    cubuk.style.width = Math.max(1, yer(gunEkle(x.end, 1)) - sol) + "%";
    return el("li", null, el("div", { class: "kmp-tkv__ad" }, ad, el("span", { class: "ikincil" }, aralik(x.start, x.end)), etiket), el("div", { class: "kmp-tkv__iz", "aria-hidden": "true" }, cubuk));
  };
  const icinde = (x) => x.start < son && x.end >= ilk;
  const kampanya = v.campaigns.filter((c) => c.stage !== "archived" && c.stage !== "rejected" && icinde(c)).sort((a, b) => a.start.localeCompare(b.start));
  const cizelge = (l) => { const bugunCizgi = el("i", { class: "kmp-tkv__bugun" }); const b = bugun(); if (b >= ilk && b < son) bugunCizgi.style.left = yer(b) + "%"; else bugunCizgi.hidden = true;
    return el("div", { class: "kmp-tkv" }, el("div", { class: "kmp-tkv__bas", "aria-hidden": "true" }, el("span"), el("div", null, ...Array.from({ length: AY_SAYISI }, (_, i) => el("span", null, ayAdi.format(new Date(ayBasi(ilk, i) + "T00:00:00Z")))), bugunCizgi)), el("ul", null, ...l)); };
  const git = (n) => adres("pazarlama/takvim", { ay: ayBasi(ilk, n).slice(0, 7) });
  return {
    baslik: "Kampanya takvimi", alt: `${gun(ilk)} – ${gun(gunEkle(son, -1))}`,
    icerik: [
      merkezSekme("takvim"),
      el("div", { class: "eylemler" }, el("a", { class: "dugme", href: git(-3) }, "Önceki aylar"), el("a", { class: "dugme", href: "#/pazarlama/takvim" }, "Bugün"), el("a", { class: "dugme", href: git(3) }, "Sonraki aylar"), v.canEdit ? dugme("Kampanya oluştur", () => kampanyaTasarla(null, v), { ana: true, simge: "arti" }) : null),
      kutu("Kuponlu kampanyalar", kampanya.length ? cizelge(kampanya.map((c) => satir(el("a", { class: "ana-bag", href: sayfa(c.id) }, c.name), c, asama(c), ["active", "completed"].includes(c.stage) ? "dolu" : "plan"))) : bos("Bu aylarda kampanya yok")),
      kutu("Mevsimsel kampanyalar", m.seasons.some(icinde) ? cizelge(m.seasons.filter(icinde).map((s) => satir(m.canEdit ? el("button", { class: "ana-bag", type: "button", onclick: () => mevsimAc(s) }, s.title) : el("strong", null, s.title), s, durum(s.status, ...MEVSIM[s.status]), "mevsim"))) : bos("Bu aylarda mevsim dönemi yok"),
        { alt: m.canEdit ? "Döneme basınca tarihini değiştirebilir ya da siteden gizleyebilirsin." : undefined }),
      aciklama("Mevsimsel kampanya nedir?", el("p", null, "Sitedeki mevsim seçkisidir; yayındaki uygun ilanları bir araya getirir. Fiyat değiştirmez ve müşteriye ileti göndermez."), el("ul", { class: "liste" }, ...m.seasons.map((s) => el("li", null, `${s.title}: ${s.groups.map((g) => `${g.name} ${sayi(g.count)} ilan`).join(", ")}`)))),
    ],
  };
}

/* =========================== Tasarım formu =========================== */
/** c: düzenlenecek kampanya ya da null; v: liste yanıtı (seçenekler); on: hazır değerler. */
export async function kampanyaTasarla(c, v, on = {}) {
  panel(c ? "Kampanyayı düzenle" : "Kampanya oluştur", async () => {
    const s = (v || await api.get(YOL)).options;
    const x = c || { theme: "komsu", perk: "none", rfmSegment: "potential", minRentals: 0, couponKurus: 15000, minSpendKurus: 50000, validityDays: 21, maxUses: 50, budgetKurus: 750000, start: bugun(), end: gunEkle(bugun(), 60), ...on };
    const kitle = el("div", { class: "kmp-kitle", "aria-live": "polite" });
    const onizleme = el("div", { class: "kmp-tasarim__sag" });
    const tamSayi = (d) => (/^\d+$/.test(d || "") ? Number(d) : NaN);
    const oku = (e) => ({
      name: e.name.value.trim(), goal: e.goal.value.trim(), theme: e.theme.value, headline: e.headline.value.trim(), message: e.message.value.trim(), perk: e.perk.value, rfmSegment: e.rfmSegment.value, city: e.city.value.trim() || null,
      minRentals: tamSayi(e.minRentals.value || "0"), couponKurus: kurusOku(e.coupon.value), minSpendKurus: kurusOku(e.minSpend.value), validityDays: tamSayi(e.validityDays.value), maxUses: tamSayi(e.maxUses.value), budgetKurus: kurusOku(e.budget.value), start: e.start.value, end: e.end.value,
    });
    const ADLAR = { couponKurus: "coupon", minSpendKurus: "minSpend", budgetKurus: "budget" };
    const f = form({
      alanlar: [
        { ad: "name", etiket: "Kampanya adı", deger: x.name, en: 120, ipucu: "Müşteri bu adı görür." }, { ad: "goal", etiket: "Amaç", deger: x.goal, en: 200, ipucu: "Yalnız ekip görür." },
        [{ ad: "rfmSegment", etiket: "Müşteri grubu", tur: "sec", deger: x.rfmSegment, secenek: s.segments.map((y) => [y.code, y.label]) }, { ad: "theme", etiket: "Görsel", tur: "sec", deger: x.theme, secenek: s.themes.map((y) => [y.code, y.label]) }],
        [{ ad: "city", etiket: "Şehir (isteğe bağlı)", deger: x.city, en: 60 }, { ad: "minRentals", etiket: "En az kiralama sayısı", deger: x.minRentals, en: 3, inputmode: "numeric" }],
        [{ ad: "coupon", etiket: "Kupon tutarı (TL)", deger: kurusYaz(x.couponKurus), en: 9, inputmode: "decimal" }, { ad: "minSpend", etiket: "En düşük kiralama (TL)", deger: kurusYaz(x.minSpendKurus), en: 10, inputmode: "decimal" }],
        [{ ad: "start", etiket: "Başlangıç", tur: "tarih", deger: x.start }, { ad: "end", etiket: "Bitiş", tur: "tarih", deger: x.end }],
        [{ ad: "validityDays", etiket: "Kupon kaç gün geçerli", deger: x.validityDays, en: 3, inputmode: "numeric" }, { ad: "maxUses", etiket: "En çok kullanım", deger: x.maxUses, en: 6, inputmode: "numeric" }],
        { ad: "budget", etiket: "Bütçe (TL)", deger: kurusYaz(x.budgetKurus), en: 12, inputmode: "decimal", ipucu: "İndirimi bu bütçe karşılar; eşya sahibinin kazancı azalmaz." },
        { ad: "headline", etiket: "Başlık", deger: x.headline, en: 80 }, { ad: "message", etiket: "Mesaj", tur: "uzun", deger: x.message, en: 400 },
        { ad: "perk", etiket: "Ek avantaj", tur: "sec", deger: x.perk, secenek: s.perks.map((y) => [y.code, y.label]) },
      ],
      ara: kitle, dugme: c ? "Değişiklikleri kaydet" : "Taslak olarak kaydet",
      dogrula: () => {
        const g = oku(f.elements);
        const h = {};
        for (const [a, n, ad] of [["name", 3, "Ad"], ["goal", 3, "Amaç"], ["headline", 3, "Başlık"], ["message", 10, "Mesaj"]]) if (g[a].length < n) h[a] = `${ad} en az ${n} karakter olmalı.`;
        for (const a of ["couponKurus", "minSpendKurus", "budgetKurus", "minRentals", "validityDays", "maxUses"]) if (!Number.isFinite(g[a])) h[ADLAR[a] || a] = "Sayı olarak yaz.";
        for (const a of ["start", "end"]) if (!g[a]) h[a] = "Tarih seç.";
        return h;
      },
      gonder: async () => {
        const g = oku(f.elements);
        let y;
        try { y = c ? await api.patch(`${YOL}/${c.id}`, { ...g, version: c.version }) : await api.post(YOL, g); } catch (h) {
          if (h.fields) h.fields = Object.fromEntries(Object.entries(h.fields).map(([k, m]) => [ADLAR[k] || k, m]));
          throw h;
        }
        document.querySelector("[data-panel]").close();
        if (c) D.yenile(); else D.git(sayfa(y.campaign.id));
        return c ? "Kampanya güncellendi." : "Taslak kaydedildi. Hazır olunca onaya gönder.";
      },
    });
    const ciz = () => {
      const g = oku(f.elements);
      yeniNot.hidden = g.rfmSegment !== "signup";
      f.elements.minRentals.closest(".alan").hidden = g.rfmSegment === "signup";
      onizleme.replaceChildren(...musteriOnizleme({ ...g, couponKurus: g.couponKurus || 0, minSpendKurus: g.minSpendKurus || 0, validityDays: g.validityDays || 0 }));
      const b = g.budgetKurus && g.couponKurus ? Math.min(Math.floor(g.budgetKurus / g.couponKurus), g.maxUses || 0) : 0;
      sigan.textContent = b ? `Bu bütçe ve sınırla en çok ${sayi(b)} kupon kullanılabilir.` : "";
    };
    const sayac = el("p", null, "Kitle hesaplanıyor…");
    const sigan = el("p", { class: "ikincil" });
    const yeniNot = el("p", { class: "ikincil" }, "Başlangıç gününden sonra kaydolup e-postasını doğrulayan ve hiç kiralamamış üyeler. Kupon, kampanya sürdükçe her yeni üyeye kendiliğinden tanımlanır ve yalnız ilk kiralamada geçer.");
    kitle.append(sayac, sigan, yeniNot);
    let no = 0;
    const say = async () => {
      const g = oku(f.elements);
      const n = ++no;
      kitle.setAttribute("aria-busy", "true");
      try {
        const { audience: a } = await api.get(`${YOL}/audience` + sorgu({ rfmSegment: g.rfmSegment, city: g.city, minRentals: Number.isFinite(g.minRentals) ? g.minRentals : 0, start: g.start }));
        if (n !== no) return;
        sayac.replaceChildren(el("strong", null, sayi(a.reachable)), ` müşteri şu an uygun${a.suppressed ? `. ${sayi(a.suppressed)} kişi, çözülmemiş sorunu olduğu için dışarıda` : ""}.`);
      } catch (h) { if (n === no) sayac.textContent = h.message; }
      if (n === no) kitle.removeAttribute("aria-busy");
    };
    let zaman;
    f.addEventListener("input", (e) => { ciz(); if (["rfmSegment", "city", "minRentals", "start"].includes(e.target.name)) { clearTimeout(zaman); zaman = setTimeout(say, 300); } });
    ciz();
    say();
    return el("div", { class: "kmp-tasarim" }, f, onizleme);
  });
}

/** Müşterinin göreceği üç yüzey: hesaptaki kupon, uygulama içi bildirim ve e-posta. E-posta yalnız önizlemedir. */
function musteriOnizleme(c) {
  const son = gunEkle(bugun(), c.validityDays);
  return [
    bolum("Hesabındaki kupon", el("div", { class: "kpn-kap" }, Kart().kupon({ ...c, name: c.name || "Kampanya adı", amountKurus: c.couponKurus, sure: `${sayi(c.validityDays)} gün geçerli` }))),
    bolum("Uygulama içi bildirim", el("div", { class: "kmp-bildirim" }, el("strong", null, `Sana özel ${para(c.couponKurus)} kupon`), el("p", null, `${c.name || "Kampanya adı"}: ${para(c.minSpendKurus)} ve üzeri kiralamada, ${gun(son)} gününe kadar kullanabilirsin.`))),
    bolum("E-posta (yalnız önizleme, gönderilmez)", el("div", { class: "kmp-eposta" },
      el("p", { class: "ikincil" }, "Konu: ", el("b", null, c.headline || "Başlık")), el("p", null, "Merhaba,"), el("p", { class: "cok-satir" }, c.message || "Mesaj"),
      el("p", null, `Kuponun hesabında hazır. ${para(c.minSpendKurus)} ve üzeri kiralamada, ödeme ekranında seçebilirsin.`), el("span", { class: "kmp-eposta__dugme" }, "Kuponumu gör"))),
  ];
}

/* =========================== Ayrıntı ve sonuçlar =========================== */
const OLAY = { created: "Taslak oluşturuldu", updated: "Düzenlendi", duplicated: "Kopyalandı", submitted: "Onaya gönderildi", withdrawn: "Onaydan geri çekildi", approved: "Onaylandı", rejected: "Reddedildi", activated: "Başladı", paused: "Duraklatıldı", resumed: "Sürdürüldü", limits_changed: "Bütçe sınırı değişti", completed: "Tamamlandı", archived: "Arşivlendi" };
const GEREKCE = (ipucu) => [{ ad: "note", etiket: "Gerekçe", tur: "uzun", en: 500, ipucu }];
const sinirAlanlari = (c, b, n) => [[{ ad: "budget", etiket: "Onaylanan bütçe (TL)", deger: kurusYaz(b), en: 12, inputmode: "decimal" }, { ad: "maxUses", etiket: "En çok kullanım", deger: n, en: 6, inputmode: "numeric" }]];
const sinirDogrula = (v) => ({ ...(kurusOku(v.budget) > 0 ? {} : { budget: "Tutarı sayı olarak yaz." }), ...(/^[1-9]\d*$/.test(v.maxUses) ? {} : { maxUses: "En az 1 yaz." }) });

function eylemler(c, v) {
  const yap = (i, govde) => api.post(`${YOL}/${c.id}/${i}`, govde ?? {});
  const gerekceli = (i, baslik, metin, ad, mesaj, tehlike) => dugme(ad, () => onayla({ baslik, metin, dugme: ad, tehlike, alanlar: GEREKCE("En az 10 karakter. Ekip bu metni görür."), dogrula: enAz("note", 10), yap: async (x) => { await yap(i, { note: x.note }); D.yenile(); return mesaj; } }), { tehlike });
  const l = [];
  if (v.canEdit) {
    if (["draft", "rejected"].includes(c.stage)) l.push(islem("Onaya gönder", () => yap("submit"), "Kampanya yönetici onayına gönderildi.", { ana: true }), dugme("Düzenle", () => kampanyaTasarla(c, v), { simge: "duzenle" }));
    if (c.stage === "pending") l.push(islem("Onaydan geri çek", () => yap("withdraw"), "Kampanya taslağa döndü."));
    l.push(dugme("Çoğalt", async (e) => { e.currentTarget.disabled = true; const y = await yap("duplicate"); D.git(sayfa(y.campaign.id)); }));
    if (["draft", "rejected", "completed"].includes(c.stage)) l.push(dugme("Arşivle", () => onayla({ baslik: "Kampanya arşivlensin mi?", metin: "Arşivlenen kampanya değiştirilemez; sonuçları okunmaya devam eder.", dugme: "Arşivle", tehlike: true, yap: async () => { await yap("archive"); D.yenile(); return "Kampanya arşivlendi."; } }), { tehlike: true }));
  }
  if (v.canApprove) {
    if (c.stage === "pending") {
      l.push(dugme("Bütçeyi belirle ve onayla", () => onayla({
        baslik: `“${c.name}” onaylansın mı?`, dugme: "Onayla", metin: `${kitleMetni(c)} için kupon tanımlanır${c.start > bugun() ? `, kampanya ${gun(c.start)} günü başlar` : " ve kampanya hemen başlar"}. İndirimleri BendeVar karşılar.`,
        alanlar: [...sinirAlanlari(c, c.budgetKurus, c.maxUses), { ad: "note", etiket: "Not (isteğe bağlı)", tur: "uzun", en: 500 }], dogrula: sinirDogrula,
        yap: async (x) => { const y = await yap("approve", { budgetKurus: kurusOku(x.budget), maxUses: Number(x.maxUses), ...(x.note ? { note: x.note } : {}) }); D.yenile(); return y.campaign.stage === "active" ? `Kampanya başladı, ${sayi(y.assigned)} müşteriye kupon tanımlandı.` : "Kampanya onaylandı ve planlandı."; },
      }), { ana: true }), gerekceli("reject", "Kampanya reddedilsin mi?", "Pazarlama ekibi gerekçeni görür, düzeltip yeniden gönderebilir.", "Reddet", "Kampanya reddedildi.", true));
    }
    if (["active", "planned"].includes(c.stage)) l.push(gerekceli("pause", "Kampanya duraklatılsın mı?", "Sürdürülene kadar kuponlar kullanılamaz.", "Duraklat", "Kampanya duraklatıldı."));
    if (c.stage === "paused") l.push(islem("Sürdür", () => yap("resume"), "Kampanya sürüyor.", { ana: true }));
    if (["active", "planned", "paused"].includes(c.stage)) {
      l.push(dugme("Bütçe sınırını değiştir", () => onayla({
        baslik: "Bütçe sınırı", metin: `Şu ana kadar ${para(c.budget.spentKurus + c.budget.reservedKurus)} kullanıldı ya da ayrıldı; sınır bunun altına inemez.`, dugme: "Sınırı kaydet",
        alanlar: [...sinirAlanlari(c, c.budget.approvedKurus, c.budget.approvedUses), ...GEREKCE("En az 10 karakter.")], dogrula: (x) => ({ ...sinirDogrula(x), ...enAz("note", 10)(x) }),
        yap: async (x) => { await yap("limits", { budgetKurus: kurusOku(x.budget), maxUses: Number(x.maxUses), note: x.note }); D.yenile(); return "Bütçe sınırı kaydedildi."; },
      })), gerekceli("complete", "Kampanya şimdi bitirilsin mi?", "Yeni kupon tanımlanmaz. Tanımlanmış kuponlar süreleri dolana kadar geçerlidir.", "Bitir", "Kampanya tamamlandı.", true));
    }
  }
  return l.length ? el("div", { class: "eylemler" }, ...l) : null;
}

const AKIS = ["draft", "pending", "planned", "active", "completed"];
const AKIS_AD = { draft: "Taslak", pending: "Onay bekliyor", planned: "Planlandı", active: "Aktif", completed: "Tamamlandı" };
function akisCizgisi(c) {
  const simdi = { rejected: "pending", paused: "active", archived: "completed" }[c.stage] || c.stage;
  const n = AKIS.indexOf(simdi);
  return el("ol", { class: "kmp-akis", "aria-label": "Kampanya aşamaları" }, ...AKIS.map((a, i) => el("li", { class: i < n ? "bitti" : i === n ? "simdi" : null, "aria-current": i === n ? "step" : null }, i === n && c.stage !== a ? c.stageLabel : AKIS_AD[a])));
}

function huni(p) {
  const l = [["Kupon tanımlanan", p.assigned], ["Kuponunu gören", p.reached], ["Kuponu kullanan", p.used], ["Kiralaması tamamlanan", p.validRentals]];
  return el("ol", { class: "kmp-huni" }, ...l.map(([ad, n], i) => {
    const cubuk = el("i");
    cubuk.style.width = (p.assigned ? Math.max(n ? 2 : 0, (n * 100) / p.assigned) : 0) + "%";
    return el("li", null, el("span", null, ad), el("strong", null, sayi(n)), el("span", { class: "kmp-huni__oran" }, i && p.assigned ? yuzde(Math.round((n * 1000) / p.assigned) / 10) : ""), el("span", { class: "kmp-huni__iz", "aria-hidden": "true" }, cubuk));
  }));
}

function sonuclar(c, p) {
  if (!p.hasData) {
    const m = { draft: ["Henüz sonuç yok", "Kampanya onaylanıp başlayınca gerçek kullanım kayıtları burada toplanır."], pending: ["Henüz sonuç yok", "Onaydan sonra kuponlar tanımlanır ve sonuçlar burada görünür."], rejected: ["Sonuç yok", "Bu kampanya hiç başlamadı."], planned: ["Kampanya henüz başlamadı", `${gun(c.start)} günü başlar.`] }[c.stage] || ["Kupon tanımlanan müşteri yok", "Müşteri grubunda henüz uygun kimse yok. Biri gruba girince kuponu kendiliğinden tanımlanır."];
    return kutu("Sonuçlar", bos(...m));
  }
  const b = p.behavior;
  return [
    kpiler([
      { ad: "Uygun müşteri", olcu: { value: c.audience ? c.audience.reachable : p.assigned }, bicim: sayi, alt: c.audience ? "Şu an grupta olanlar" : "Kupon tanımlananlar" },
      { ad: "Ulaşılan müşteri", olcu: { value: p.reached }, bicim: sayi, alt: "Kuponunu sitede görenler" },
      { ad: "Kullanılan kupon", olcu: { value: p.used }, bicim: sayi, alt: p.returned ? `${sayi(p.returned)} hak iadeyle geri döndü` : `${sayi(p.assigned)} kupondan` },
      { ad: "Kullanım oranı", olcu: { value: p.useRate }, bicim: yuzde, alt: "Kullanılan / tanımlanan" },
      { ad: "Geri kazanılan müşteri", olcu: { value: p.wonBack }, bicim: sayi, alt: `${p.wonBackDays} günden uzun aradan sonra` },
    ]),
    kpiler([
      { ad: "Tamamlanan kiralama", olcu: { value: p.validRentals }, bicim: sayi, alt: "Kuponla yapılan, geçerli" },
      { ad: "Kiralama hacmi", olcu: { value: p.volumeKurus }, bicim: tl, alt: "Bu kiralamaların net tutarı" },
      { ad: "İndirim maliyeti", olcu: { value: p.discountCostKurus }, bicim: tl, alt: "İadeler düşüldü" },
      { ad: "Kalan bütçe", olcu: { value: p.remainingBudgetKurus }, bicim: tl, alt: c.budget.exhausted ? "Bütçe ya da hak doldu" : `${sayi(c.budget.approvedUses - c.budget.uses - c.budget.reservedUses)} kullanım hakkı kaldı` },
    ]),
    el("div", { class: "izgara" },
      kutu("Kupondan kiralamaya", huni(p), { sinif: "e6", alt: "Oranlar kupon tanımlanan müşteriye göredir." }),
      kutu("Bütçe kullanımı", [butceCubugu(c, true), bilgi([["Kullanılan", para(c.budget.spentKurus)], ["Ödemesi süren", para(c.budget.reservedKurus)], ["Kalan", para(c.budget.remainingKurus)]])], { sinif: "e6", alt: "Yöneticinin onayladığı sınır aşılamaz." })),
    kutu("Günlere göre", zamanGrafigi({ ad: "Kampanyanın günlük seyri", tane: "day", noktalar: p.series.map((n) => ({ ...n, key: n.day, start: n.day, end: n.day })), paneller: [
      { ad: "Kullanılan kupon", tur: "yigin", boy: 90, eksen: sayi, bicim: sayi, seriler: [{ ad: "Kullanılan kupon", al: (n) => n.used, renk: "var(--ana)" }] },
      { ad: "İndirim maliyeti (TL)", tur: "yigin", boy: 90, eksen: (k) => sayi(Math.round(k / 100)), bicim: para, seriler: [{ ad: "İndirim maliyeti", al: (n) => Math.max(0, n.spentKurus), renk: "var(--mavi)" }] }] })),
    el("div", { class: "izgara" },
      kutu("Kampanya öncesi ve sonrası", b ? tablo("Kampanya öncesi ve sonrası", [{ ad: "Ölçü" }, { ad: "Önce", sag: true }, { ad: "Sonra", sag: true }], [["Geçerli kiralama", sayi(b.before.rentals), sayi(b.after.rentals)], ["Net kiralama tutarı", para(b.before.volumeKurus), para(b.after.volumeKurus)]], { sik: true }) : bos("Henüz ölçülemiyor", "Kuponun tanımlandığı günden sonra en az bir gün geçmeli."),
        { sinif: "e6", duz: Boolean(b), alt: b ? `${sayi(b.customers)} müşteri; kupondan önceki ve sonraki eşit süre (ortalama ${sayi(b.averageDays)} gün). Farkın tamamı kampanyadan kaynaklanmayabilir.` : null }),
      kutu("Müşteri grubu değişimi", p.transitions.length ? tablo("Müşteri grubu değişimi", [{ ad: "Kupon tanımlanınca" }, { ad: "Şimdi" }, { ad: "Müşteri", sag: true }], p.transitions.map((t) => [t.fromLabel, t.changed ? el("strong", null, t.toLabel) : t.toLabel, sayi(t.count)]), { sik: true }) : bos("Değişim yok"), { sinif: "e6", duz: Boolean(p.transitions.length), alt: "RFM hesabının bugünkü sonucu." })),
  ];
}

export async function kampanyaSayfasi(id) {
  const [v, y] = await Promise.all([api.get(YOL), api.get(`${YOL}/${id}`)]);
  const c = y.campaign;
  return {
    baslik: c.name, alt: c.goal,
    icerik: [
      el("p", null, el("a", { href: "#/pazarlama" }, "Bütün kampanyalar")),
      akisCizgisi(c),
      c.decisionNote && ["rejected", "paused"].includes(c.stage) ? el("p", { class: "kmp-not" }, el("strong", null, c.stage === "rejected" ? "Ret gerekçesi: " : "Duraklatma nedeni: "), c.decisionNote) : null,
      eylemler(c, v),
      el("div", { class: "kpn-kap" }, Kart().kupon({ ...c, amountKurus: c.couponKurus, sure: `${sayi(c.validityDays)} gün geçerli`, baslik: "h2" })),
      sonuclar(c, y.performance),
      el("div", { class: "izgara" },
        kutu("Koşullar", bilgi([
          ["Durum", asama(c)], ["Hedef kitle", [hedefMetni(c), ek(kitleMetni(c) + (c.audience?.suppressed ? `, ${sayi(c.audience.suppressed)} kişi çözülmemiş sorunu olduğu için dışarıda` : ""))]], ["Dönem", aralik(c.start, c.end)], ["Kupon", `${para(c.couponKurus)}, ${para(c.minSpendKurus)} ve üzeri kiralamada`], ["Kullanım", "Müşteri başına bir kez; bir kiralamada tek kupon"],
          ["Ek avantaj", c.perkLabel], ["Bütçe", c.budget.approvedKurus === null ? `${para(c.budgetKurus)} istendi, ${sayi(c.maxUses)} kullanım` : `${para(c.budget.approvedKurus)} onaylandı, ${sayi(c.budget.approvedUses)} kullanım`],
          ["Hazırlayan", c.createdBy || "Hazır taslak"], c.submittedAt ? ["Onaya gönderen", `${c.submittedBy || "Ekip"}, ${an(c.submittedAt)}`] : null, c.approvedAt ? ["Onaylayan", `${c.approvedBy || "Yönetici"}, ${an(c.approvedAt)}`] : null,
        ]), { sinif: "e6" }),
        kutu("Müşterinin göreceği", musteriOnizleme(c).slice(1), { sinif: "e6" })),
      kutu("Geçmiş", gecmisListesi([...y.events].sort((a, b) => b.id - a.id).map((e) => ({ metin: OLAY[e.action] || e.toLabel, ek: [e.budgetKurus ? `Bütçe ${para(e.budgetKurus)}${e.maxUses ? `, ${sayi(e.maxUses)} kullanım` : ""}` : null, e.note].filter(Boolean).join(". ") || null, kim: e.actor || (e.automatic ? "Sistem" : null), zaman: e.at })))),
    ],
  };
}

/* =========================== Kupon sorgusu =========================== */
export function kuponSorgu(kiraAc) {
  const sonuc = el("div", { "aria-live": "polite" });
  panel("Kupon sorgula", async () => [
    form({
      aciklama: D.oturum.can.finance ? "Müşterinin adını ya da e-postasını, kupon numarasını ya da kiralama numarasını yaz." : "Kupon numarasını ya da kiralama numarasını yaz.", alanlar: [{ ad: "q", etiket: "Ara", en: 100 }], dugme: "Sorgula", dogrula: (v) => (v.q ? {} : { q: "Aranacak bilgiyi yaz." }),
      gonder: async (v) => {
        const { coupons } = await api.get("/api/crm/coupons" + sorgu({ q: v.q }));
        sonuc.replaceChildren(...(coupons.length ? coupons.map((k) => el("section", { class: "ileti" }, el("h3", null, `${k.code}, ${para(k.amountKurus)}`), bilgi([
          ["Durum", k.usable ? durum("active", "Kullanılabilir") : durum("x", k.problem, "uyari")], ["Kampanya", k.campaign], ...(k.customer ? [["Müşteri", [k.customer.name, ek(k.customer.email)]]] : []), ["Koşul", `${para(k.minSpendKurus)} ve üzeri kiralama`], ["Geçerlilik", `${gunAn(k.assignedAt)} – ${gunAn(k.expiresAt)}`],
          ...k.uses.map((x) => ["Kiralama", [kiraAc ? el("button", { class: "metin-dugme", type: "button", onclick: () => kiraAc(x.rentalId) }, "#" + x.rentalId) : "#" + x.rentalId, ek(`${x.statusLabel}, ${para(x.amountKurus)} indirim`)]])])))
          : [bos("Kupon bulunamadı", "Bu bilgiyle eşleşen kupon yok. Müşteriye bir kampanya tanımlanmamış olabilir.")]));
        return null;
      },
    }), sonuc]);
}
/** Kiralama panelindeki kupon satırları. */
export const kuponSatirlari = (k, toplam) => (k ? [["Kupon indirimi", [`− ${para(k.amountKurus)}`, ek(`${k.campaign}, ${k.code}. ${k.statusLabel}${k.reversedKurus ? `, ${para(k.reversedKurus)} bütçeye döndü` : ""}`)]], ["Karttan çekilen", para(toplam - k.amountKurus)]] : []);

/* =========================== Finans: indirim maliyeti =========================== */
export function kuponMaliyeti(m, alt) {
  if (!m) return alt;
  const s = (ad, al, eksi) => [ad, (eksi && al(m.inPeriod) ? "− " : "") + para(al(m.inPeriod)), (eksi && al(m.allTime) ? "− " : "") + para(al(m.allTime))];
  return el("div", { class: "izgara izgara--esit" },
    kutu("Kupon indirimleri", tablo("Kupon indirimleri", [{ ad: "Kalem" }, { ad: "Bu dönem", sag: true }, { ad: "Bütün zamanlar", sag: true }], [
      ["Kullanılan kupon", sayi(m.inPeriod.uses), sayi(m.allTime.uses)], s("Verilen indirim", (x) => x.costKurus), s("İptal ve iadeyle dönen", (x) => x.reversalKurus, true),
      [el("strong", null, "Net maliyet"), el("strong", null, para(m.inPeriod.netCostKurus)), el("strong", null, para(m.allTime.netCostKurus))], s("Sahibin payını tamamlayan", (x) => x.ownerTopUpKurus), s("Vazgeçilen komisyon", (x) => x.commissionWaivedKurus)], { sik: true }),
    { sinif: "e6", duz: true, alt: "Pazarlama bütçesinden karşılanır; eşya sahibinin kazancı değişmez." }),
    el("div", { class: "e6 secim secim--genis" }, kutu("Kampanya bütçeleri", m.campaigns.length ? tablo("Kampanya bütçeleri", [{ ad: "Kampanya" }, { ad: "Onaylanan", sag: true }, { ad: "Kullanılan", sag: true }, { ad: "Kupon", sag: true }], m.campaigns.map((c) => [[el("a", { class: "ana-bag", href: sayfa(c.id) }, c.name), ek(c.stageLabel)], para(c.approvedKurus), para(c.spentKurus), sayi(c.uses)]), { sik: true }) : bos("Onaylanmış kampanya yok", "Kampanya onaylanınca bütçesi burada izlenir."), { duz: Boolean(m.campaigns.length) }), alt));
}
