/* =====================================================================
   CRM › Çalışma alanlarının ana ekranları (crm-calisma.js)
   Tek CRM, üç iş: yönetici finansla, operasyon bugünün işiyle, pazarlama müşteri gruplarıyla başlar.
   Bütün sayılar /api/crm/workspace/* uçlarından gelir; burada hesap ya da örnek değer yoktur.
   ===================================================================== */

import { AD, D, adres, anaBag, api, aralik, bilgi, bos, donemFiltresi, donemMetni, donemSorgusu, durum, ek, el, gun, gunAn, kpiler, kutu, sayi, sekmeler, sorgu, sure, tablo, yuzde } from "./crm-cekirdek.js";
import { dosyaAsamasi, dosyaPaneli } from "./crm-dosya.js";
import { kiralayanGrafigi } from "./crm-genel.js";
import { cubuklar } from "./crm-grafik.js";
import { talepAc } from "./crm-hizmet.js";
import { kiralamaAc } from "./crm-kira.js";
import { segmentPaneli } from "./crm-segment.js";

const OP = "/crm/operasyon#/", PZ = "/crm/pazarlama#/"; // yönetici denetiminden öteki panellere
/** Hedef anına kalan ya da geçen süre. */
const kalan = (iso) => { if (!iso) return "—"; const s = (new Date(iso) - Date.now()) / 36e5; return s >= 0 ? sure(s) + " kaldı" : sure(-s) + " geçti"; };
const sayac = (ad, n, href, alt, tonu) => el("a", { class: "sayac" + (n && tonu ? " sayac--" + tonu : ""), href }, el("strong", null, sayi(n)), el("span", null, ad), alt ? el("small", null, alt) : null);

export async function anaEkran(r) {
  return { ops: operasyon, marketing: pazarlamaci }[D.alan.role](r);
}

/* =========================== Operasyon =========================== */
const kiraSatiri = (r, sag) => el("li", null, el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => kiralamaAc(r) }, r.title), el("p", { class: "ek" }, `${r.reference}, ${r.renter?.name || "—"}`)), el("div", { class: "sag" }, sag || ""));
async function operasyon() {
  const v = await api.get("/api/crm/workspace/operations" + sorgu({ source: D.kaynak }));
  const serit = (ad, x, satir, yok, href) => el("section", { class: "akis" }, el("h3", null, el("a", { href }, ad), el("b", null, sayi(x.total))), x.rows.length ? el("ul", { class: "satirlar" }, ...x.rows.map(satir)) : el("p", { class: "ikincil" }, yok));
  const enCok = Math.max(1, ...v.week.map((g) => g.pickups + g.returns));
  const gunAdi = new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: "UTC" });
  return {
    alt: `${gun(v.today)}. Bütün açık işler`,
    icerik: [
      el("div", { class: "op-ust" },
        kutu("Acil işler ve bekleyen onaylar", v.priorities.items.length ? el("ol", { class: "oncelik" }, ...v.priorities.items.map((x) => el("li", { class: "oncelik--" + x.tone }, el("a", { href: x.href }, el("strong", null, x.title), el("span", null, x.text)))))
          : bos("Bekleyen iş yok", "Yeni bir teslim, talep ya da uyuşmazlık çıkınca burada sıralanır."), { sag: el("a", { href: "#/asistan" }, "Asistana sor") }),
        el("div", { class: "sayaclar", role: "group", "aria-label": "İş kuyrukları" },
          sayac("Onay bekleyen ilan", v.listings.pendingReview, adres("ilanlar", { status: "pending_review" }), null, "uyari"), sayac("Kontrol bekleyen eşya", v.inspections.waiting, adres("parcalar", { state: "waiting" }), v.inspections.problems ? `${sayi(v.inspections.problems)} tanesinde sorun var` : null, "uyari"),
          sayac("Üstlenilmemiş görev", v.tasks.unassigned, adres("gorevler", { assignee: "unassigned" }), null, "uyari"), sayac("Tarih çakışması", v.conflicts.length, "#/takvim", null, "hata"),
          sayac("Açık şikâyet", v.complaints, "#/hizmet/sikayetler", null, "uyari"), sayac("Bekleyen mesaj", v.contactMessages, "#/hizmet/mesajlar"))),
      v.disputes.length ? kutu(`Uyuşmazlık dosyaları (${v.disputes.length})`, tablo("Uyuşmazlık dosyaları", [{ ad: "Dosya" }, { ad: "Aşama" }, { ad: "Açılış" }], v.disputes.map((x) => [[anaBag(x.title, () => dosyaPaneli(x.rentalId)), ek("#" + x.rentalId)], dosyaAsamasi(x), gunAn(x.openedAt)])),
        { duz: true, alt: "Öneriyi sen hazırlarsın; kesinti ve iade kararını yönetici verir." }) : null,
      kutu("Bugünün akışı", el("div", { class: "akislar" },
        serit("Geciken iadeler", v.overdue, (r) => kiraSatiri(r, durum("late", `${sayi(r.daysLate)} gün`, "hata")), "Geciken iade yok.", adres("kiralamalar", { focus: "overdue" })),
        serit("Bugünkü teslimler", v.todayPickups, (r) => kiraSatiri(r), "Bugün teslim yok.", "#/takvim"),
        serit("Bugünkü iadeler", v.todayReturns, (r) => kiraSatiri(r), "Bugün iade yok.", "#/takvim"),
        serit("Onay bekleyen kiralama", v.pending, (r) => kiraSatiri(r, r.responseDueAt ? el("span", { class: new Date(r.responseDueAt) - Date.now() < 6 * 36e5 ? "acil" : "ikincil" }, kalan(r.responseDueAt)) : ""), "Yanıt bekleyen talep yok.", adres("kiralamalar", { stage: "new" }))),
        { sag: el("a", { href: "#/takvim" }, "Takvimi aç"), alt: v.latePickups.total ? `${sayi(v.latePickups.total)} kesinleşmiş kiralamanın teslim günü geçti, teslim kaydı girilmemiş.` : undefined }),
      el("div", { class: "izgara izgara--esit" },
        kutu("Önümüzdeki 7 gün", el("ol", { class: "hafta" }, ...v.week.map((g, i) => {
          const c = el("span", { class: "hafta__iz", "aria-hidden": "true" }, el("i", { class: "teslim" }), el("i", { class: "iade" }));
          c.children[0].style.height = (g.pickups / enCok) * 100 + "%";
          c.children[1].style.height = (g.returns / enCok) * 100 + "%";
          return el("li", { class: i ? null : "bugun" }, el("a", { href: adres("takvim", { view: "day", date: g.day }), "aria-label": `${gun(g.day)}: ${g.pickups} teslim, ${g.returns} iade` }, c, el("strong", null, `${g.pickups} / ${g.returns}`), el("span", null, i ? gunAdi.format(new Date(g.day + "T00:00:00Z")) : "Bugün"), el("small", null, gun(g.day, true))));
        })), { sinif: "e6", alt: "Yeşil teslim, mavi iade. Güne basınca takvim açılır." }),
        kutu(`Destek süreleri (${sayi(v.tickets.open)} açık)`, v.tickets.rows.length ? el("ul", { class: "satirlar" }, ...v.tickets.rows.map((t) => el("li", null,
          el("div", null, el("button", { class: "metin-dugme", type: "button", onclick: () => talepAc(t) }, t.subject), el("p", { class: "ek" }, `${t.slaKind === "firstResponse" ? "İlk yanıt" : "Çözüm"} hedefi, ${t.assignee?.name || "atanmamış"}`)),
          el("div", { class: "sag" }, el("span", { class: t.slaState === "breached" ? "acil" : "" }, kalan(t.dueAt)), el("p", { class: "ek" }, AD.oncelik[t.priority])))))
          : bos("Hedefi yaklaşan talep yok", v.tickets.open ? "Açık taleplerin hepsi süresinde." : "Açık destek talebi yok."), { sinif: "e6", alt: `${sayi(v.tickets.breached)} hedefi aştı, ${sayi(v.tickets.approaching)} yaklaşıyor, ${sayi(v.tickets.unassigned)} atanmamış.`, sag: el("a", { href: adres("hizmet/talepler", { status: "unresolved" }) }, "Bütün talepler") })),
    ],
  };
}

/* =========================== Pazarlama =========================== */
const ayAdi = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
async function pazarlamaci({ q }) {
  const [v, { campaigns }] = await Promise.all([api.get("/api/crm/workspace/marketing" + donemSorgusu(q)), api.get("/api/crm/campaigns/offers")]);
  const m = v.metrics;
  const asama = (s) => campaigns.filter((c) => c.stage === s).length;
  const suren = campaigns.filter((c) => ["active", "paused"].includes(c.stage)).sort((a, b) => b.budget.uses - a.budget.uses);
  return {
    baslik: D.alan.home, alt: donemMetni(v),
    icerik: [
      donemFiltresi("genel", q),
      kpiler([
        { ad: "Yeni kiralayan", olcu: m.newRenters, bicim: sayi, iyi: 1, onceki: true, href: "#/analitik/kohort", tanim: "İlk geçerli kiralaması bu dönemde olan kişi." },
        { ad: "Tekrar kiralama oranı", olcu: m.repeatRate, bicim: yuzde, iyi: 1, puan: true, onceki: true, yok: "Aktif kiralayan yok", href: "#/analitik", tanim: "Dönemde en az iki geçerli kiralaması olan kişi ÷ aktif kiralayan." },
        { ad: "Pasifleşme sinyali", olcu: { value: v.churn.signal }, bicim: sayi, alt: `${sayi(v.churn.total)} kiralayandan`, href: "#/segmentler/risk", tanim: "Kendi kiralama aralığını belirgin aşan kişi. Tahmin değil, kuraldır." },
        { ad: "Aktif kampanya", olcu: { value: asama("active") }, bicim: sayi, alt: asama("pending") ? `${sayi(asama("pending"))} onay bekliyor` : `${sayi(asama("draft"))} taslak`, href: "#/pazarlama" },
      ], true),
      el("div", { class: "izgara izgara--esit" },
        kutu("Yeni ve mevcut kiralayanlar", m.activeRenters.value ? kiralayanGrafigi(v) : bos("Bu dönemde geçerli kiralama yok"), { sinif: "e8" }),
        kutu("Müşteriler nereden geldi?", v.channels.length ? cubuklar(v.channels.map((x) => ({ ad: x.label, deger: x.customers, metin: sayi(x.customers) }))) : bos("Bu dönemde yeni kayıt yok"), { sinif: "e4" }),
        kutu("Segmentlere göre müşteri", cubuklar([...v.segments].sort((a, b) => b.customers - a.customers).map((s) => ({ ad: s.label, deger: s.customers, metin: sayi(s.customers) }))), { sinif: "e6", sag: el("a", { href: "#/segmentler" }, "Segmentasyon") }),
        kutu("İlk ay geri dönüş", v.cohort.months.length ? cubuklar(v.cohort.months.map((c) => ({ ad: ayAdi.format(new Date(c.month + "-01T00:00:00Z")), deger: c.rate, metin: `${yuzde(c.rate)} (${sayi(c.returned)} / ${sayi(c.size)})` }))) : bos("Tamamlanmış kohort yok"), { sinif: "e6", sag: el("a", { href: "#/analitik/kohort" }, "Kohort analizi") })),
      kutu("Süren kampanyalarda kupon kullanımı", suren.length ? cubuklar(suren.map((c) => ({ ad: c.name, deger: c.budget.uses, metin: `${sayi(c.budget.uses)} / ${sayi(c.budget.approvedUses ?? c.maxUses)} kupon`, href: "#/pazarlama/kampanya/" + c.id }))) : bos("Süren kampanya yok", "Onaylanan kampanya başlayınca burada izlenir."), { sag: el("a", { href: "#/pazarlama/analiz" }, "Kampanya analizi") }),
    ],
  };
}

/* =========================== Departman denetimi (yönetici) =========================== */
const dnSekme = (s) => sekmeler("Denetim bölümleri", [["#/denetim/operasyon", "Operasyon", "operasyon"], ["#/denetim/pazarlama", "Pazarlama", "pazarlama"]], s);
export async function denetim({ q, p }) {
  return p[0] === "pazarlama" ? pazarlamaDenetimi(q) : operasyonDenetimi(q);
}
async function operasyonDenetimi(q) {
  const [y, v, g] = await Promise.all([api.get("/api/crm/workspace/executive" + donemSorgusu(q)), api.get("/api/crm/workspace/operations" + sorgu({ source: D.kaynak })), api.get("/api/crm/tasks?assignee=all")]);
  const o = y.departments.operations;
  const say = (id) => g.tasks.filter((x) => x.assignee?.id === id);
  return {
    baslik: "Operasyon denetimi", alt: donemMetni(y),
    icerik: [
      dnSekme("operasyon"), donemFiltresi("denetim/operasyon", q),
      kpiler([
        { ad: "İlk yanıt hedefine uyum", olcu: { value: o.firstResponse.rate }, bicim: yuzde, alt: `${sayi(o.firstResponse.measured)} talepte ölçüldü`, href: OP + "hizmet" },
        { ad: "Ortalama çözüm süresi", olcu: o.resolutionHours, bicim: sure, iyi: -1, onceki: true, yok: "Dönemde çözülen talep yok", href: OP + "hizmet" },
        { ad: "Hedefi aşan talep", olcu: { value: o.slaBreached }, bicim: sayi, alt: "Şu an açık", href: OP + "hizmet/talepler?status=unresolved" },
        { ad: "Geciken iade", olcu: { value: o.overdueReturns }, bicim: sayi, alt: "Şu an", href: OP + "kiralamalar?focus=overdue" },
        { ad: "Sorumlusuz görev", olcu: { value: v.tasks.unassigned }, bicim: sayi, alt: `${sayi(v.tasks.all)} açık görevden`, href: OP + "gorevler?assignee=unassigned" },
      ], true),
      el("div", { class: "izgara izgara--esit" },
        kutu("Personel iş yükü", tablo("Personel iş yükü", [{ ad: "Kişi" }, { ad: "Yetki" }, { ad: "Açık görev", sag: true }, { ad: "Destek", sag: true }, { ad: "Geciken iade", sag: true }], g.staff.map((u) => [el("strong", null, u.name), u.roles.map((r) => AD.rol[r]).join(", "), sayi(say(u.id).length), sayi(say(u.id).filter((x) => x.type === "ticket").length), sayi(say(u.id).filter((x) => x.type === "overdue_return").length)]), { sik: true }), { sinif: "e6", duz: true, alt: "Yalnız şu an açık ve kişiye atanmış görevler." }),
        kutu("Uyuşmazlık dosyaları", v.disputes.length ? tablo("Uyuşmazlık dosyaları", [{ ad: "Dosya" }, { ad: "Aşama" }, { ad: "Açılış" }], v.disputes.map((x) => [[anaBag(x.title, () => dosyaPaneli(x.rentalId)), ek("#" + x.rentalId)], dosyaAsamasi(x), gunAn(x.openedAt)]), { sik: true }) : bos("Açık uyuşmazlık yok"), { sinif: "e6", duz: v.disputes.length > 0 })),
      kutu("Bekleyen kuyruklar", el("div", { class: "sayaclar sayaclar--yatay" }, sayac("Onay bekleyen kiralama", v.pending.total, OP + "kiralamalar?stage=new"), sayac("İncelenecek ilan", v.listings.tasks, OP + "ilanlar?status=pending_review"), sayac("Kontrol bekleyen eşya", v.inspections.waiting, OP + "parcalar?state=waiting"), sayac("Açık şikâyet", v.complaints, OP + "hizmet/sikayetler"), sayac("Tarih çakışması", v.conflicts.length, OP + "takvim", null, "hata"))),
    ],
  };
}
async function pazarlamaDenetimi(q) {
  const v = await api.get("/api/crm/workspace/marketing" + donemSorgusu(q));
  const m = v.metrics;
  const k = v.campaigns;
  return {
    baslik: "Pazarlama denetimi", alt: donemMetni(v),
    icerik: [
      dnSekme("pazarlama"), donemFiltresi("denetim/pazarlama", q),
      kpiler([
        { ad: "Yeni kiralayan", olcu: m.newRenters, bicim: sayi, iyi: 1, onceki: true, href: PZ + "analitik/kohort" }, { ad: "Tekrar kiralama oranı", olcu: m.repeatRate, bicim: yuzde, iyi: 1, puan: true, onceki: true, href: PZ + "analitik" },
        { ad: "İlk ay geri dönüş", olcu: { value: v.cohort.average }, bicim: yuzde, alt: "Kohortların ağırlıklı ortalaması", href: PZ + "analitik/kohort" }, { ad: "Kampanya", olcu: { value: k.active + k.drafts }, bicim: sayi, alt: `${sayi(k.active)} etkin, ${sayi(k.drafts)} taslak`, href: PZ + "pazarlama" },
        { ad: "Temas dışı müşteri", olcu: { value: v.contactPolicy.suppressed }, bicim: sayi, alt: "Çözülmemiş sorunu var", href: OP + "hizmet/uyusmazliklar" },
      ], true),
      el("div", { class: "izgara izgara--esit" },
        kutu("Kampanya sonuçları", k.recorded.length ? tablo("Kampanya sonuçları", [{ ad: "Kampanya" }, { ad: "Erişim", sag: true }, { ad: "Etkileşim", sag: true }, { ad: "Dönüşüm", sag: true }], k.recorded.map((c) => [[el("strong", null, c.name), ek(`${AD.kampanyaKanal[c.channel]}, ${aralik(c.start, c.end)}`)], sayi(c.reach), yuzde(c.engagementRate), yuzde(c.conversionRate)]), { sik: true }) : bos("Ölçülmüş kampanya yok"), { sinif: "e7", duz: k.recorded.length > 0, sag: el("a", { href: PZ + "pazarlama/analiz" }, "Hepsi") }),
        kutu("Kazanım kanalları", v.channels.length ? cubuklar(v.channels.map((x) => ({ ad: x.label, deger: x.customers, metin: sayi(x.customers) }))) : bos("Bu dönemde yeni kayıt yok"), { sinif: "e5" })),
      kutu("Segmentler", tablo("Segmentler", [{ ad: "Segment" }, { ad: "Müşteri", sag: true }, { ad: "Pay", sag: true }, { ad: "Sinyal", sag: true }, { ad: "E-posta izinli", sag: true }], v.segments.map((s) => [anaBag(s.label, () => segmentPaneli(s)), sayi(s.customers), yuzde(s.share), sayi(s.signal), sayi(s.audience.reachable)]), { sik: true }), { duz: true }),
    ],
  };
}
