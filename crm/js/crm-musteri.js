/* CRM › Müşteriler ve Customer 360 (P16.6). */

import {
  AD, D, aciklama, adres, an, anaBag, api, bilgi, bolum, bos, donemAlanlari, dugme, durum, ek, el, enAz, filtre, form, gecmisListesi, gun, gunAn, kaynakEtiketi, kpiler, kutu, notListesi, panel, para, panelKapat, panelYenile,
  sayfalar, sayi, sekmeler, simge, sorgu, tablo, tl, yuz,
} from "./crm-cekirdek.js";
import { modulGostergeleri } from "./crm-gosterge.js";
import { iletisimPaneli, talepAc, talepPaneli, yeniTalep } from "./crm-hizmet.js";
import { dosyaPaneli } from "./crm-dosya.js";
import { ilanPaneli, ilanTablosu, kiraTablosu, kiralamaAc } from "./crm-kira.js";

export const segmentAdi = (k) => D.oturum.segments.find((s) => s.code === k)?.label || "—";
// Yaşam durumu (iki rolün son işlemi), hesap/kayıt durumu ve arşiv ayrı etiketlerdir; RFM segmenti bunlara karışmaz
const YASAM_RENK = { active: "iyi", new: "bilgi", passive: "uyari", not_completed: null, no_activity: null };
export const yasamEtiketi = (m) => (m.lifecycle === "active"
  ? [m.activeRenter ? durum("", "Aktif kiracı", "iyi") : null, m.activeOwner ? durum("", "Aktif eşya sahibi", "iyi") : null, m.isNew ? durum("", "Yeni", "bilgi") : null]
  : [durum("", AD.yasam[m.lifecycle] || "—", YASAM_RENK[m.lifecycle])]);
const turAdi = (k) => ({ renter: "Kiracı", owner: "Eşya Sahibi", both: "Her İkisi" })[k] || "Henüz belli değil";
const yontemAdi = (m) => m.signupLabel || (m.source === "crm" ? "CRM'de eklendi" : "Bilinmiyor");
const hesapDurumu = (m) => m.accountLabel + (m.accountNote ? ` (${m.accountNote})` : "");
/** P18-C4: ortalama kiralama aralığı; liste ve profil aynı biçimi kullanır. */
const aralik = (g) => (g === null || g === undefined ? "aralık hesaplanamaz" : `ortalama ${g.toLocaleString("tr-TR")} günde bir`);

const etiketler = (m, hepsi) => el("span", { class: "etiketler" }, ...yasamEtiketi(m),
  m.status !== "active" || hepsi ? durum(m.status, AD.musteriDurum[m.status] || m.status) : null,
  m.archived ? durum("", "Arşivde", "uyari") : null, kaynakEtiketi(m.testRecord), m.source === "crm" && !m.hasAccount ? el("span", { class: "durum" }, "CRM'de eklendi") : null);

const listeSekme = (s) => sekmeler("Müşteri görünümü", [["#/musteriler", "Takip gerekenler", "takip"], ["#/musteriler/liste", "Müşteri listesi", "liste"]], s);
export async function musteriler({ q, p }) {
  if (p[0] === "liste") return liste(q);
  if (p[0]) return musteri360(p, q);
  // eski bağlar (ör. #/musteriler?segment=…) süzülmüş listeye gider
  return Object.keys(q).some((k) => !["group", "q", "page"].includes(k)) ? liste(q) : takip(q);
}

/* =========================== Takip gerekenler =========================== */
const GRUP = { active: "Aktif kiralama", tickets: "Açık talep", disputes: "Uyuşmazlık", recurring: "Tekrarlayan sorun" };
async function takip(q) {
  const v = await api.get("/api/crm/customers/operations" + sorgu({ group: q.group, q: q.q, page: q.page }));
  const kart = (k, alt) => ({ ad: GRUP[k], olcu: { value: v.counts[k] }, bicim: sayi, alt, href: adres("musteriler", { ...q, page: undefined, group: q.group === k ? undefined : k }) });
  return {
    alt: `${sayi(v.counts.all)} müşterinin süren bir işi var`,
    icerik: [
      listeSekme("takip"),
      kpiler([kart("disputes", "Karar bekleyen dosya"), kart("tickets", "Çözülmemiş talep"), kart("recurring", `Son ${v.recurringDays} günde yinelenen`), kart("active", "Teslim ya da kirada")]),
      filtre("musteriler", q, [{ ad: "q", tur: "ara", etiket: "Ara", ornek: "Ad, e-posta ya da kod" }, { ad: "group", etiket: "Durum", secenek: Object.entries(GRUP) }]),
      kutu(null, [tablo("Takip gereken müşteriler", [{ ad: "Müşteri" }, { ad: "Neden listede" }, { ad: "Kiralama" }, { ad: "Destek" }, { ad: "Uyuşmazlık" }], v.customers.map((m) => [
        [anaBag(m.name, adres("musteriler/" + m.id)), ek(m.code)],
        el("span", { class: "etiketler" }, ...m.groups.map((g) => durum("", GRUP[g], { disputes: "hata", recurring: "uyari", tickets: "bilgi", active: "iyi" }[g]))),
        m.activeRentals ? [`${sayi(m.activeRentals)} süren`, m.lateReturns ? durum("late", `İade ${sayi(m.daysLate)} gün gecikti`, "hata") : ek("İlk bitiş " + gun(m.nextEnd))] : "—",
        m.openTickets ? [anaBag(m.topTicket.subject, () => talepAc(m.topTicket)), ek(m.openTickets > 1 ? `${sayi(m.openTickets)} açık talep` : AD.oncelik[m.topTicket.priority] + " öncelik")] : m.recentTickets ? ek(`${sayi(m.recentTickets)} yeni talep, hepsi kapandı`) : "—",
        m.disputes.length ? m.disputes.map((d) => el("div", null, anaBag(d.title, () => dosyaPaneli(d.id)), ek(d.role === "renter" ? "Kiracı" : "Eşya sahibi"))) : "—",
      ]), { bos: bos("Bu süzgeçle müşteri yok") }), sayfalar(v, "musteriler", q)], { duz: true }),
      aciklama("Kim listeye girer?", el("p", null, `Süren kiralaması, çözülmemiş talebi ya da açık uyuşmazlığı olan müşteri. Son ${v.recurringDays} günde iki ya da daha çok talep açan ya da aynı anda iki iadesi geciken müşteri “tekrarlayan sorun” sayılır. Sıra, önce uyuşmazlık ve gecikmeye göredir.`)),
    ],
  };
}

/* =========================== Liste =========================== */
async function liste(q) {
  const yol = "musteriler/liste";
  const { source, origin, ...f } = q; // source ve origin: eski adreslerden kalabilir
  const sorguQ = f;
  const [v, gosterge] = await Promise.all([api.get("/api/crm/customers" + sorgu(sorguQ)), modulGostergeleri("customers", (({ page, sort, dir, createdFrom, createdTo, ...x }) => ({ ...x, start: createdFrom, end: createdTo }))(f), (({ page, sort, dir, ...x }) => x)(f))]);
  const { page, ...csvQ } = sorguQ;
  return {
    alt: `${sayi(v.total)} müşteri` + (v.archivedHidden ? `, ${sayi(v.archivedHidden)} arşivde (gizli)` : ""),
    icerik: [
      listeSekme("liste"),
      filtre(yol, f, [
        { ad: "q", tur: "ara", etiket: "Ara", ornek: "Ad, e-posta ya da kod" },
        { ad: "kind", etiket: "Rol", secenek: Object.entries(AD.musteriRol) },
        { ad: "lifecycle", etiket: "Yaşam durumu", secenek: Object.entries(AD.yasam) },
        { ad: "activity", etiket: "Son 90 günde", secenek: [["renter", "Aktif kiracı"], ["owner", "Aktif eşya sahibi"]] },
        { ad: "segment", etiket: "RFM segmenti", secenek: D.oturum.segments.map((s) => [s.code, s.label]) },
        { ad: "account", etiket: "Hesap durumu", secenek: [["active", "Aktif"], ["passive", "Pasif"]] },
        { ad: "signup", etiket: "Kayıt yöntemi", secenek: [["google", "Google"], ["email", "E-posta"]] },
        { ad: "archived", etiket: "Arşiv", hepsi: "Arşivdekiler gizli", secenek: [["only", "Yalnız arşivdekiler"], ["all", "Arşiv dahil hepsi"]] },
        ...donemAlanlari(q, "createdFrom", "createdTo", "Kayıt tarihi"),
      ], [el("a", { class: "dugme", href: "/api/crm/customers/export.csv" + sorgu(csvQ), download: "", title: D.oturum.user.roles.includes("admin") ? "Seçili süzgeçle bütün satırlar; e-posta dahil" : "Seçili süzgeçle bütün satırlar; e-posta sütunu yalnız yöneticiye açık" }, "CSV indir"),
        dugme("Müşteri ekle", musteriEkle, { ana: true, simge: "arti" })]),
      ...gosterge,
      v.archivedHidden && !q.archived ? el("p", { class: "not" }, `${sayi(v.archivedHidden)} müşteri arşivde olduğu için listede yok. `, el("a", { href: adres(yol, { ...f, archived: "all" }) }, "Arşiv dahil göster")) : null,
      q.r || q.f ? el("p", { class: "not" }, `RFM hücresi R${q.r || "?"} F${q.f || "?"} ile daraltıldı. `, el("a", { href: adres(yol) }, "Daraltmayı kaldır")) : null,
      kutu(null, [
        tablo("Müşteriler", [{ ad: "Müşteri", sirala: "name" }, { ad: "Rol" }, { ad: "Durum" }, { ad: "RFM segmenti" }, { ad: "Kiralama", sag: true, sirala: "rentals" }, ...(D.oturum.can.finance ? [{ ad: "Net harcama", sag: true, sirala: "spend" }, { ad: "Sahip kazancı", sag: true, sirala: "earning" }] : []), { ad: "Son kiralama", sirala: "last" }, { ad: "Kayıt", sirala: "created" }],
          v.customers.map((m) => [el("div", { class: "yuzlu" }, yuz(m.name, m.avatar), el("div", null, anaBag(m.name, adres("musteriler/" + m.id)), ek(m.code + (m.district ? ", " + m.district : "")), m.email ? ek(m.email) : null)), turAdi(m.kind), [etiketler(m), ek("Hesap: " + hesapDurumu(m))], segmentAdi(m.segment), [sayi(m.rentalTotal), ek(`${sayi(m.rentals)} tamamlandı`)], ...(D.oturum.can.finance ? [tl(m.netSpendKurus), m.kind === "renter" || m.kind === "unknown" ? "—" : tl(m.ownerEarningKurus)] : []), [gun(m.lastRentalDay), m.rentals > 1 ? ek(`ilk ${gun(m.firstRentalDay)}, ${aralik(m.rentalIntervalDays)}`) : null, m.lastActivityAt ? ek("Son işlem: " + gunAn(m.lastActivityAt)) : null], [gunAn(m.createdAt), ek(yontemAdi(m))]]),
          { siralama: { yol, q: f, varsayilan: "created" }, bos: bos("Bu filtreyle müşteri yok", "Aramayı kısaltmayı ya da filtreleri temizlemeyi dene.") }),
        sayfalar(v, yol, f),
      ], { duz: true }),
    ],
  };
}

const TUR_SECENEK = [["unknown", "Belirtilmedi"], ["renter", "Kiralayan"], ["owner", "Eşya sahibi"], ["both", "Kiralayan ve sahip"]];
function musteriEkle() {
  panel("Müşteri ekle", async () => form({
    aciklama: "Siteye henüz kaydolmamış kişiler için. Aynı e-postayla sonradan hesap açılırsa kayıt kendiliğinden o hesaba bağlanır.",
    alanlar: [{ ad: "displayName", etiket: "Ad soyad", en: 60 }, { ad: "email", etiket: "E-posta (isteğe bağlı)", tur: "eposta", en: 254 }, [{ ad: "city", etiket: "İl", en: 60 }, { ad: "district", etiket: "İlçe", en: 60 }], { ad: "kind", etiket: "Müşteri türü", tur: "sec", secenek: TUR_SECENEK }, { ad: "note", etiket: "İlk not (isteğe bağlı)", tur: "uzun", en: 1000 }],
    dugme: "Müşteriyi ekle", basari: "Müşteri eklendi.", dogrula: enAz("displayName", 2, "Ad"),
    gonder: async (x) => { const r = await api.post("/api/crm/customers", Object.fromEntries(Object.entries(x).filter(([, v]) => v))); panelKapat(); D.git(adres("musteriler/" + r.customer.id)); },
  }));
}

/* =========================== Customer 360 =========================== */
const SEKME = [["", "Zaman çizelgesi"], ["kiralamalar", "Kiralamalar"], ["ilanlar", "İlanlar"], ["destek", "Destek ve iletişim"], ["kampanyalar", "Kampanya ve izinler"], ["notlar", "Ekip notları"]];
async function musteri360([id, sekme = ""], q) {
  const kok = `/api/crm/customers/${id}`;
  const yol = `musteriler/${id}` + (sekme ? "/" + sekme : "");
  const [v, s] = await Promise.all([api.get(kok), sekmeIcerigi[sekme] ? sekmeIcerigi[sekme](kok, yol, q) : sekmeIcerigi[""](kok, yol, q)]);
  const m = v.customer;
  const rfm = m.rfm;
  return {
    baslik: m.name, alt: `${m.code}, ${AD.musteriRol[m.kind].toLocaleLowerCase("tr")}`,
    icerik: [
      el("a", { class: "geri", href: adres("musteriler") }, simge("geri"), "Müşteriler"),
      el("section", { class: "kutu" },
        el("div", { class: "kisi-ust" },
          el("div", { class: "yuzlu" }, yuz(m.name, m.avatar, true), el("div", null, el("h2", null, m.name), etiketler(m, true), el("p", { class: "ikincil" }, [m.email, [m.district, m.city].filter(Boolean).join(", ")].filter(Boolean).join(", ") || "İletişim bilgisi yok"))),
          el("div", { class: "eylemler" }, m.editable ? dugme("Bilgileri düzenle", () => duzenle(m), { simge: "duzenle" }) : null, dugme("Not ekle", () => notEkle(m)),
            dugme(v.archive.archived ? "Arşivden çıkar" : "Arşive al", () => arsiv(m, v.archive.archived)), m.userId ? dugme("Hesap işlemleri", () => hesap(m)) : null, m.userId && m.source !== "synthetic" ? dugme("Destek talebi aç", () => yeniTalep(m)) : null)),
        v.archive.archived ? el("p", { class: "not", style: "margin:0 18px 16px" }, `Arşivde (${gunAn(v.archive.archivedAt)}): ${v.archive.reason.replace(/[.!]+$/, "")}. Kayıtları ve ölçüleri değişmedi; hesap ${m.status === "suspended" ? "ayrıca askıda" : "açık"}.`) : null,
        m.source === "synthetic" ? el("p", { class: "not", style: "margin:0 18px 16px" }, "Bu kaydın bilgileri değiştirilemez, not eklenebilir.") : null),
      kpiler([
        ...(D.oturum.can.finance ? [
          { ad: "Net harcama", olcu: { value: m.netSpendKurus }, bicim: tl, alt: `${sayi(m.rentedCount)} talepten ${sayi(m.rentals)} geçerli` },
          { ad: "Eşya sahibi kazancı", olcu: { value: m.ownerEarningKurus }, bicim: tl, alt: `${sayi(m.listingCount)} ilan, ${sayi(m.rentedOut)} geçerli kiraya verme` },
        ] : [
          { ad: "Geçerli kiralama", olcu: { value: m.rentals }, bicim: sayi, alt: `${sayi(m.rentedCount)} talepten` },
          { ad: "Kiraya verme", olcu: { value: m.rentedOut }, bicim: sayi, alt: `${sayi(m.listingCount)} ilan` },
        ]),
        { ad: "Son geçerli kiralama", olcu: { value: m.lastRentalDay || "Henüz yok" }, bicim: (x) => (m.lastRentalDay ? gun(x) : x), alt: rfm ? `${rfm.recencyDays} gün önce (referans gününe göre); ilk ${gun(m.firstRentalDay)}` : undefined },
        { ad: "RFM segmenti", olcu: { value: segmentAdi(m.segment) }, bicim: (x) => x, alt: rfm ? `R${rfm.r} F${rfm.f} M${rfm.m}, yalnız kiracı harcaması` : "Kiracı olarak geçerli kiralaması yok" },
      ]),
      rolKutulari(v.roles),
      el("div", { class: "izgara" },
        el("div", { class: "e8 kutu" }, el("div", { style: "padding:6px 18px 0" }, sekmeler("Müşteri geçmişi", SEKME.map(([k, ad]) => [adres(`musteriler/${id}` + (k ? "/" + k : "")), ad, k]), sekme)), ...[sekme === "kampanyalar" ? izinVeKampanya(v, s) : sekme === "notlar" ? el("div", { class: "kutu__ic" }, notListesi(v.notes)) : s].flat()),
        kutu("Temel bilgiler", bilgi([
          ["Müşteri ID", m.code], ["Ad soyad", m.name], ["E-posta", m.email || "Kayıtlı değil"], ["Telefon", m.phone || "Kayıtlı değil"], ["Hesap durumu", hesapDurumu(m)], ["Müşteri türü", turAdi(m.kind)], ["Kayıt yöntemi", yontemAdi(m)],
          ["Toplam işlem", [sayi(m.activity.total), ek(`${sayi(m.activity.rented)} kiralama talebi, ${sayi(m.activity.rentedOut)} kiraya verme, ${sayi(m.activity.listings)} ilan, ${sayi(m.activity.tickets)} destek`)]], ["Son işlem", an(m.lastActivityAt)], ["Kayıt yeri", AD.kaynak[m.source] + (m.externalRef ? ` (${m.externalRef})` : "")], ["Site hesabı", m.hasAccount ? `Var (#${m.userId})` : "Yok"], m.userId ? ["E-posta doğrulaması", m.emailVerified ? "Doğrulandı" : "Bekliyor"] : null,
          ["Kayıt", gunAn(m.createdAt)], m.userId ? ["Son giriş", an(m.lastLoginAt)] : null, m.acquisitionChannel ? ["Geliş kanalı", { social: "Sosyal medya", search: "Arama", referral: "Tavsiye", direct: "Doğrudan" }[m.acquisitionChannel]] : null,
          ["İzinler", v.consents.length ? v.consents.map((z) => ek(`${z.label}: ${z.granted ? "var" : "yok"}`)) : "Kayıtlı izin yok"],
          ["Yaşam durumu", el("span", null, AD.yasam[m.lifecycle], ek(` ${gun(v.roles.referenceDay)} itibarıyla, son ${v.roles.activeWindowDays} gün`))],
          ["Memnuniyet puanı", "Kaynakta yok (ölçülmüyor)"],
          v.archive.history.length ? ["Arşiv geçmişi", v.archive.history.map((x) => ek(`${gunAn(x.at)}: ${x.action === "archive" ? "arşive alındı" : "arşivden çıkarıldı"}${x.actor ? " (" + x.actor + ")" : ""}`))] : null,
        ]), { sinif: "e4" })),
    ],
  };
}
const sekmeIcerigi = {
  "": async (kok, yol, q) => {
    const v = await api.get(kok + "/timeline" + sorgu({ page: q.page }));
    const ac = (r) => ({ rental: () => kiralamaAc(r), listing: () => ilanPaneli(r.id), ticket: () => talepPaneli(r.id), contact: () => iletisimPaneli(r.id) })[r.type];
    return [el("div", { class: "kutu__ic" }, gecmisListesi(v.events.map((e) => ({ metin: e.ref ? el("button", { class: "metin-dugme", type: "button", onclick: ac(e.ref) }, e.text) : e.text, zaman: e.at, tur: e.kind })))), sayfalar(v, yol, q)];
  },
  kiralamalar: async (kok, yol, q) => {
    const v = await api.get(kok + "/rentals" + sorgu({ page: q.page, role: q.role }));
    return [el("div", { style: "padding:12px 18px" }, filtre(yol, q, [{ ad: "role", etiket: "Rolü", secenek: [["renter", "Kiralayan"], ["owner", "Eşya sahibi"]] }])), v.total ? kiraTablosu(v.rentals, { rol: true }) : bos("Kiralama yok", "Bu müşterinin henüz kiralama kaydı bulunmuyor."), sayfalar(v, yol, q)];
  },
  ilanlar: async (kok, yol, q) => { const v = await api.get(kok + "/listings" + sorgu({ page: q.page })); return [v.total ? ilanTablosu(v.listings, null, true) : bos("İlan yok", "Bu müşteri henüz eşya kiraya vermedi."), sayfalar(v, yol, q)]; },
  destek: async (kok, yol, q) => {
    const v = await api.get(kok + "/support" + sorgu({ page: q.page }));
    const ad = (x) => x.stageLabel;
    return [v.total ? tablo("Destek ve iletişim", [{ ad: "Kayıt" }, { ad: "Durum" }, { ad: "Öncelik" }, { ad: "Çözüm hedefi" }, { ad: "Geliş" }, { ad: "Çözüm" }], v.records.map((x) => [
      [anaBag(x.subject, () => (x.kind === "ticket" ? talepAc(x) : iletisimPaneli(x.id, x.reference))), ek(x.reference + (x.unverifiedSender ? ", aynı e-posta adresi yazılmış (kimlik doğrulanmadı)" : ""))],
      durum(x.status, ad(x)), x.priority ? AD.oncelik[x.priority] : "—", x.slaTargets ? durum(x.slaTargets.resolution.state, AD.hedef[x.slaTargets.resolution.state]) : "—", an(x.createdAt), an(x.resolvedAt)])) : bos("Destek kaydı yok", "Bu müşteri talep açmadı ve iletişim formunu kullanmadı."), sayfalar(v, yol, q)];
  },
  kampanyalar: (kok) => api.get(kok + "/campaigns"),
  notlar: async () => null,
};
function izinVeKampanya(v, s) {
  return el("div", { class: "kutu__ic secim" },
    el("h3", null, "İletişim izinleri"), v.consents.length ? tablo("İzinler", [{ ad: "Kanal" }, { ad: "Durum" }, { ad: "Son değişiklik" }], v.consents.map((z) => [z.label, durum(z.granted ? "active" : "inactive", z.granted ? "İzin var" : "İzin yok"), an(z.at)]), { sik: true }) : el("p", { class: "ikincil" }, "Kayıtlı izin yok; izinsiz sayılır."),
    s.coupons ? el("h3", null, "Kuponları") : null, s.coupons ? (s.coupons.length ? tablo("Kuponları", [{ ad: "Kampanya" }, { ad: "Durum" }, { ad: "Tutar", sag: true }, { ad: "Son gün" }], s.coupons.map((k) => [[k.campaign, ek(k.code)], [durum(k.status === "active" ? "active" : "x", k.statusLabel), k.rentalId ? ek(`Kiralama #${k.rentalId}`) : ""], para(k.amountKurus), gunAn(k.expiresAt)]), { sik: true }) : el("p", { class: "ikincil" }, "Tanımlanmış kuponu yok.")) : null,
    el("h3", null, "Kampanya etkileşimleri"), s.events.length ? tablo("Kampanya etkileşimleri", [{ ad: "Kampanya" }, { ad: "Etkileşim" }, { ad: "Zaman" }], s.events.map((e) => [e.campaign, e.kind === "sent" ? "İleti" : e.kind === "click" ? "Tıklama" : e.accepted ? "Dönüşüm" : "Dönüşüm iddiası (kurala uymadı, sayılmaz)", an(e.at)]), { sik: true }) : el("p", { class: "ikincil" }, s.note || "Kampanya etkileşimi yok."));
}

/** Aynı kişinin iki rolü tek profilde: kiracı ve eşya sahibi olarak ayrı özet. */
function rolKutulari(r) {
  const satir = (x) => [["Talep", sayi(x.requests)], ["Geçerli (tamamlanan)", sayi(x.valid)], ["Sürüyor", sayi(x.ongoing)], ["İptal", sayi(x.cancelled)], ["Reddedildi / süresi doldu", `${sayi(x.rejected)} / ${sayi(x.expired)}`]];
  const ust = (ad, aktif) => el("span", { class: "etiketler" }, ad, aktif ? durum("", "Son 90 günde aktif", "iyi") : null);
  return el("div", { class: "izgara izgara--esit" },
    kutu(ust("Kiracı olarak", r.renter.active), bilgi([...satir(r.renter), D.oturum.can.finance ? ["Net harcama", tl(r.renter.netSpendKurus)] : null, ["İlk geçerli kiralama", gun(r.renter.firstValidDay)], ["Son geçerli kiralama", gun(r.renter.lastValidDay)], ["Kiralama aralığı", r.renter.valid > 1 ? aralik(r.renter.intervalDays) : r.renter.valid ? "Tek kiralama: hesaplanamaz" : "—"]]), { sinif: "e6" }),
    kutu(ust("Eşya sahibi olarak", r.owner.active), bilgi([["İlan", sayi(r.owner.listings)], ...satir(r.owner), ...(D.oturum.can.finance ? [["Eşya sahibi kazancı", tl(r.owner.ownerEarningKurus)], ["Platform komisyonu (%10)", tl(r.owner.commissionKurus)]] : []), ["Son kiraya verme", gun(r.owner.lastValidDay)]]), { sinif: "e6" }));
}

function arsiv(m, arsivde) {
  panel(arsivde ? "Arşivden çıkar" : "Arşive al", async () => form({
    aciklama: arsivde ? "Müşteri yeniden listede görünür. Arşivde geçen süre geçmişte kalır."
      : "Müşteri CRM listesinden kaldırılır, hiçbir kaydı silinmez: kiralamalar, talepler, notlar ve göstergeler değişmez. Bu işlem hesabı askıya almaz; müşteri siteye girmeye devam eder. Askı için Hesap işlemleri'ni kullan.",
    alanlar: [{ ad: "reason", etiket: "Gerekçe", tur: "uzun", en: 300, ipucu: "5–300 karakter; arşiv geçmişinde kalır." }],
    dugme: arsivde ? "Arşivden çıkar" : "Arşive al", dogrula: enAz("reason", 5),
    gonder: async (x) => { await api.post(`/api/crm/customers/${m.id}/${arsivde ? "unarchive" : "archive"}`, x); panelKapat(); D.yenile(); return arsivde ? "Müşteri arşivden çıkarıldı." : "Müşteri arşive alındı."; },
  }));
}

function duzenle(m) {
  const ac = (a) => m.editableFields.includes(a);
  panel("Bilgileri düzenle", async () => form({
    aciklama: m.userId ? "Değişiklik müşterinin sitedeki profiline de yansır. Giriş e-postası ve parola buradan değiştirilemez." : "Bu kayıt yalnız CRM'de görünür.",
    alanlar: [{ ad: "displayName", etiket: "Ad soyad", deger: m.name, en: 60 }, ac("email") ? { ad: "email", etiket: "E-posta", tur: "eposta", deger: m.email, en: 254 } : null, [{ ad: "city", etiket: "İl", deger: m.city, en: 60 }, { ad: "district", etiket: "İlçe", deger: m.district, en: 60 }],
      { ad: "kind", etiket: "Müşteri türü", tur: "sec", secenek: TUR_SECENEK, deger: m.declaredKind, ipucu: "Kiralama ve ilan geçmişi bu bilgiyle birleştirilir." }, ac("status") ? { ad: "status", etiket: "Kayıt durumu", tur: "sec", secenek: [["active", "Etkin"], ["inactive", "Kayıt kapalı"]], deger: m.status } : null].filter(Boolean),
    dugme: "Değişiklikleri kaydet", dogrula: enAz("displayName", 2, "Ad"),
    gonder: async (x) => { await api.patch(`/api/crm/customers/${m.id}`, { ...x, editToken: m.editToken }); panelKapat(); D.yenile(); return "Değişiklikler kaydedildi."; },
  }));
}
function notEkle(m) {
  panel("Not ekle", async () => form({
    alanlar: [{ ad: "body", etiket: "Not", tur: "uzun", en: 1000, ipucu: "Yalnız ekip görür; sonradan değiştirilemez." }], dugme: "Notu kaydet", dogrula: enAz("body", 3, "Not"),
    gonder: async (x) => { await api.post(`/api/crm/customers/${m.id}/notes`, x); panelKapat(); D.yenile(); return "Not eklendi."; },
  }));
}
function hesap(m) {
  panel("Hesap işlemleri", async () => {
    const v = await api.get("/api/admin/users/" + m.userId);
    const islemFormu = (uc, dugmeAdi, aciklama, basari, tehlike) => form({
      aciklama, tehlike, dugme: dugmeAdi, alanlar: [{ ad: "reason", etiket: "Gerekçe", tur: "uzun", en: 500, ipucu: "En az 10 karakter; askı geçmişinde kalır." }], dogrula: enAz("reason", 10),
      gonder: async (x) => { const r = await api.post(`/api/admin/users/${m.userId}/${uc}`, x); await panelYenile(); return basari + (r.closedRequests ? ` ${r.closedRequests} bekleyen talep kapatıldı.` : ""); },
    });
    return [
      bilgi([["Durum", durum(v.user.status, AD.musteriDurum[v.user.status])], ["Açık destek talebi", sayi(v.openTickets)], ["Hakkındaki açık şikâyet", sayi(v.openReportsAgainst)]]),
      v.can.suspend ? bolum("Hesabı askıya al", islemFormu("suspend", "Askıya al", "Oturumlar kapanır, giriş yapılamaz, ilanlar aramadan çekilir ve bekleyen talepler kapanır. Süren kiralamalar etkilenmez.", "Hesap askıya alındı.", true)) : null,
      v.can.reinstate ? bolum("Askıyı kaldır", islemFormu("reinstate", "Askıyı kaldır", "Hesap yeniden giriş yapabilir; ilanları aramaya döner.", "Askı kaldırıldı.")) : null,
      bolum("Askı geçmişi", gecmisListesi(v.moderation.map((x) => ({ metin: x.action === "suspend" ? "Askıya alındı" : "Askı kaldırıldı", ek: x.reason, kim: x.actor || "Ekip", zaman: x.createdAt })))),
    ];
  });
}
